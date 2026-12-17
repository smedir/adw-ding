/* eslint-env node */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');

const source = name => fs.readFileSync(
    path.join(__dirname, '../app', name), 'utf8');

class Widget {
    constructor(props = {}) {
        Object.assign(this, props);
        this.signals = {};
        this.presentCount = 0;
        this.unmaximizeCount = 0;
        this.children = [];
        this.controllers = [];
        this.drawCount = 0;
        this.allocatedWidth = 0;
        this.allocatedHeight = 0;
        this.ticks = new Map();
        this.nextTickId = 1;
    }

    connect(signal, callback) {
        this.signals[signal] = callback;
    }

    update_property() {}
    set_decorated(value) {
        this.decorated = value;
    }

    set_deletable(value) {
        this.deletable = value;
    }

    set_resizable(value) {
        this.resizable = value;
    }

    set_name(value) {
        this.name = value;
    }

    get_name() {
        return this.name ?? 'GtkApplicationWindow';
    }

    set_title(value) {
        this.title = value;
    }

    set_default_size(...size) {
        this.defaultSize = size;
    }

    set_size_request(...size) {
        this.minimumSize = size;
    }

    set_css_classes(value) {
        this.cssClasses = Array.from(value);
    }

    set_visible(value) {
        this.visible = value;
    }

    set_child(value) {
        this.child = value;
    }

    add_overlay(layer) {
        this.children.push({child: layer});
    }

    set_can_target(value) {
        this.can_target = value;
    }

    set_focusable(value) {
        this.focusable = value;
    }

    add_controller(controller) {
        this.controllers.push(controller);
    }

    insert_after(parent, sibling) {
        const entry = parent.children.find(item => item.child === this);
        parent.children = parent.children.filter(item => item !== entry);
        const index = parent.children.findIndex(item => item.child === sibling);
        parent.children.splice(index + 1, 0, entry);
    }

    add_css_class(value) {
        this.cssClasses = [...new Set([...this.cssClasses ?? [], value])];
    }

    remove_css_class(value) {
        this.cssClasses = (this.cssClasses ?? []).filter(name => name !== value);
    }

    grab_focus() {
        this.focused = true;
        return true;
    }

    set_propagation_phase() {}
    set_exclusive() {}
    group() {}
    set_hexpand() {}
    set_vexpand() {}
    get_style_context() {
        return {add_class() {}};
    }

    get_scale_factor() {
        return 2;
    }

    put(child, x, y) {
        this.children.push({child, x, y});
    }

    get_direction() {
        return this.direction ?? Gtk.TextDirection.LTR;
    }

    get_allocated_width() {
        return this.allocatedWidth;
    }

    get_allocated_height() {
        return this.allocatedHeight;
    }

    add_tick_callback(callback) {
        const id = this.nextTickId++;
        this.ticks.set(id, callback);
        return id;
    }

    remove_tick_callback(id) {
        this.ticks.delete(id);
    }

    queue_draw() {
        this.drawCount++;
    }

    maximize() {
        this.maximized = true;
    }

    unmaximize() {
        this.unmaximizeCount++;
    }

    present() {
        this.presentCount++;
        this.visible = true;
    }

    hide() {
        this.visible = false;
    }

    destroy() {
        this.destroyed = true;
    }
}

const Gtk = {
    ApplicationWindow: Widget,
    Widget,
    Fixed: Widget,
    Box: Widget,
    Overlay: Widget,
    AccessibleProperty: {LABEL: 0},
    TextDirection: {LTR: 0, RTL: 1},
    GestureDrag: Widget,
    GestureClick: Widget,
    EventControllerMotion: Widget,
    PropagationPhase: {CAPTURE: 1},
};
const GnomeDesktopHost = vm.runInNewContext(
    `${source('gnomeDesktopHost.js')
    .replace(/^import .*;$/gm, '')
    .replace(/^export .*;$/gm, '')}\nGnomeDesktopHost`,
    {Gtk, _: text => text});
const {WindowHost, TestWindowHost} = vm.runInNewContext(
    `${source('windowHost.js')
    .replace(/^import .*;$/gm, '')
    .replace(/^export .*;$/gm, '')}\n({WindowHost, TestWindowHost})`,
    {Gtk, _: text => text});
const gridSource = source('desktopGrid.js');
const contentSource = source('gridContent.js');
const {GridContent, ExplicitGridContent} = vm.runInNewContext(
    `${(source('gridActorLayers.js').split('// A viewport')[0] + contentSource + source('gridContentModes.js'))
    .replace(/^import .*;$/gm, '')
    .replace(/^export .*;$/gm, '')}\n({GridContent, ExplicitGridContent})`,
    {
        Gtk, GObject: {registerClass: klass => klass},
        GLib: {SOURCE_REMOVE: false, SOURCE_CONTINUE: true},
    });
