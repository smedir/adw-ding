/* eslint-env node */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');

class Variant {
    constructor(typeOrValue, value) {
        this.type = arguments.length === 2 ? typeOrValue : null;
        this.value = arguments.length === 2 ? value : typeOrValue;
        this.unpackCount = 0;
    }

    equal(other) {
        const contents = value => JSON.stringify(value, (key, entry) =>
            key === 'unpackCount' ? undefined : entry);
        return contents(this.value) === contents(other.value);
    }

    get_child_value(index) {
        return {get_variant: () => this.value[index]};
    }

    n_children() {
        return typeof this.value === 'object'
            ? Object.keys(this.value).length : 0;
    }

    recursiveUnpack() {
        this.unpackCount++;
        if (Array.isArray(this.value)) {
            return this.value.map(entry => entry instanceof Variant
                ? entry.recursiveUnpack() : entry);
        }
        return this.type?.startsWith('a{') ? this.value : [this.value];
    }
}

function fixture() {
    const source = fs.readFileSync(path.join(__dirname, '..', 'app/windowManager.js'), 'utf8');
    const Manager = vm.runInNewContext(`${source.slice(source.indexOf('class WindowManager'))}\nWindowManager`, {
        GLib: {Variant},
    });
    const manager = Object.create(Manager.prototype);
    // Existing queue tests use symbolic geometry A/B. Structured transport
    // tests below exercise the production decoder instead.
    manager._decodeDesktopUpdate = update => update.value?.[0] instanceof Variant
        ? Manager.prototype._decodeDesktopUpdate.call(manager, update)
        : {geometry: update, monitorMembers: {}};
    manager._pendingGridWindowsUpdate = null;
    manager._gridWindowsUpdatePromise = null;
    manager._lastAppliedGeometry = null;
    manager._desktopManager = {
        runSerializedDesktopMutation: callback => Promise.resolve().then(callback),
        layoutManager: {updateMonitorConfiguration() {}},
    };
    const applied = [];
    manager._applyGridWindowsUpdate = data => Promise.resolve(applied.push(...data));
    return {manager, applied};
}

test('equal received variants skip unpacking and applying', async () => {
    const {manager, applied} = fixture();
    await manager.updateGridWindows(new Variant('A'));
    const duplicate = new Variant('A');
    await manager.updateGridWindows(duplicate);
    assert.equal(duplicate.unpackCount, 0);
    assert.deepEqual(applied, ['A']);
});

test('a return to the prior geometry while another update runs is applied', async () => {
    const {manager, applied} = fixture();
    await manager.updateGridWindows(new Variant('A'));
    let finish;
    let started;
    const running = new Promise(resolve => {
        started = resolve;
    });
    manager._applyGridWindowsUpdate = async data => {
        applied.push(...data);
        if (data[0] === 'B') {
            started();
            await new Promise(resolve => {
                finish = resolve;
            });
        }
    };
    const b = manager.updateGridWindows(new Variant('B'));
    await running;
    const a = manager.updateGridWindows(new Variant('A'));
    finish();
    await Promise.all([a, b]);
    assert.deepEqual(applied, ['A', 'B', 'A']);
});

test('failed updates clear cached geometry and can be retried', async () => {
    const {manager, applied} = fixture();
    await manager.updateGridWindows(new Variant('A'));
    manager._applyGridWindowsUpdate = () => Promise.reject(new Error('apply failed'));
    await assert.rejects(manager.updateGridWindows(new Variant('B')), /apply failed/);
    assert.equal(manager._lastAppliedGeometry, null);
    manager._applyGridWindowsUpdate = data => Promise.resolve(applied.push(...data));
    await manager.updateGridWindows(new Variant('A'));
    assert.deepEqual(applied, ['A', 'A']);
});

test('different variants are applied and replace the cached geometry', async () => {
    const {manager, applied} = fixture();
    await manager.updateGridWindows(new Variant('A'));
    const b = new Variant('B');
    await manager.updateGridWindows(b);
    assert.equal(manager._lastAppliedGeometry, b);
    assert.equal(b.unpackCount, 1);
    await manager.updateGridWindows(new Variant('A'));
    assert.deepEqual(applied, ['A', 'B', 'A']);
});

