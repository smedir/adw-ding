/* eslint-env node */
const assert = require('node:assert/strict');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {test} = require('node:test');

test('GNOME extension discovery, installation and activation', t => {
    for (const command of ['gjs', 'dbus-run-session']) {
        if (spawnSync(command, ['--version']).error?.code === 'ENOENT') {
            t.skip(`Requires ${command}`);
            return;
        }
    }

    const env = {
        ...process.env,
        GIO_USE_VFS: 'local',
        GSETTINGS_BACKEND: 'memory',
        XDG_CURRENT_DESKTOP: 'GNOME',
    };

    delete env.DISPLAY;
    delete env.WAYLAND_DISPLAY;
    delete env.DBUS_SESSION_BUS_ADDRESS;

    const result = spawnSync('dbus-run-session', [
        '--', 'gjs', '-m',
        path.join(__dirname, 'gnome-shell-extensions.gjs.js'),
    ], {encoding: 'utf8', env, timeout: 15000});

    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stdout + result.stderr);
});
