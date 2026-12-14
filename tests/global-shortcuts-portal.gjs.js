import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {DBusUtils} from '../app/utils/dbusUtils.js';
import {DBusInterfaces} from '../app/utils/dbusInterfaces.js';
import {ShortcutManager} from '../app/shortcutManager.js';
import {DefaultShortcuts} from '../app/shortcuts.js';

const appId = 'org.example.Ding';
const portalName = 'org.freedesktop.portal.Desktop';
const path = '/org/freedesktop/portal/desktop';
const iface = 'org.freedesktop.portal.GlobalShortcuts';
const sessionIface = 'org.freedesktop.portal.Session';
const requestIface = 'org.freedesktop.portal.Request';

function assert(condition, message) {
    if (!condition)
        throw new Error(message);
}

function until(predicate, message) {
    return new Promise((resolve, reject) => {
        const deadline = GLib.get_monotonic_time() + 3000000;

        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 10, () => {
            if (predicate()) {
                resolve();
                return GLib.SOURCE_REMOVE;
            }

            if (GLib.get_monotonic_time() > deadline) {
                reject(new Error(message));
                return GLib.SOURCE_REMOVE;
            }

            return GLib.SOURCE_CONTINUE;
        });
    });
}

const xml = DBusInterfaces[iface];

const flags = Gio.DBusConnectionFlags.AUTHENTICATION_CLIENT |
    Gio.DBusConnectionFlags.MESSAGE_BUS_CONNECTION;

const address = GLib.getenv('DBUS_SESSION_BUS_ADDRESS');

let server = Gio.DBusConnection.new_for_address_sync(
    address, flags, null, null
);

function childPath(invocation, kind, token) {
    const sender = invocation.get_sender().slice(1).replaceAll('.', '_');
    return `${path}/${kind}/${sender}/${token}`;
}

let session;
let assignment = 'Super+A';
let bindResponse = 0;
let boundCount = 0;
const requested = [];
let configured = false;
let closed = false;
let pendingBind = null;
let cancelled = false;
let version = 2;
let registeredPeer;

function assignmentList() {
    return [['toggleVisibility', {
        trigger_description: new GLib.Variant('s', assignment),
    }]];
}

function respond(invocation, options, result, code = 0) {
    const request = childPath(invocation, 'request',
        options.handle_token.recursiveUnpack());

    const response = new GLib.Variant('(ua{sv})', [code, result]);

    // A fast portal may emit Response before returning the method reply.
    server.emit_signal(
        invocation.get_sender(), request, requestIface, 'Response', response
    );

    invocation.return_value(new GLib.Variant('(o)', [request]));
}

const object = Gio.DBusExportedObject.wrapJSObject(xml, {
    get version() {
        return version;
    },
    CreateSessionAsync([options], invocation) {
        assert(invocation.get_sender() === registeredPeer,
            'Shortcuts did not use the connection registered as DING');

        session = childPath(invocation, 'session',
            options.session_handle_token.recursiveUnpack());

        const sessionObj = Gio.DBusExportedObject.wrapJSObject(
            `<node><interface name="${sessionIface}">
             <method name="Close"/></interface></node>`,
            {
                Close() {
                    closed = true;
                    sessionObj.unexport();
                },
            }
        );

        sessionObj.export(server, session);

        respond(invocation, options, {
            session_handle: new GLib.Variant('s', session),
        });
    },
    ListShortcutsAsync([_session, options], invocation) {
        respond(invocation, options, {
            shortcuts: new GLib.Variant('a(sa{sv})', assignmentList()),
        });
    },
    BindShortcutsAsync([_session, shortcuts, parent, options], invocation) {
        assert(parent === '', 'Bind tried to export a parent');

        const triggers = new Map(shortcuts.map(([id, definition]) =>
            [id, definition.preferred_trigger?.recursiveUnpack()]));

        assert(triggers.has('toggleVisibility'), 'Action ID changed');
        requested.push(triggers.get('toggleVisibility'));

        assert(triggers.get('togglePinnedWidgetsBelowApps') === 'LOGO+SHIFT+w',
            'The portal did not receive the pinned widget stacking shortcut');

        assert(triggers.get('primary') === 'CTRL+ALT+Return',
            'Primary and Alt were lost');

        assert(triggers.get('unknown') === undefined,
            'An unknown modifier was accepted');

        boundCount++;
        if (bindResponse === -1) {
            pendingBind = childPath(invocation, 'request',
                options.handle_token.recursiveUnpack());

            const requestObj = Gio.DBusExportedObject.wrapJSObject(
                `<node><interface name="${requestIface}">
                 <method name="Close"/></interface></node>`,
                {
                    Close() {
                        cancelled = true;
                        requestObj.unexport();
                    },
                }
            );

            requestObj.export(server, pendingBind);
            invocation.return_value(new GLib.Variant('(o)', [pendingBind]));
            return;
        }

        respond(invocation, options, {}, bindResponse);
    },
    ConfigureShortcutsAsync([_session, parent], invocation) {
        assert(parent === '', 'Configure tried to export a parent');
        configured = true;
        invocation.return_value(null);
    },
});