function realApplyFixture() {
    const {manager} = fixture();
    const source = fs.readFileSync(path.join(__dirname, '..', 'app/desktopManager.js'), 'utf8');
    const start = source.indexOf('class DesktopManager');
    const Desktop = vm.runInNewContext(`${source.slice(start)}\nDesktopManager`);
    Object.setPrototypeOf(manager._desktopManager, Desktop.prototype);
    manager._desktopManager.windowManager = manager;
    delete manager._applyGridWindowsUpdate;
    const area = {
        x: 0, y: 0, width: 1920, height: 1080, zoom: 1,
        scaleFactor: 1, mutterLayoutMode: 1, monitorIndex: 0, primaryMonitor: 0,
        marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
    };
    manager._desktopList = [area];
    manager._primaryIndex = 0;
    manager._primaryMonitorIndex = 0;
    manager._priorLayoutMode = 1;
    manager._geometryNeedsRecovery = false;
    return {manager, area};
}

test('restore desktop contents after losing the last monitor', async () => {
    const {manager, area} = realApplyFixture();
    const desktop = manager._desktopManager;
    manager._desktopList = [];
    manager._desktops = [];
    desktop.Prefs = {globalAnimations: false};
    const events = [];
    const create = manager.createGridWindows.bind(manager);
    manager.createGridWindows = async () => {
        if (!manager._desktopList.length)
            return create();

        manager._desktops = [{destroy: () => events.push('destroy')}];
        events.push('create');
        desktop.windowsPromiseResolve?.();
    };
    desktop.windowsPromiseResolve = () => events.push('ready');
    desktop.clearAllLayersFromGrids = () => events.push('clear');
    desktop.applyDesktopLayoutChange = ({operationFlags}) => {
        assert.ok(operationFlags.redisplay);
        assert.ok(operationFlags.monitorschanged);
        assert.ok(operationFlags.gridschanged);
        events.push('layout');
    };
    manager.queue_draw = () => events.push('draw');

    await manager.updateGridWindows(snapshot([]));
    assert.deepEqual(events, ['clear']);
    events.length = 0;
    await manager.updateGridWindows(snapshot([area]));
    assert.deepEqual(events, ['clear', 'create', 'ready']);

    desktop.windowsPromiseResolve = null;
    events.length = 0;
    await manager.updateGridWindows(snapshot([]));
    assert.ok(events.includes('destroy'));
    assert.equal(manager._desktops.length, 0);
    events.length = 0;
    await manager.updateGridWindows(snapshot([area]));
    assert.deepEqual(events, ['clear', 'create', 'layout', 'draw']);
});

test('identical geometry rebuilds after a partial apply failure and retries failed recovery', async () => {
    const {manager, area} = realApplyFixture();
    const geometry = new Variant({...area, width: 1280});
    manager._handleRedisplay = () => {
        throw new Error('partial apply');
    };
    await assert.rejects(manager.updateGridWindows(geometry), /partial apply/);
    assert.equal(manager._desktopList[0].width, 1280);

    const calls = [];
    manager._desktopManager.clearAllLayersFromGrids = () => calls.push('clear');
    manager.createGridWindows = () => calls.push('rebuild');
    manager.queue_draw = () => calls.push('draw');
    manager._desktopManager.applyDesktopLayoutChange = () => {
        throw new Error('recovery failed');
    };
    await assert.rejects(manager.updateGridWindows(geometry), /recovery failed/);
    assert.equal(manager._geometryNeedsRecovery, true);
    assert.equal(manager._lastAppliedGeometry, null);

    calls.length = 0;
    manager._desktopManager.applyDesktopLayoutChange = layoutRequest => {
        assert.equal(layoutRequest.operationFlags.redisplay, true);
        assert.equal(layoutRequest.operationFlags.monitorschanged, true);
        assert.equal(layoutRequest.operationFlags.gridschanged, true);
        calls.push('layout');
    };
    await manager.updateGridWindows(geometry);
    assert.deepEqual(calls, ['clear', 'rebuild', 'layout', 'draw']);
    assert.equal(manager._geometryNeedsRecovery, false);
    assert.equal(manager._lastReceivedDesktopUpdate, geometry);
});

function snapshot(geometry, members = {}) {
    return new Variant([
        new Variant(geometry), new Variant('a{iaa{sv}}', members),
    ]);
}

test('identity-only updates refresh membership without relayout', async () => {
    const {manager, applied} = fixture();
    const geometry = [{monitorIndex: 0, width: 1920, height: 1080}];
    await manager.updateGridWindows(snapshot(geometry));
    const members = {0: [{connector: 'DP-1', vendor: 'vendor', product: 'product', serial: 'serial'}]};
    const update = snapshot(geometry, members);
    await manager.updateGridWindows(update);
    assert.equal(applied.length, 1);
    assert.equal(manager.monitorMembers, members);
    assert.equal(update.value[0].unpackCount, 1);
    assert.equal('monitorMembers' in applied[0], false);
    const duplicate = snapshot(geometry, members);
    await manager.updateGridWindows(duplicate);
    assert.equal(duplicate.value[0].unpackCount, 0);
});