const DisplayGrid = vm.runInNewContext(
    `${source('displayGrid.js')
    .replace(/^import .*;$/gm, '')
    .replace(/^export .*;$/gm, '')}\nDisplayGrid`, {
        Gtk,
        Gdk: {Rectangle: class {}}, _: text => text,
    });

// Exercise window integration without loading the unrelated placement engine.
class Grid extends DisplayGrid {
    _createGrids() {}
    _setGridStatus() {}
    _updateGridRectangle() {}
}

const DrawingGrid = vm.runInNewContext(
    `${source('gridActorLayers.js').slice(source('gridActorLayers.js').indexOf('const GridOverlay ='))}
${gridSource.slice(gridSource.indexOf('const DrawGrid ='),
        gridSource.indexOf('const ControlGrid ='))}\nDrawGrid`, {
        DisplayGrid: Grid, Gtk, GObject: {registerClass: klass => klass},
    });

const WidgetGrid = vm.runInNewContext(
    `${gridSource.slice(gridSource.indexOf('const TopWidgetContainer ='),
        gridSource.indexOf('const DesktopRelayoutOverlay ='))}\nWidgetGrid`, {
        ControlGrid: DrawingGrid, Gtk, GObject: {registerClass: klass => klass},
    });

function fixture(asDesktop, hidden = false, GridClass = Grid) {
    let terminated = 0;
    const removed = [];
    const desktopManager = {
        mainApp: {set_accels_for_action() {}}, Prefs: {}, Enums: {GRID_PADDING: 0},
        layoutManager: {removeGridGeometry: index => removed.push(index)},
        monitorManager: {getMonitor: () => null},
        terminateProgram: () => terminated++,
    };
    const geometry = {
        x: 100, y: 200, width: 2560, height: 1440, zoom: 2,
        monitorIndex: 1, marginTop: 0, marginBottom: 0,
        marginLeft: 0, marginRight: 0,
    };
    const grid = new GridClass({
        desktopManager, desktopName: 'Initial title',
        desktopDescription: geometry, hidden, desktopIndex: 1,
        component: {
            Host: asDesktop ? GnomeDesktopHost : TestWindowHost,
            Content: ExplicitGridContent,
        },
    });
    return {
        grid, window: grid.getWindow(), geometry, removed,
        terminated: () => terminated,
    };
}

test('GNOME construction defers presentation and preserves first-map handling', async () => {
    const {grid, window} = fixture(true);
    assert.equal(window.decorated, false);
    assert.equal(window.deletable, false);
    assert.equal(window.resizable, false);
    assert.equal(window.name, 'desktopwindow');
    assert.equal(window.title, '@!100,200;BDHF');
    assert.equal(grid.name, 'Initial title');
    assert.deepEqual(window.defaultSize, [1280, 720]);
    assert.deepEqual(window.minimumSize, [1280, 720]);
    assert.equal(window.maximized, true);
    assert.equal(window.presentCount, 0);
    assert.ok(window.child);
    const mapped = grid.ensureMapped();
    let resolved = false;
    mapped.then(() => {
        resolved = true;
    });
    await Promise.resolve();
    assert.equal(resolved, false);
    window.signals.map();
    assert.equal(await mapped, true);
    window.signals.map();
    assert.equal(window.unmaximizeCount, 1);
});

for (const asDesktop of [true, false]) {
    test(`${asDesktop ? 'GNOME' : 'test'} window preserves resize and lifecycle behavior`, () => {
        const {grid, window, geometry, removed, terminated} = fixture(asDesktop);
        assert.equal(window.signals['close-request'](), asDesktop);
        assert.equal(terminated(), asDesktop ? 0 : 1);
        window.cssClasses = ['unexpected'];
        window.signals['notify::css_classes']();
        assert.deepEqual(window.cssClasses, ['background']);
        grid.setErrorState();
        assert.equal(window.name, 'errorstate');
        grid.unsetErrorState();
        assert.equal(window.name, asDesktop ? 'desktopwindow' : 'testwindow');
        grid.updateGridDescription({
            ...geometry, width: 1800, height: 1000,
            x: -900, mutterLayoutMode: 1,
        });
        grid.resizeWindow();
        assert.deepEqual(window.defaultSize, [1800, 1000]);
        assert.deepEqual(window.minimumSize,
            asDesktop ? [1800, 1000] : undefined);
        assert.equal(window.title, asDesktop
            ? '@!-900,200;BDHF' : 'Initial title');
        assert.equal(grid.name, 'Initial title');
        assert.equal(grid.scale, 2);
        assert.equal(grid.windowGlobalRectangle.width, 1800);
        grid.hide();
        assert.equal(window.visible, false);
        grid.show();
        assert.equal(window.visible, true);
        grid.destroy();
        assert.equal(window.destroyed, true);
        assert.equal(window.signals['close-request'](), false);
        assert.equal(terminated(), asDesktop ? 0 : 1);
        assert.deepEqual(removed, [1]);
    });
}

