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
import {Gio, GLib, Gtk} from '../dependencies/gi.js';
import {
    detectPackageManager,
    downloadLatestArtifacts,
    extractToExtensionFolder,
    installPackage,
    downloadAndSave,
    getAppPath
} from './dinginstallerHelper.js';
import * as FileUtils from '../utils/fileUtils.js';

const extensionId = 'gtk4-ding@smedius.gitlab.com';

Gio._promisify(Gio.AppInfo, 'launch_default_for_uri_async');
Gio._promisify(Gio.Subprocess.prototype, 'wait_async');
Gio._promisify(Gio.Subprocess.prototype, 'wait_check_async');

/**
 * Show confirmation dialog
 *
 * @returns {Promise<boolean>} - true if user confirms, false if cancelled
 */
async function showConfirmationDialog() {
    const dialog = new Gtk.Dialog({
        title: 'Install Desktop Icons NG',
        modal: true,
        window_position: Gtk.WindowPosition.CENTER_ON_PARENT,
    });

    dialog.set_default_size(400, 200);

    const content = dialog.get_content_area();

    const vbox = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL,
        spacing: 12,
        margin: 12,
    });

    const icon = new Gtk.Image({
        icon_name: 'computer-apps',
        pixel_size: 64,
        halign: Gtk.Align.CENTER,
    });

    const label = new Gtk.Label({
        label: '<b>Desktop Icons NG app not found</b>\n\nThis extension will now download and install the full app package from GitLab.\n\nSize: ~1.5-2MB\nUses package manager if available, otherwise extracts to extension folder.\n\n<b>Proceed?</b>',
        use_markup: true,
        wrap: true,
        xalign: 0,
    });

    vbox.append(icon);
    vbox.append(label);

    dialog.add_button('Cancel', Gtk.ResponseType.CANCEL);
    dialog.add_button('Download & Install', Gtk.ResponseType.OK);

    content.append(vbox);

    const response = await new Promise(resolve => {
        dialog.connect('response', (dlg, resp) => {
            resolve(resp);
            dlg.destroy();
        });
        dialog.show();
    });

    return response === Gtk.ResponseType.OK;
}

/**
 * Show progress dialog
 *
 * @param {string} message - Message to display
 * @returns {Promise<void>}
 */
async function showProgressDialog(message) {
    const dialog = new Gtk.Dialog({
        title: 'Installing...',
        modal: true,
        window_position: Gtk.WindowPosition.CENTER_ON_PARENT,
    });

    dialog.set_default_size(300, 100);

    const content = dialog.get_content_area();

    const vbox = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL,
        spacing: 12,
        margin: 12,
    });

    const spinner = new Gtk.Spinner({
        active: true,
        pixel_size: 32,
        halign: Gtk.Align.CENTER,
    });

    const statusLabel = new Gtk.Label({
        label: message,
        wrap: true,
        xalign: 0,
    });

    vbox.append(spinner);
    vbox.append(statusLabel);

    content.append(vbox);
    dialog.show();

    // Wait a bit to show the dialog
    await new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 500, () => {
        dialog.destroy();
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
}

/**
 * Show error dialog
 *
 * @param {string} message - Error message
 * @returns {Promise<void>}
 */
async function showErrorDialog(message) {
    const dialog = new Gtk.Dialog({
        title: 'Installation Failed',
        modal: true,
        window_position: Gtk.WindowPosition.CENTER_ON_PARENT,
    });

    dialog.set_default_size(400, 200);

    const content = dialog.get_content_area();

    const vbox = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL,
        spacing: 12,
        margin: 12,
    });

    const icon = new Gtk.Image({
        icon_name: 'dialog-error',
        pixel_size: 48,
        halign: Gtk.Align.CENTER,
    });

    const label = new Gtk.Label({
        label: message,
        wrap: true,
        xalign: 0,
    });

    const manualLabel = new Gtk.Label({
        label: '\nIf automatic install fails, please:\n1. Download from https://gitlab.com/smedius/desktop-icons-ng/-/releases\n2. Install using your package manager\n3. Launch adw-ding',
        wrap: true,
        xalign: 0,
    });

    const websiteButton = new Gtk.Button({
        label: 'Open Website',
        halign: Gtk.Align.CENTER,
    });

    websiteButton.connect('clicked', async () => {
        await Gio.AppInfo.launch_default_for_uri_async(
            'https://gitlab.com/smedius/desktop-icons-ng/-/releases',
            null
        );
    });

    vbox.append(icon);
    vbox.append(label);
    vbox.append(manualLabel);
    vbox.append(websiteButton);

    dialog.add_button('OK', Gtk.ResponseType.OK);

    content.append(vbox);
    dialog.show();

    await new Promise(resolve => {
        dialog.connect('response', (dlg, resp) => {
            dlg.destroy();
            resolve();
        });
    });
}