test('geometry changes apply independently of monitor membership', async () => {
    const {manager, applied} = fixture();
    await manager.updateGridWindows(snapshot([{width: 1920, monitorIndex: 0}]));
    await manager.updateGridWindows(snapshot([{width: 1280, monitorIndex: 0}]));
    assert.equal(applied.length, 2);
    assert.deepEqual(manager.monitorMembers, {});
});

test('membership-only changes cannot suppress recovery after a geometry failure', async () => {
    const {manager} = fixture();
    const geometry = [{monitorIndex: 0, width: 1920}];
    await manager.updateGridWindows(snapshot(geometry));
    manager._applyGridWindowsUpdate = () => {
        throw new Error('partial apply');
    };
    await assert.rejects(manager.updateGridWindows(snapshot([{monitorIndex: 0, width: 1280}])));
    let recovered = false;
    manager._applyGridWindowsUpdate = () => {
        recovered = manager._geometryNeedsRecovery;
    };
    await manager.updateGridWindows(snapshot(geometry, {0: [{connector: 'DP-1'}]}));
    assert.equal(recovered, true);
});

test('successful pending recovery resolves the shared drain after an earlier failure', async () => {
    const {manager} = fixture();
    let pending;
    manager._applyGridWindowsUpdate = data => {
        if (data[0] === 'A') {
            pending = manager.updateGridWindows(new Variant('B'));
            throw new Error('first update failed');
        }
        assert.equal(manager._geometryNeedsRecovery, true);
    };
    await manager.updateGridWindows(new Variant('A'));
    await pending;
    assert.equal(manager._lastAppliedGeometry.value, 'B');
    assert.equal(manager._geometryNeedsRecovery, false);
});

function allocationFixture() {
    const {manager} = fixture();
    manager._activeGridWindowsUpdate = null;
    manager._priorLayoutMode = 1;
    manager._desktops = [{monitorIndex: 0}, {monitorIndex: 1}];
    manager._desktopList = manager._desktops.map((grid, index) => ({
        x: index * 800, y: 0, width: 800, height: 600,
        zoom: 1, mutterLayoutMode: 1, monitorIndex: index, primaryMonitor: 0,
    }));
    const applied = [];
    manager._applyGridWindowsUpdate = descriptions => {
        manager._desktopList = descriptions;
        applied.push(descriptions);
        return Promise.resolve();
    };
    return {manager, applied};
}

test('GTK monitor inventory survives later allocation reports', async () => {
    const {manager, applied} = allocationFixture();
    const configuration = [];

    manager._desktopManager.layoutManager.updateMonitorConfiguration =
        (geometry, members) => {
            configuration.push({geometry, members});
            return false;
        };

    const members = {
        0: [{connector: 'DP-1', vendor: 'Vendor', product: 'Model'}],
    };

    await manager.updateGridWindows(snapshot([], members), {
        requestWindowResize: false,
    });

    await manager.updateGridAllocation(manager._desktops[0], {
        width: 400, height: 300,
    });

    assert.equal(applied[0][0].width, 800);
    assert.equal(applied[1][0].width, 400);
    assert.equal(applied[1].length, 2);
    assert.deepEqual(configuration.at(-1).members, members);
});

test('GTK monitor count changes rebuild at the same window size', async () => {
    const {manager} = allocationFixture();
    const update = snapshot([], {0: [{connector: 'DP-1'}]});
    const options = {requestWindowResize: false};
    await manager.updateGridWindows(update, options);
    let rebuilds = 0;
    delete manager._applyGridWindowsUpdate;

    manager._desktopManager.redisplayDesktopAfterMonitorChange =
        request => {
            assert.equal(request.operationFlags.requestWindowResize, false);
            assert.ok(request.geometryTransition.changes.windowsRebuilt);
            assert.equal(manager._desktopList[0].width, 800);
            rebuilds++;
            return Promise.resolve();
        };

    const replacement = snapshot([], {0: [{connector: 'HDMI-1'}]});
    await manager.updateGridWindows(replacement, options);
    assert.equal(rebuilds, 0);

    const added = snapshot([], {
        0: [{connector: 'HDMI-1'}], 1: [{connector: 'DP-1'}],
    });

    await manager.updateGridWindows(added, options);
    await manager.updateGridWindows(replacement, options);
    assert.equal(rebuilds, 2);
});

