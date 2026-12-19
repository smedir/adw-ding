/* eslint-env node */
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const path = require('node:path');
const {test} = require('node:test');

test('desktop selection before GTK startup only special-cases GNOME', t => {
    const script = `
        import('./app/desktopBackend.js').then(async ({getDesktopBackend}) => {
            const backend = await getDesktopBackend([
                ...ARGV, '-U', 'gtk4-ding@smedius.gitlab.com',
            ]);
            print(backend.name);
            if (['cosmic', 'sway'].includes(backend.environment?.desktop))
                print(backend.environment.desktop);
        });
    `;
    for (const [desktop, args, expected, overrides] of [
        ['ubuntu:GNOME', ['--asdesktop'], 'gnome-desktop'],
        ['COSMIC', [], 'layer-shell-desktop\ncosmic'],
        ['vendor:COSMIC:GNOME', [], 'layer-shell-desktop\ncosmic'],
        ['sway:wlroots', [], 'layer-shell-desktop\nsway'],
        ['vendor:Sway:GNOME', [], 'layer-shell-desktop\nsway'],
        ['', [], 'layer-shell-desktop\nsway', {DESKTOP_SESSION: 'sway'}],
        ['', [], 'layer-shell-desktop\nsway', {SWAYSOCK: '/tmp/sway.sock'}],
        ['GNOME', [], 'gnome-desktop', {SWAYSOCK: '/tmp/sway.sock'}],
        ['Hyprland', ['-E'], 'layer-shell-desktop'],
        ['sway', ['--asdesktop'], 'layer-shell-desktop\nsway'],
        ['', ['--asdesktop'], 'layer-shell-desktop'],
        ['ubuntu:GNOME', [], 'gnome-desktop'],
        ['sway', [], 'layer-shell-desktop\nsway'],
        ['', [], 'layer-shell-desktop'],
        ['GNOME', ['--windowed'], 'standalone-window'],
        ['sway', ['-W'], 'standalone-window\nsway'],
        ['GNOME', ['-E', '--windowed'], 'standalone-window'],
        ['GNOME', ['--help'], 'standalone-window'],
        ['sway', ['--asdesktop', '--help'], 'standalone-window'],
    ]) {
        const result = spawnSync('gjs', ['-c', script, ...args], {
            cwd: path.join(__dirname, '..'),
            encoding: 'utf8',
            env: {
                ...process.env,
                XDG_CURRENT_DESKTOP: desktop,
                XDG_SESSION_DESKTOP: '',
                DESKTOP_SESSION: '',
                SWAYSOCK: '',
                ...overrides,
            },
        });
        if (result.error?.code === 'ENOENT') {
            t.skip('gjs is not installed');
            return;
        }
        assert.equal(result.status, 0, result.stderr);
        assert.equal(result.stdout.trim(), expected, desktop + result.stderr);
    }
});
