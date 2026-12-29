import {Gio, GLib} from '../dependencies/gi.js';
import {GnomeShellExtensions} from '../app/utils/dbusUtils.js';

function check(condition, message) {
    if (!condition)
        throw new Error(message);
}

const uuid = 'gtk4-ding@smedius.gitlab.com';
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
let state = 2;
let prompts = 0;
let enables = 0;
let confirmation = 'cancelled';

const shell = Gio.DBusExportedObject.wrapJSObject(xml, {
    GetExtensionInfo(id) {
        if (!installed || id !== uuid)
            return {};

        return {state: new GLib.Variant('d', state)};
    },
    EnableExtension(id) {
        enables++;
        return installed && id === uuid;
    },
    InstallRemoteExtension(id) {
        prompts++;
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

const {getDesktopBackend} = await import('../app/desktopBackend.js');
const settings = new Gio.Settings({schema_id: 'org.gnome.shell'});
installed = false;
prompts = 0;
enables = 0;

async function expectWindowed() {
    const backend = await getDesktopBackend([]);
    check(backend?.name === 'standalone-window', 'Expected windowed mode');
}

settings.set_boolean('disable-user-extensions', true);
await expectWindowed();
check(prompts === 0, 'Global disable must suppress installation');

settings.set_boolean('disable-user-extensions', false);
confirmation = 'cancelled';
await expectWindowed();
check(prompts === 1 && enables === 0, 'Respect cancellation');

confirmation = 'successful';
check(await getDesktopBackend([]) === null, 'Hand off to the extension');
check(prompts === 2 && enables === 1, 'Enable after installation');

installed = false;
state = 1;
check(await getDesktopBackend([]) === null, 'Shell enabled the extension');
check(prompts === 3 && enables === 1, 'Avoid duplicate activation');

installed = false;
confirmation = 'failed';
await expectWindowed();
check(prompts === 4 && enables === 1, 'Failed install must not enable');

shell.unexport();
await expectWindowed();
check(prompts === 4, 'Discovery failure must not prompt');

let failed = false;

try {
    await extensions.getExtensionInfo(uuid);
} catch (error) {
    failed = Gio.DBusError.is_remote_error(error);
}

check(failed, 'D-Bus failures must not be treated as missing extensions');