test('allocation bursts keep the latest size for each window', async () => {
    const {manager, applied} = allocationFixture();
    const [first, second] = manager._desktops;
    const update = manager.updateGridAllocation(first, {width: 500, height: 400});
    manager.updateGridAllocation(second, {width: 700, height: 500});
    manager.updateGridAllocation(first, {width: 300, height: 200});
    await update;
    assert.equal(applied.length, 2);
    assert.equal(applied[1][0].width, 300);
    assert.equal(applied[1][1].width, 700);
    assert.equal(applied[1][1].x, 800);
    await manager.updateGridAllocation(first, {width: 300, height: 200});
    assert.equal(applied.length, 2);
});

test('allocations received during relayout run afterwards', async () => {
    const {manager, applied} = allocationFixture();
    const grid = manager._desktops[0];
    let finish;
    const apply = manager._applyGridWindowsUpdate;
    manager._applyGridWindowsUpdate = async descriptions => {
        await apply(descriptions);
        if (applied.length === 1) {
            await new Promise(resolve => {
                finish = resolve;
            });
        }
    };
    const pending = manager.updateGridAllocation(grid, {width: 500, height: 400});
    while (!finish) {
        // eslint-disable-next-line no-await-in-loop
        await Promise.resolve();
    }
    manager.updateGridAllocation(grid, {width: 250, height: 200});
    manager.updateGridAllocation(grid, {width: 350, height: 300});
    finish();
    await pending;
    assert.deepEqual(applied.map(list => list[0].width), [500, 350]);
});

test('invalid and replaced-window allocations cannot change geometry', async () => {
    const {manager, applied} = allocationFixture();
    const grid = manager._desktops[0];
    await manager.updateGridAllocation(grid, {width: 0, height: 200});
    const pending = manager.updateGridAllocation(grid, {width: 300, height: 200});
    manager._desktops[0] = {};
    await pending;
    await manager.updateGridAllocation(grid, {width: 400, height: 300});
    assert.equal(applied.length, 0);
});

test('allocated logical sizes are not divided by the old zoom', async () => {
    const {manager, applied} = allocationFixture();
    manager._desktopList[0].zoom = 2;
    await manager.updateGridAllocation(manager._desktops[0], {
        width: 450, height: 350,
    });
    assert.equal(applied[0][0].width, 450);
    assert.equal(applied[0][0].zoom, 1);
    assert.equal(applied[0][0].mutterLayoutMode, 1);
});

test('allocation reports use the shared queue without requesting a resize', async () => {
    const {manager} = allocationFixture();
    const flags = [];
    const apply = manager._applyGridWindowsUpdate;
    manager._applyGridWindowsUpdate = (descriptions, profile, requestResize) => {
        flags.push(requestResize);
        return apply(descriptions);
    };
    await manager.updateGridAllocation(manager._desktops[0], {
        width: 300, height: 200,
    });
    assert.deepEqual(flags, [false]);
    assert.equal(manager._gridWindowsUpdatePromise, null);
    assert.equal('_allocationUpdatePromise' in manager, false);
});

test('allocation merging preserves a pending external resize request', async () => {
    const {manager, applied} = allocationFixture();
    const flags = [];
    let finish;
    const apply = manager._applyGridWindowsUpdate;
    manager._applyGridWindowsUpdate = async (descriptions, profile, resize) => {
        flags.push(resize);
        await apply(descriptions);
        if (applied.length === 1) {
            await new Promise(resolve => {
                finish = resolve;
            });
        }
    };
    const running = manager.updateGridAllocation(manager._desktops[0], {
        width: 500, height: 400,
    });
    while (!finish) {
        // eslint-disable-next-line no-await-in-loop
        await Promise.resolve();
    }
    const external = manager.updateGridWindows(snapshot([
        manager._desktopList[0],
        {...manager._desktopList[1], width: 900, height: 700},
    ]));
    const internal = manager.updateGridAllocation(manager._desktops[0], {
        width: 350, height: 250,
    });
    finish();
    await Promise.all([running, external, internal]);
    assert.deepEqual(flags, [false, true]);
    assert.equal(applied[1][0].width, 350);
    assert.equal(applied[1][1].width, 900);
});

test('allocation follows monitor identity in a reordered external update', async () => {
    const {manager, applied} = allocationFixture();
    const first = manager._desktops[0];
    const [firstDescription, secondDescription] = manager._desktopList;
    const members = {1: [{connector: 'DP-1'}]};
    const external = manager.updateGridWindows(snapshot([
        secondDescription, firstDescription,
    ], members));
    const allocation = manager.updateGridAllocation(first, {
        width: 350, height: 250,
    });
    await Promise.all([external, allocation]);
    const latest = applied.at(-1);
    assert.equal(latest[0].monitorIndex, 1);
    assert.equal(latest[0].width, 800);
    assert.equal(latest[1].monitorIndex, 0);
    assert.equal(latest[1].width, 350);
    assert.deepEqual(manager._monitorMembers, members);
});

