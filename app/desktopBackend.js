/* Adw.DING
 *
 * Copyright (C) 2022 - 2026 Sundeep Mediratta (smedius@gmail.com)
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, version 3 of the License.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <http://www.gnu.org/licenses/>.
 */
import {
    Gdk, GdkWayland, GLib, Gtk, Gtk4LayerShell
} from '../dependencies/gi.js';

import {
    GnomeMonitorManager,
    GtkWindowMonitorManager,
    GnomeDesktopHost,
    HyprlandWindowHost,
    TestWindowHost,
    ExplicitGridContent,
    AllocatedGridContent,
    LayerShellPinnedWidgetWindow
} from '../dependencies/localFiles.js';

export {
    GnomeDesktopBackend,
    HyprlandDesktopBackend,
    StandaloneWindowBackend,
    detectDesktopBackend
};

const GnomeDesktopBackend = {
    name: 'gnome-desktop',
    asDesktop: true,
    get component() {
        return {
            MonitorManager: GnomeMonitorManager,
            Host: GnomeDesktopHost,
            Content: ExplicitGridContent,
        };
    },
};

const StandaloneWindowBackend = {
    name: 'standalone-window',
    asDesktop: false,
    get component() {
        return {
            MonitorManager: GtkWindowMonitorManager,
            Host: TestWindowHost,
            Content: AllocatedGridContent,
        };
    },
};

const HyprlandDesktopBackend = {
    name: 'hyprland-desktop',
    asDesktop: true,
    get component() {
        return {
            MonitorManager: GtkWindowMonitorManager,
            Host: HyprlandWindowHost,
            Content: AllocatedGridContent,
            PinnedWidgetWindow: LayerShellPinnedWidgetWindow,
        };
    },
};

function detectDesktopEnvironment() {
    const desktopNames = (GLib.getenv('XDG_CURRENT_DESKTOP') ||
        GLib.getenv('XDG_SESSION_DESKTOP') || '').toLowerCase().split(':');

    const desktop = desktopNames.find(name =>
        name === 'hyprland' || name === 'gnome') ??
        (desktopNames[0] || 'unknown');

    let sessionType = GLib.getenv('XDG_SESSION_TYPE')?.toLowerCase();
    if (!sessionType) {
        if (GLib.getenv('WAYLAND_DISPLAY'))
            sessionType = 'wayland';
        else
            sessionType = GLib.getenv('DISPLAY') ? 'x11' : 'unknown';
    }

    return Object.freeze({desktop, sessionType});
}

/**
 * Select the desktop backend from startup arguments.
 *
 * @param {Array<string>} [argv] Command-line arguments passed to the app.
 * @returns {object|null} Backend and environment, or null if unavailable.
 */
function detectDesktopBackend(argv = []) {
    const environment = detectDesktopEnvironment();
    let backend = StandaloneWindowBackend;

    const helpRequested = argv.includes('-h') || argv.includes('--help');

    if (helpRequested)
        return backend;

    const asdesktop = argv.includes('-E') || argv.includes('--asdesktop');

    if (asdesktop) {
        if (environment.desktop === 'hyprland')
            backend = HyprlandDesktopBackend;
        else if (environment.desktop === 'gnome')
            backend = GnomeDesktopBackend;
    }

    console.log(
        `Detected the ${environment.desktop} desktop in a ` +
        `${environment.sessionType} session. ` +
        `Selected the ${backend.name} backend.`
    );

    if (backend === HyprlandDesktopBackend) {
        try {
            if (!Gtk4LayerShell)
                throw new Error('Hyprland desktop mode requires GTK4 Layer Shell');

            if (!Gtk.init_check() ||
                !(Gdk.Display.get_default() instanceof GdkWayland.WaylandDisplay))
                throw new Error('Hyprland desktop mode requires a Wayland display');

            if (!Gtk4LayerShell.get_protocol_version())
                throw new Error('The Wayland compositor does not support layer shell');

            if (!Gtk4LayerShell.is_supported())
                throw new Error('Use app/adw-ding to preload GTK4 Layer Shell');

            console.log('Hyprland layer shell is available');
        } catch (error) {
            console.error(`Hyprland desktop mode is not available: ${error.message}`);
            return null;
        }
    }

    return {...backend, environment};
}
