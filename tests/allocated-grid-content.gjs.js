// Run under a disposable Wayland compositor (see allocated-grid-content.test.cjs).
import {Gtk, Gdk, Gio, GLib} from '../dependencies/gi.js';
import {
    AllocatedGridContent, ExplicitGridContent, DisplayGrid,
    GtkWindowMonitorManager, TestWindowHost, WindowManager
} from '../dependencies/localFiles.js';

Gtk.init();
function assert(condition, message) {
    if (!condition)
        throw new Error(message);
}

function pause() {
    return new Promise(resolve => {
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 10, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        });
    });
}

async function waitFor(predicate, message) {
    const deadline = GLib.get_monotonic_time() + 3000000;
    while (!predicate()) {
        assert(GLib.get_monotonic_time() < deadline, message);
        // eslint-disable-next-line no-await-in-loop
        await pause();
    }
}

const reports = [];
const content = new AllocatedGridContent({
    onGeometryChanged: allocation => {
        reports.push(allocation);
        content.applyGeometry({
            windowWidth: allocation.width, windowHeight: allocation.height,
            gridWidth: allocation.width - 20, gridHeight: allocation.height - 20,
            margins: {top: 10, bottom: 10, left: 10, right: 10},
        });
    },
});
const widgets = content.createWidgetLayer();
content.setWidgetLayerOnTop(false);
const drawing = new Gtk.DrawingArea();
content.addDrawingLayer(drawing, {
    margins: {top: 10, bottom: 10, left: 10, right: 10},
});
// Existing positioned items must not become the window's minimum size.
const icon = new Gtk.Button({label: 'Far-away icon'});
const widget = new Gtk.Button({label: 'Far-away widget'});
content.iconContainer.put(icon, 2000, 1500);
widgets.put(widget, 2400, 1800);
const window = new Gtk.Window({decorated: false});
window.set_child(content.overlay);

try {
    window.set_default_size(300, 200);
    window.present();
    await waitFor(() => reports.some(r => r.width === 300 && r.height === 200),
        'Initial content allocation did not follow the window');
    // Wait until the initial configure has been painted before requesting
    // another size; otherwise GTK may still be completing its first map.
    let painted = false;
    const clock = window.get_frame_clock();
    const paintSignal = clock.connect('after-paint', () => {
        painted = true;
    });
    window.queue_draw();
    await waitFor(() => painted, 'Initial window frame was not painted');
    clock.disconnect(paintSignal);
    window.set_default_size(450, 350);
    await waitFor(() => content.allocation?.width === 450 &&
        reports.at(-1)?.height === 350, 'Content did not grow');
    window.set_default_size(180, 120);
    await waitFor(() => reports.at(-1)?.width === 180 && reports.at(-1)?.height === 120,
        'Positioned children or old requests prevented shrinking');
    const [minimum] = content.overlay.measure(Gtk.Orientation.HORIZONTAL, -1);
    assert(minimum === 0, 'Positioned content leaked into root minimum size');
    assert(drawing.get_size_request().every(value => value === -1),
        'Drawing layer acquired a fixed size request');
    assert(content.actorLayer.get_overflow() === Gtk.Overflow.HIDDEN,
        'Overflowing positioned content must be clipped');
    assert(content.overlay.get_child() === content.actorLayer,
        'Allocated root must be the main child, without an observer widget');
    assert(icon.get_parent() === content.iconContainer && widget.get_parent() === widgets,
        'Resizing reparented positioned items');

    const explicit = new ExplicitGridContent({width: 300, height: 200});
    assert(explicit.actorLayer instanceof Gtk.Fixed,
        'Explicit content must retain the existing fixed root');
    assert(explicit.actorLayer.get_size_request()[0] === 300,
        'Explicit root sizing changed');
    assert(content.actorLayer.get_layout_manager() === null,
        'Custom root virtual methods require no layout manager');
    for (const layer of [content.actorLayer, content.iconContainer, widgets]) {
        assert(layer.get_size_request().every(value => value === -1),
            'Allocated layer acquired an explicit size request');
    }

    // Once items fit, both positioned layers fill the root inside their margins.
    content.iconContainer.move(icon, 0, 0);
    widgets.move(widget, 0, 0);
    await waitFor(() => content.iconContainer.get_width() === 160 &&
        content.iconContainer.get_height() === 100 &&
        widgets.get_width() === 160 && widgets.get_height() === 100,
    'Layers did not follow the root allocation and margins');
    content.setWidgetLayerOnTop(true);
    assert(content.actorLayer.get_last_child() === widgets &&
        widgets.get_can_target() && !content.iconContainer.get_can_target(),
    'Raising the widget layer changed stacking or input policy');
    content.setWidgetLayerOnTop(false);
    assert(content.actorLayer.get_last_child() === content.iconContainer,
        'Lowering widgets did not restore icon stacking');

    const liveSnapshot = new Gtk.Snapshot();
    content.actorLayer.vfunc_snapshot(liveSnapshot);
    assert(liveSnapshot.to_node() !== null, 'Root did not snapshot its children');
    content.actorLayer.setDrawingSuppressed(true);
    const suppressedSnapshot = new Gtk.Snapshot();
    content.actorLayer.vfunc_snapshot(suppressedSnapshot);
    assert(suppressedSnapshot.to_node() === null, 'Drawing suppression leaked live content');
    content.actorLayer.setDrawingSuppressed(false);

    // Resize notifications are deferred and coalesced, including duplicate sizes.
    const before = reports.length;
    content.actorLayer.emit('allocation-changed', 210, 130);
    content.actorLayer.emit('allocation-changed', 220, 140);
    content.actorLayer.emit('allocation-changed', 220, 140);
    assert(reports.length === before, 'Relayout notification ran during allocation');
    await waitFor(() => reports.length > before, 'Queued allocation was not reported');
    assert(reports.length === before + 1 && reports.at(-1).width === 220,
        'Allocation burst did not collapse to its latest dimensions');

    const settled = reports.length;
    content.actorLayer.emit('allocation-changed', 0, 0);
    content.actorLayer.emit('allocation-changed', 230, 150);
    content.destroy();
    assert(content.actorLayer.get_first_child() === null,
        'Destroyed content retained parented layers');
    await pause();
    assert(reports.length === settled, 'Disposed content delivered a stale notification');
    print('native allocated content checks passed');
} finally {
    content.destroy();
    window.destroy();
}

