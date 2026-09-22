/* eslint-disable no-await-in-loop -- Consume drop representations sequentially before finish. */
/* DING: Desktop Icons New Generation for GNOME Shell
 *
 * Adw/Gtk4 Port Copyright (C) 2025 Sundeep Mediratta (smedius@gmail.com)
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

import {Gtk, Gdk, Gio, GLib, GdkPixbuf} from '../dependencies/gi.js';
import {_} from '../dependencies/gettext.js';
import {WebUtils} from '../dependencies/localFiles.js';


export {DragManager};

/**
 * Keep one drop offer for the Gdk.Drop shared by a drag operation's signals.
 */
const DropSession = class {
    constructor(manager, onURIListResolved = () => {}) {
        this._manager = manager;
        this._onURIListResolved = onURIListResolved;
        this._handleURIListResolved = this._handleURIListResolved.bind(this);
        this._currentDropOffer = null;
        this._destroyed = false;
    }

    getDropOffer(drop) {
        if (this._currentDropOffer?.drop === drop)
            return this._currentDropOffer;

        if (this._currentDropOffer) {
            this._currentDropOffer.cancellable.cancel();
            this._currentDropOffer.hovering = false;
        }

        const dropOffer = this._manager.createDropOffer(drop);
        this._currentDropOffer = dropOffer;
        this._manager.resolveURIListOffer(
            dropOffer,
            this._handleURIListResolved
        );
        return dropOffer;
    }

    leave(drop) {
        if (this._currentDropOffer?.drop !== drop)
            return;

        this._currentDropOffer.hovering = false;
        if (!this._currentDropOffer.processingDrop)
            this.finish(drop);
    }

    finish(drop) {
        if (this._currentDropOffer?.drop !== drop)
            return;

        this._currentDropOffer.hovering = false;
        this._currentDropOffer.cancellable.cancel();
        this._currentDropOffer = null;
    }

    destroy() {
        if (this._destroyed)
            return;

        if (this._currentDropOffer) {
            this._currentDropOffer.hovering = false;
            this._currentDropOffer.cancellable.cancel();
        }
        this._currentDropOffer = null;
        this._onURIListResolved = null;
        this._manager = null;
        this._destroyed = true;
    }

    _handleURIListResolved(dropOffer) {
        if (this._destroyed || this._currentDropOffer !== dropOffer)
            return;

        this._onURIListResolved?.(dropOffer);
    }
};

