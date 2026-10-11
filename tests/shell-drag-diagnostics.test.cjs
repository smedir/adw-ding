/* eslint-env node */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');
const {createShellDragTracing} = require('./transfer-trace-fixture.cjs');

/**
 * Load the real Shell service with actors and timeout callbacks under test control.
 *
 * @param {object} configuration
 */
function fixture(configuration = {operations: ['shell-drag-drop'], verbose: false, payloadPreviews: true}) {
    const tracing = createShellDragTracing(configuration);
    const source = fs.readFileSync(path.join(__dirname, '../dingManager.js'), 'utf8');
    const start = source.indexOf('var DingExtensionService = class');
    const end = source.indexOf('/** This class sets global keyboard');
    const timers = new Map();
    let picked;
    let pickedCoordinates;
    const stage = {
        get_actor_at_pos: (_mode, x, y) => {
            pickedCoordinates = [x, y];
            return picked;
        },
        get_grab_actor: () => null,
    };
    const Service = vm.runInNewContext(`${source.slice(start, end)}\nDingExtensionService`, {
        ShellDragTrace: tracing.ShellDragTrace,
        Clutter: {PickMode: {REACTIVE: 1}, CursorType: {DEFAULT: 0}},
        global: {stage, get_stage: () => stage, get_pointer: () => [200, 300, 0]},
        Main: {modalCount: 0},
        GLib: {
            PRIORITY_DEFAULT: 0, timeout_add: (_priority, _ms, callback) => {
                const id = timers.size + 1;
                timers.set(id, callback);
                return id;
            }, source_remove: id => timers.delete(id),
        },
    });
    const service = new Service(() => {}, () => {});
    return {
        ...tracing, service, timers, pick(pickedActor) {
            picked = pickedActor;
        }, coordinates: () => pickedCoordinates,
    };
}

/**
 * Minimal Shell actor/delegate with hover state.
 */
function actor() {
    return {get_name: () => 'dock-item', get_parent: () => null, sync_hover() {}, set_hover() {}};
}

test('Shell target tracing records parent/delegate match and suppresses unchanged hover polls', () => {
    const f = fixture();
    const parent = actor();
    parent._delegate = {...actor(), app: {appInfo: {get_filename: () => '/apps/editor.desktop'}}};
    const child = {...actor(), get_parent: () => parent};
    f.pick(child);
    assert.equal(f.service.getDropTargetAppInfoDesktopFile([10, 20]), '/apps/editor.desktop');
    assert.equal(f.service.getDropTargetAppInfoDesktopFile([11, 20]), '/apps/editor.desktop');
    const targets = f.records.filter(record => record.stage === 'shell.drag.target');
    assert.equal(targets.length, 1);
    assert.equal(targets[0].matchReason, 'appInfo');
    assert.equal(targets[0].depth, 1);
    assert.notEqual(targets[0].pickedActor.objectId, targets[0].matchedActor.objectId);
    assert.notEqual(targets[0].matchedActor.objectId, targets[0].matchedDelegate.objectId);
    assert.equal(f.records.some(record => record.stage === 'shell.drag.actor.scan'), false);
    assert.equal(f.records.filter(record => record.stage === 'shell.drag.dbus.result.getDropTargetAppInfoDesktopFile').length, 1);
    const timeout = [...f.timers.values()][0];
    timeout();
    assert.equal(f.records.find(record => record.stage === 'shell.drag.hover.clear').reason, 'expiry');
    f.service.disable();
    assert.equal(f.records.find(record => record.stage === 'shell.drag.cursor').reason, 'no-owned-current-grab');
});

