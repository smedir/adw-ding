// Run: gjs -m tests/layout-capture.gjs.js
import Gio from 'gi://Gio';
import {LayoutManager} from './load-layout-manager.gjs.js';

function loadMethod(fileName, methodName) {
    const [, contents] = Gio.File.new_for_path(fileName).load_contents(null);
    const source = new TextDecoder().decode(contents);
    const declaration = new RegExp(`^    (?:async )?${methodName}\\(`, 'm');
    const start = source.search(declaration);
    const end = source.indexOf('\n    }', start) + 6;
    return new Function(`return ({${source.slice(start, end)}});`)()
        [methodName];
}

function assert(condition, message) {

    if (!condition)
        throw new Error(message);

}

const exportIconPlacements = loadMethod(
    'app/desktopGrid.js', 'exportIconPlacements'
);
const exportPlacements = loadMethod(
    'app/widgetManager.js', 'exportPlacements'
);
const getInstanceFrame = loadMethod(
    'app/widgetManager.js', 'getInstanceFrame'
);
const getInstanceGlobalFrame = loadMethod(
    'app/widgetManager.js', 'getInstanceGlobalFrame'
);
const captureLayout = loadMethod('app/desktopManager.js', 'captureLayout');
const layoutManager = Object.create(LayoutManager.prototype);
layoutManager._namespace = 'file:///desktop';
const firstMonitor = {
    monitorIndex: 7, width: 1000, height: 800,
    members: [{connector: 'DP-1', vendor: '', product: '', serial: ''}],
};
const mirroredMonitor = {
    monitorIndex: 2, width: 600, height: 400,
    members: [
        {connector: 'DP-2', vendor: '', product: '', serial: ''},
        {connector: 'HDMI-1', vendor: '', product: '', serial: ''},
    ],
};
layoutManager._currentMonitorConfiguration = {
    key: 'observed-configuration', monitors: [firstMonitor, mirroredMonitor],
};
const makeDesktop = (monitorIndex, items) => ({
    monitorIndex,
    normalizedWidth: monitorIndex === 7 ? 1000 : 600,
    normalizedHeight: monitorIndex === 7 ? 760 : 360,
    _fileItems: new Map(items),
    exportIconPlacements,
});
const firstPosition = [0, 20];
const firstDesktop = makeDesktop(7, [
    [{uri: 'file:///desktop/a'}, firstPosition],
    [{uri: 'file:///desktop/b'}, [234.5, 678]],
    [{uri: 'stack-marker', isStackMarker: true}, [100, 100]],
]);
const secondDesktop = makeDesktop(2, [
    [{uri: 'file:///desktop/c'}, [500, 300]],
]);
const unknownDesktop = makeDesktop(99, [
    [{uri: 'unknown-monitor'}, [1, 2]],
]);
const makeSurface = (width, height) => ({grid: {
    coordinatesLocalToGlobal: (x, y) => [x - 1000, y + 40],
    _coordinatesGlobalToLocal: (x, y) => [x + 1000, y - 40],
    coordinatesBelongToThisGridWindow: (x, y) =>
        x >= -1000 && x < -1000 + width && y >= 0 && y < height,
    normalizedWidth: width,
    normalizedHeight: height,
    setNormalizedCoordinates: (x, y) => [x * width, y * height],
}});
const instances = [
    {instanceId: 'first', monitorIndex: 7, normX: 0.25, normY: 0.5,
        width: 200, height: 100},
    {instanceId: 'clamped', monitorIndex: 2, normX: 0.95, normY: -0.2,
        width: 150, height: 80},
    {instanceId: 'control', monitorIndex: 7, _isAddButton: true},
    {instanceId: 'toggle', monitorIndex: 7, _isGridToggleButton: true},
    {instanceId: 'pinned', monitorIndex: 7, pinned: true,
        normX: 0.2, normY: 0.3, width: 100, height: 80,
        pinnedGlobalX: -900, pinnedGlobalY: 10},
    {instanceId: 'fallback', monitorIndex: 7, pinned: true,
        normX: 0.2, normY: 0.3, width: 100, height: 80,
        pinnedGlobalX: 99999, pinnedGlobalY: 99999},
    {instanceId: 'missing', monitorIndex: 99},
];
const widgetManager = {
    _instances: new Map(instances.map(instance =>
        [instance.instanceId, instance])),
    _surfaces: new Map([
        [7, makeSurface(1000, 800)], [2, makeSurface(600, 400)],
    ]),
    getInstanceFrame,
    getInstanceGlobalFrame,
    exportPlacements,
};
const manager = {
    layoutManager, widgetManager,
    _desktops: [secondDesktop, unknownDesktop, firstDesktop],
};
const snapshot = captureLayout.call(manager);
const {icons, widgets} = snapshot.placements;
assert(Object.keys(icons).length === 3, 'Eligible icons missing or extras');
assert(Object.keys(widgets).length === 4,
    'Widgets missing or exclusions failed');

