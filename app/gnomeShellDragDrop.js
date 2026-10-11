/* DING: Desktop Icons New Generation for GNOME Shell
 *
 * Gtk4 Port Copyright (C) 2023 Sundeep Mediratta (smedius@gmail.com)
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
import {Gdk, Gio, GLib, DesktopAppInfo} from '../dependencies/gi.js';
import {_} from '../dependencies/gettext.js';
import {ShellDragTrace, TransferTrace} from '../dependencies/localFiles.js';

export {GnomeShellDrag};

const GnomeShellDrag = class {
    constructor(desktopManager) {
        this._DBusUtils = desktopManager.DBusUtils;
        this._destroyed = false;
        this._ownsShellCursor = false;
        this._traceCancellable = new Gio.Cancellable();
        TransferTrace.registerTransferTrace(this._traceCancellable, 'shell-drag-drop');

        if (!this._DBusUtils.RemoteExtensionControl.isAvailable) {
            ShellDragTrace.event(this, 'unavailable', {reason: 'extension-service-unavailable'});
            return;
        }

        this._desktopManager = desktopManager;
        this._dragManager = desktopManager.dragManager;
        this._dragItem = this._dragManager.dragItem;
        this._DesktopIconsUtil = desktopManager.DesktopIconsUtil;
        this._Enums = desktopManager.Enums;
        this._Prefs = desktopManager.Prefs;
        this._selectedFiles = desktopManager.getCurrentSelection();
        this._selectedFilesURI = desktopManager.getCurrentSelectionAsUri();
        this._dockSpringOpenFile = null;
        this._currentDesktopFileAppPath = null;
        this._dockSpringOpenTime = GLib.get_monotonic_time();
        this._dockSpringOpenComplete = false;
        ShellDragTrace.event(this, 'start', {selectionCount: this._selectedFilesURI?.length ?? 0});
        this._startMonitoringDockUriNavigation();
    }

    destroy() {
        if (this._destroyed)
            return;

        ShellDragTrace.event(this, 'destroy', {ownsCursor: this._ownsShellCursor, target: this._currentDesktopFileAppPath});
        this._destroyed = true;
        this._stopMonitoringDockUriNavigation();
        this._releaseShellDropCursor();
    }

    _startMonitoringDockUriNavigation() {
        // Careful, we have to and are calling an async function
        // in the timer, which will always return true,
        // therefore the function has to kill itself if
        // not killed by drag end...
        this._dockUriSpringTimerID = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            this._Enums.DND_SHELL_HOVER_POLL,
            async () => {
                try {
                    await this._dockUriSpringTimerFunction();
                } catch (e) {
                    ShellDragTrace.event(this, 'poll.error', {error: String(e)});
                    console.error(e);
                }
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    async _lookOffLeftEdgeForDrop(shellDropCoordinates) {
        const leftEdge = [...shellDropCoordinates];
        let shellDropTarget = null;

        // look upto 50 pixels away for a drop target,
        // off the drag cursor to the left, increment 10
        // 5 iterations
        for (let i = 0; i <= 50; i += 10) {
            leftEdge[0] -= i;

            shellDropTarget =
            // eslint-disable-next-line no-await-in-loop
                await this._DBusUtils.RemoteExtensionControl
                    .getDropTargetAppInfoDesktopFile(leftEdge)
                    .catch(e => console.error(e));

            ShellDragTrace.event(this, 'scan', {coordinates: [...leftEdge], target: shellDropTarget}, {verboseOnly: true});
            if (shellDropTarget === 'null')
                shellDropTarget = null;

            if (this._destroyed)
                return;

            if (shellDropTarget)
                break;
        }

        if (this._destroyed)
            return;

        let targetKind = shellDropTarget ? 'location' : 'none';
        if (shellDropTarget?.endsWith('.desktop'))
            targetKind = 'application';
        ShellDragTrace.event(this, 'app.target', {coordinates: shellDropCoordinates, target: shellDropTarget, targetKind}, {signature: shellDropTarget});
        this._currentDesktopFileAppPath = shellDropTarget;
        this._setShellDropCursor();
    }

    async _dockUriSpringTimerFunction() {
        if (this._destroyed)
            return GLib.SOURCE_REMOVE;

        // Failsafe kill the function - remove the timer if going on for
        // too long, default 30 seconds
        if (!this._dragItem ||
            (GLib.get_monotonic_time() - this._dockSpringOpenTime) >
            this._Enums.DND_SHELL_HOVER_POLL * 150000
        ) {
            ShellDragTrace.event(this, 'poll.stop', {reason: !this._dragItem ? 'no-drag-item' : 'failsafe-expired'});
            const stopID = this._dockUriSpringTimerID;
            this._dockUriSpringTimerID = 0;
            this._releaseShellDropCursor();

            if (stopID)
                GLib.Source.remove(stopID);
            return GLib.SOURCE_REMOVE;
        }

        const shellDropCoordinates =
            await this._DBusUtils.RemoteExtensionControl
                .getDropTargetCoordinates()
                .catch(e => console.error(e));

        if (this._destroyed)
            return GLib.SOURCE_REMOVE;

        await this._lookOffLeftEdgeForDrop(shellDropCoordinates);

        if (this._destroyed)
            return GLib.SOURCE_REMOVE;

        if (!this._currentDesktopFileAppPath ||
            !(this._currentDesktopFileAppPath.endsWith('Nautilus.desktop') ||
            this._currentDesktopFileAppPath.startsWith('file://') ||
            this._currentDesktopFileAppPath.startsWith('davs://'))
        )
            return GLib.SOURCE_CONTINUE;


        // On a URI, start hover timing and reset timer
        if (!this._dockSpringOpenFile) {
            this._dockSpringOpenFile = this._currentDesktopFileAppPath;
            this._dockSpringOpenTime = GLib.get_monotonic_time();
            ShellDragTrace.event(this, 'spring.arm', {target: this._dockSpringOpenFile, delay_ms: this._Enums.DND_HOVER_TIMEOUT});
            return GLib.SOURCE_CONTINUE;
        }

        // Open the URI, got here after hover timing started
        if (this._dockSpringOpenFile === this._currentDesktopFileAppPath &&
            !this._dockSpringOpenComplete &&
            ((GLib.get_monotonic_time() - this._dockSpringOpenTime) >
            this._Enums.DND_HOVER_TIMEOUT * 1000)
        ) {
            const context = Gdk.Display.get_default().get_app_launch_context();
            context.set_timestamp(Gdk.CURRENT_TIME);
            let uri;

            try {
                if (this._dockSpringOpenFile.endsWith('Nautilus.desktop'))
                    uri = this._desktopDir.get_uri();
                else
                    uri = this._dockSpringOpenFile;

                if (this._Prefs.openFolderOnDndHover)
                    Gio.AppInfo.launch_default_for_uri(uri, context);

                ShellDragTrace.event(this, 'spring.open', {target: uri, launched: !!this._Prefs.openFolderOnDndHover, reason: this._Prefs.openFolderOnDndHover ? 'hover-threshold' : 'preference-disabled'});
                this._dockSpringOpenComplete = true;
            } catch (e) {
                ShellDragTrace.event(this, 'spring.error', {target: uri, error: String(e)});
                console.error(
                    e, `Error opening ${uri} in GNOME Files: ${e.message}`
                );
            }
            return GLib.SOURCE_CONTINUE;
        }

        // URI is the same, window is opened, do nothing
        if (this._dockSpringOpenFile === this._currentDesktopFileAppPath &&
            this._dockSpringOpenComplete
        )
            return GLib.SOURCE_CONTINUE;

        // If still alive, window is opened and uri is changed, reset
        if (this._dockSpringOpenFile !== this._currentDesktopFileAppPath &&
            this._dockSpringOpenComplete
        ) {
            ShellDragTrace.event(this, 'spring.reset', {reason: 'target-changed', target: this._currentDesktopFileAppPath});
            this._dockSpringOpenFile = null;
            this._dockSpringOpenComplete = false;

            return GLib.SOURCE_CONTINUE;
        }

        return GLib.SOURCE_REMOVE;
    }

    _stopMonitoringDockUriNavigation() {
        const timerID = this._dockUriSpringTimerID;
        this._dockUriSpringTimerID = 0;
        this._currentDesktopFileAppPath = null;

        if (timerID)
            GLib.Source.remove(timerID);
    }

    _setShellDropCursor(cursor = null) {
        if (!this._DBusUtils.RemoteExtensionControl.isAvailable)
            return;

        if (cursor) {
            if (cursor === this._Enums.ShellDropCursor.DEFAULT)
                this._releaseShellDropCursor();
            else
                this._applyShellDropCursor(cursor);

            return;
        }

        if (!this._currentDesktopFileAppPath) {
            this._releaseShellDropCursor();

            return;
        }

        try {
            if (this._currentDesktopFileAppPath.endsWith('.desktop')) {
                const desktopFile =
                    DesktopAppInfo.new_from_filename(
                        GLib.build_filenamev(
                            [this._currentDesktopFileAppPath]
                        )
                    );

                if (!desktopFile) {
                    ShellDragTrace.event(this, 'app.compatibility', {target: this._currentDesktopFileAppPath, canOpen: false, reason: 'invalid-desktop-file'});
                    console.log(
                        'Could not parse desktopFile as a desktop file,' +
                        ' cannot set shell cursor'
                    );

                    this._applyShellDropCursor(
                        this._Enums.ShellDropCursor.NODROP
                    );

                    return;
                }

                let object =
                    this._DesktopIconsUtil
                    .checkAppOpensFileType(
                        desktopFile,
                        null,
                        this._selectedFiles[0].attributeContentType
                    );

                ShellDragTrace.event(this, 'app.compatibility', {target: this._currentDesktopFileAppPath, canOpen: !!object.canopenFile, contentType: this._selectedFiles[0].attributeContentType, openFolderOnDndHover: !!this._Prefs.openFolderOnDndHover});
                if (object.canopenFile) {
                    this._applyShellDropCursor(
                        this._Enums.ShellDropCursor.COPY
                    );

                    return;
                } else if (
                    this._currentDesktopFileAppPath
                    .endsWith('Nautilus.desktop') &&
                    this._Prefs.openFolderOnDndHover
                ) {
                    this._applyShellDropCursor(
                        this._Enums.ShellDropCursor.MOVE
                    );

                    return;
                } else {
                    this._applyShellDropCursor(
                        this._Enums.ShellDropCursor.NODROP
                    );
                }
            } else if (
                this._currentDesktopFileAppPath.startsWith('file://') ||
                this._currentDesktopFileAppPath.startsWith('davs://') ||
                this._currentDesktopFileAppPath.startsWith('trash://')
            ) {
                this._applyShellDropCursor(
                    this._Enums.ShellDropCursor.MOVE
                );

                return;
            } else {
                this._applyShellDropCursor(
                    this._Enums.ShellDropCursor.NODROP
                );

                return;
            }
        } catch (e) {
            ShellDragTrace.event(this, 'app.cursor.error', {error: String(e), target: this._currentDesktopFileAppPath});
            console.error(e,
                'Error reading desktop file. Cannot set shell Cursor'
            );
        }

        this._applyShellDropCursor(this._Enums.ShellDropCursor.NODROP);
    }

    _applyShellDropCursor(cursor) {
        ShellDragTrace.event(this, 'app.cursor', {cursor, target: this._currentDesktopFileAppPath});
        this._DBusUtils.RemoteExtensionControl.setDragCursor(cursor);
        this._ownsShellCursor = true;
    }

    _releaseShellDropCursor() {
        if (!this._ownsShellCursor)
            return;

        ShellDragTrace.event(this, 'app.cursor', {cursor: this._Enums.ShellDropCursor.DEFAULT, reason: 'release-owned-cursor'});
        this._DBusUtils.RemoteExtensionControl.setDragCursor(
            this._Enums.ShellDropCursor.DEFAULT
        );
        this._ownsShellCursor = false;
    }

    completeGnomeShellDrop() {
        try {
            const result = this._completeGnomeShellDrop();
            ShellDragTrace.event(this, 'drop.result', {accepted: result, destroyed: this._destroyed, target: this._currentDesktopFileAppPath});
            return result;
        } catch (error) {
            ShellDragTrace.event(this, 'drop.error', {error: String(error), target: this._currentDesktopFileAppPath});
            throw error;
        }
    }

    _completeGnomeShellDrop() {
        const shellDropTarget = this._currentDesktopFileAppPath;

        if (this._destroyed || !shellDropTarget)
            return false;

        if (shellDropTarget.endsWith('.desktop')) {
            try {
                const desktopFile =
                    DesktopAppInfo
                    .new_from_filename(
                        GLib.build_filenamev([shellDropTarget])
                    );

                if (!desktopFile) {
                    ShellDragTrace.event(this, 'drop.reject', {reason: 'invalid-desktop-file'});
                    console.log('Could not parse desktopFile as desktop file');

                    return false;
                }

                const object =
                    this._DesktopIconsUtil
                    .checkAppOpensFileType(
                        desktopFile,
                        null,
                        this._selectedFiles[0].attributeContentType
                    );

                if (object.canopenFile) {
                    const context =
                        Gdk.Display.get_default().get_app_launch_context();

                    context.set_timestamp(Gdk.CURRENT_TIME);

                    ShellDragTrace.event(this, 'drop.dispatch', {kind: 'application', target: shellDropTarget, files: TransferTrace.listPreview(this._selectedFilesURI)});
                    desktopFile.launch_uris_as_manager(
                        this._selectedFilesURI,
                        context,
                        GLib.SpawnFlags.SEARCH_PATH,
                        null,
                        null
                    );

                    this._setShellDropCursor(
                        this._Enums.ShellDropCursor.DEFAULT
                    );
                    return true;
                } else {
                    ShellDragTrace.event(this, 'drop.reject', {reason: 'application-cannot-open-type', contentType: this._selectedFiles[0].attributeContentType});
                    this._showAppCannotOpenError(object.Appname);

                    return false;
                }
            } catch (e) {
                ShellDragTrace.event(this, 'drop.error', {error: String(e), target: shellDropTarget});
                console.error(e,
                    'Error reading desktop file. Cannot launch application.'
                );

                return false;
            }
        }

        if (shellDropTarget === 'trash:///') {
            ShellDragTrace.event(this, 'drop.dispatch', {kind: 'trash', selectionCount: this._selectedFilesURI?.length ?? 0});
            this._desktopManager.mainApp.activate_action('movetotrash', null);
            this._setShellDropCursor(this._Enums.ShellDropCursor.DEFAULT);

            return true;
        }

        if (shellDropTarget.startsWith('file:///') ||
             shellDropTarget.startsWith('davs://')
        ) {
            const diagnostics = TransferTrace.transferIdentity(null, this._traceCancellable);
            ShellDragTrace.event(this, 'drop.dispatch', {kind: 'files', target: shellDropTarget, ...diagnostics});
            void this._desktopManager.dropOperations.copyOrMoveUris(
                this._selectedFilesURI,
                shellDropTarget,
                diagnostics,
                {}
            )
            .catch(e => console.error(e));
            this._setShellDropCursor(this._Enums.ShellDropCursor.DEFAULT);

            return true;
        }

        return false;
    }

    _showAppCannotOpenError(Appname) {
        const timeout = 3000; // In ms

        this._desktopManager.showError(
            _('Could not open File'),
            _('$appName$ can not open files of this Type!')
            .replace('$appName$', Appname),
            null,
            timeout
        );

        return false;
    }

    get _desktopDir() {
        return this._desktopManager.desktopDir;
    }
};