test('test window requests an initial size without a minimum', () => {
    const {grid, window} = fixture(false);
    assert.deepEqual(window.defaultSize, [1280, 720]);
    assert.equal(window.minimumSize, undefined);
    assert.equal(window.maximized, undefined);
    assert.equal(window.name, 'testwindow');
    assert.equal(grid.ensureMapped(), undefined);
    assert.equal(window.presentCount, 1);
});


test('grid content preserves layer structure and size requests across resize', () => {
    const {grid, window} = fixture(false);
    const content = grid._content;
    assert.equal(window.child, content.overlay);
    assert.equal(content.overlay.child, content.actorLayer);
    assert.deepEqual(content.actorLayer.children, [
        {child: content.iconContainer, x: 0, y: 0},
    ]);
    assert.equal(grid.iconContainer, content.iconContainer);
    assert.deepEqual(content.overlay.minimumSize, [1280, 720]);
    grid.updateGridDescription({
        ...grid._desktopDescription,
        width: 1600, height: 1000,
    });
    grid.resizeWindow();
    grid.resizeGrid();
    assert.deepEqual(content.iconContainer.minimumSize, [800, 500]);
    assert.deepEqual(content.actorLayer.minimumSize, [800, 500]);
    assert.deepEqual(content.overlay.minimumSize, [1280, 720]);
    grid.queue_draw();
    assert.equal(content.iconContainer.drawCount, 1);
    assert.equal(content.overlay.drawCount, 1);
    assert.equal(window.drawCount, 1);
});

test('grid margins retain physical left/right placement in both text directions', () => {
    const {grid} = fixture(false);
    Object.assign(grid, {
        _marginTop: 10, _marginBottom: 20,
        _marginLeft: 30, _marginRight: 40,
    });
    for (const direction of [Gtk.TextDirection.LTR, Gtk.TextDirection.RTL]) {
        const layer = new Widget({direction});
        grid._content.setMargins(layer, grid._getGridMargins());
        assert.equal(layer.margin_top, 10);
        assert.equal(layer.margin_bottom, 20);
        assert.equal(layer.margin_start, direction === Gtk.TextDirection.LTR ? 30 : 40);
        assert.equal(layer.margin_end, direction === Gtk.TextDirection.LTR ? 40 : 30);
    }
});

test('allocation waits for both content layers over two consecutive frames', async () => {
    const {grid} = fixture(false);
    const {iconContainer, overlay} = grid._content;
    const pending = grid.ensureAllocationComplete();
    assert.equal(grid.ensureAllocationComplete(), pending);
    const tick = [...iconContainer.ticks.values()][0];
    iconContainer.allocatedWidth = iconContainer.allocatedHeight = 100;
    assert.equal(tick(), true);
    overlay.allocatedWidth = overlay.allocatedHeight = 100;
    assert.equal(tick(), true);
    overlay.allocatedWidth = 0;
    assert.equal(tick(), true);
    overlay.allocatedWidth = 100;
    assert.equal(tick(), true);
    assert.equal(tick(), false);
    await pending;
    assert.equal(iconContainer.ticks.size, 0);
    assert.equal(overlay.drawCount, 1);
});

test('already allocated content resolves without registering a frame callback', async () => {
    const {grid} = fixture(false);
    const {iconContainer, overlay} = grid._content;
    for (const layer of [iconContainer, overlay])
        layer.allocatedWidth = layer.allocatedHeight = 100;
    await grid.ensureAllocationComplete();
    assert.equal(iconContainer.ticks.size, 0);
    assert.equal(overlay.drawCount, 1);
});


