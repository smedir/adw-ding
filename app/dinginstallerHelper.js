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
import {Gio, GLib} from '../dependencies/gi.js';
import * as WebUtils from './utils/webutils.js';

export {
    detectPackageManager,
    downloadLatestArtifacts,
    extractArtifacts,
    installPackage
};

/**
 * Parse /etc/os-release and return distribution info
 *
 * @returns {{id: string, idLike: string[]}}
 */
function detectDistribution() {
    try {
        const [content] = GLib.file_get_contents('/etc/os-release');
        const text = new TextDecoder().decode(content);
        const lines = text.split('\n');
        const result = {id: '', idLike: []};

        for (const line of lines) {
            const [key, value] = line.split('=');
            if (!key)
                continue;
            const val = value.replace(/["']/g, '').trim();
            if (key === 'ID')
                result.id = val.toLowerCase();
            else if (key === 'ID_LIKE')
                result.idLike = val.split(',').map(s => s.trim().toLowerCase());
        }

        return result;
    } catch (e) {
        console.error('Failed to read /etc/os-release:', e.message);
        return {id: 'unknown', idLike: []};
    }
}

/**
 * Detect available package manager based on distribution
 *
 * @returns {{type: string, cmd: string, packageFormat: string} | null}
 */
function detectPackageManager() {
    const distro = detectDistribution();

    // Check for Arch-based (ID_LIKE=arch or ID=arch)
    if (distro.idLike.includes('arch') || distro.id === 'arch') {
        if (GLib.find_program_in_path('pacman'))
            return {type: 'pacman', cmd: 'pacman', format: '.pkg.tar.zst'};
        if (GLib.find_program_in_path('yay'))
            return {type: 'yay', cmd: 'yay', format: '.pkg.tar.zst'};
        if (GLib.find_program_in_path('paru'))
            return {type: 'paru', cmd: 'paru', format: '.pkg.tar.zst'};
    }

    // Check for Debian/Ubuntu
    if (distro.idLike.includes('debian') || distro.id === 'ubuntu' || distro.id === 'debian') {
        if (GLib.find_program_in_path('apt'))
            return {type: 'apt', cmd: 'apt', format: '.deb'};
        if (GLib.find_program_in_path('dpkg'))
            return {type: 'dpkg', cmd: 'dpkg', format: '.deb'};
    }

    // Check for Fedora/RHEL
    if (distro.idLike.includes('fedora') || distro.id === 'fedora' || distro.id === 'rhel') {
        if (GLib.find_program_in_path('dnf'))
            return {type: 'dnf', cmd: 'dnf', format: '.rpm'};
        if (GLib.find_program_in_path('yum'))
            return {type: 'yum', cmd: 'yum', format: '.rpm'};
    }

    // Check for openSUSE - uses zypper to install RPM packages
    if (distro.idLike.includes('suse') || distro.id === 'suse' || distro.id === 'opensuse') {
        if (GLib.find_program_in_path('zypper'))
            return {type: 'zypper', cmd: 'zypper', format: '.rpm'};
    }


    return null;
}

/**
 * Download latest artifacts from GitLab
 *
 * @param {Gio.Cancellable} [cancellable]
 * @returns {Promise<{zipPath: Gio.File}>} Path to downloaded ZIP
 */
async function downloadLatestArtifacts(cancellable = null) {
    const releasesUrl = 'https://gitlab.com/api/v4/projects/smedius%2Fdesktop-icons-ng/releases';
    let releaseInfo;

    try {
        const response = await WebUtils.downloadBytes(releasesUrl, 30, cancellable);
        releaseInfo = JSON.parse(new TextDecoder().decode(response.bytes.get_data()));
    } catch (e) {
        throw new Error('Could not fetch latest release information');
    }

    if (!releaseInfo || releaseInfo.length === 0)
        throw new Error('No releases found');


    const latestRelease = releaseInfo[0];
    const tag = latestRelease.tag_name;
    console.log(`Latest release: ${tag}`);

    const artifactsUrl = `https://gitlab.com/smedius/desktop-icons-ng/-/jobs/artifacts/${tag}/download?job=package`;

    const downloadDir = GLib.Dir.open_tmp();
    const zipPath = Gio.File.new_for_path(downloadDir).get_child('artifacts.zip');

    await WebUtils.downloadBytes(artifactsUrl, 120, cancellable);

    return zipPath;
}

/**
 * Extract artifacts ZIP to a directory
 *
 * @param {Gio.File} zipPath - Path to downloaded ZIP
 * @param {Gio.File} extractDir - Directory to extract to
 * @param {Gio.Cancellable} [cancellable]
 */
async function extractArtifacts(zipPath, extractDir, cancellable = null) {
    const subprocess = new Gio.Subprocess({
        argv: ['unzip', '-o', zipPath.get_path(), '-d', extractDir.get_path()],
        flags: Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE,
    });

    try {
        await new Promise((resolve, reject) => {
            subprocess.communicate_utf8_async(
                null,
                cancellable,
                (_proc, result) => {
                    try {
                        const [, stdout, stderr] = subprocess.communicate_utf8_finish(result);
                        if (subprocess.get_if_exited() && subprocess.get_exit_status() === 0) {
                            resolve();
                        } else {
                            const error = stderr?.trim() || stdout?.trim() || 'Extraction failed';
                            reject(new Error(error));
                        }
                    } catch (e) {
                        reject(e);
                    }
                }
            );
        });
    } catch (e) {
        console.error('Extraction failed:', e.message);
        throw e;
    }
}

/**
 * Install package using package manager
 *
 * @param {string} packagePath - Path to package file
 * @param {string} packageType - Package type (apt, dpkg, dnf, pacman, zypper)
 * @param {Gio.Cancellable} [cancellable]
 */
async function installPackage(packagePath, packageType, cancellable = null) {
    let cmd;
    switch (packageType) {
    case 'apt':
        cmd = ['pkexec', 'apt', 'download', packagePath];
        break;
    case 'dpkg':
        cmd = ['pkexec', 'dpkg', '-i', packagePath];
        break;
    case 'dnf':
        cmd = ['pkexec', 'dnf', 'install', '-y', packagePath];
        break;
    case 'zypper':
        cmd = ['pkexec', 'zypper', '--non-interactive', 'install', packagePath];
        break;
    case 'pacman':
        cmd = ['pkexec', 'pacman', '-U', '--noconfirm', packagePath];
        break;
    default:
        throw new Error(`Unknown package type: ${packageType}`);
    }

    const subprocess = new Gio.Subprocess({
        argv: cmd,
        flags: Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE,
    });

    try {
        await new Promise((resolve, reject) => {
            subprocess.communicate_utf8_async(
                null,
                cancellable,
                (_proc, result) => {
                    try {
                        const [, stdout, stderr] = subprocess.communicate_utf8_finish(result);
                        if (subprocess.get_if_exited() && subprocess.get_exit_status() === 0) {
                            resolve();
                        } else {
                            const error = stderr?.trim() || stdout?.trim() || 'Installation failed';
                            reject(new Error(error));
                        }
                    } catch (e) {
                        reject(e);
                    }
                }
            );
        });
    } catch (e) {
        console.error('Installation failed:', e.message);
        throw e;
    }
}

/**
 * Download and save a file from URL
 *
 * @param {string} url - URL to download from
 * @param {Gio.File} dest - Destination file
 * @param {number} timeout - Timeout in seconds
 * @param {Gio.Cancellable} [cancellable]
 */
async function downloadAndSave(url, dest, timeout = 60, cancellable = null) {
    const {message, bytes} = await WebUtils.downloadBytes(url, timeout, cancellable);
    await WebUtils.writeBytesToFile(dest, bytes, cancellable);
    return dest;
}

/**
 * Extract artifacts ZIP to extension folder, installing alongside bundled app
 *
 * @param {Gio.File} zipPath - Path to downloaded ZIP
 * @param {Gio.File} extensionDir - Extension directory
 * @param {Gio.Cancellable} [cancellable]
 */
async function extractToExtensionFolder(zipPath, extensionDir, cancellable = null) {
    const tempDir = GLib.Dir.open_tmp();
    const extractDir = Gio.File.new_for_path(tempDir).get_child('extract');

    try {
        GLib.mkdir_with_parents(extractDir.get_path(), 0o755);

        await extractArtifacts(zipPath, extractDir, cancellable);

        // Get the app-adw-ding directory from extracted artifacts
        const appDir = extractDir.get_child('app-adw-ding');
        if (!appDir.query_exists(null))
            throw new Error('Extracted archive does not contain app-adw-ding directory');


        // Copy to extension folder (alongside bundled app)
        const destDir = extensionDir.get_child('app');
        const installedApp = destDir.get_child('adw-ding');

        // Use shell command to copy (preserves symlinks)
        const subprocess = new Gio.Subprocess({
            argv: ['cp', '-r', `${appDir.get_path()}/.`, `${destDir.get_path()}/`],
            flags: Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE,
        });

        await new Promise((resolve, reject) => {
            subprocess.communicate_utf8_async(
                null,
                cancellable,
                (_proc, result) => {
                    try {
                        const [, stdout, stderr] = subprocess.communicate_utf8_finish(result);
                        if (subprocess.get_if_exited() && subprocess.get_exit_status() === 0) {
                            resolve();
                        } else {
                            const error = stderr?.trim() || stdout?.trim() || 'Copy failed';
                            reject(new Error(error));
                        }
                    } catch (e) {
                        reject(e);
                    }
                }
            );
        });

        console.log('App installed to:', installedApp.get_path());
    } finally {
        try {
            GLib.remove(tempDir);
        } catch (e) {
            // Ignore cleanup errors
        }
    }
}

/**
 * Get path to installed app (after successful installation)
 *
 * @returns {string} - Path to adw-ding executable or null
 */
function getAppPath() {
    // Check system paths first
    let path = GLib.find_program_in_path('adw-ding');
    if (path)
        return path;

    // Check ~/.local/bin
    const localBin = GLib.build_filenamev([GLib.get_home_dir(), '.local', 'bin', 'adw-ding']);
    if (GLib.file_test(localBin, GLib.FileTest.IS_REGULAR))
        return localBin;

    return null;
}
