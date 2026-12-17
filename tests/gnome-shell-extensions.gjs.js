import {Gio, GLib} from '../dependencies/gi.js';
import {GnomeShellExtensions} from '../app/utils/dbusUtils.js';

function check(condition, message) {
    if (!condition)
        throw new Error(message);
}

const uuid = 'test@example.com';
const extensions = new GnomeShellExtensions();
const bus = Gio.DBus.session;
const xml = `<node>
  <interface name="org.gnome.Shell.Extensions">
    <method name="GetExtensionInfo">
      <arg type="s" direction="in"/>
      <arg type="a{sv}" direction="out"/>
    </method>
    <method name="EnableExtension">
      <arg type="s" direction="in"/>
      <arg type="b" direction="out"/>
    </method>
    <method name="InstallRemoteExtension">
      <arg type="s" direction="in"/>
      <arg type="s" direction="out"/>
    </method>
  </interface>
</node>`;

let installed = false;
let confirmation = 'cancelled';

const shell = Gio.DBusExportedObject.wrapJSObject(xml, {
    GetExtensionInfo(id) {
        if (!installed || id !== uuid)
            return {};

        return {state: new GLib.Variant('d', 2)};
    },
    EnableExtension(id) {
        return installed && id === uuid;
    },
    InstallRemoteExtension(id) {
        check(id === uuid, 'Wrong extension UUID');
        installed = confirmation === 'successful';
        return confirmation;
    },
});

shell.export(bus, '/org/gnome/Shell');

await new Promise(resolve => {
    Gio.bus_own_name_on_connection(
        bus, 'org.gnome.Shell', Gio.BusNameOwnerFlags.NONE, resolve, null
    );
});

check(await extensions.getExtensionInfo(uuid) === null, 'Missing extension');
check(!await extensions.enableExtension(uuid), 'Enable rejected');

const cancelled = await extensions.installRemoteExtension(uuid);
check(cancelled === 'cancelled', 'Installation cancelled');

confirmation = 'successful';
const result = await extensions.installRemoteExtension(uuid);
check(result === 'successful', 'Installation succeeded');

const info = await extensions.getExtensionInfo(uuid);
check(info.state === 2, 'Installed but disabled');
check(await extensions.enableExtension(uuid), 'Enable accepted');

shell.unexport();
let failed = false;

try {
    await extensions.getExtensionInfo(uuid);
} catch (error) {
    failed = Gio.DBusError.is_remote_error(error);
}

check(failed, 'D-Bus failures must not be treated as missing extensions');
