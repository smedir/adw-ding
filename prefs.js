
/* Desktop Icons GNOME Shell extension
 *
 * Copyright (C) 2022 Sundeep Mediratta (smedius@gmail.com)
 * Copyright (C) 2019 Sergio Costas (rastersoft@gmail.com)
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <http://www.gnu.org/licenses/>.
 */
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {ExtensionPreferences, gettext as _} from
    'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

const appID = 'com.desktop.ding';
const appPath = GLib.build_filenamev(['/', ...appID.split('.')]);
const action = 'changeDesktopIconSettings';

export default class dingPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const page = new Adw.PreferencesPage({
            title: _('Desktop Icons adw-ding'),
            icon_name: 'preferences-system-symbolic',
        });

        const group = new Adw.PreferencesGroup();

        const status = new Adw.StatusPage({
            title: _('Opening preferences…'),
        });

        group.add(status);
        page.add(group);
        window.add(page);

        const actions = Gio.DBusActionGroup.get(
            Gio.DBus.session, appID, appPath
        );

        // The initial list of actions arrives asynchronously.
        let timeout = 0;

        const open = () => {
            if (!actions.has_action(action) ||
                !actions.get_action_enabled(action))
                return;

            actions.activate_action(action, null);
            window.close();
        };

        const changed = actions.connect(`action-added::${action}`, open);

        const enabled = actions.connect(
            `action-enabled-changed::${action}`, open
        );

        window.connect('close-request', () => {
            actions.disconnect(changed);
            actions.disconnect(enabled);

            if (timeout)
                GLib.source_remove(timeout);

            return false;
        });

        timeout = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 2000, () => {
            timeout = 0;
            status.title = _('Preferences unavailable');

            status.description = _(
                'Start Desktop Icons adw-ding to access its preferences.'
            );

            return GLib.SOURCE_REMOVE;
        });

        open();
    }
}
