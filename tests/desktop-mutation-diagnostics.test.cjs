/* eslint-env node */
const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function fixture() {
    const source = fs.readFileSync(path.join(__dirname, '../app/desktopManager.js'), 'utf8');
    const method = source.slice(source.indexOf('    runSerializedDesktopMutation('), source.indexOf('    _runSerializedDrawDesktop('));
    const draw = source.slice(source.indexOf('    async _drawDesktop('), source.indexOf('    _refreshMenus()'));
    const records = [];
    const spans = [];
    let now = 0;
    const Manager = vm.runInNewContext(`(class {${method}${draw}})`, {
        traceDisplayPlan() {},
        GLib: {get_monotonic_time: () => now},
        traceAsync: (_stage, callback) => Promise.resolve().then(callback),
        trace: (stage, details) => records.push({stage, ...details}),
        beginTrace: (stage, details) => {
            const span = {stage, details, finished: false};
            spans.push(span);
            return (result = 'complete', extra = {}) => Object.assign(span, {finished: true, result, ...extra});
        },
    });
    const manager = new Manager();
    Object.assign(manager, {
        _desktopUpdateQueue: Promise.resolve(), _desktopMutationSequence: 0,
        _desktopMutationOwner: null, _desktopMutationPending: new Map(),
    });
    return {
        manager, records, spans, advance: milliseconds => {
            now += milliseconds * 1000;
        },
    };
}

test('mutation lock records waiting owner, serialized acquisition and unlocked release', async () => {
    const {manager, records, spans, advance} = fixture();
    let release;
    const order = [];
    const first = manager.runSerializedDesktopMutation(() => {
        order.push('first');
        return new Promise(resolve => {
            release = resolve;
        });
    }, 'startup-draw');
    await Promise.resolve();
    const second = manager.runSerializedDesktopMutation(() => {
        order.push('second');
        return 42;
    }, 'geometry-change');
    assert.deepEqual(order, ['first']);
    const waiting = spans.find(span => span.stage.endsWith('.wait') && span.details.mutationId === 2);
    assert.equal(waiting.details.ownerId, 1);
    assert.equal(waiting.details.ownerTrigger, 'startup-draw');
    assert.equal(waiting.details.waitingCount, 1);
    assert.equal(waiting.finished, false);
    advance(1200);
    release('ready');
    assert.equal(await first, 'ready');
    assert.equal(await second, 42);
    assert.deepEqual(order, ['first', 'second']);
    const releases = records.filter(record => record.stage.endsWith('.released'));
    assert.equal(releases[0].locked, false);
    assert.equal(releases[0].waitingCount, 1);
    assert.equal(releases[0].held_ms, 1200);
    const acquisition = records.find(record => record.stage.endsWith('.acquired') && record.mutationId === 2);
    assert.equal(acquisition.locked, true);
    assert.equal(acquisition.ownerId, 2);
    assert.equal(acquisition.wait_ms, 1200);
    assert.equal(manager._desktopMutationPending.size, 0);
    assert.equal(manager._desktopMutationOwner, null);
    assert.ok(spans.every(span => span.finished));
});

for (const asynchronous of [false, true]) {
    test(`mutation ${asynchronous ? 'async rejection' : 'synchronous throw'} releases lock and preserves queue`, async () => {
        const {manager, records, spans} = fixture();
        const error = new Error('mutation failed');
        const failed = manager.runSerializedDesktopMutation(() => {
            if (asynchronous)
                return Promise.reject(error);
            throw error;
        }, 'preference-icon-size');
        const next = manager.runSerializedDesktopMutation(() => 'continued', 'folder-refresh');
        await assert.rejects(failed, actual => actual === error);
        assert.equal(await next, 'continued');
        const released = records.find(record => record.stage.endsWith('.released'));
        assert.equal(released.result, 'error');
        assert.equal(released.locked, false);
        assert.match(released.error, /mutation failed/);
        assert.equal(manager._desktopMutationPending.size, 0);
        assert.ok(spans.every(span => span.finished));
    });
}


for (const [waiting, fileList, reasons] of [
    [true, [], ['waiting-for-startup']],
    [false, null, ['no-file-list']],
    [true, null, ['waiting-for-startup', 'no-file-list']],
]) {
    test(`guarded draw releases with skipped outcome: ${reasons.join(', ')}`, async () => {
        const {manager, records, spans} = fixture();
        manager.windowsPromiseResolve = waiting ? () => {} : null;
        const result = await manager.runSerializedDesktopMutation(
            manager._drawDesktop.bind(manager, fileList), 'folder-refresh'
        );
        assert.equal(result, undefined);
        const released = records.find(record => record.stage.endsWith('.released'));
        assert.equal(released.result, 'skipped');
        assert.equal(released.drawOutcome, 'skipped');
        assert.deepEqual(Array.from(released.skipReasons), reasons);
        assert.equal(released.locked, false);
        assert.equal(spans.find(span => span.stage.endsWith('.hold')).result, 'skipped');
        assert.equal(manager._desktopMutationPending.size, 0);
    });
}

test('actual draw completion remains distinct from an early skip', async () => {
    const {manager, records} = fixture();
    let placed = false;
    Object.assign(manager, {
        getCurrentSelectionAsUri: () => null,
        Prefs: {}, layoutManager: {prepareDropPositions() {}},
        _clearAllFilesFromGrids: () => {},
        _placeAllFilesOnGrids: () => {
            placed = true;
        },
        _refreshMenus: () => {},
    });
    assert.equal(await manager.runSerializedDesktopMutation(
        manager._drawDesktop.bind(manager, [], {operationFlags: {}}), 'startup-draw'
    ), undefined);
    assert.equal(placed, true);
    const released = records.find(record => record.stage.endsWith('.released'));
    assert.equal(released.result, 'complete');
    assert.equal(released.drawOutcome, 'complete');
    assert.equal(released.skipReasons, undefined);
});