for (const [uri, monitor, x, y] of [
    ['file:///desktop/a', firstMonitor, 0, 20],
    ['file:///desktop/b', firstMonitor, 234.5, 678],
    ['file:///desktop/c', mirroredMonitor, 500, 300],
]) {
    const position = icons[uri];
    assert(position.x === x && position.y === y, `Wrong position: ${uri}`);
    assert(snapshot.monitors[position.monitor].width === monitor.width &&
        JSON.stringify(snapshot.monitors[position.monitor].members) ===
        JSON.stringify(monitor.members), `Wrong monitor: ${uri}`);
    assert(!('monitorIndex' in snapshot.monitors[position.monitor]),
        'Runtime index retained');
}

for (const [instanceId, x, y, width, height, memberCount] of [
    ['first', 250, 400, 200, 100, 1],
    ['clamped', 450, 0, 150, 80, 2],
    ['pinned', 100, -30, 100, 80, 1],
    ['fallback', 200, 240, 100, 80, 1],
]) {
    const position = widgets[instanceId];
    assert(position.x === x && position.y === y &&
        position.width === width && position.height === height,
    `Wrong widget frame: ${instanceId}`);
    assert(snapshot.monitors[position.monitor].members.length === memberCount,
        `Wrong widget monitor: ${instanceId}`);
}

assert(Object.keys(snapshot.monitors).length === 2,
    'Monitor descriptions were not deduplicated');
assert(snapshot.monitors[icons['file:///desktop/a'].monitor]
    .usableHeight === 760, 'Usable dimensions lost margins');
assert(snapshot.key === 'observed-configuration' &&
    snapshot.namespace === 'file:///desktop', 'Wrong snapshot configuration');
assert(instances[1].normY === -0.2, 'Capture changed widget position');
icons['file:///desktop/a'].x = 99;
snapshot.monitors[widgets.first.monitor].members[0].connector = 'changed';
assert(firstPosition[0] === 0, 'Capture aliases live icon position');
assert(firstMonitor.members[0].connector === 'DP-1',
    'Capture aliases live monitor members');
assert(layoutManager._pendingSave === undefined &&
    layoutManager._profiles === undefined, 'Capture touched persistence');
// Undo the deliberate copy-isolation mutation before retaining the snapshot.
snapshot.monitors[widgets.first.monitor].members[0].connector = 'DP-1';
// Acceptance is explicit, copied, immutable and separate from disk profiles.
layoutManager._rememberedLayouts = new Map();
layoutManager.rememberLayout(snapshot);
const remembered = layoutManager.rememberedLayout;
assert(remembered.placements.icons['file:///desktop/b'].authority ===
    'baseline', 'Initial positions must not invent manual authority');
assert(Object.isFrozen(remembered.placements.widgets.first),
    'Remembered placements are mutable');
snapshot.placements.icons['file:///desktop/b'].x = 999;
assert(remembered.placements.icons['file:///desktop/b'].x === 234.5,
    'Memory aliases capture');
layoutManager.rememberLayout(snapshot);
assert(layoutManager.rememberedLayout === remembered,
    'Repeated capture replaced remembered arrangement');
layoutManager._currentMonitorConfiguration = {
    ...layoutManager._currentMonitorConfiguration, key: 'other',
};
assert(layoutManager.rememberedLayout === null,
    'Another configuration selected the wrong memory');
let rejectedStaleCapture = false;
try {
    layoutManager.rememberLayout(snapshot);
} catch (error) {
    rejectedStaleCapture = true;
}
assert(rejectedStaleCapture, 'Stale capture was accepted');
layoutManager._currentMonitorConfiguration = {
    ...layoutManager._currentMonitorConfiguration,
    key: 'observed-configuration',
};
assert(layoutManager.rememberedLayout === remembered,
    'Returning configuration lost its arrangement');
