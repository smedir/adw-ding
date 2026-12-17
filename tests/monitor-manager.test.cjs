/* eslint-env node */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');

function fixture() {
    const Gdk = {Display: {get_default: () => null}};
    const actions = new Map();
    const signals = [];
    const exports = [];
    const application = {
        add_action(action) {
            actions.set(action.name, action);
        },
        remove_action(name) {
            actions.delete(name);
        },
        get_dbus_object_path() {
            return '/test';
        },
        get_application_id() {
            return 'test.Ding';
        },
    };
    const Gio = {
        SimpleAction: class {
            constructor(options) {
                Object.assign(this, options);
            }

            connect(name, callback) {
                this.activate = callback;
            }
        },
        DBus: {
            session: {
                emit_signal(...args) {
                    signals.push(args);
                },
            },
        },
        DBusExportedObject: {
            wrapJSObject(xml) {
                const entry = {xml, exported: false};
                exports.push(entry);
                return {
                    export() {
                        entry.exported = true;
                    },
                    unexport() {
                        entry.exported = false;
                    },
                };
            },
        },
    };
    const GLib = {
        VariantType: class {},
        Variant: class {
            constructor(type, value) {
                Object.assign(this, {type, value});
            }
        },
    };
    const source = fs.readFileSync(
        path.join(__dirname, '../app/monitorManager.js'), 'utf8'
    ).replace(/^import .*;$/gm, '').replace(/^export .*;$/gm, '');
    const classes = vm.runInNewContext(
        `${source}\n({GnomeMonitorManager, GtkWindowMonitorManager})`,
        {
            Gdk,
            Gio, GLib, logError: error => {
                throw error;
            },
        }
    );
    return {...classes, Gdk, application, actions, signals, exports};
}

test('test manager prepares defaults without changing supplied descriptions', () => {
    const {GtkWindowMonitorManager: Manager} = fixture();
    const defaults = Manager.prepareDesktopList([]);
    assert.equal(defaults[0].width, 1280);
    assert.equal(defaults[0].height, 720);
    assert.equal(defaults[0].mutterLayoutMode, 1);
    const supplied = [{width: 900, height: 600, mutterLayoutMode: 0}];
    const prepared = Manager.prepareDesktopList(supplied);
    assert.equal(prepared[0].width, 900);
    assert.equal(prepared[0].mutterLayoutMode, 0);
    assert.notEqual(prepared[0], supplied[0]);
});

test('GNOME manager preserves an empty initial monitor list', () => {
    const {GnomeMonitorManager: Manager} = fixture();
    const descriptions = [];
    assert.equal(Manager.prepareDesktopList(descriptions), descriptions);
});

test('test manager accepts external updates without requesting geometry', () => {
    const f = fixture();
    let received;

    f.Gdk.Display.get_default = () => ({
        is_closed: () => false,
        get_monitors: () => ({
            get_n_items: () => 0,
            connect: () => 1,
            disconnect() {},
        }),
    });

    const manager = new f.GtkWindowMonitorManager({
        application: f.application, desktopList: [],
        onGeometryChanged: payload => {
            received = payload;
            return Promise.resolve();
        },
    });
    manager.start();
    manager.requestRefresh();
    const payload = {};
    f.actions.get('updateGridWindows').activate(null, payload);
    assert.equal(received, payload);
    assert.equal(f.signals.length, 0);
    assert.equal(f.exports.length, 0);
    manager.stop();
    assert.equal(f.actions.size, 0);
});

test('GDK manager refreshes monitors before reporting topology changes', () => {
    const f = fixture();

    f.application.asDesktop = true;
    const handlers = new Map();
    const makeMonitor = connector => ({
        connect(signal, callback) {
            assert.equal(signal, 'notify::geometry');
            assert.ok(!handlers.has(this));
            handlers.set(this, callback);
            return 2;
        },
        disconnect(id) {
            assert.equal(id, 2);
            assert.ok(handlers.delete(this));
        },
        get_connector: () => connector,
        get_manufacturer: () => 'Vendor',
        get_model: () => 'Model',
    });

    const first = makeMonitor('DP-1');
    const second = makeMonitor('HDMI-1');
    let monitors = [];
    let changed;
    let disconnected;
    const updates = [];

    const model = {
        get_n_items: () => monitors.length,
        get_item: index => monitors[index],
        connect(signal, callback) {
            assert.equal(signal, 'items-changed');
            changed = callback;
            return 1;
        },
        disconnect(id) {
            disconnected = id;
        },
    };

    f.Gdk.Display.get_default = () => ({
        is_closed: () => false, get_monitors: () => model,
    });

    const manager = new f.GtkWindowMonitorManager({
        application: f.application, desktopList: [],
        onGeometryChanged: (payload, options) => {
            updates.push({payload, options, monitor: manager.getMonitor(0)});
            return Promise.resolve();
        },
    });

    manager.start();
    manager.requestRefresh();
    assert.equal(updates[0].monitor, null);
    assert.equal(updates[0].options.requestWindowResize, false);
    monitors = [first];
    changed();
    assert.equal(updates[1].monitor, first);
    monitors = [second];
    changed();
    const {payload, options, monitor} = updates[2];
    assert.equal(monitor, second);
    assert.equal(options.requestWindowResize, false);
    assert.equal(payload.value[0].value.length, 0);
    const member = payload.value[1].value[0][0];
    assert.equal(member.connector.value, 'HDMI-1');
    assert.equal(member.vendor.value, 'Vendor');
    assert.equal(member.product.value, 'Model');
    assert.equal(member.serial, undefined);
    assert.ok(!handlers.has(first));
    // A position-only change leaves the monitor list and allocation intact.
    handlers.get(second)();
    assert.equal(updates.length, 4);
    assert.equal(updates.pop().monitor, second);
    monitors = [];
    changed();
    assert.equal(updates[3].monitor, null);
    assert.equal(Object.keys(updates[3].payload.value[1].value).length, 0);
    assert.equal(handlers.size, 0);
    monitors = [first, second];
    changed();
    assert.equal(handlers.size, 2);
    manager.stop();
    assert.equal(handlers.size, 0);
    assert.equal(disconnected, 1);
});

test('GNOME manager preserves refresh protocol and releases its export', () => {
    const f = fixture();
    const manager = new f.GnomeMonitorManager({
        application: f.application, desktopList: [],
        onGeometryChanged: () => Promise.resolve(),
    });
    manager.start();
    assert.equal(f.exports[0].exported, true);
    manager.requestRefresh();
    const [destination, objectPath, iface, name, payload] = f.signals[0];
    assert.equal(destination, null);
    assert.equal(objectPath, '/test');
    assert.equal(iface, 'test.Ding');
    assert.equal(name, 'updategeometry');
    assert.equal(payload.type, '(sb)');
    assert.equal(payload.value[0], 'updategeometry');
    assert.equal(payload.value[1], true);
    manager.stop();
    assert.equal(f.exports[0].exported, false);
    assert.equal(f.actions.size, 0);
});
