/* eslint-env node */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');

const source = fs.readFileSync(
    path.join(__dirname, '../app/desktopIconItem.js'), 'utf8');
const extract = (declaration, contents = source) => {
    const start = contents.indexOf(`    ${declaration}`);
    const end = contents.indexOf('\n    }', start) + 6;
    return contents.slice(start, end);
};
class Actor {
    add_css_class() {}
    set_size_request() {}
    append() {}
    add_controller() {}
    connect() {
        return 1;
    }

    show() {}
    update_property() {}
}
const Gtk = new Proxy({}, {
    get: (_target, name) => ['Box', 'Label', 'EventControllerMotion'].includes(name)
        ? Actor : {},
});
const Icon = vm.runInNewContext(`(class {
    ${extract('constructor(')}
    ${extract('_createIconActor(')}
    ${extract('async updateIcon(')}
    _doIconSizeAllocated() {}
    _onIconActorCreated() {}
    async _updateIcon() { this.imageLoads = (this.imageLoads ?? 0) + 1; }
})`, {
    Gtk,
    trace() {},
    traceId: () => 'test-icon',
    DesktopIconPicture: Actor,
    Gdk: {Rectangle: Actor},
    Pango: {EllipsizeMode: {}, WrapMode: {}},
});

const fileSource = fs.readFileSync(
    path.join(__dirname, '../app/fileItemIcon.js'), 'utf8');
const FileIcon = vm.runInNewContext(`(class extends Icon {
    ${extract('constructor(', fileSource)}
    _updateMetadataFromFileInfo() {}
})`, {Icon});

test('first placement loads a previously collapsed icon without a redraw', () => {
    const icon = new FileIcon({Prefs: {freePositionIcons: false}});
    icon._createIconActor();
    assert.equal(icon.imageLoads, undefined);

    // Expanding a stack supplies dimensions and creates the lazy actor tree.
    icon.width = 64;
    icon.height = 80;
    icon._createIconActor();
    assert.equal(icon.imageLoads, 1);
    assert.equal(icon._pendingIconUpdate, false);

    icon._createIconActor();
    assert.equal(icon.imageLoads, 1);
});

test('stack markers create their image once on first placement', () => {
    const stackSource = fs.readFileSync(
        path.join(__dirname, '../app/stackItem.js'), 'utf8');
    const StackIcon = vm.runInNewContext(`(class extends Icon {
        ${extract('updateIcon(', stackSource)}
        ${extract('_onIconActorCreated(', stackSource)}
        _setLabelName() {}
        _createStackTopIcon() { this.imageLoads = (this.imageLoads ?? 0) + 1; }
    })`, {Icon, Gtk, _: value => value});
    const icon = new StackIcon({Prefs: {freePositionIcons: false}}, 0);
    icon._createIconActor();
    assert.equal(icon.imageLoads, undefined);
    icon.width = 64;
    icon.height = 80;
    icon._createIconActor();
    assert.equal(icon.imageLoads, 1);
});