assert(layoutManager._pendingSave === undefined &&
    layoutManager._profiles === undefined, 'Acceptance touched persistence');
// Restore planning resolves renumbered monitors, not saved enumeration.
layoutManager._currentMonitorConfiguration = {
    key: 'observed-configuration',
    monitors: [
        {...mirroredMonitor, monitorIndex: 42},
        {...firstMonitor, monitorIndex: 19},
    ],
};
const liveDesktops = [
    {...secondDesktop, monitorIndex: 42},
    {...firstDesktop, monitorIndex: 19},
];
const plan = layoutManager.createRestorePlan(liveDesktops);
assert(plan.icons['file:///desktop/b'].monitorIndex === 19 &&
    plan.icons['file:///desktop/b'].x === 234.5,
    'Restore plan lost exact icon coordinates or correspondence');
assert(plan.widgets.pinned.monitorIndex === 19 &&
    plan.widgets.pinned.y === -30, 'Pinned restore plan lost negative position');
assert(plan.unresolvedMonitors.length === 0, 'Valid monitors unresolved');
const changedAreaPlan = layoutManager.createRestorePlan([
    liveDesktops[0], {...liveDesktops[1], normalizedHeight: 700},
]);
assert(changedAreaPlan.unresolvedMonitors.length === 1 &&
    !changedAreaPlan.widgets.first,
    'Changed usable area was treated as exact restoration');
layoutManager._currentMonitorConfiguration.monitors.push(
    {...firstMonitor, monitorIndex: 20}
);
const ambiguousPlan = layoutManager.createRestorePlan(liveDesktops);
assert(ambiguousPlan.unresolvedMonitors.length === 1 &&
    !ambiguousPlan.icons['file:///desktop/a'],
    'Ambiguous correspondence silently selected a monitor');
assert(layoutManager.rememberedLayout === remembered,
    'Restore planning changed remembered positions');
manager._desktops = [];
widgetManager._instances.clear();
assert(JSON.stringify(captureLayout.call(manager).placements) ===
    '{"icons":{},"widgets":{}}', 'Empty capture failed');
layoutManager._currentMonitorConfiguration = null;
assert(captureLayout.call(manager) === null, 'Unconfigured capture failed');
print('All eligible icon/widget positions, clamping and exclusions passed');

// The public restore operation applies both kinds in one serialized turn.
const restoreLayout = loadMethod('app/desktopManager.js', 'restoreLayout');
const restorationEvents = [];
const restorePlan = {
    icons: {'file:///icon': {monitorIndex: 8, x: 10, y: 20}},
    widgets: {widget: {monitorIndex: 8, x: -12, y: 50,
        width: 100, height: 80}},
    unresolvedMonitors: [],
};
const restoreManager = {
    Prefs: {keepStacked: false},
    _compositeStackList: null,
    _displayList: [{uri: 'file:///icon', removeFromGrid() {
        restorationEvents.push('remove');
    }}],
    _desktops: [{monitorIndex: 8, restoreIconPlacement(item, x, y) {
        assert(x === 10 && y === 20, 'Icon restoration changed position');
        restorationEvents.push('icon');
    }}],
    layoutManager: {createRestorePlan: () => restorePlan},
    widgetManager: {restorePlacements(placements) {
        assert(placements === restorePlan.widgets, 'Wrong widget plan');
        restorationEvents.push('widget');
    }},
    async runSerializedDesktopMutation(callback) {
        restorationEvents.push('start');
        callback();
        restorationEvents.push('end');
    },
};
await restoreLayout.call(restoreManager);
assert(restorationEvents.join(',') === 'start,remove,icon,widget,end',
    'Combined restoration did not share one serialized turn');
restorationEvents.length = 0;
restorePlan.unresolvedMonitors.push('m0');
let refusedRestore = false;
try {
    await restoreLayout.call(restoreManager);
} catch (error) {
    refusedRestore = true;
}
assert(refusedRestore && restorationEvents.join(',') === 'start',
    'Unresolved restoration changed actors');
print('Combined icon/widget restoration and preflight refusal passed');