object.export(server, path);

const registry = Gio.DBusExportedObject.wrapJSObject(
    `<node><interface name="org.freedesktop.host.portal.Registry">
       <method name="Register">
         <arg type="s" direction="in"/>
         <arg type="a{sv}" direction="in"/>
       </method>
     </interface></node>`, {
        RegisterAsync([registeredAppId], invocation) {
            assert(registeredAppId === appId,
                'DING registered under a different application ID');

            registeredPeer = invocation.get_sender();
            invocation.return_value(null);
        },
    }
);

registry.export(server, path);

let serverReady = false;

let ownerId = Gio.bus_own_name_on_connection(
    server, portalName, Gio.BusNameOwnerFlags.NONE,
    () => {
        serverReady = true;
    },
    null
);

await until(() => serverReady, 'Mock portal did not start');
// Simulate GTK registering on the application connection at startup.
await new Promise((resolve, reject) => {
    Gio.DBus.session.call(
        portalName, path, 'org.freedesktop.host.portal.Registry', 'Register',
        new GLib.Variant('(sa{sv})', [appId, {}]), null,
        Gio.DBusCallFlags.NONE, -1, null, (bus, result) => {
            try {
                resolve(bus.call_finish(result));
            } catch (error) {
                reject(error);
            }
        }
    );
});

assert(registeredPeer, 'DING did not register its application ID at startup');

let anotherInstanceOwnsRegistration = false;

const otherInstanceId = Gio.bus_own_name_on_connection(
    server, `${appId}.Shortcuts`, Gio.BusNameOwnerFlags.NONE,
    () => {
        anotherInstanceOwnsRegistration = true;
    },
    null
);

await until(() => anotherInstanceOwnsRegistration, 'Name was not acquired');

const activations = [];
const settings = new Map();
let writes = 0;
const shortcutManager = Object.create(ShortcutManager.prototype);
shortcutManager._localShortcuts = DefaultShortcuts;
shortcutManager._overRideMap = new Map();
const localAccelerators = new Map();

shortcutManager._mainApp = {
    lookup_action: () => ({}),
    set_accels_for_action: (action, keys) =>
        localAccelerators.set(action, keys),
};

shortcutManager._setAccel('toggleVisibility');

assert(localAccelerators.get('app.toggleVisibility').length === 0,
    'A local visibility shortcut could hide the window that receives it');

assert(!DefaultShortcuts.toggleVisibility.Edit,
    'The visibility toggle was exposed in the local editor');

shortcutManager._setAccel('togglePinnedWidgetsBelowApps');

assert(localAccelerators.get('app.togglePinnedWidgetsBelowApps')[0] ===
    '<Control><Shift>W', 'Pinned widget shortcut was not registered locally');

shortcutManager._desktopSettings = {
    get_value: key => settings.get(key) ?? new GLib.Variant('a{ss}', {}),
    get_user_value: key => settings.get(key) ?? null,
    set_value(key, value) {
        writes++;
        settings.set(key, value);
    },
};

const savedOverrides = () => settings.get('globalshortcutoverrides')
    .deepUnpack();

const savedShortcut = () => savedOverrides().toggleVisibility;

settings.set('togglevisibility', new GLib.Variant('as', []));
shortcutManager._migrateGlobalShortcutOverrides();

assert(!settings.has('globalshortcutoverrides'),
    'Migration stored an empty legacy shortcut');

settings.set('togglevisibility', new GLib.Variant('as', ['<Alt>d']));
shortcutManager._migrateGlobalShortcutOverrides();
assert(savedShortcut() === '<Alt>d', 'Legacy shortcut was not migrated');

settings.set('togglevisibility', new GLib.Variant('as', ['<Alt>e']));
shortcutManager._migrateGlobalShortcutOverrides();
assert(savedShortcut() === '<Alt>d', 'Migration overwrote a saved override');
settings.clear();

const definitions = () => [
    ...shortcutManager._portalShortcutDefinitions(),
    ['primary', 'Primary', '<Primary><Alt>Return'],
    ['unknown', 'Unknown', '<Unknown>A'],
];

const saveAssignments = assignments => {
    if (assignments)
        shortcutManager._savePortalAssignments(assignments);
};

// Use the production proxy and adapter on the isolated session bus.
const utils = Object.create(DBusUtils.prototype);
utils.mainApp = {get_application_id: () => appId};

