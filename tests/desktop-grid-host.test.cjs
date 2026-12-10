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

    set_hexpand() {}
    set_vexpand() {}
    get_style_context() {
        return {add_class() {}};
    }

    get_scale_factor() {
        return 2;
    }

    put() {}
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
    Fixed: Widget,
    Overlay: Widget,
    AccessibleProperty: {LABEL: 0},
};
const GnomeDesktopHost = vm.runInNewContext(
    `${source('gnomeDesktopHost.js')
    .replace(/^import .*;$/gm, '')
    .replace(/^export .*;$/gm, '')}\nGnomeDesktopHost`,
    {Gtk, _: text => text});
const TestWindowHost = vm.runInNewContext(
    `${source('testWindowHost.js')
    .replace(/^import .*;$/gm, '')
    .replace(/^export .*;$/gm, '')}\nTestWindowHost`,
    {Gtk, _: text => text});
const gridSource = source('desktopGrid.js');
const DisplayGrid = vm.runInNewContext(
    `${gridSource.slice(gridSource.indexOf('const DisplayGrid ='),
        gridSource.indexOf('const GridOverlay ='))}\nDisplayGrid`, {
        Gtk, GnomeDesktopHost, TestWindowHost, DesktopActorLayer: Widget,
        Gdk: {Rectangle: class {}}, _: text => text,
    });

// Exercise window integration without loading the unrelated placement engine.
class Grid extends DisplayGrid {
    _createGrids() {}
    _setGridStatus() {}
    _updateGridRectangle() {}
}

function fixture(asDesktop, hidden = false) {
    let terminated = 0;
    const removed = [];
    const desktopManager = {
        mainApp: {}, Prefs: {}, Enums: {GRID_PADDING: 0},
        layoutManager: {removeGridGeometry: index => removed.push(index)},
        terminateProgram: () => terminated++,
    };
    const geometry = {
        x: 100, y: 200, width: 2560, height: 1440, zoom: 2,
        monitorIndex: 1, marginTop: 0, marginBottom: 0,
        marginLeft: 0, marginRight: 0,
    };
    const grid = new Grid({
        desktopManager, desktopName: 'Initial title',
        desktopDescription: geometry, asDesktop, hidden, desktopIndex: 1,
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
        assert.deepEqual(window.minimumSize, [1800, 1000]);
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

test('test window retains its original unconfigured initial size and mapping result', () => {
    const {grid, window} = fixture(false);
    assert.equal(window.defaultSize, undefined);
    assert.equal(window.minimumSize, undefined);
    assert.equal(window.maximized, undefined);
    assert.equal(window.name, 'testwindow');
    assert.equal(grid.ensureMapped(), undefined);
    assert.equal(window.presentCount, 1);
});
