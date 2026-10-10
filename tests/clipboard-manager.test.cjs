/* eslint-env node */
/* eslint-disable no-await-in-loop -- Exercise each clipboard variant. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');

const source = fs.readFileSync(
    path.join(__dirname, '../app/clipboardManager.js'), 'utf8'
).replace(/^import .*;\n/gm, '').replace(/^export \{.*\};\n/gm, '');

const Enums = vm.runInNewContext(`${fs.readFileSync(
    path.join(__dirname, '../app/enums.js'), 'utf8'
).replace(/^export /gm, '')}\n({DndTargetInfo, DndOfferRoute, DropContentsType})`);
const WebUtils = vm.runInNewContext(`${fs.readFileSync(
    path.join(__dirname, '../app/utils/webutils.js'), 'utf8'
).replace(/^import .*;\n/gm, '').replace(/^export /gm, '')}
({contentName, imageFormats, htmlFormats})`, {Enums});

function fixture(mime, contents, gtypes = []) {
    const operations = [];
    const reads = [];
    const clipboard = {
        mimes: mime ? mime.split(',') : [],
        get_formats() {
            return {
                get_mime_types: () => this.mimes,
                contain_gtype: type => gtypes.includes(type),
            };
        },
        connect(_signal, callback) {
            this.changed = callback;
            return 1;
        },
        disconnect(id) {
            assert.equal(id, 1);
            this.changed = null;
        },
        set_content(provider) {
            this.provider = provider;
        },
    };
    const ClipboardManager = vm.runInNewContext(`${source}\nClipboardManager`, {
        Gdk: {
            FileList: {$gtype: 'file-list'},
            Display: {get_default: () => ({get_clipboard: () => clipboard})},
            ContentProvider: {
                new_for_bytes: (type, bytes) => ({type, bytes}),
                new_union: providers => providers,
            },
        },
        Gio: {
            File: {$gtype: 'file'},
            Cancellable: class {
                cancel() {
                    this.cancelled = true;
                }

                is_cancelled() {
                    return !!this.cancelled;
                }
            },
        },
        ContentReader: class {
            constructor(sourceClipboard, context) {
                assert.equal(sourceClipboard, clipboard);
                reads.push(context);
            }

            readClipboardContents() {
                return typeof contents === 'function' ? contents() : contents;
            }
        },
        WebUtils, TextEncoder, console,
    });
    const desktopManager = {
        _clickX: 100,
        _clickY: 200,
        mainApp: {
            lookup_action: () => ({
                set_enabled: enabled => {
                    clipboard.pasteEnabled = enabled;
                },
            }),
        },
        desktopDir: {get_uri: () => 'file:///desktop'},
        Enums,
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
            fileURIsFromReferences: refs => refs.split('\r\n'),
            desktopPositionForDrop: position => position,
            writeTransferContent: (...args) => {
                operations.push(['write', ...args]);
                return Promise.resolve(true);
            },
            prepareIncomingFilePlacement: (...args) =>
                operations.push(['placement', ...args]),
        },
    };
    const manager = new ClipboardManager(desktopManager);
    return {manager, desktopManager, clipboard, operations, reads};
}

const fileContents = isCut => ({
    type: 'file-references', references: 'file:///one',
    format: 'text/uri-list', isCut,
});
const plainText = {type: 'text', text: 'ordinary text'};
const serialize = value => JSON.parse(JSON.stringify(value));

test('clipboard copy retains pending placement and file operations', async () => {
    const {manager, operations} = fixture(
        'x-special/gnome-copied-files', fileContents(false)
    );
    assert.equal(manager.canPaste, true);
    await manager.paste();
    assert.deepEqual(serialize(operations), [
        ['placement', ['file:///one'], [100, 200], {filesWillBeCopied: true}],
        ['copy', ['file:///one'], 'file:///desktop'],
    ]);
});

test('clipboard cut retains the move route', async () => {
    const {manager, operations} = fixture('text/plain', fileContents(true));
    await manager.paste();
    assert.deepEqual(serialize(operations), [
        ['move', ['file:///one'], 'file:///desktop'],
    ]);
});

test('paste reads current contents and preserves zero coordinates', async () => {
    let finishRead;
    const {manager, desktopManager, operations, reads} = fixture(
        'text/plain', () => new Promise(resolve => {
            finishRead = resolve;
        })
    );
    desktopManager._clickX = 0;
    desktopManager._clickY = 0;
    assert.equal(manager.canPaste, true);
    assert.equal(reads.length, 0);
    const pending = manager.paste();
    desktopManager._clickX = 500;
    finishRead(plainText);
    assert.equal(await pending, true);
    assert.deepEqual(serialize(operations), [['write', plainText, [0, 0]]]);
});

test('clipboard changes cancel pending reads and update paste availability', async () => {
    let finishRead;
    const {manager, clipboard, operations, reads} = fixture(
        'text/plain', () => new Promise(resolve => {
            finishRead = resolve;
        })
    );
    const pending = manager.paste();
    clipboard.mimes = [];
    clipboard.changed();
    assert.equal(reads[0].cancellable.is_cancelled(), true);
    assert.equal(clipboard.pasteEnabled, false);
    finishRead(plainText);
    assert.equal(await pending, false);
    assert.deepEqual(operations, []);
});

test('destroy disconnects the clipboard and cancels pending paste', async () => {
    let finishRead;
    const {manager, clipboard, reads, operations} = fixture(
        'text/plain', () => new Promise(resolve => {
            finishRead = resolve;
        })
    );
    const pending = manager.paste();
    manager.destroy();
    assert.equal(reads[0].cancellable.is_cancelled(), true);
    assert.equal(clipboard.changed, null);
    finishRead(plainText);
    assert.equal(await pending, false);
    assert.deepEqual(operations, []);
});

test('URL metadata and plain URLs take precedence over optional images', async () => {
    for (const mime of ['text/x-moz-url', 'text/plain']) {
        const link = {type: 'web-links', links: [{url: 'https://example.com'}]};
        const {manager, reads, operations} = fixture(`${mime},image/png`, link);
        await manager.paste();
        assert.equal(reads[0].route, 'read-text-or-web-link');
        assert.deepEqual(serialize(operations), [['write', link, [100, 200]]]);
    }
});

test('URI lists are classified before GTK typed-file conversion', async () => {
    const link = {type: 'web-links', links: [{url: 'http://example.com/'}]};
    const {manager, reads} = fixture('text/uri-list', link, ['file-list']);
    await manager.paste();
    assert.equal(reads[0].route, 'inspect-uri-list');
});

test('typed file references retain the file-copy route', async () => {
    const {manager, reads, operations} = fixture(
        '', fileContents(false), ['file-list']
    );
    await manager.paste();
    assert.equal(reads[0].route, 'file-operation');
    assert.equal(operations[1][0], 'copy');
});

test('standalone images use the shared transfer writer', async () => {
    const image = {type: 'file-content', name: 'Image.png', bytes: [1, 2]};
    const {manager, reads, operations} = fixture('image/png', image);
    await manager.paste();
    assert.equal(reads[0].route, 'read-file-content');
    assert.deepEqual(serialize(operations), [['write', image, [100, 200]]]);
});

test('copy and cut retain GNOME and plain-text clipboard providers', () => {
    const {manager, clipboard} = fixture('', null);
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