test('allocation from a monitor removed by queued geometry is ignored', async () => {
    const {manager, applied} = allocationFixture();
    const removedGrid = manager._desktops[0];
    const external = manager.updateGridWindows(snapshot([
        manager._desktopList[1],
    ]));
    await manager.updateGridAllocation(removedGrid, {width: 350, height: 250});
    await external;
    assert.equal(applied.length, 1);
    assert.equal(applied[0].length, 1);
    assert.equal(applied[0][0].monitorIndex, 1);
    assert.equal(applied[0][0].width, 800);
});

test('reordering live grids does not invalidate queued allocation reports', async () => {
    const {manager, applied} = allocationFixture();
    const pending = manager.updateGridAllocation(manager._desktops[0], {
        width: 350, height: 250,
    });
    manager._desktops.reverse();
    await pending;
    assert.equal(applied.length, 1);
    assert.equal(applied[0][0].monitorIndex, 0);
    assert.equal(applied[0][0].width, 350);
});

test('reassigning a live grid invalidates its queued allocation report', async () => {
    const {manager, applied} = allocationFixture();
    const grid = manager._desktops[0];
    const pending = manager.updateGridAllocation(grid, {width: 350, height: 250});
    grid.monitorIndex = 2;
    await pending;
    assert.equal(applied.length, 0);
});

test('layer-shell reconciles added, renumbered and removed outputs', async () => {
    const {manager} = allocationFixture();
    manager._asDesktop = true;
    const origins = [
        {x: 0, y: 0, width: 1472, height: 946},
        {x: 0, y: 0, width: 2560, height: 1440},
    ];
    manager._desktopManager.monitorManager = {
        getMonitor: index => ({get_geometry: () => origins[index]}),
    };
    manager._component = {MonitorManager: {
        prepareDesktopList: () => [{width: 1280, height: 720, zoom: 1}],
    }};
    manager._desktopList.pop();
    const inventory = (...connectors) => manager.updateGridWindows(
        snapshot([], Object.fromEntries(connectors.map((connector, index) =>
            [index, [{connector}]]))), {requestWindowResize: false}
    );

    await inventory('eDP-1');
    await inventory('eDP-1', 'DP-2');
    assert.deepEqual(Array.from(manager._desktopList, d => [d.width, d.height]),
        [[1472, 946], [2560, 1440]]);
    await manager.updateGridAllocation(manager._desktops[1], {
        width: 2560, height: 1414,
    });
    const dropTargets = (x, y) => Array.from(manager._desktopList)
        .filter(grid => x >= grid.x && x < grid.x + grid.width &&
            y >= grid.y && y < grid.y + grid.height)
        .map(grid => grid.monitorIndex);
    assert.deepEqual(dropTargets(1572, 100), [1]);
    await manager.updateGridAllocation(manager._desktops[0], {
        width: 1472, height: 920,
    });
    assert.deepEqual(dropTargets(1572, 100), [1]);

    assert.deepEqual(dropTargets(1471, 100), [0]);
    assert.deepEqual(dropTargets(1472, 100), [1]);
    assert.deepEqual(dropTargets(1472, 1300), [1]);
    await inventory('eDP-1', 'DP-2');
    assert.deepEqual(dropTargets(1572, 100), [1]);
    assert.deepEqual(Array.from(manager._desktopList, d => d.height), [920, 1414]);
    origins[1] = {x: -2560, y: -200};
    await inventory('eDP-1', 'DP-2');
    assert.deepEqual(dropTargets(-2460, -100), [1]);
    origins[1] = {x: 0, y: -1440};
    await manager.updateGridAllocation(manager._desktops[1], {
        width: 2560, height: 1400,
    });
    assert.deepEqual(dropTargets(100, -1440), [1]);
    assert.deepEqual(dropTargets(100, -41), [1]);
    assert.deepEqual(dropTargets(100, -40), []);
    assert.deepEqual(dropTargets(100, 0), [0]);

    await inventory('DP-2');
    assert.deepEqual(dropTargets(100, 100), [0]);
    assert.equal(manager._desktopList.length, 1);
    assert.equal(manager._desktopList[0].monitorIndex, 0);
    assert.equal(manager._desktopList[0].width, 2560);
    await inventory();
    assert.equal(manager._desktopList.length, 0);

    origins[0] = {x: 0, y: 0, width: 0, height: 0};
    await inventory('DP-2');
    assert.equal(manager._desktopList[0].width, 1280);
    assert.equal(manager._desktopList[0].height, 720);
});
