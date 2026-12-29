#!/usr/bin/env -S gjs -m

/* DING Installer
 *
 * Copyright (C) 2026 Sundeep Mediratta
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
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk?version=4.0';
import System from 'system';
import {detectPackageManager, installApp} from './dinginstallerHelper.js';

function ask(title, message, confirm) {
    const dialog = new Gtk.MessageDialog({
        text: title,
        secondary_text: message,
        modal: true,
    });

    dialog.add_button('Cancel', Gtk.ResponseType.CANCEL);
    dialog.add_button(confirm, Gtk.ResponseType.OK);

    return new Promise(resolve => {
        dialog.connect('response', (_, response) => {
            dialog.destroy();
            resolve(response === Gtk.ResponseType.OK);
        });

        dialog.present();
    });
}

async function runInstaller() {
    const script = Gio.File.new_for_uri(import.meta.url);
    const root = script.get_parent();
    const manager = detectPackageManager();

    const message = manager
        ? `Install system-wide using pkexec and ${manager.command}? ` +
            'If that fails, you can choose a local installation.'
        : 'Install the ZIP in this extension’s folder for your user only?';

    const proceed = await ask(
        'Download Desktop Icons NG from GitLab?', message, 'Download & Install'
    );

    if (!proceed)
        return 2;

    const progress = new Gtk.MessageDialog({
        text: 'Downloading Desktop Icons NG…',
        deletable: false,
    });

    progress.present();

    try {
        const installed = await installApp(root, manager, text => {
            progress.text = text;
        }, async error => {
            progress.hide();

            const confirmed = await ask(
                'System installation failed',
                `${error.message}\n\n` +
                    'Install the ZIP in this extension’s folder instead?',
                'Install locally'
            );

            progress.present();
            return confirmed;
        });

        return installed ? 0 : 2;
    } catch (e) {
        progress.hide();
        console.error(e);

        const open = await ask(
            'Installation failed', e.message, 'Open GitLab releases'
        );

        if (open) {
            Gio.AppInfo.launch_default_for_uri(
                'https://gitlab.com/smedius/desktop-icons-ng/-/releases', null
            );
        }

        return 1;
    } finally {
        progress.destroy();
    }
}

Gtk.init();
System.exit(await runInstaller());
