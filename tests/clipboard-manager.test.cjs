/* eslint-env node */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');

const source = fs.readFileSync(
    path.join(__dirname, '../app/clipboardManager.js'), 'utf8'
).replace(/^import .*;\n/gm, '').replace(/^export \{.*\};\n/gm, '');

function fixture(mime, text) {
    const operations = [];
    const clipboard = {
        get_formats: () => ({to_string: () => mime}),
        read_async(_mimes, _priority, _cancellable, callback) {
            callback(this, {});
        },
        read_finish: () => [{
            read_bytes: () => ({get_data: () => new TextEncoder().encode(text)}),
        }],
        set_content(provider) {
            this.provider = provider;
        },
    };
    const ClipboardManager = vm.runInNewContext(`${source}\nClipboardManager`, {
        Gdk: {
            Display: {get_default: () => ({get_clipboard: () => clipboard})},
            ContentProvider: {
                new_for_bytes: (type, bytes) => ({type, bytes}),
                new_union: providers => providers,
            },
        },
        GLib: {PRIORITY_DEFAULT: 0},
        TextDecoder, TextEncoder, console,
    });
    const manager = new ClipboardManager({
        _clickX: 100,
        _clickY: 200,
        desktopDir: {get_uri: () => 'file:///desktop'},
        Enums: {
            DndTargetInfo: {
                TEXT_URI_LIST: 'text/uri-list', URI_LIST: 'text/uri-list',
                TEXT_PLAIN: 'text/plain',
                TEXT_PLAIN_UTF8: 'text/plain;charset=utf-8',
            },
        },
        dragManager: {
            getSelectionData: type => type === 'text/plain'
                ? '/one\n'
                : 'file:///one\r\n',
        },
        DBusUtils: {
            RemoteFileOperations: {
                CopyURIsRemote: (...args) => operations.push(['copy', ...args]),
                MoveURIsRemote: (...args) => operations.push(['move', ...args]),
            },
        },
        dropOperations: {
            prepareIncomingFilePlacement: (...args) =>
                operations.push(['placement', ...args]),
        },
    });
    return {manager, clipboard, operations};
}

test('GNOME clipboard copy retains pending placement and file operations', async () => {
    const {manager, operations} = fixture(
        'x-special/gnome-copied-files', 'copy\nfile:///one'
    );
    await manager.updateClipboard();
    assert.equal(manager.canPaste, true);
    manager.paste();
    assert.deepEqual(JSON.parse(JSON.stringify(operations)), [
        ['placement', ['file:///one'], [100, 200], {filesWillBeCopied: true}],
        ['copy', ['file:///one'], 'file:///desktop'],
    ]);
});

test('legacy clipboard cut retains the move route', async () => {
    const {manager, operations} = fixture(
        'text/plain', 'x-special/nautilus-clipboard\ncut\nfile:///one'
    );
    await manager.updateClipboard();
    manager.paste();
    assert.deepEqual(JSON.parse(JSON.stringify(operations)), [
        ['move', ['file:///one'], 'file:///desktop'],
    ]);
});

test('ordinary text still does not enable file paste', async () => {
    const {manager, operations} = fixture('text/plain', 'ordinary text');
    await manager.updateClipboard();
    assert.equal(manager.canPaste, false);
    manager.paste();
    assert.deepEqual(operations, []);
});

test('copy and cut retain GNOME and plain-text clipboard providers', () => {
    const {manager, clipboard} = fixture('', '');
    for (const copy of [true, false]) {
        manager.copyOrCutSelection(copy);
        const providers = clipboard.provider;
        assert.equal(providers.length, 4);
        assert.equal(providers[0].type, 'x-special/gnome-copied-files');
        assert.equal(new TextDecoder().decode(providers[0].bytes),
            `${copy ? 'copy' : 'cut'}\nfile:///one`);
        assert.equal(new TextDecoder().decode(providers[1].bytes),
            'file:///one\r\n');
        assert.equal(new TextDecoder().decode(providers[2].bytes), '/one\n');
    }
});