// Exercise the production host/content/manager wiring with a small layout sink.
const descriptions = [{
    x: 0, y: 0, width: 300, height: 200, zoom: 1,
    monitorIndex: 0,
    marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
}];
let geometry;
let profileMembers;
let layoutQueue = Promise.resolve();
const owner = {
    mainApp: null,
    Prefs: {DesiredWidth: 64, DesiredHeight: 64},
    Enums: {GRID_PADDING: 0, GRID_ELEMENT_SPACING: 0},
    terminateProgram() {},
    layoutManager: {
        updateGridGeometry(index, dimensions) {
            geometry = dimensions;
        },
        getGridGeometry() {
            return geometry;
        },
        resetGridOccupancy() {},
        removeGridGeometry() {},
        updateMonitorConfiguration(_descriptions, members) {
            profileMembers = members;
            return false;
        },
    },
    runSerializedDesktopMutation(callback) {
        layoutQueue = layoutQueue.then(callback);
        return layoutQueue;
    },
};
const coordinator = Object.create(WindowManager.WindowManager.prototype);
Object.assign(coordinator, {
    _desktopManager: owner, _desktopList: descriptions, _desktops: [],
    _primaryIndex: 0, _monitorMembers: {},
    _pendingGridWindowsUpdate: null, _gridWindowsUpdatePromise: null,
});
const display = Gdk.Display.get_default();

owner.monitorManager = new GtkWindowMonitorManager({
    application: new Gio.Application(),
    desktopList: descriptions,
    onGeometryChanged: (payload, options) =>
        coordinator.updateGridWindows(payload, options),
});

owner.monitorManager.start();
owner.redisplayDesktop = request => {
    coordinator.resizeExistingGrids(
        request.geometryTransition.changes, request.operationFlags
    );
    return Promise.resolve();
};
owner.redisplayDesktopAfterMonitorChange = owner.redisplayDesktop;
const grid = new DisplayGrid({
    desktopManager: owner, desktopName: 'Allocation integration',
    desktopDescription: descriptions[0], desktopIndex: 0,
    component: {Host: TestWindowHost, Content: AllocatedGridContent},
    onGeometryChanged: (sender, allocation) => {
        coordinator.updateGridAllocation(sender, allocation);
    },
});
coordinator._desktops.push(grid);
let hostResizeRequests = 0;
const resizeHost = grid._host.resize.bind(grid._host);
grid._host.resize = size => {
    hostResizeRequests++;
    resizeHost(size);
};
const gridWindow = grid.getWindow();
gridWindow.set_decorated(false);
try {
    grid.ensureMapped();
    owner.monitorManager.requestRefresh();

    await waitFor(() => grid._content.allocation?.width === 300 &&
        !coordinator._gridWindowsUpdatePromise && profileMembers?.[0]?.length,
    'Initial allocated geometry did not settle');

    const monitor = display.get_monitors().get_item(0);

    assert(grid._host.monitor === monitor,
        'Host did not resolve its GDK monitor index');

    assert(profileMembers[0][0].connector === (monitor.get_connector() ?? ''),
        'Profile did not receive the monitor connector');

    let painted = false;
    const frameClock = gridWindow.get_frame_clock();
    const frameSignal = frameClock.connect('after-paint', () => {
        painted = true;
    });
    gridWindow.queue_draw();
    await waitFor(() => painted, 'Integration window did not paint');
    frameClock.disconnect(frameSignal);
    gridWindow.set_default_size(450, 350);
    await waitFor(() => grid.windowGlobalRectangle.width === 450 &&
        geometry.width === 450, 'Growing allocation did not reach grid layout');
    gridWindow.set_default_size(180, 120);
    await waitFor(() => grid.windowGlobalRectangle.width === 180 &&
        geometry.width === 180, 'Shrinking allocation did not reach grid layout');
    assert(gridWindow.get_size_request().every(value => value === -1),
        'Relayout imposed a window minimum');
    assert(hostResizeRequests === 0,
        'An allocation report requested a host resize');

    const externalGeometry = coordinator._desktopList.map(description =>
        new GLib.Variant('a{sd}', {
            ...description, width: 400, height: 300, primaryMonitor: 1,
        }));

    await coordinator.updateGridWindows(new GLib.Variant('av', [
        new GLib.Variant('av', externalGeometry),
    ]));
    await waitFor(() => grid._content.allocation?.width === 400 &&
        !coordinator._gridWindowsUpdatePromise,
    'External geometry did not resize the allocated window');
    assert(hostResizeRequests === 1,
        'External resize fed back into another host resize');

    assert(coordinator.primaryMonitorIndex === 0,
        'Unavailable primary monitor did not fall back to the test grid');

    assert(profileMembers[0].length === 1,
        'External resize discarded the monitor identity');

    grid._content.actorLayer.emit('allocation-changed', 220, 160);
    grid.destroy();
    await pause();
    assert(coordinator._desktopList[0].width === 400,
        'Destroyed grid delivered pending geometry');
} finally {
    owner.monitorManager.stop();
    if (!grid._destroying)
        grid.destroy();
}