/**
 * Show success dialog
 *
 * @returns {Promise<void>}
 */
async function showSuccessDialog() {
    const dialog = new Gtk.Dialog({
        title: 'Installation Complete',
        modal: true,
        window_position: Gtk.WindowPosition.CENTER_ON_PARENT,
    });

    dialog.set_default_size(300, 100);

    const content = dialog.get_content_area();

    const vbox = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL,
        spacing: 12,
        margin: 12,
    });

    const icon = new Gtk.Image({
        icon_name: 'dialog-ok',
        pixel_size: 48,
        halign: Gtk.Align.CENTER,
    });

    const label = new Gtk.Label({
        label: 'Installation complete!\n\nThe app will be available on next run.',
        wrap: true,
        xalign: 0,
    });

    vbox.append(icon);
    vbox.append(label);

    dialog.add_button('OK', Gtk.ResponseType.OK);

    content.append(vbox);
    dialog.show();

    await new Promise(resolve => {
        dialog.connect('response', (dlg, resp) => {
            dlg.destroy();
            resolve();
        });
    });
}

/**
 * Install app using package manager or fallback to extraction
 *
 * @param {string} extensionDirPath - Extension directory path
 * @returns {Promise<void>}
 */
async function installApp(extensionDirPath) {
    const cancellable = new Gio.Cancellable();
    const extensionDir = Gio.File.new_for_path(extensionDirPath);

    try {
        // Show progress
        await showProgressDialog('Downloading latest release info...');

        // Download artifacts
        const zipPath = await downloadLatestArtifacts(cancellable);

        // Detect distribution and package manager
        const pm = detectPackageManager();

        if (pm) {
            // Find the package in the ZIP
            const tempDir = GLib.Dir.open_tmp();
            const extractDir = Gio.File.new_for_path(tempDir).get_child('packages');

            try {
                GLib.mkdir_with_parents(extractDir.get_path(), 0o755);
                await extractToExtensionFolder(zipPath, extractDir, cancellable);

                // Get the package file path
                const packageFile = extractDir.get_child(`app-adw-ding_*.${pm.format}`);
                const packages = FileUtils.globFiles(extractDir, `app-adw-ding_*.${pm.format}`);
                if (packages.length === 0)
                    throw new Error(`Package file not found: app-adw-ding_*.${pm.format}`);

                const pkgPath = packages[0].get_path();

                // Show progress
                await showProgressDialog(`Installing with ${pm.cmd}...`);

                // Install via package manager
                await installPackage(pkgPath, pm.type, cancellable);

                console.log('Installation successful via package manager');
            } finally {
                try {
                    GLib.remove(tempDir);
                } catch (e) {
                    // Ignore cleanup errors
                }
            }
        } else {
            // No package manager, extract to extension folder
            await showProgressDialog('Extracting to extension folder...');

            await extractToExtensionFolder(zipPath, extensionDir, cancellable);

            console.log('Installation successful via extraction');
        }

        // Verify installation
        const appPath = getAppPath();
        if (!appPath)
            console.warn('App not found in expected locations');
        else
            console.log('App installed at:', appPath);
    } catch (e) {
        console.error('Installation failed:', e.message);
        const errorMsg = e.message.includes('cancelled') || e.message.includes('cancellable')
            ? 'Installation cancelled by user'
            : `Installation failed: ${e.message}\n\nPlease try again or install manually.`;
        await showErrorDialog(errorMsg);
        throw e;
    }
}

/**
 * Main entry point
 */
async function main() {
    // Get extension directory from command line or environment
    const args = GLib.getenv('DING_INSTALLER_ARGS');
    const extensionDir = args ? args.split(':')[0] : null;

    if (!extensionDir) {
        // Try to find extension directory
        const home = GLib.get_user_data_dir();
        const extensionPath = `${home}/gnome-shell/extensions/${extensionId}`;
        if (GLib.file_test(extensionPath, GLib.FileTest.IS_DIR)) {
            // Not implemented - just exit
            return 0;
        }
        console.error('Extension directory not found');
        return 1;
    }

    try {
        if (!await showConfirmationDialog()) {
            console.log('Installation cancelled by user');
            return 0;
        }

        await installApp(extensionDir);

        await showSuccessDialog();
        return 0;
    } catch (e) {
        console.error('Main failed:', e.message);
        return 1;
    }
}

main().then(() => {
    Gtk.main_quit();
}).catch(e => {
    console.error('Fatal error:', e);
    Gtk.main_quit();
});

Gtk.main();