test('drawing layer attaches once above icons and does not intercept input', () => {
    const {grid} = fixture(false, false, DrawingGrid);
    const {overlay, actorLayer, iconContainer} = grid._content;
    assert.equal(overlay.child, actorLayer);
    assert.equal(actorLayer.children[0].child, iconContainer);
    assert.deepEqual(overlay.children, [{child: grid._drawArea}]);
    assert.equal(grid._drawArea.can_target, false);
    assert.equal(grid._drawArea.visible, true);
    assert.deepEqual(grid._drawArea.minimumSize, [1280, 720]);
    grid.updateOverlay();
    assert.equal(grid._drawArea.drawCount, 1);
});

test('drawing size and margins update together after grid geometry is computed', () => {
    const {grid, window, geometry} = fixture(true, false, DrawingGrid);
    grid._drawArea.direction = Gtk.TextDirection.RTL;
    grid.updateGridDescription({
        ...geometry, width: 1800, height: 1000, mutterLayoutMode: 1,
        marginTop: 10, marginBottom: 20, marginLeft: 30, marginRight: 40,
    });
    const applyGeometry = grid._content.applyGeometry.bind(grid._content);
    let contentUpdates = 0;
    grid._content.applyGeometry = geometryUpdate => {
        contentUpdates++;
        assert.deepEqual(window.defaultSize, [1800, 1000]);
        assert.equal(geometryUpdate.gridWidth, 1730);
        assert.equal(geometryUpdate.gridHeight, 970);
        applyGeometry(geometryUpdate);
    };
    grid.resizeWindow();
    assert.equal(contentUpdates, 0);
    assert.deepEqual(grid._drawArea.minimumSize, [1280, 720]);
    assert.equal(grid._drawArea.margin_top, 0);
    assert.equal(grid._drawArea.margin_start, 0);
    grid.resizeGrid();
    assert.equal(contentUpdates, 1);
    assert.deepEqual(grid._drawArea.minimumSize, [1800, 1000]);
    assert.equal(grid._drawArea.margin_top, 10);
    assert.equal(grid._drawArea.margin_bottom, 20);
    assert.equal(grid._drawArea.margin_start, 40);
    assert.equal(grid._drawArea.margin_end, 30);
    assert.equal(grid._content.overlay.children.length, 1);
});


test('widget layer remains focusable below icons with its interaction controllers', () => {
    const {grid} = fixture(false, false, WidgetGrid);
    const content = grid._content;
    assert.equal(grid.widgetContainer, content.widgetContainer);
    assert.equal(content.widgetContainer.name, 'widget-container');
    assert.equal(content.widgetContainer.focusable, true);
    assert.deepEqual(content.actorLayer.children.map(entry => entry.child),
        [content.widgetContainer, content.iconContainer, grid.topWidgetContainer]);
    assert.equal(grid.isWidgetContainerOnTop(), false);
    assert.equal(content.widgetContainer.can_target, false);
    assert.equal(content.iconContainer.can_target, true);
    assert.equal(content.widgetContainer.controllers.length, 3);
    assert.equal(grid.topWidgetContainer.can_target, true);
    assert.deepEqual(content.widgetContainer.minimumSize, [grid._width, grid._height]);
});

test('widget layer uses usable grid bounds and margins after geometry updates', () => {
    const {grid, geometry} = fixture(false, false, WidgetGrid);
    const layer = grid.widgetContainer;
    const originalSize = layer.minimumSize;
    layer.direction = Gtk.TextDirection.RTL;
    grid.updateGridDescription({
        ...geometry, width: 1800, height: 1000, mutterLayoutMode: 1,
        marginTop: 10, marginBottom: 20, marginLeft: 30, marginRight: 40,
    });
    grid.resizeWindow();
    assert.deepEqual(layer.minimumSize, originalSize);
    grid.resizeGrid();
    assert.deepEqual(layer.minimumSize, [1730, 970]);
    assert.equal(layer.margin_top, 10);
    assert.equal(layer.margin_bottom, 20);
    assert.equal(layer.margin_start, 40);
    assert.equal(layer.margin_end, 30);
    assert.equal(layer.focusable, true);
    assert.equal(grid._content.actorLayer.children.length, 3);
});


