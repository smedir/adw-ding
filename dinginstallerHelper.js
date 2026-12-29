/* DING Installer Helper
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
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

Gio._promisify(Soup.Session.prototype, 'send_and_read_async');
Gio._promisify(Gio.Subprocess.prototype, 'wait_check_async');

const managers = [
    [['arch'], 'pacman', 'app-adw-ding-*.pkg.tar.zst', '-U', '--noconfirm'],
    [['debian', 'ubuntu'], 'apt', 'app-adw-ding_*.deb', 'install', '-y'],
    [['debian', 'ubuntu'], 'dpkg', 'app-adw-ding_*.deb', '-i'],
    [['fedora', 'rhel'], 'dnf', 'app-adw-ding-*.rpm', 'install', '-y'],
    [['fedora', 'rhel'], 'yum', 'app-adw-ding-*.rpm', 'install', '-y'],
    [
        ['suse', 'opensuse'], 'zypper', 'app-adw-ding-*.rpm',
        '--non-interactive', 'install',
    ],
];

/**
 * Select a native package manager available on this distribution.
 *
 * @returns {object|null} Native package configuration
 */
export function detectPackageManager() {
    if (!GLib.find_program_in_path('pkexec'))
        return null;

    const related = GLib.get_os_info('ID_LIKE') ?? '';
    const ids = [GLib.get_os_info('ID'), ...related.split(/\s+/)];

    for (const [family, command, pattern, ...args] of managers) {
        if (family.some(id => ids.includes(id)) &&
            GLib.find_program_in_path(command))
            return {command, pattern, args};
    }

    return null;
}

function globFiles(dir, pattern) {
    const entries = dir.enumerate_children('standard::name,standard::type',
        Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null);

    const files = [];

    try {
        let info;

        while ((info = entries.next_file(null))) {
            if (info.get_file_type() === Gio.FileType.REGULAR &&
                GLib.pattern_match_simple(pattern, info.get_name()))
                files.push(entries.get_child(info));
        }
    } finally {
        entries.close(null);
    }

    return files;
}

async function run(...argv) {
    const process = Gio.Subprocess.new(
        argv, Gio.SubprocessFlags.STDOUT_SILENCE
    );

    await process.wait_check_async(null);
}

async function download(url) {
    const session = new Soup.Session({timeout: 120});
    const message = Soup.Message.new('GET', url);

    const bytes = await session.send_and_read_async(
        message, GLib.PRIORITY_DEFAULT, null
    );

    if (message.status_code !== Soup.Status.OK || !bytes.get_size())
        throw new Error(`GitLab download failed (HTTP ${message.status_code})`);

    return bytes.get_data();
}

async function downloadLatestArtifacts(temp) {
    const api = 'https://gitlab.com/api/v4/projects/smedius%2Fdesktop-icons-ng';
    const info = await download(`${api}/releases/permalink/latest`);
    const tag = JSON.parse(new TextDecoder().decode(info)).tag_name;

    if (!/^Gtk4-\d+(\.\d+)*$/.test(tag))
        throw new Error('Unexpected GitLab release tag');

    const archive = temp.get_child('artifacts.zip').get_path();
    const project = 'https://gitlab.com/smedius/desktop-icons-ng';
    const url = `${project}/-/jobs/artifacts/${tag}/download?job=package`;
    GLib.file_set_contents(archive, await download(url));
    await run('unzip', '-q', archive, 'dist/*', '-d', temp.get_path());
    return temp.get_child('dist');
}

async function extractToExtensionFolder(dist, root) {
    const archive = dist.get_child('gtk4-ding@smedius.gitlab.com.zip');
    const staging = root.get_child(`.install-${GLib.uuid_string_random()}`);
    staging.make_directory(null);
    const stage = staging.get_path();

    try {
        await run('unzip', '-q', archive.get_path(), 'app/*', 'dependencies/*',
            'utils/*', 'locale/*', 'schemas/*', '-d', stage);

        const launcher = GLib.build_filenamev([stage, 'app', 'adw-ding.js']);

        if (!GLib.file_test(launcher, GLib.FileTest.IS_REGULAR) ||
            !GLib.file_test(launcher, GLib.FileTest.IS_EXECUTABLE)) {
            throw new Error(
                'The release ZIP has no executable app/adw-ding.js'
            );
        }

        const schemas = GLib.build_filenamev([stage, 'schemas']);
        await run('glib-compile-schemas', schemas);

        // Publish the executable only after all its resources are in place.
        const pending = staging.get_child('adw-ding.js');
        const destination = root.resolve_relative_path('app/adw-ding.js');

        Gio.File.new_for_path(launcher).move(
            pending, Gio.FileCopyFlags.NONE, null, null
        );

        const folders = ['app', 'dependencies', 'utils', 'locale', 'schemas'];

        for (const name of folders) {
            if (GLib.file_test(root.get_child(name).get_path(),
                GLib.FileTest.IS_SYMLINK))
                throw new Error(`Refusing to overwrite link: ${name}`);
        }

        const sources = folders.map(name => staging.get_child(name).get_path());
        await run('cp', '-a', '--', ...sources, root.get_path());

        pending.move(destination, Gio.FileCopyFlags.NONE, null, null);
    } finally {
        await run('rm', '-rf', '--', stage);
    }
}

/**
 * Install the latest GitLab release, with an optional local fallback.
 *
 * @param {Gio.File} root Extension directory
 * @param {object|null} manager Native package configuration
 * @param {Function} status Progress callback
 * @param {Function} confirmFallback Ask before switching to a local install
 * @returns {Promise<boolean>} Whether installation completed
 */
export async function installApp(root, manager, status, confirmFallback) {
    const temp = Gio.File.new_for_path(GLib.dir_make_tmp('ding-XXXXXX'));

    try {
        const dist = await downloadLatestArtifacts(temp);

        if (manager) {
            try {
                const packages = globFiles(dist, manager.pattern);

                if (packages.length !== 1) {
                    throw new Error(
                        `Expected one package matching ${manager.pattern}`
                    );
                }

                status(`Installing with ${manager.command}…`);

                await run(
                    'pkexec', manager.command, ...manager.args,
                    packages[0].get_path()
                );

                if (!GLib.file_test('/usr/bin/adw-ding',
                    GLib.FileTest.IS_EXECUTABLE) &&
                    !GLib.find_program_in_path('adw-ding')) {
                    throw new Error(
                        'Package installed but adw-ding was not found in PATH'
                    );
                }

                return true;
            } catch (e) {
                if (!await confirmFallback(e))
                    return false;
            }
        }

        status('Installing in the extension folder…');
        await extractToExtensionFolder(dist, root);
        return true;
    } finally {
        await run('rm', '-rf', '--', temp.get_path());
    }
}
