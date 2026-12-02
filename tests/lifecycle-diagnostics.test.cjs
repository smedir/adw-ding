/* eslint-env node */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');

function fixture() {
    const records = [];
    const ids = new WeakMap();
    const source = fs.readFileSync(path.join(__dirname, '..', 'dingManager.js'), 'utf8');
    const start = source.indexOf('const DingManager = class');
    const end = source.indexOf('var LaunchSubprocess');
    const Manager = vm.runInNewContext(`${source.slice(start, end)}\nDingManager`, {
        trace: (stage, details) => records.push({stage, ...details}),
        traceId: object => {
            if (!ids.has(object))
                ids.set(object, records.length + 1);
            return ids.get(object);
        },
        GnomeShellVersion: 51,
        Main: {layoutManager: {_startingUp: false}, sessionMode: {currentMode: 'user'}},
        GLib: {idle_add: () => 42},
        console: {log: () => {}},
    });
    const manager = new Manager({getSettings() {}, path: '', metadata: {}});
    return {manager, records};
}

test('partial teardown tolerates a null shortcut manager and reports final state', () => {
    const {manager, records} = fixture();
    manager._killCurrentProcess = () => {};
    manager.GnomeShellOverride = {disable() {}};
    manager.windowTypeManager = {disable() {}};
    manager.visibleAreaId = 12;
    manager.visibleArea = {
        disconnect(id) {
            assert.equal(id, 12);
        },
    };
    manager.disable();
    const returned = records.at(-1);
    assert.equal(returned.stage, 'shell.lifecycle.disable.return');
    assert.equal(returned.objects.ShortcutManager, 'null');
    assert.equal(returned.objects.visibleArea, 'null');
    assert.equal(returned.disableCount, 1);
    assert.ok(records.some(r => r.stage === 'shell.lifecycle.visibleArea.disconnect.complete'));
    manager.disable();
    assert.equal(records.at(-1).disableCount, 2);
    assert.equal(records.at(-1).managerId, returned.managerId);
});

test('teardown reports an actual resource failure and preserves the error', () => {
    const {manager, records} = fixture();
    manager._killCurrentProcess = () => {};
    const error = new Error('resource failure');
    manager.ShortcutManager = {
        disable() {
            throw error;
        },
    };
    assert.throws(() => manager.disable(), actual => actual === error);
    const failed = records.at(-1);
    assert.equal(failed.stage, 'shell.lifecycle.disable.error');
    assert.equal(failed.disableCount, 1);
    assert.ok(failed.stack);
    assert.ok(!records.some(r => r.stage === 'shell.lifecycle.disable.return'));
});

test('deferred activation reports waiting separately from completed activation', async () => {
    const {manager, records} = fixture();
    manager.killingProcess = true;
    await manager._activateDelayedLaunch('enable');
    assert.ok(records.some(r => r.stage === 'shell.lifecycle.delayedLaunch.waitProcesses'));
    const returned = records.at(-1);
    assert.equal(returned.stage, 'shell.lifecycle.delayedLaunch.return');
    assert.equal(returned.source, 'enable');
    assert.equal(returned.handlers.startupProcessKillWaitId, 42);
    assert.equal(returned.objects.ShortcutManager, 'null');
    assert.ok(!records.some(r => r.stage === 'shell.lifecycle.activation.complete'));
});

test('successful teardown logs return with final state', () => {
    const {manager, records} = fixture();
    manager._killCurrentProcess = () => {};
    for (const key of ['GnomeShellOverride', 'windowTypeManager', 'visibleArea', 'ShortcutManager'])
        manager[key] = {disable() {}};
    manager.disable();
    const returned = records.at(-1);
    assert.equal(returned.stage, 'shell.lifecycle.disable.return');
    assert.equal(returned.objects.settings, 'null');
});