const DragManager = class {
    constructor(desktopManager) {
        this._desktopManager = desktopManager;
        this._mainApp = this._desktopManager.mainApp;
        this._FileUtils = desktopManager.FileUtils;
        this._DesktopIconsUtil = desktopManager.DesktopIconsUtil;
        this._DBusUtils = desktopManager.DBusUtils;
        this._Prefs = desktopManager.Prefs;
        this._GnomeShellDragDrop = this._desktopManager.GnomeShellDragDrop;
        this._Enums = this._desktopManager.Enums;
        this._dbusManager = this._desktopManager.dbusManager;
        this._pendingDropFiles = {};
        this._pendingSelfCopyFiles = {};
        this.pointerX = 0;
        this.pointerY = 0;
        this._dragList = null;
        this.dragItem = null;
        this.rubberBand = false;
        this.localDragOffset = [0, 0];
    }

    // Drag and Drop local Methods

    _saveCurrentFileCoordinatesForUndo(fileList = null) {
        if (this._Prefs.keepArranged || this._Prefs.keepStacked)
            return;

        this._pendingDropFiles = {};
        this._pendingSelfCopyFiles = {};

        fileList = fileList ? fileList : this.currentSelection;

        if (!fileList)
            return;

        fileList.forEach(f => {
            const savedCoordinates = [
                ...f.savedCoordinates,
                ...f.normalCoordinates,
                f.monitorIndex,
            ];
            this._pendingSelfCopyFiles[f.fileName] = savedCoordinates;
        });
    }

    _makeFileSystemLinks(fileList, destination) {
        let gioDestination = Gio.File.new_for_uri(destination);
        fileList.forEach(file => {
            const fileGio = Gio.File.new_for_uri(file);
            const baseNameParts =
                this._DesktopIconsUtil.getFileExtensionOffset(
                    fileGio.get_basename()
                );
            let i = 0;
            let newSymlinkName = fileGio.get_basename();
            let checkSymlinkGio;

            do {
                checkSymlinkGio =
                    Gio.File.new_build_filenamev(
                        [gioDestination.get_path(), newSymlinkName]
                    );

                try {
                    checkSymlinkGio.make_symbolic_link(
                        GLib.build_filenamev([fileGio.get_path()]),
                        null
                    );
                    break;
                } catch (e) {
                    if (e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.EXISTS)) {
                        i += 1;
                        newSymlinkName =
                            `${baseNameParts.basename}` +
                            `${i}${baseNameParts.extension}`;
                    } else {
                        console.error(e, 'Error making file-system links');
                        const header = _('Making SymLink Failed');
                        const text = _('Could not create symbolic link');
                        this._dbusManager.doNotify(header, text);
                        break;
                    }
                }
            } while (true);
        });
    }

    _isValidURL(text) {
        try {
            const uri = GLib.Uri.parse(text, GLib.UriFlags.NONE);
            const scheme = uri.get_scheme()?.toLowerCase();

            if (!['http', 'https', 'ftp', 'rtsp', 'mms'].includes(scheme))
                return false;

            return !!uri.get_host();
        } catch (e) {
            return false;
        }
    }

    async _detectURLorText(dropData, dropCoordinates) {
        const text = dropData.toString();

        if (text === '')
            return;

        if (this._isValidURL(text)) {
            await this._writeURLlinktoDesktop(text, dropCoordinates);
            return;
        }

        await this._writeDraggedTextToDesktop(text, dropCoordinates);
    }

    async _writeDraggedTextToDesktop(text, dropCoordinates) {
        const now = Date().valueOf().split(' ').join('').replace(/:/g, '-');
        const filename = `Dragged Text-${now}`;
        await this._DesktopIconsUtil.writeTextFileToPath(
            text,
            this._desktopDir,
            filename,
            dropCoordinates
        );
    }

    async _writeURLlinktoDesktop(link, dropCoordinates) {
        const filename = GLib.Uri.parse(link, GLib.UriFlags.NONE).get_host();
        await this._writeHTMLTypeLink(filename, link, dropCoordinates);
    }


    _writeHTMLTypeLink(filename, link, dropCoordinates, iconURI = null) {
        return this._DesktopIconsUtil.createLinkFile(
            this._desktopDir,
            {url: link, title: filename},
            dropCoordinates,
            iconURI
        );
    }

    async onBrowserDrop(data, coordinates) {
        const iconURI = await this._DesktopIconsUtil.saveLinkIcon(data.icon);
        for (const link of data.links) {
            // Serialize creation so duplicate titles receive predictable suffixes.
            // eslint-disable-next-line no-await-in-loop
            await this._writeHTMLTypeLink(
                link.title,
                link.url,
                coordinates,
                iconURI
            );
        }
    }

    onFileContentDrop(data, coordinates) {
        return this._DesktopIconsUtil.createContentFile(
            this._desktopDir,
            data,
            coordinates
        );
    }

    _startGnomeShellDrag() {
        if (!this.localDrag &&
            this.dragItem &&
            !this.gnomeShellDrag
        ) {
            this.gnomeShellDrag =
                new this._GnomeShellDragDrop
                    .GnomeShellDrag(this._desktopManager);
        }
    }

    _stopGnomeShellDrag() {
        this.gnomeShellDrag?.destroy();
        this.gnomeShellDrag = null;
    }

    _positiveOffsetGridAim(xGlobalDestination, yGlobalDestination) {
    // Find the grid where the destination lies and aim towards the positive
    // side, middle of grid to ensure drop in the grid
        let xbias = 0;
        let ybias = 0;
        for (let desktop of this._desktops) {
            if (desktop.coordinatesBelongToThisGrid(
                xGlobalDestination,
                yGlobalDestination)) {
                xbias = desktop._elementWidth / 2;
                ybias = desktop._elementHeight / 2;
                break;
            }
        }
        return [xGlobalDestination + xbias, yGlobalDestination + ybias];
    }

    async _getFsId(file) {
    /**
     * Returns filesystem id of file or null if file does not exist
     *
     * @param {file} Gio.File
     * @returns {str} filesystem ID of file or null
     */
        const info =
            await file.query_info_async(
                'id::filesystem',
                Gio.FileQueryInfoFlags.NONE,
                GLib.PRIORITY_DEFAULT,
                null
            ).catch(
                e => {
                    if (e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
                        return null;
                    throw e;
                }
            );

        if (info == null)
            return null;

        return info.get_attribute_string('id::filesystem');
    }

    async _desktopFsId() {
        const desktopFsId = await this._getFsId(this._desktopDir);

        return desktopFsId;
    }

    async _fileIsOnDesktopFileSystem(file) {
    /**
     * Checks to see if file is on the same filesystem as the Desktop Folder
     * Consider trash:// URI to be in the same folder as the Desktop
     * This forces a move from Trash instead of copy
     *
     * @param {file} Gio.File
     * @returns {boolean} if the file is on the same filesystem as Desktop
     * @returns {null} if the file does not exist
     */
        const fileSystemID = await this._getFsId(file);
        if (fileSystemID == null)
            return null;
        if (fileSystemID.startsWith('trash'))
            return true;
        const desktopFileSystemID = await this._desktopFsId();
        if (fileSystemID === desktopFileSystemID)
            return true;
        return false;
    }

    _drawRubberBand() {
        for (let grid of this._desktops)
            grid.updateOverlay();
    }

    // Global Methods
    // *******************************************************

    // Drag Preperation

    fillDragDataGet(target) {
        const fileList = this.currentSelection;
        if (!fileList)
            return null;

        let uriList = '';
        let pathList = '';

        switch (target) {
        case this._Enums.DndTargetInfo.GNOME_ICON_LIST:
            for (let fileItem of fileList) {
                uriList += fileItem.uri;
                const coordinates = fileItem.getCoordinates();
                if (coordinates !== null) {
                    uriList += `\r
                    ${coordinates[0]}:
                    ${coordinates[1]}:
                    ${coordinates[2] - coordinates[0] + 1}:
                    ${coordinates[3] - coordinates[1] + 1}`;
                }
                uriList += '\r\n';
            }
            return uriList;
        case this._Enums.DndTargetInfo.DING_ICON_LIST:
        case this._Enums.DndTargetInfo.TEXT_URI_LIST:
            uriList = fileList.map(f => f.uri).join('\r\n');
            uriList += '\r\n';
            return uriList;
        case this._Enums.DndTargetInfo.TEXT_PLAIN:
            pathList = fileList.map(f => f.path).join('n');
            pathList += '\n';
            return pathList;
        }
        return null;
    }

    makeFileListFromSelection(dropData, acceptFormat) {
        if (!dropData)
            return null;
        if (acceptFormat === this._Enums.DndTargetInfo.TEXT_PLAIN)
            return null;

        let fileList;

        if (acceptFormat === this._Enums.DndTargetInfo.GNOME_ICON_LIST) {
            fileList = GLib.Uri.list_extract_uris(dropData);
        } else if (acceptFormat === this._Enums.DndTargetInfo.DING_ICON_LIST) {
            fileList = dropData.get_files().map(f => f.get_uri());
        } else if (acceptFormat === this._Enums.DndTargetInfo.URI_LIST) {
            fileList = GLib.Uri.list_extract_uris(dropData);
        } else {
            fileList = dropData.split('\n').map(f => {
                if (GLib.Uri.peek_scheme(f))
                    return f;
                else
                    return GLib.filename_to_uri(f, null);
            });
        }

        // filename_to_uri can return null
        fileList = fileList.filter(f => {
            if (!f)
                return false;
            return true;
        });

        if (fileList && fileList.length)
            return fileList;
        else
            return null;
    }

    saveCurrentFileCoordinatesForUndo(fileList) {
        this._saveCurrentFileCoordinatesForUndo(fileList);
    }

    async clearFileCoordinates(fileList,
        dropCoordinates,
        opts = {doCopy: false}) {
        if (this._Prefs.keepArranged || this._Prefs.keepStacked)
            return;

        this.pendingDropFiles = {};
        this.pendingSelfCopyFiles = {};

        await Promise.all(fileList.map(async element => {
            const file = Gio.File.new_for_uri(element);

            if (!file.is_native()) {
                this.setPendingDropCoordinates(file, dropCoordinates);
                return;
            }

            const info = new Gio.FileInfo();
            info.set_attribute_string('metadata::desktop-icon-position', '');

            if (dropCoordinates !== null) {
                if (!opts.doCopy) {
                    info.set_attribute_string(
                        'metadata::nautilus-drop-position',
                        `${dropCoordinates[0]},${dropCoordinates[1]}`
                    );
                } else {
                    this.setPendingDropCoordinates(file, dropCoordinates);
                    return;
                }
            }

            try {
                await file.set_attributes_async(info,
                    Gio.FileQueryInfoFlags.NONE,
                    GLib.PRIORITY_LOW,
                    null);
            } catch (e) {
                if (e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
                    this.setPendingDropCoordinates(file, dropCoordinates);
            }
        }));
    }

    setPendingDropCoordinates(file, dropCoordinates) {
        if (!dropCoordinates)
            return;
        const basename = file.get_basename();

        this._pendingDropFiles = {};
        this._pendingSelfCopyFiles = {};

        let selfCopy = false;
        this.currentWorkingList.forEach(fileItem => {
            if (fileItem.fileName === basename) {
                this._pendingDropFiles[`${basename}COPYEXPECTED`] =
                    dropCoordinates;
                this._pendingSelfCopyFiles[basename] =
                    fileItem.savedCoordinates;
                selfCopy = true;
            }
        });

        if (!selfCopy)
            this._pendingDropFiles[basename] = dropCoordinates;
    }

    // Drag Methods

    startRubberband(X, Y) {
        this.rubberBandInitX = X;
        this.rubberBandInitY = Y;
        this.rubberBand = true;
        for (let item of this._displayList)
            item.touchedByRubberband = false;
    }

    onDragBegin(item) {
        this._saveCurrentFileCoordinatesForUndo();
        this.dragItem = item;
        this._stopGnomeShellDrag();
    }

    onDragMotion(X, Y) {
        if (this.dragItem === null) {
            for (let desktop of this._desktops)
                desktop.refreshDrag([[0, 0]], X, Y);

            return;
        }
        if (this._dragList === null) {
            const itemList = this._desktopManager.getCurrentSelection();
            if (!itemList)
                return;

            let [x1, y1] = this.dragItem.getCoordinates().slice(0, 3);
            let oX = x1;
            let oY = y1;
            this._dragList = [];
            for (let item of itemList) {
                [x1, y1] = item.getCoordinates().slice(0, 3);
                this._dragList.push([x1 - oX, y1 - oY]);
            }
        }
        for (let desktop of this._desktops)
            desktop.refreshDrag(this._dragList, X, Y);
        this._stopGnomeShellDrag();
        this.dragItem.setHighLighted();
    }

    onDragLeave() {
        this._dragList = null;
        for (let desktop of this._desktops)
            desktop.refreshDrag(null, 0, 0);
        // Synthesise, extrapolate drag motion on a shell actor
        this._startGnomeShellDrag();
    }

    onDragEnd() {
        this.dragItem = null;
        this._stopGnomeShellDrag();
    }

    async onDragDataReceived(
        xGlobalDestination,
        yGlobalDestination,
        xlocalDestination,
        ylocalDestination,
        dropData,
        acceptFormat,
        gdkDropAction,
        localDrop,
        event,
        dragItem
    ) {
        this.onDragLeave();

        let dropCoordinates;
        let xOrigin;
        let yOrigin;
        const forceCopy = gdkDropAction === Gdk.DragAction.COPY;
        const fileList = this.makeFileListFromSelection(dropData, acceptFormat);

        if (!this._Prefs.freePositionIcons) {
            [xGlobalDestination, yGlobalDestination] =
                this._positiveOffsetGridAim(
                    xGlobalDestination,
                    yGlobalDestination
                );
        }

        let returnAction;

        switch (acceptFormat) {
        case this._Enums.DndTargetInfo.DING_ICON_LIST:
            [xOrigin, yOrigin] = dragItem.getCoordinates().slice(0, 3);
            if (gdkDropAction === Gdk.DragAction.MOVE) {
                this.doMoveWithDragAndDrop(
                    xOrigin,
                    yOrigin,
                    xGlobalDestination,
                    yGlobalDestination
                );
                returnAction = Gdk.DragAction.MOVE;
                break;
            }
            // eslint-disable-next-line no-fallthrough
        case this._Enums.DndTargetInfo.GNOME_ICON_LIST:
        case this._Enums.DndTargetInfo.URI_LIST:
            if (!fileList)
                return;
            if (gdkDropAction === Gdk.DragAction.MOVE ||
                gdkDropAction === Gdk.DragAction.COPY) {
                try {
                    if (!localDrop) {
                        await this.clearFileCoordinates(
                            fileList,
                            [xGlobalDestination, yGlobalDestination],
                            {doCopy: forceCopy}
                        );
                    }

                    returnAction = await this.copyOrMoveUris(
                        fileList,
                        this._desktopDir.get_uri(),
                        event,
                        {forceCopy}
                    );
                } catch (e) {
                    console.error(e);
                }
            } else {
                if (gdkDropAction >= Gdk.DragAction.LINK)
                    returnAction = Gdk.DragAction.LINK;
                else
                    returnAction = Gdk.DragAction.COPY;

                this.askWhatToDoWithFiles(
                    fileList,
                    this._desktopDir.get_uri(),
                    xGlobalDestination,
                    yGlobalDestination,
                    xlocalDestination,
                    ylocalDestination,
                    event
                )
                .catch(e => logError(e));
            }
            break;
        case this._Enums.DndTargetInfo.TEXT_PLAIN:
            returnAction = Gdk.DragAction.COPY;
            dropCoordinates = [xGlobalDestination, yGlobalDestination];
            this._detectURLorText(dropData, dropCoordinates).catch(e => logError(e));
            break;
        default:
            returnAction = Gdk.DragAction.COPY;
        }
        // eslint-disable-next-line consistent-return
        return returnAction;
    }

    doMoveWithDragAndDrop(xOrigin, yOrigin, xDestination, yDestination) {
        const keepArranged =
            this._Prefs.keepArranged || this._Prefs.keepStacked;

        if (this._Prefs.sortSpecialFolders && keepArranged)
            return;

        let deltaX;
        let deltaY;

        if (!this._Prefs.freePositionIcons) {
            deltaX = xDestination - xOrigin;
            deltaY = yDestination - yOrigin;
        } else {
            deltaX = xDestination - xOrigin - this.localDragOffset[0] * 2;
            deltaY = yDestination - yOrigin - this.localDragOffset[1];
        }

        // Force the drag update onto the same serialized desktop mutation
        // queue as geometry and file-list updates.
        this._desktopManager.runSerializedDesktopMutation(
            this._doMoveWithDragAndDrop.bind(
                this,
                deltaX,
                deltaY,
                keepArranged
            )
        ).catch(e => {
            console.log(
                'Exception while doing move with drag and drop: ' +
                `${e.message}\n${e.stack}`
            );
        });

        if (!keepArranged)
            return;

        this._desktopManager.redrawDesktop().catch(e => {
            console.log(
                'Exception while doing move with drag and drop and' +
                `"Keep arranged…": ${e.message}\n${e.stack}`);
        });
    }

    _doMoveWithDragAndDrop(deltaX, deltaY, keepArranged) {
        const fileItems = [];

        this._displayList.filter(item => item.isSelected).forEach(item => {
            if (!keepArranged || item.isSpecial) {
                fileItems.push(item);
                item.removeFromGrid({callOnDestroy: false});
                const [x, y] = item.getCoordinates().slice(0, 3);
                item.temporarySavedPosition = [x + deltaX, y + deltaY];
            }
        });

        // Force write the new coordinates
        this._desktopManager._addFilesToDesktop(
            fileItems,
            this._Enums.StoredCoordinates.OVERWRITE
        );
    }

    onTextDrop(dropData, [xGlobalDestination, yGlobalDestination]) {
        return this._detectURLorText(
            dropData,
            [xGlobalDestination, yGlobalDestination]
        );
    }

    // Drag Motion

    onMotion(X, Y) {
        this.pointerX = X;
        this.pointerY = Y;
        if (this.rubberBand) {
            this.x1 = Math.min(X, this.rubberBandInitX);
            this.x2 = Math.max(X, this.rubberBandInitX);
            this.y1 = Math.min(Y, this.rubberBandInitY);
            this.y2 = Math.max(Y, this.rubberBandInitY);
            this.selectionRectangle =
                new Gdk.Rectangle({
                    'x': this.x1,
                    'y': this.y1,
                    'width': this.x2 - this.x1,
                    'height': this.y2 - this.y1,
                });
            this._drawRubberBand();
            for (let item of this._displayList) {
                const labelintersect =
                    item.labelRectangle.intersect(this.selectionRectangle)[0];
                const iconintersect =
                    item.iconRectangle.intersect(this.selectionRectangle)[0];
                if (labelintersect || iconintersect) {
                    item.setSelected();
                    item.touchedByRubberband = true;
                } else if (item.touchedByRubberband) {
                    item.unsetSelected();
                }
            }
        }
    }

    onReleaseButton() {
        if (this.rubberBand) {
            this.rubberBand = false;
            this.selectionRectangle = null;
        }
        for (let grid of this._desktops)
            grid.updateOverlay();

        return false;
    }

    // Selection HighLighting

    unHighLightDropTarget() {
        this._displayList.forEach(item => item.unHighLightDropTarget());
    }

    selected(fileItem, action) {
        this._clearKeyboardSelection();
        switch (action) {
        case this._Enums.Selection.ALONE:
            if (!fileItem.isSelected) {
                for (let item of this._displayList) {
                    if (item === fileItem)
                        item.setSelected();
                    else
                        item.unsetSelected();
                }
            }
            break;
        case this._Enums.Selection.WITH_SHIFT:
            fileItem.toggleSelected();
            break;
        case this._Enums.Selection.RIGHT_BUTTON:
            if (!fileItem.isSelected) {
                for (let item of this._displayList) {
                    if (item === fileItem)
                        item.setSelected();
                    else
                        item.unsetSelected();
                }
            }
            break;
        case this._Enums.Selection.ENTER:
            if (this.rubberBand)
                fileItem.setSelected();

            break;
        case this._Enums.Selection.RELEASE:
            for (let item of this._displayList) {
                if (item === fileItem) {
                    if (item.isSelected)
                        item.setSelected();
                    else
                        item.unsetSelected();
                }
            }
            break;
        }
    }

    _clearKeyboardSelection() {
        this._displayList.forEach(item => item.keyboardUnSelected());
        this._desktopManager.desktopActions.lastAnchorSelected = null;
    }

    // File Copy Move Link Methods

    async copyOrMoveUris(uriList, destinationUri, event, params = {}) {
        if (params.forceCopy) {
            this._DBusUtils.RemoteFileOperations.CopyURIsRemote(
                uriList,
                destinationUri,
                event
            );
            return Gdk.DragAction.COPY;
        }

        const moveFiles = [];
        const copyFiles = [];

        await Promise.all(uriList.map(async uri => {
            const f = Gio.File.new_for_uri(uri);
            const localFile = await this._fileIsOnDesktopFileSystem(f);

            // localFile is null if it does not exist, false if on different
            // fileystem, true if on the same filesystem as the Desktop Folder
            if (localFile == null) {
                console.error(`Cannot Copy/Move, ${uri} does not exist`);
                const header = _('Copy/Move Failed');
                const text = _('{0} Does not exist').replace('{0}', uri);
                this._dbusManager.doNotify(header, text);
                return;
            }
            if (localFile)
                moveFiles.push(uri);
            else
                copyFiles.push(uri);
        }));

        if (moveFiles.length) {
            this._DBusUtils.RemoteFileOperations.MoveURIsRemote(
                moveFiles,
                destinationUri,
                event
            );
        }

        if (copyFiles.length) {
            this._DBusUtils.RemoteFileOperations.CopyURIsRemote(
                copyFiles,
                destinationUri,
                event
            );
        }

        return moveFiles.length ? Gdk.DragAction.MOVE : Gdk.DragAction.COPY;
    }

    async askWhatToDoWithFiles(
        fileList,
        destinationuri,
        X,
        Y,
        x,
        y,
        event,
        opts = {desktopactions: true}
    ) {
        const window = this._desktopManager.getDialogParentWindow();
        this._mainApp.activate_action('textEntryAccelsTurnOff', null);
        const chooser = new Gtk.AlertDialog();
        chooser.set_message(_('Choose Action for Files'));
        chooser.buttons = [_('Move'), _('Copy'), _('Link'), _('Cancel')];
        chooser.set_modal(false);
        chooser.set_cancel_button(3);
        chooser.set_default_button(3);
        const cancellable = Gio.Cancellable.new();
        if (this.dialogCancellable)
            this.dialogCancellable.cancel();
        this.dialogCancellable = cancellable;
        const showdialog = new Promise(resolve => {
            chooser.choose(window, cancellable, async (actor, choice) => {
                let retval = Gtk.ResponseType.CANCEL;
                try {
                    const buttonpress = actor.choose_finish(choice);
                    switch (buttonpress) {
                    case 0:
                        retval = Gdk.DragAction.MOVE;
                        try {
                            if (opts.desktopactions) {
                                await this.clearFileCoordinates(
                                    fileList,
                                    [X, Y]
                                );
                            }

                            let forceCopy = false;

                            await this.copyOrMoveUris(
                                fileList,
                                destinationuri,
                                event,
                                {forceCopy}
                            );
                        } catch {
                            console.error('Error moving files');
                        }
                        break;
                    case 1:
                        retval = Gdk.DragAction.COPY;
                        try {
                            if (opts.desktopactions) {
                                await this.clearFileCoordinates(
                                    fileList,
                                    [X, Y],
                                    {dopCopy: true}
                                );
                            }

                            let forceCopy = true;

                            await this.copyOrMoveUris(fileList,
                                destinationuri, event, {forceCopy});
                        } catch {
                            console.error('Error copying files');
                        }
                        break;
                    case 2:
                        retval = Gdk.DragAction.LINK;
                        try {
                            if (opts.desktopactions) {
                                await this.makeLinks(
                                    fileList,
                                    destinationuri,
                                    X,
                                    Y
                                );
                            } else {
                                this._makeFileSystemLinks(
                                    fileList,
                                    destinationuri
                                );
                            }
                        } catch {
                            console.error('Error making links');
                        }
                        break;
                    default:
                        retval = Gtk.ResponseType.CANCEL;
                    }
                    resolve(retval);
                } catch (e) {
                    if (!e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED)) {
                        console.error(
                            e,
                            'Error asking choosing what to do with Files ' +
                            `${e.message}`
                        );
                    }
                    resolve(retval);
                }
            });
        });
        const retval = await showdialog.catch(e => logError(e));
        this.dialogCancellable = null;
        this._mainApp.activate_action('textEntryAccelsTurnOn', null);
        return retval;
    }

    async makeLinks(fileList, destination, X, Y) {
        const gioDestination = Gio.File.new_for_uri(destination);

        await Promise.all(fileList.map(async file => {
            const fileGio = Gio.File.new_for_uri(file);

            const newSymlinkName =
                this._desktopManager.desktopMonitor
                .getDesktopUniqueFileName(
                    fileGio.get_basename()
                );

            const symlinkGio =
                Gio.File.new_build_filenamev(
                    [gioDestination.get_path(), newSymlinkName]
                );

            try {
                const linkMade =
                    symlinkGio.make_symbolic_link(
                        GLib.build_filenamev([fileGio.get_path()]),
                        null
                    );

                if (linkMade) {
                    const info = new Gio.FileInfo();

                    info.set_attribute_string(
                        'metadata::nautilus-drop-position',
                        `${X},${Y}`
                    );

                    info.set_attribute_string(
                        'metadata::desktop-icon-position',
                        ''
                    );

                    try {
                        await symlinkGio.set_attributes_async(
                            info,
                            Gio.FileQueryInfoFlags.NONE,
                            GLib.PRIORITY_LOW,
                            null
                        );
                    } catch (e) {
                        console.error(e, 'Error setting link FileInfo');
                    }
                }
            } catch {
                console.error('Error making desktop links');
                const header = _('Making SymLink Failed');
                const text = _('Could not create symbolic link');
                this._dbusManager.doNotify(header, text);
            }
        }));
    }

    createDropSession(onURIListResolved) {
        return new DropSession(this, onURIListResolved);
    }

    get supportedDropActions() {
        return Gdk.DragAction.MOVE |
            Gdk.DragAction.COPY |
            Gdk.DragAction.LINK |
            Gdk.DragAction.ASK;
    }

    get acceptedDropFormats() {
        if (this._acceptedDropFormats)
            return this._acceptedDropFormats;

        const formats = new Gdk.ContentFormatsBuilder();
        const targets = this._Enums.DndTargetInfo;

        for (const mime of new Set([
            ...targets.MIME_TYPES,
            ...targets.BROWSER_FORMATS,
        ]))
            formats.add_mime_type(mime);

        formats.add_gtype(Gdk.FileList.$gtype);
        formats.add_gtype(Gio.File.$gtype);
        this._acceptedDropFormats = formats.to_formats();
        return this._acceptedDropFormats;
    }

    /**
     * @typedef {object} LogicalDropData
     * @property {('files'|'browser-url'|'html'|'text'|'file-content'|'other')} kind
     * @property {string[]} [uris] filesystem URIs when kind is `files`
     * @property {Array<{url: string, title: string}>} [links] normalized web links
     * @property {?string} [html] optional source HTML accompanying web links
     * @property {string} [sourceFormat] MIME representation supplying a web link
     * @property {string} [text] plain text when kind is `text`
     * @property {string} [name] suggested filename when kind is `file-content`
     * @property {GLib.Bytes} [bytes] file bytes when kind is `file-content`
     * @property {string} [reason] explanation when kind is `other`
     */

    /**
     * Create the mutable state retained for one Gdk.Drop operation.
     *
     * `kind` is one of: `internal`, `files`, `uri-list`, `browser-url`,
     * `html`, `text`, `image`, `file-content`, or `other`. It never contains
     * `file-transfer`, which is a payload kind produced after the drop.
     *
     * `resolvedURIListData`, when present, has the normalized shape documented
     * by `readDropData()`. `uriListResolution` is the promise resolving to that
     * same object, or null after a failed resolution.
     * `target.fileAction` is `0`, `Gdk.DragAction.MOVE`, or
     * `Gdk.DragAction.COPY`.
     *
     * @param {Gdk.Drop} drop native operation shared by the GTK drop signals
     * @returns {{
     *   drop: Gdk.Drop,
     *   kind: ('internal'|'files'|'uri-list'|'browser-url'|'html'|'text'|
     *     'image'|'file-content'|'other'),
     *   hovering: boolean,
     *   target: {
     *     area: ('desktop'|'item'),
     *     fileAction: number,
     *     fileItem?: ?object,
     *     localCoordinates?: [number, number],
     *     globalCoordinates?: [number, number]
     *   },
     *   resolvedURIListData: ?LogicalDropData,
     *   uriListResolution: ?Promise<?LogicalDropData>,
     *   processingDrop: boolean,
     *   cancellable: Gio.Cancellable
     * }} mutable logical drop offer
     */
    createDropOffer(drop) {
        const formats = drop.get_formats();
        let kind = this.offerKind(formats.get_mime_types());
        const kinds = this._Enums.DndDropKind;
        const hasTypedFiles = formats.contain_gtype(Gdk.FileList.$gtype) ||
            formats.contain_gtype(Gio.File.$gtype);

        if (![kinds.INTERNAL, kinds.BROWSER_URL, kinds.URI_LIST].includes(kind) &&
            hasTypedFiles)
            kind = kinds.FILES;

        return {
            drop,
            kind,
            hovering: false,
            target: {area: 'desktop', fileAction: Gdk.DragAction.MOVE},
            resolvedURIListData: null,
            // Resolves to normalized `data`, or null on failure. Retaining the
            // promise prevents repeated URI-list reads.
            uriListResolution: null,
            processingDrop: false,
            cancellable: new Gio.Cancellable(),
        };
    }

    /**
     * Resolve an ambiguous URI list without delaying GTK's synchronous signal.
     * The promise result is cached in `dropOffer.resolvedURIListData`, and its
     * kind replaces the provisional URI_LIST kind before the callback runs.
     *
     * @param {object} dropOffer mutable logical drop offer
     * @param {Function} onURIListResolved notified after resolution
     * @returns {object} the same drop offer, while resolution continues
     */
    resolveURIListOffer(dropOffer, onURIListResolved = () => {}) {
        if (dropOffer.kind !== this._Enums.DndDropKind.URI_LIST ||
            dropOffer.uriListResolution)
            return dropOffer;

        dropOffer.uriListResolution = this.readDropData(
            dropOffer.drop,
            dropOffer.cancellable
        )
            .then(data => {
                dropOffer.resolvedURIListData = data;
                dropOffer.kind = data.kind;
                onURIListResolved(dropOffer);
                return data;
            })
            .catch(() => {
                dropOffer.kind = this._Enums.DndDropKind.OTHER;
                onURIListResolved(dropOffer);
                return null;
            });
        return dropOffer;
    }

    isContentCreationOffer(dropOffer) {
        return this._Enums.DndDropKind.CREATES_DESKTOP_CONTENT.has(
            dropOffer.kind
        );
    }

    acceptsDropOffer(dropOffer) {
        return dropOffer.drop.get_formats().match(this.acceptedDropFormats) ||
            this.isContentCreationOffer(dropOffer);
    }

    preferredActionFor(dropOffer, target = dropOffer.target) {
        if (this.isContentCreationOffer(dropOffer)) {
            if (target.area !== 'desktop')
                return 0;
            return dropOffer.drop.get_actions() & Gdk.DragAction.COPY;
        }

        const kinds = this._Enums.DndDropKind;
        if (dropOffer.kind === kinds.URI_LIST || dropOffer.kind === kinds.OTHER)
            return 0;

        return target.fileAction || 0;
    }

    canDropOfferOn(dropOffer, target) {
        if (!this.preferredActionFor(dropOffer, target))
            return false;

        if (this.isContentCreationOffer(dropOffer)) {
            return target.area === 'desktop' &&
                (dropOffer.drop.get_actions() & Gdk.DragAction.COPY) !== 0;
        }

        return target.area === 'desktop' || target.fileItem?.dropCapable;
    }

    selectedActionFor(dropOffer) {
        let action = dropOffer.drop.get_actions();

        if (!Gdk.DragAction.is_unique(action) &&
            action > (Gdk.DragAction.COPY | Gdk.DragAction.MOVE))
            action = Gdk.DragAction.ASK;

        return action;
    }

    /**
     * Classify an offer provisionally; URI-list contents still need resolution.
     *
     * @param {string[]} mimes advertised representations
     * @returns {string} provisional kind
     */
    offerKind(mimes) {
        const kinds = this._Enums.DndDropKind;
        if (mimes.includes('x-special/ding-icon-list'))
            return kinds.INTERNAL;
        if (mimes.includes('x-special/gnome-icon-list'))
            return kinds.FILES;
        if (this._Enums.DndTargetInfo.URL_FORMATS.some(mime => mimes.includes(mime)))
            return kinds.BROWSER_URL;
        if (mimes.includes('text/uri-list'))
            return kinds.URI_LIST;
        if (mimes.some(mime => WebUtils.contentName(mime)))
            return kinds.FILE_CONTENT;
        if (WebUtils.htmlFormats(mimes).length)
            return kinds.HTML;
        if (this._Enums.DndTargetInfo.IMAGE_FORMATS.some(mime => mimes.includes(mime)))
            return kinds.IMAGE;
        if (this._Enums.DndTargetInfo.TEXT_FORMATS.some(mime => mimes.includes(mime)))
            return kinds.TEXT;
        return kinds.OTHER;
    }

    /**
     * Distinguish file operations from link creation using URI-list contents.
     *
     * @param {string} text decoded URI list
     * @returns {?object} logical drop data, rejecting mixed operations
     */
    parseURIList(text) {
        const kinds = this._Enums.DndDropKind;
        const uris = text.split(/\r\n|\n|\r/).map(line => line.trim())
            .filter(line => line && !line.startsWith('#'));
        if (!uris.length)
            return null;
        try {
            if (uris.some(uri => !GLib.Uri.is_valid(uri, GLib.UriFlags.NONE)))
                return null;
        } catch (_e) {
            return null;
        }
        const urls = uris.filter(uri => WebUtils.webURL(uri));
        if (urls.length === uris.length)
            return {kind: kinds.BROWSER_URL, links: urls.map(url => ({url, title: ''}))};
        if (urls.length)
            return {kind: kinds.OTHER, reason: 'Mixed web URLs and file URIs'};
        const fileSchemes = Gio.Vfs.get_default().get_supported_uri_schemes();
        if (uris.some(uri => !fileSchemes.includes(GLib.Uri.peek_scheme(uri).toLowerCase())))
            return {kind: kinds.OTHER, reason: 'URI scheme has no file backend'};
        return {kind: kinds.FILES, uris};
    }

    /**
     * Fully consume and close one representation before starting another.
     * All reads must precede Gdk.Drop.finish(); Wayland and Xdnd allow repeated reads.
     *
     * @param {Gdk.Drop} drop active offer
     * @param {string} mime exact representation to request
     * @param {number} limit maximum representation size in bytes
     * @param {?Gio.Cancellable} cancellable shared offer cancellation
     * @returns {Promise<Uint8Array>} complete representation
     */
    async readMime(drop, mime, limit = 1024 * 1024, cancellable = null) {
        cancellable ??= new Gio.Cancellable();
        let timedOut = false;
        const timeout = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 3000, () => {
            timedOut = true;
            cancellable.cancel();
            return GLib.SOURCE_REMOVE;
        });
        let stream;
        try {
            const result = await drop.read_async([mime], GLib.PRIORITY_DEFAULT, cancellable);
            [stream] = result;
            const chunks = [];
            let length = 0;
            while (true) {
                const bytes = await stream.read_bytes_async(65536, GLib.PRIORITY_DEFAULT, cancellable);
                const chunk = bytes.get_data();
                if (!chunk.length)
                    break;
                length += chunk.length;
                if (length > limit)
                    throw new Error(`Drop representation exceeds ${limit} bytes`);
                chunks.push(chunk);
            }
            const bytes = new Uint8Array(length);
            let offset = 0;
            for (const chunk of chunks) {
                bytes.set(chunk, offset);
                offset += chunk.length;
            }
            return bytes;
        } finally {
            if (!timedOut)
                GLib.source_remove(timeout);
            if (stream)
                await stream.close_async(GLib.PRIORITY_DEFAULT, null);
        }
    }

    /**
     * Extract useful representations without conflating URLs and filesystem URIs.
     *
     * @param {Gdk.Drop} drop active offer
     * @param {?Gio.Cancellable} cancellable shared offer cancellation
     * @returns {Promise<LogicalDropData>} normalized data, with fields selected
     * by `kind`
     */
    async readDropData(drop, cancellable = null) {
        const mimes = drop.get_formats().get_mime_types();
        const kind = this.offerKind(mimes);
        const kinds = this._Enums.DndDropKind;
        if (kind === kinds.FILE_CONTENT || kind === kinds.IMAGE)
            return this.readDropFile(drop, cancellable);
        const cache = new Map();
        const read = async mime => {
            if (!mimes.includes(mime))
                return '';
            if (cache.has(mime))
                return cache.get(mime);
            let text = '';
            try {
                const decoded = WebUtils.decodeText(
                    await this.readMime(
                        drop,
                        mime,
                        1024 * 1024,
                        cancellable
                    )
                );
                text = decoded.text;
            } catch (_e) {}
            cache.set(mime, text);
            return text;
        };
        const uriList = async () => {
            try {
                return this.parseURIList(await read('text/uri-list'));
            } catch (_e) {
                return null;
            }
        };
        let link = null;
        let sourceFormat = null;
        let html = null;
        let links = null;
        // URI-only offers need content classification before choosing MOVE or COPY.
        if (kind === kinds.URI_LIST) {
            const data = await uriList();
            if (data?.kind === kinds.FILES || data?.kind === kinds.OTHER)
                return data;
            if (data) {
                links = data.links;
                link = links[0];
                sourceFormat = 'text/uri-list';
            }
        }
        for (const mime of this._Enums.DndTargetInfo.URL_FORMATS) {
            if (link?.title || links?.length > 1)
                break;
            const text = await read(mime);
            let candidate = WebUtils.parseURLTitle(text);
            if (mime === 'text/x-moz-url-data')
                candidate = WebUtils.webURL(text) ? {url: WebUtils.webURL(text), title: ''} : null;
            if (candidate && (!link || candidate.url === link.url)) {
                link = candidate;
                sourceFormat = mime;
            }
        }
        if (link && !link.title && (!links || links.length === 1)) {
            const description = await read('text/x-moz-url-desc');
            const describedURL = WebUtils.webURL(await read('text/x-moz-url-data'));
            if (describedURL === link.url)
                link.title = description.trim();
        }
        if ((!link || !link.title) && (!links || links.length === 1)) {
            for (const mime of WebUtils.htmlFormats(mimes)) {
                html = await read(mime);
                const candidate = WebUtils.parseHTMLLink(html);
                if (candidate && (!link || candidate.url === link.url)) {
                    link = candidate;
                    sourceFormat ??= mime;
                    break;
                }
            }
        }
        if (!link) {
            const data = await uriList();
            if (data?.kind === kinds.FILES || data?.kind === kinds.OTHER)
                return data;
            if (data) {
                links = data.links;
                link = links[0];
                sourceFormat = 'text/uri-list';
            }
        }
        let text = '';
        if (!link) {
            for (const mime of this._Enums.DndTargetInfo.TEXT_FORMATS) {
                text = await read(mime);
                if (!text)
                    continue;
                const url = WebUtils.webURL(text);
                if (url) {
                    link = {url, title: ''};
                    sourceFormat = mime;
                }
                break;
            }
        }
        if (link) {
            const data = {
                kind: kinds.BROWSER_URL, links: links?.length > 1 ? links : [link],
                html, sourceFormat,
            };
            return data;
        }
        if (!text && mimes.some(mime => this._Enums.DndTargetInfo.IMAGE_FORMATS.includes(mime)))
            return this.readDropFile(drop, cancellable);
        return text ? {kind: kinds.TEXT, text} : {
            kind: html ? kinds.HTML : kinds.OTHER,
            reason: 'No unambiguous web link or usable plain text',
        };
    }

    /**
     * Read an offer into either a file transfer or logical desktop content.
     * The discriminated `kind` lets callers route the result without knowing
     * which GDK representation supplied it.
     *
     * @param {object} dropOffer prepared logical drop offer
     * @returns {Promise<object>} a file-transfer or logical content payload
     */
    async readDropPayload(dropOffer) {
        const {drop} = dropOffer;
        const formats = drop.get_formats();
        const mimes = formats.get_mime_types();
        const targets = this._Enums.DndTargetInfo;
        const kinds = this._Enums.DndDropKind;

        if (dropOffer.kind === kinds.INTERNAL) {
            const dropData = await drop.read_value_async(
                Gdk.FileList.$gtype,
                GLib.PRIORITY_DEFAULT,
                dropOffer.cancellable
            );
            return {
                kind: kinds.FILE_TRANSFER,
                dropData,
                acceptFormat: targets.DING_ICON_LIST,
            };
        }

        if (mimes.includes(targets.GNOME_ICON_LIST)) {
            const bytes = await this.readMime(
                drop,
                targets.GNOME_ICON_LIST,
                1024 * 1024,
                dropOffer.cancellable
            );
            return {
                kind: kinds.FILE_TRANSFER,
                dropData: WebUtils.decodeText(bytes).text,
                acceptFormat: targets.GNOME_ICON_LIST,
            };
        }

        if (dropOffer.kind === kinds.FILES &&
            !dropOffer.resolvedURIListData) {
            const type = formats.contain_gtype(Gdk.FileList.$gtype)
                ? Gdk.FileList.$gtype
                : Gio.File.$gtype;
            const value = await drop.read_value_async(
                type,
                GLib.PRIORITY_DEFAULT,
                dropOffer.cancellable
            );
            const files = type === Gdk.FileList.$gtype
                ? value.get_files()
                : [value];
            return {
                kind: kinds.FILE_TRANSFER,
                dropData: files.map(file => file.get_uri()).join('\r\n'),
                acceptFormat: targets.URI_LIST,
            };
        }

        const data = dropOffer.resolvedURIListData ??
            await this.readDropData(drop, dropOffer.cancellable);

        if (data.kind === kinds.FILES) {
            return {
                kind: kinds.FILE_TRANSFER,
                dropData: data.uris.join('\r\n'),
                acceptFormat: targets.URI_LIST,
            };
        }

        return data;
    }

    /**
     * Create desktop content for a logical browser/text/image payload.
     *
     * @param {object} dropOffer prepared logical drop offer
     * @param {object} payload result from readDropPayload()
     * @param {number[]} coordinates global desktop coordinates
     * @returns {Promise<object>} whether content was handled and its final action
     */
    async createDesktopContentFromDrop(dropOffer, payload, coordinates) {
        const {drop} = dropOffer;
        const kinds = this._Enums.DndDropKind;

        if (payload.kind === kinds.FILE_CONTENT) {
            await this.onFileContentDrop(payload, coordinates);
            return {handled: true, action: Gdk.DragAction.COPY};
        }

        if (payload.kind === kinds.BROWSER_URL) {
            payload.icon = null;
            try {
                payload.icon = await this.readDropIcon(
                    drop,
                    dropOffer.cancellable
                );
            } catch (_e) {
                // An optional icon must never prevent creation of the link.
            }
            await this.onBrowserDrop(payload, coordinates);
            return {handled: true, action: Gdk.DragAction.COPY};
        }

        if (payload.kind === kinds.TEXT) {
            await this.onTextDrop(payload.text, coordinates);
            return {handled: true, action: Gdk.DragAction.COPY};
        }

        return {
            handled: this.isContentCreationOffer(dropOffer),
            action: 0,
        };
    }

    /**
     * Read supplied file bytes or a standalone raster image, without network access.
     * Image validation is bounded separately from the smaller optional link icons.
     *
     * @param {Gdk.Drop} drop active offer
     * @param {?Gio.Cancellable} cancellable shared offer cancellation
     * @returns {Promise<object>} file data ready for exclusive creation
     */
    async readDropFile(drop, cancellable = null) {
        const mimes = drop.get_formats().get_mime_types();
        const named = mimes.filter(mime => WebUtils.contentName(mime));
        const images = this._Enums.DndTargetInfo.IMAGE_FORMATS.filter(mime => mimes.includes(mime));
        for (const mime of [...named, ...images]) {
            try {
                const bytes = await this.readMime(
                    drop,
                    mime,
                    32 * 1024 * 1024,
                    cancellable
                );
                const name = WebUtils.contentName(mime);
                if (name)
                    return {kind: this._Enums.DndDropKind.FILE_CONTENT, name, bytes: new GLib.Bytes(bytes)};
                const loader = GdkPixbuf.PixbufLoader.new_with_mime_type(mime === 'image/jpg' ? 'image/jpeg' : mime);
                let suitable = false;
                loader.connect('size-prepared', (_loader, width, height) => {
                    suitable = width > 0 && height > 0 && width <= 16384 && height <= 16384 &&
                        width * height <= 16 * 1024 * 1024;
                    if (!suitable)
                        loader.set_size(1, 1);
                });
                try {
                    loader.write(bytes);
                } finally {
                    loader.close();
                }
                const extensions = {png: 'png', jpeg: 'jpg', gif: 'gif', webp: 'webp', tiff: 'tiff', bmp: 'bmp'};
                const extension = extensions[loader.get_format().get_name()];
                if (!suitable || !extension)
                    throw new Error('Unsupported or oversized raster image');
                // Preserve original encoding and animation; derive the suffix from decoded data.
                return {
                    kind: this._Enums.DndDropKind.FILE_CONTENT,
                    name: `Image.${extension}`,
                    bytes: new GLib.Bytes(bytes),
                };
            } catch (_e) {}
        }
        throw new Error('No usable file-content or image representation');
    }

    /**
     * Read a supplied icon-sized image; its identity as a favicon is not assumed.
     * Explicit MIME reads bound encoded size; PixbufLoader bounds decoded dimensions.
     *
     * @param {Gdk.Drop} drop active offer, before finish
     * @param {?Gio.Cancellable} cancellable shared offer cancellation
     * @returns {Promise<?GLib.Bytes>} normalized PNG or no usable image
     */
    async readDropIcon(drop, cancellable = null) {
        const mimes = drop.get_formats().get_mime_types();
        const offered = this._Enums.DndTargetInfo.IMAGE_FORMATS.filter(m => mimes.includes(m));
        for (const mime of offered) {
            try {
                const bytes = await this.readMime(
                    drop,
                    mime,
                    4 * 1024 * 1024,
                    cancellable
                );
                const loader = GdkPixbuf.PixbufLoader.new_with_mime_type(mime === 'image/jpg' ? 'image/jpeg' : mime);
                let suitable = false;
                loader.connect('size-prepared', (_loader, w, h) => {
                    suitable = w >= 8 && h >= 8 && w <= 512 && h <= 512 && w / h >= 0.5 && w / h <= 2;
                    if (!suitable)
                        loader.set_size(1, 1);
                });
                try {
                    loader.write(bytes);
                } finally {
                    loader.close();
                }
                if (!suitable)
                    return null;
                return Gdk.Texture.new_for_pixbuf(loader.get_pixbuf()).save_to_png_bytes();
            } catch (_e) {}
        }
        return null;
    }

    /**
     * Finish an accepted drop exactly once after all reading and creation settles.
     *
     * @param {Gdk.Drop} drop accepted drop
     * @param {Function} work asynchronous operation returning a drag action
     * @param {Function} cleanup hover/selection cleanup
     * @returns {Promise<void>} completion
     */
    async completeDrop(drop, work, cleanup) {
        let action = 0;
        try {
            action = await work() || 0;
        } catch (e) {
            console.error(e);
        } finally {
            try {
                drop.finish(action);
            } finally {
                cleanup();
            }
        }
    }

    // Getters and Setters

    get pendingDropFiles() {
        return this._pendingDropFiles;
    }

    set pendingDropFiles(object) {
        this._pendingDropFiles = object;
    }

    get pendingSelfCopyFiles() {
        return this._pendingSelfCopyFiles;
    }

    set pendingSelfCopyFiles(object) {
        this._pendingSelfCopyFiles = object;
    }

    get currentSelection() {
        return this._desktopManager.getCurrentSelection();
    }

    get currentWorkingList() {
        return this._desktopManager.currentWorkingList;
    }

    get _displayList() {
        return this._desktopManager._displayList;
    }

    get _desktops() {
        return this._desktopManager._desktops;
    }

    get _desktopDir() {
        return this._desktopManager._desktopDir;
    }

    get localDrag() {
        return this._desktops.some(grid => grid.dragIsOverGrid);
    }
};
