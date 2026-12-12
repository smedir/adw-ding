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
    GnomeMonitorManager,
    GtkWindowMonitorManager,
    GnomeDesktopHost,
    TestWindowHost,
    ExplicitGridContent,
    AllocatedGridContent
} from '../dependencies/localFiles.js';

export {
    GnomeDesktopBackend,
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

/**
 * Select the desktop backend from startup arguments.
 *
 * @param {Array<string>} [argv] Command-line arguments passed to the app.
 * @returns {object} Selected desktop backend definition.
 */
function detectDesktopBackend(argv = []) {
    if (argv.includes('-E') || argv.includes('--asdesktop'))
        return GnomeDesktopBackend;

    return StandaloneWindowBackend;
}