utils.dbusManagerObject = {
    connect() {},
    checkIsAvailable: name => name === portalName,
    getInterface: (_service, _path, name) => DBusInterfaces[name],
};

const client = utils.startGlobalShortcutsRemote(
    definitions, id => activations.push(id), saveAssignments
);

await until(() => client.status === 'waiting', 'Client failed while queued');
assert(boundCount === 0, 'Two app instances registered shortcuts');
Gio.bus_unown_name(otherInstanceId);
await until(() => client.status === 'ready', 'Client failed to bind');

assert(client.assignments.get('toggleVisibility').trigger_description ===
    'Super+A', 'Assigned shortcut was not read');

assert(requested[0] === 'LOGO+SHIFT+d', 'Default shortcut was not requested');

assert(savedShortcut() === '<Super>a',
    'The confirmed assignment did not replace the stored shortcut');

server.emit_signal(null, path, iface, 'Activated',
    new GLib.Variant('(osta{sv})', [session, 'toggleVisibility', 1, {}]));

await until(() => activations.length === 1, 'Activation was not delivered');

server.emit_signal(null, path, iface, 'Activated', new GLib.Variant(
    '(osta{sv})', [session, 'togglePinnedWidgetsBelowApps', 2, {}]
));

await until(() => activations[1] === 'togglePinnedWidgetsBelowApps',
    'Pinned widget stacking activation was not delivered');

assignment = 'Super+B';

server.emit_signal(null, path, iface, 'ShortcutsChanged',
    new GLib.Variant('(oa(sa{sv}))', [session, assignmentList()]));

await until(() => client.assignments.get('toggleVisibility')
    ?.trigger_description === assignment, 'Changed assignment was not read');

assert(savedShortcut() === '<Super>b', 'External change was not stored');
const previousWrites = writes;
shortcutManager._savePortalAssignments(client.assignments);
assert(writes === previousWrites, 'An unchanged assignment was stored again');

const reportUnknownTrigger = async trigger => {
    assignment = trigger;

    server.emit_signal(null, path, iface, 'ShortcutsChanged',
        new GLib.Variant('(oa(sa{sv}))', [session, assignmentList()]));

    await until(() => client.assignments.get('toggleVisibility')
        ?.trigger_description === trigger, 'Unknown assignment was not read');

    assert(savedShortcut() === '<Super>b' && writes === previousWrites,
        'An ambiguous or missing trigger replaced the saved shortcut');
};

await reportUnknownTrigger('');
await reportUnknownTrigger('Super+B, Super+C');
assert(boundCount === 1, 'Updating settings unexpectedly rebound shortcuts');
assignment = 'Super+B';

assert(await client.configure() && configured, 'Configure did not run');

const previousSession = session;
server.emit_signal(null, session, sessionIface, 'Closed', null);

await until(() => client.status === 'ready' && session !== previousSession,
    'Unexpected session close did not recover');

assert(requested[1] === 'LOGO+b', 'Recovery missed the saved shortcut');

version = 1;
Gio.bus_unown_name(ownerId);
await until(() => client.status === 'unavailable', 'Portal loss was missed');

// A restarted portal has a new bus owner and no record of the app ID.
registry.unexport();
object.unexport();
registeredPeer = null;
server = Gio.DBusConnection.new_for_address_sync(address, flags, null, null);
registry.export(server, path);
object.export(server, path);

ownerId = Gio.bus_own_name_on_connection(
    server, portalName, Gio.BusNameOwnerFlags.NONE, null, null
);

await until(() => client.status === 'ready', 'Portal restart did not recover');
assert(!client.canConfigure, 'GlobalShortcuts v1 exposed ConfigureShortcuts');
client.stop();
await until(() => closed, 'Client did not close its session');

bindResponse = 2;

const denied = utils.startGlobalShortcutsRemote(
    definitions, () => {}, saveAssignments
);

await until(() => denied.status === 'denied', 'Bind denial was not reported');
bindResponse = 1;
denied.retry();
await until(() => denied.status === 'cancelled', 'Bind cancellation was lost');

assert(savedShortcut() === '<Super>b' && writes === previousWrites,
    'A declined request changed the saved shortcut');

settings.set('globalshortcutoverrides', new GLib.Variant('a{ss}', {
    ...savedOverrides(), toggleVisibility: '',
}));

bindResponse = -1;
denied.retry();
await until(() => pendingBind, 'Pending request was not created');
assert(requested.at(-1) === 'LOGO+SHIFT+d', 'Empty override hid the default');
denied.stop();
await until(() => cancelled, 'Stopping did not close the pending request');

Gio.bus_unown_name(ownerId);
registry.unexport();
object.unexport();
print('Global shortcut portal registration, recovery, and cleanup passed');