test('location/null results, effective fallback coordinates and verbose scans preserve service behavior', () => {
    const f = fixture({operations: ['shell-drag-drop'], verbose: true, payloadPreviews: true});
    const location = {...actor(), location: {get_uri: () => 'file:///folder'}};
    f.pick(location);
    assert.equal(f.service.getDropTargetAppInfoDesktopFile([0, 50]), 'file:///folder');
    assert.deepEqual(f.coordinates(), [200, 300]);
    assert.equal(f.records.find(record => record.stage === 'shell.drag.target').matchReason, 'location');
    f.pick(null);
    assert.equal(f.service.getDropTargetAppInfoDesktopFile([10, 20]), 'null');
    assert.equal(f.records.filter(record => record.stage === 'shell.drag.target').at(-1).target, 'null');
    assert.equal(f.records.some(record => record.stage === 'shell.drag.actor.scan'), true);
    f.service.disable();
    assert.equal(f.records.some(record => record.stage === 'shell.drag.hover.clear' && record.reason === 'disable'), true);
});

test('operation selection and payload control isolate Shell tracing and refresh deduplication', () => {
    const f = fixture({operations: ['drag-drop'], verbose: true, payloadPreviews: true});
    f.pick({...actor(), location: {get_uri: () => 'file:///private'}});
    assert.equal(f.service.getDropTargetAppInfoDesktopFile([10, 20]), 'file:///private');
    assert.equal(f.records.length, 0);
    f.configure({operations: ['shell-drag-drop'], verbose: false, payloadPreviews: false});
    f.service.getDropTargetAppInfoDesktopFile([10, 20]);
    const target = f.records.find(record => record.stage === 'shell.drag.target');
    assert.equal(target.target.redacted, true);
    assert.equal(target.matchedActor.name, undefined);
    assert.equal(JSON.stringify(f.records).includes('file:///private'), false);
    const priorCount = f.records.length;
    f.configure({operations: ['shell-drag-drop'], verbose: false, payloadPreviews: true});
    f.service.getDropTargetAppInfoDesktopFile([10, 20]);
    assert.ok(f.records.length > priorCount);
});

test('client D-Bus results and errors preserve normalized return values', async () => {
    const tracing = createShellDragTracing({operations: ['shell-drag-drop'], verbose: true, payloadPreviews: true});
    const source = fs.readFileSync(path.join(__dirname, '../app/utils/dbusUtils.js'), 'utf8');
    const Control = vm.runInNewContext(`${source.slice(source.indexOf('class ExtensionControl {'))}\nExtensionControl`, {
        ShellDragTrace: tracing.ShellDragTrace, console: {error() {}},
    });
    const proxy = {
        getShellGlobalCoordinatesRemote: callback => callback([[100, 200, 0]], null),
        getDropTargetAppInfoDesktopFileRemote: (_coords, callback) => callback(['file:///folder'], null),
        setDragCursorRemote: (_cursor, callback) => callback([], null),
    };
    const control = new Control({proxy});
    assert.deepEqual(Array.from(await control.getDropTargetCoordinates()), [100, 200]);
    assert.equal(await control.getDropTargetAppInfoDesktopFile([10, 20]), 'file:///folder');
    control.setDragCursor('dndCopyCursor');
    proxy.getDropTargetAppInfoDesktopFileRemote = (_coords, callback) => callback(null, new Error('unavailable'));
    assert.equal(await control.getDropTargetAppInfoDesktopFile([10, 20]), null);
    assert.equal(tracing.records.some(record => record.result === 'error' && record.method === 'getDropTargetAppInfoDesktopFile'), true);
    proxy.setDragCursorRemote = () => {
        throw new Error('dispatch failed');
    };
    assert.throws(() => control.setDragCursor(), /dispatch failed/);
});


test('Shell actor search is bounded and server errors are traced and rethrown', () => {
    const f = fixture({operations: ['shell-drag-drop'], verbose: true, payloadPreviews: true});
    const cycle = actor();
    cycle.get_parent = () => cycle;
    f.pick(cycle);
    assert.equal(f.service.getDropTargetAppInfoDesktopFile([10, 20]), 'null');
    assert.equal(f.records.filter(record => record.stage === 'shell.drag.actor.scan').length, 10);
    cycle.get_parent = () => {
        throw new Error('actor gone');
    };
    assert.throws(() => f.service.getDropTargetAppInfoDesktopFile([10, 20]), /actor gone/);
    assert.equal(f.records.some(record => record.result === 'error' && record.side === 'server'), true);
});
