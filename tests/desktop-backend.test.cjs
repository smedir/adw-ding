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
            const expectOmarchy = backend.asDesktop && backend.environment?.isOmarchy;
            if (Boolean(backend.component?.OmarchyIntegration) !== Boolean(expectOmarchy))
                throw new Error('Unexpected Omarchy integration selection');
            if (backend.environment) {
                const {desktop, themeFile, isOmarchy} = backend.environment;
                const themes = ['gnome', 'hyprland', 'cosmic', 'sway'];
                const expected = themes.includes(desktop)
                    ? (isOmarchy ? 'omarchy' : desktop) + '.css' : null;
                if (themeFile !== expected)
                    throw new Error('Unexpected theme file: ' + themeFile);
            }
            print(backend.name);
            if (backend.environment?.desktop === 'hyprland')
                print('hyprland', backend.environment.isOmarchy);
            else if (backend.environment && backend.environment.isOmarchy !== false)
                throw new Error('Expected isOmarchy to be false outside Hyprland');
            if (['cosmic', 'sway'].includes(backend.environment?.desktop))
                print(backend.environment.desktop);
        });
    `;
    for (const [desktop, args, expected, overrides] of [
        ['ubuntu:GNOME', ['--asdesktop'], 'gnome-desktop'],
        ['vendor', [], 'layer-shell-desktop'],
        ['COSMIC', [], 'layer-shell-desktop\ncosmic'],
        ['vendor:COSMIC:GNOME', [], 'layer-shell-desktop\ncosmic'],
        ['sway:wlroots', [], 'layer-shell-desktop\nsway'],
        ['vendor:Sway:GNOME', [], 'layer-shell-desktop\nsway'],
        ['', [], 'layer-shell-desktop\nsway', {DESKTOP_SESSION: 'sway'}],
        ['', [], 'layer-shell-desktop\nsway', {SWAYSOCK: '/tmp/sway.sock'}],
        ['GNOME', [], 'gnome-desktop', {SWAYSOCK: '/tmp/sway.sock'}],
        ['Hyprland', ['-E'], 'layer-shell-desktop\nhyprland false'],
        ['vendor:Hyprland:GNOME', [], 'layer-shell-desktop\nhyprland true',
            {OMARCHY_PATH: '/usr/share/omarchy'}],
        ['', [], 'layer-shell-desktop\nhyprland true',
            {HYPRLAND_INSTANCE_SIGNATURE: 'test', OMARCHY_PATH: '/usr/share/omarchy'}],
        ['GNOME', [], 'gnome-desktop',
            {HYPRLAND_INSTANCE_SIGNATURE: 'test', OMARCHY_PATH: '/usr/share/omarchy'}],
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
                HYPRLAND_INSTANCE_SIGNATURE: '',
                OMARCHY_PATH: '',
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