test('margin-only grid updates size all registered layers without resizing the host', () => {
    const {grid, geometry} = fixture(false, false, WidgetGrid);
    grid._host.resize = () => assert.fail('Margin changes must not resize the host');
    const applyGeometry = grid._content.applyGeometry.bind(grid._content);
    let contentUpdates = 0;
    grid._content.applyGeometry = update => {
        contentUpdates++;
        applyGeometry(update);
    };
    grid.updateGridDescription({
        ...geometry, marginTop: 10, marginBottom: 20,
        marginLeft: 30, marginRight: 40,
    });
    grid.resizeGrid();
    assert.equal(contentUpdates, 1);
    assert.deepEqual(grid.iconContainer.minimumSize, [1280, 720]);
    assert.deepEqual(grid._drawArea.minimumSize, [1280, 720]);
    assert.deepEqual(grid.widgetContainer.minimumSize, [grid._width, grid._height]);
    for (const layer of [grid.iconContainer, grid._drawArea,
        grid.widgetContainer, grid.topWidgetContainer]) {
        assert.equal(layer.margin_top, 10);
        assert.equal(layer.margin_bottom, 20);
        assert.equal(layer.margin_start, 30);
        assert.equal(layer.margin_end, 40);
    }
});


test('widget layer toggles preserve stacking, input policy, focus, and notifications', () => {
    const {grid, window} = fixture(false, false, WidgetGrid);
    const {actorLayer, iconContainer, widgetContainer} = grid._content;
    const events = [];
    const manager = grid._desktopManager;
    manager.unselectAll = () => events.push('unselect');
    manager.closeFocusStealingWindows = () => events.push('close-dialogs');
    manager.mainApp.set_accels_for_action = (action, keys) =>
        events.push([action, ...keys]);
    manager.widgetManager = {
        clearSelectedInstance: () => events.push('clear-widget-selection'),
        handleWidgetContainerLayerChange: (monitor, onTop) =>
            events.push([monitor, onTop]),
    };
    grid.raiseWidgetContainer();
    assert.deepEqual(actorLayer.children.map(entry => entry.child),
        [iconContainer, grid.topWidgetContainer, widgetContainer]);
    assert.equal(iconContainer.opacity, 0.05);
    assert.equal(iconContainer.can_target, false);
    assert.equal(widgetContainer.can_target, true);
    assert.equal(grid.topWidgetContainer.can_target, false);
    assert.ok(widgetContainer.cssClasses.includes('widgets-on-top'));
    assert.ok(window.cssClasses.includes('widgets-on-top'));
    assert.equal(widgetContainer.focused, true);
    assert.equal(window.presentCount, 1);
    assert.deepEqual(events, ['unselect', 'close-dialogs',
        ['app.lowerWidgetLayer', 'Escape'], [1, true]]);
    events.length = 0;
    grid.raiseWidgetContainer();
    assert.deepEqual(events, []);
    grid.lowerWidgetContainer();
    assert.deepEqual(actorLayer.children.map(entry => entry.child),
        [widgetContainer, iconContainer, grid.topWidgetContainer]);
    assert.equal(iconContainer.opacity, 1);
    assert.equal(iconContainer.can_target, true);
    assert.equal(widgetContainer.can_target, false);
    assert.equal(widgetContainer.cssClasses.includes('widgets-on-top'), false);
    assert.equal(window.cssClasses.includes('widgets-on-top'), false);
    assert.deepEqual(events, ['clear-widget-selection',
        ['app.lowerWidgetLayer'], [1, false]]);
    assert.equal(window.presentCount, 1);
});


test('normal and test hosts restore their own appearance after repeated errors', () => {
    for (const Host of [WindowHost, TestWindowHost]) {
        const host = new Host({
            application: {}, title: 'Window', onClose() {},
            monitorManager: {getMonitor: () => null}, monitorIndex: 0,
        });

        const initialName = host.window.get_name();
        assert.equal(initialName, Host === TestWindowHost
            ? 'testwindow' : 'GtkApplicationWindow');
        host.setErrorState();
        host.setErrorState();
        assert.equal(host.window.get_name(), 'errorstate');
        host.unsetErrorState();
        assert.equal(host.window.get_name(), initialName);
        host.unsetErrorState();
        assert.equal(host.window.get_name(), initialName);
    }
});


test('shared content does not impose externally supplied minimum dimensions', () => {
    const content = new GridContent();
    const drawing = new Widget();
    const widgets = content.createWidgetLayer();
    const geometry = {
        windowWidth: 1280, windowHeight: 720, gridWidth: 1200, gridHeight: 600,
        margins: {top: 10, bottom: 20, left: 30, right: 40},
    };
    content.addDrawingLayer(drawing, geometry);
    content.applyGeometry(geometry);
    for (const layer of [content.actorLayer, content.iconContainer,
        content.overlay, drawing, widgets])
        assert.equal(layer.minimumSize, undefined);
    for (const layer of [content.iconContainer, drawing, widgets]) {
        assert.equal(layer.margin_top, 10);
        assert.equal(layer.margin_end, 40);
    }
});
