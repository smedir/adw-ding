/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright (C) 2026 Sundeep Mediratta (smedius@gmail.com) */
/* eslint-disable no-await-in-loop -- Drop representations are read sequentially. */
import {Gdk, Gio, GLib, GdkPixbuf} from '../dependencies/gi.js';
import {Enums, WebUtils} from '../dependencies/localFiles.js';

// DropSession sync session state and managment
//   inspect formats
//   → choose route
//   → classify ambiguous URI list
//   → apply destination policy
//   → advertise action
//   → capture stable context on drop for reading contents

// DropContentsReader reads only one stable context from a drop
//   read only required representations
//   → combine matching browser metadata
//   → decode into one small DropContents shape
//   → optionally create a custom link icon

// DesktopGrid
//   receive DropContents
//   → perform the selected action
//   → finish the original Gdk.Drop

// DragManager / utilities
//   perform filesystem operations and write accepted content

export {DropSession};

/**
 * @typedef {{
 *   type: 'file-references',
 *   references: *,
 *   format: string
 * }} FileReferenceContents
 *
 * @typedef {{
 *   type: 'web-links',
 *   links: Array<{url: string, title: string}>,
 *   customIcon: ?GdkPixbuf.Pixbuf
 * }} WebLinkContents
 *
 * @typedef {{type: 'text', text: string}} TextContents
 *
 * @typedef {{
 *   type: 'file-content',
 *   name: string,
 *   bytes: GLib.Bytes
 * }} NewFileContents
 *
 * @typedef {{type: 'unsupported', reason: string}} UnsupportedDropContents
 *
 * @typedef {FileReferenceContents|WebLinkContents|TextContents|
 *   NewFileContents|UnsupportedDropContents} DropContents
 */

/**
 * Read the minimum representations needed for one accepted drop.
 *
 * File routes read typed or textual file references. Browser text routes
 * prefer explicit URL metadata, then matching descriptions and HTML, then
 * URI-list and plain-text fallbacks. Standalone image or named binary
 * representations become file contents.
 *
 * After web links are identified, an offered image may separately provide
 * their optional custom icon.
 */
const DropContentsReader = class {
    constructor(dropContext, thumbnailLoader) {
        this._dropContext = dropContext;
        this._thumbnailLoader = thumbnailLoader;
        this._textByMimeType = new Map();
    }

    async readDropContents() {
        const {
            drop,
            cancellable,
            formats,
            route,
            classifiedURIListContents,
        } = this._dropContext;
        const targets = Enums.DndTargetInfo;
        const routes = Enums.DndOfferRoute;
        const types = Enums.DropContentsType;

        if (route === routes.INTERNAL_DESKTOP_ITEMS) {
            const data = await drop.read_value_async(
                Gdk.FileList.$gtype,
                GLib.PRIORITY_DEFAULT,
                cancellable
            );
            return {
                type: types.FILE_REFERENCES,
                references: data,
                format: targets.DING_ICON_LIST,
            };
        }

        if (this._offersMime(targets.GNOME_ICON_LIST)) {
            const bytes = await this._readBytes(
                targets.GNOME_ICON_LIST,
                1024 * 1024
            );
            return {
                type: types.FILE_REFERENCES,
                references: WebUtils.decodeText(bytes).text,
                format: targets.GNOME_ICON_LIST,
            };
        }

        if (route === routes.FILE_OPERATION && !classifiedURIListContents) {
            const type = formats.contain_gtype(Gdk.FileList.$gtype)
                ? Gdk.FileList.$gtype
                : Gio.File.$gtype;
            const value = await drop.read_value_async(
                type,
                GLib.PRIORITY_DEFAULT,
                cancellable
            );
            const files = type === Gdk.FileList.$gtype
                ? value.get_files()
                : [value];
            return {
                type: types.FILE_REFERENCES,
                references: files.map(file => file.get_uri()).join('\r\n'),
                format: targets.URI_LIST,
            };
        }

        const contents = classifiedURIListContents ??
            await this._readExternalDropContents();
        if (contents.type !== types.WEB_LINKS)
            return contents;

        let customIcon = null;
        try {
            customIcon = await this.readOptionalWebLinkIcon();
        } catch (e) {
            this._rethrowIfCancelled(e);
            // A missing optional icon must not prevent link creation.
        }

        return {...contents, customIcon};
    }

    async readAndClassifyURIList() {
        const text = await this._readText(Enums.DndTargetInfo.URI_LIST);
        return this._classifyURIListText(text);
    }

    async readOptionalWebLinkIcon() {
        const offeredImages = WebUtils.imageFormats(
            this._dropContext.mimeTypes
        );
        const namedContents = this._dropContext.mimeTypes.filter(mime =>
            WebUtils.contentName(mime));

        for (const mime of [...offeredImages, ...namedContents]) {
            try {
                const bytes = await this._readBytes(mime, 4 * 1024 * 1024);
                const contentType = WebUtils.parseMime(mime)?.type ?? null;
                const customIcon = await this._thumbnailLoader
                    .createThumbnailForDroppedBytes(
                        new GLib.Bytes(bytes),
                        WebUtils.contentName(mime),
                        contentType,
                        this._dropContext.cancellable
                    );
                if (customIcon)
                    return customIcon;
            } catch (e) {
                this._rethrowIfCancelled(e);
            }
        }

        return null;
    }

    // Choose the most specific usable contents from the offered formats.
    async _readExternalDropContents() {
        const {route} = this._dropContext;
        const routes = Enums.DndOfferRoute;
        const types = Enums.DropContentsType;

        if (route === routes.READ_FILE_CONTENT)
            return this._readOfferedFileContents();

        let uriListContents = null;
        let uriListInspected = false;

        if (route === routes.INSPECT_URI_LIST) {
            uriListContents = await this.readAndClassifyURIList();
            uriListInspected = true;
            if (uriListContents?.type !== types.WEB_LINKS)
                return uriListContents ?? this._unsupportedContents();
        }

        let links = uriListContents?.links ?? null;
        let link = links?.[0] ?? null;

        if ((!links || links.length === 1) && !link?.title)
            link = await this._readExplicitWebLink(link);

        if (link && !link.title && (!links || links.length === 1))
            link = await this._addMozillaLinkDescription(link);

        if ((!link || !link.title) && (!links || links.length === 1))
            link = await this._readLinkFromHTML(link);

        if (!link) {
            if (!uriListInspected)
                uriListContents = await this.readAndClassifyURIList();

            if (uriListContents?.type === types.FILE_REFERENCES ||
                uriListContents?.type === types.UNSUPPORTED)
                return uriListContents;

            links = uriListContents?.links ?? null;
            link = links?.[0] ?? null;
        }

        const plainText = link ? '' : await this._readFirstPlainText();
        if (!link && plainText) {
            const url = WebUtils.webURL(plainText);
            if (url)
                link = {url, title: ''};
        }

        if (link) {
            return {
                type: types.WEB_LINKS,
                links: links?.length > 1 ? links : [link],
                customIcon: null,
            };
        }

        if (!plainText &&
            WebUtils.imageFormats(this._dropContext.mimeTypes).length)
            return this._readOfferedFileContents();

        return plainText
            ? {type: types.TEXT, text: plainText}
            : this._unsupportedContents();
    }

    async _readExplicitWebLink(currentLink) {
        const targets = Enums.DndTargetInfo;
        let link = currentLink;

        for (const mime of targets.URL_FORMATS) {
            if (link?.title)
                break;

            const text = await this._readText(mime);
            let candidate = WebUtils.parseURLTitle(text);
            if (mime === targets.MOZ_URL_DATA) {
                const url = WebUtils.webURL(text);
                candidate = url ? {url, title: ''} : null;
            }

            if (candidate && (!link || candidate.url === link.url))
                link = candidate;
        }

        return link;
    }

    async _addMozillaLinkDescription(link) {
        const targets = Enums.DndTargetInfo;
        const description = await this._readText(targets.MOZ_URL_DESC);
        const describedURL = WebUtils.webURL(
            await this._readText(targets.MOZ_URL_DATA)
        );

        return describedURL === link.url
            ? {...link, title: description.trim()}
            : link;
    }

    async _readLinkFromHTML(currentLink) {
        for (const mime of WebUtils.htmlFormats(this._dropContext.mimeTypes)) {
            const html = await this._readText(mime);
            const candidate = WebUtils.parseHTMLLink(html);
            if (candidate &&
                (!currentLink || candidate.url === currentLink.url))
                return candidate;
        }

        return currentLink;
    }

    async _readFirstPlainText() {
        for (const mime of Enums.DndTargetInfo.TEXT_FORMATS) {
            const text = await this._readText(mime);
            if (text)
                return text;
        }

        return '';
    }

    // Transfer each textual representation at most once for this operation.
    async _readText(mime) {
        if (!this._offersMime(mime))
            return '';

        if (this._textByMimeType.has(mime))
            return this._textByMimeType.get(mime);

        let text = '';
        try {
            const bytes = await this._readBytes(mime, 1024 * 1024);
            text = WebUtils.decodeText(bytes).text;
        } catch (e) {
            this._rethrowIfCancelled(e);
        }

        this._textByMimeType.set(mime, text);
        return text;
    }

    async _readOfferedFileContents() {
        const named = this._dropContext.mimeTypes.filter(mime =>
            WebUtils.contentName(mime));
        const images = WebUtils.imageFormats(this._dropContext.mimeTypes);

        for (const mime of [...named, ...images]) {
            try {
                const bytes = await this._readBytes(mime, 32 * 1024 * 1024);
                const name = WebUtils.contentName(mime);
                if (name) {
                    return {
                        type: Enums.DropContentsType.FILE_CONTENT,
                        name,
                        bytes: new GLib.Bytes(bytes),
                    };
                }

                return this._createImageFileContents(mime, bytes);
            } catch (e) {
                this._rethrowIfCancelled(e);
            }
        }

        throw new Error('No usable file-content or image representation');
    }

    async _readBytes(mime, limit) {
        const {drop, cancellable} = this._dropContext;
        let timedOut = false;
        const timeout = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            Enums.DND_DATA_TRANSFER_TIMEOUT,
            () => {
                timedOut = true;
                cancellable.cancel();
                return GLib.SOURCE_REMOVE;
            }
        );

        let dropStream;
        let bufferedStream;
        try {
            [dropStream] = await drop.read_async(
                [mime],
                GLib.PRIORITY_DEFAULT,
                cancellable
            );

            bufferedStream = Gio.BufferedInputStream.new_sized(
                dropStream,
                limit + 1
            );
            while (bufferedStream.get_available() <= limit) {
                const bytesRead = await bufferedStream.fill_async(
                    -1,
                    GLib.PRIORITY_DEFAULT,
                    cancellable
                );
                if (bytesRead === 0)
                    break;
            }

            const bytes = bufferedStream.peek_buffer().slice();
            if (bytes.length > limit)
                throw new Error(`Drop representation exceeds ${limit} bytes`);

            return bytes;
        } finally {
            if (!timedOut)
                GLib.source_remove(timeout);
            const streamToClose = bufferedStream ?? dropStream;
            if (streamToClose) {
                await streamToClose.close_async(
                    GLib.PRIORITY_DEFAULT,
                    null
                );
            }
        }
    }

    // Classify the decoded representation for routing. Whether a filesystem
    // action can actually be performed is decided by its downstream handler.
    _classifyURIListText(text) {
        const types = Enums.DropContentsType;
        const targets = Enums.DndTargetInfo;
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

        const webURLs = uris.filter(uri => WebUtils.webURL(uri));
        if (webURLs.length === uris.length) {
            return {
                type: types.WEB_LINKS,
                links: webURLs.map(url => ({url, title: ''})),
                customIcon: null,
            };
        }

        if (webURLs.length) {
            return {
                type: types.UNSUPPORTED,
                reason: 'Mixed web URLs and file URIs',
            };
        }

        const fileSchemes = Gio.Vfs.get_default().get_supported_uri_schemes();
        const hasUnsupportedScheme = uris.some(uri =>
            !fileSchemes.includes(GLib.Uri.peek_scheme(uri).toLowerCase()));
        if (hasUnsupportedScheme) {
            return {
                type: types.UNSUPPORTED,
                reason: 'URI scheme has no file backend',
            };
        }

        return {
            type: types.FILE_REFERENCES,
            references: uris.join('\r\n'),
            format: targets.URI_LIST,
        };
    }

    _createImageFileContents(mime, bytes) {
        const contentType = WebUtils.parseMime(mime)?.type;
        const loader = GdkPixbuf.PixbufLoader.new_with_mime_type(
            contentType === 'image/jpg' ? 'image/jpeg' : contentType
        );
        let suitable = false;
        loader.connect('size-prepared', (_loader, width, height) => {
            suitable = width > 0 && height > 0 &&
                width <= 16384 && height <= 16384 &&
                width * height <= 16 * 1024 * 1024;
            if (!suitable)
                loader.set_size(1, 1);
        });

        try {
            loader.write(bytes);
        } finally {
            loader.close();
        }

        const format = loader.get_format();
        const extensions = format?.get_extensions() ?? [];
        const subtype = contentType.split('/')[1];
        const preferredExtension = {
            jpeg: 'jpg',
            'svg+xml': 'svg',
        }[subtype] ?? subtype;
        const extension = extensions.includes(preferredExtension)
            ? preferredExtension
            : extensions[0];
        if (!suitable || !extension)
            throw new Error('Unsupported or oversized image');

        return {
            type: Enums.DropContentsType.FILE_CONTENT,
            name: `Image.${extension}`,
            // Preserve the source encoding and animation.
            bytes: new GLib.Bytes(bytes),
        };
    }

    _unsupportedContents() {
        return {
            type: Enums.DropContentsType.UNSUPPORTED,
            reason: 'No unambiguous web link or usable plain text',
        };
    }

    _offersMime(mime) {
        return this._dropContext.mimeTypes.includes(mime);
    }

    _offersAnyMime(mimeTypes) {
        return mimeTypes.some(mime => this._offersMime(mime));
    }

    _rethrowIfCancelled(error) {
        if (this._dropContext.cancellable?.is_cancelled())
            throw error;
    }
};

/**
 * Negotiate one drop without reading unnecessary representations.
 *
 * 1. Choose an initial route from the advertised formats.
 * 2. If text/uri-list is the only decisive format, read and classify it
 *    during hover as web links, file references, or unsupported.
 * 3. Apply destination policy and advertise the selected action.
 * 4. Capture stable drop state when the drop is accepted.
 *
 * The hover-time URI-list result is retained so accepted-drop processing
 * does not transfer the same representation again.
 */
const DropSession = class {
    constructor(gtkDropController, desktopManager) {
        this._gtkDropController = gtkDropController;
        this._desktopManager = desktopManager;
        this._thumbnailLoader = desktopManager.ThumbnailLoader;
        this._drop = null;
        this._formats = null;
        this._mimeTypes = [];
        this._mimeTypeSet = new Set();
        this._route = null;
        this._classifiedURIListContents = null;
        this._cancellable = null;
        this._cancellableSignalId = 0;
        this._effectiveDestination = null;
        this._selectionCanBeRepositioned = true;
        this._hovering = false;
        this._dropBeingProcessed = null;
        this._destroyed = false;
    }

    // Public drop-target API. The grid forwards GTK events here while the
    // session owns the current drop, its destination, and its advertised action.
    accept(drop) {
        this._updateDrop(drop);
        const accepted = this.acceptsDrop;
        if (!accepted)
            this.release(drop);
        return accepted;
    }

    enter(drop) {
        this._updateDrop(drop);
        this._hovering = true;
        return this._updateAction();
    }

    motion(drop, pointerDestination) {
        this._updateDrop(drop);
        return this._updateAction(pointerDestination);
    }

    resolveEffectiveDestination(drop, pointerDestination) {
        this._updateDrop(drop);
        this._effectiveDestination =
            this._applyDestinationPolicy(pointerDestination);
        return this._effectiveDestination;
    }

    canDropOn(destination) {
        if (!this._preferredActionFor(destination))
            return false;

        if (this._routeCreatesDesktopContent()) {
            return !destination.fileItem &&
                (this._drop.get_actions() & Gdk.DragAction.COPY) !== 0;
        }

        return !destination.fileItem || destination.fileItem.dropCapable;
    }

    /**
     * Read all contents offered by one accepted drop.
     *
     * @param {object} context immutable state captured for the accepted drop
     * @returns {Promise<DropContents>} fully decoded contents
     */
    async readDropContents(context) {
        this._dropBeingProcessed = context.drop;
        this._hovering = false;
        const contents = await this._readCapturedDropContents(context);

        if (context.cancellable.is_cancelled())
            throw new Error('Drop was cancelled while reading its contents');

        return contents;
    }

    reportDropError(context, error) {
        if (!context.cancellable.is_cancelled())
            console.error(error);
    }

    completeDrop(drop, action) {
        try {
            drop.finish(action);
        } finally {
            if (this._dropBeingProcessed === drop)
                this._dropBeingProcessed = null;
            this.release(drop);
        }
    }

    leave(drop) {
        if (this._drop !== drop)
            return;

        this._hovering = false;
        if (this._dropBeingProcessed !== drop)
            this.release(drop);
    }

    release(drop) {
        if (this._drop !== drop)
            return;

        this._releaseCurrentDrop();
    }

    destroy() {
        if (this._destroyed)
            return;

        this._releaseCurrentDrop();
        this._gtkDropController = null;
        this._desktopManager = null;
        this._thumbnailLoader = null;
        this._destroyed = true;
    }

    // Current-drop ownership is established once, including the offered
    // formats, cancellation scope, initial route, and grid movement policy.
    _updateDrop(drop) {
        if (this._drop === drop)
            return;

        this._releaseCurrentDrop();

        this._drop = drop;
        this._selectionCanBeRepositioned =
            this._desktopManager.selectionCanBeRepositioned();
        this._formats = drop.get_formats();
        this._mimeTypes = this._formats.get_mime_types();
        this._mimeTypeSet = new Set(this._mimeTypes);
        this._route = this._chooseInitialDropRoute();

        const cancellable = new Gio.Cancellable();
        this._cancellableSignalId = cancellable.connect(() =>
            this._cancelDrop(drop, cancellable));
        this._cancellable = cancellable;
        this._classifyURIListForRouting(drop);
    }

    // Context capture freezes the decisions and values used after GTK's drop
    // callback returns. GDK, Gio, and file-item objects retain their identity.
    _captureReadContext() {
        return Object.freeze({
            drop: this._drop,
            cancellable: this._cancellable,
            route: this._route,
            formats: this._formats,
            mimeTypes: Object.freeze([...this._mimeTypes]),
            classifiedURIListContents: this._snapshotDropContents(
                this._classifiedURIListContents
            ),
        });
    }

    _snapshotDropContents(contents) {
        if (!contents)
            return null;

        const snapshot = {...contents};
        if (contents.links) {
            snapshot.links = Object.freeze(contents.links.map(link =>
                Object.freeze({...link})));
        }

        return Object.freeze(snapshot);
    }

    // Negotiation classifies the cached formats, applies destination policy,
    // chooses an action, and advertises that action on the current Gdk.Drop.
    _offersMime(mimeType) {
        return this._mimeTypeSet.has(mimeType);
    }

    _offersAnyMime(mimeTypes) {
        return mimeTypes.some(mimeType => this._offersMime(mimeType));
    }

    _offersType(gtype) {
        return this._formats.contain_gtype(gtype);
    }

    _preferredActionFor(destination = null) {
        const routes = Enums.DndOfferRoute;
        if (this._routeCreatesDesktopContent()) {
            if (destination?.fileItem)
                return Gdk.DragAction.NONE ?? 0;
            return this._drop.get_actions() & Gdk.DragAction.COPY;
        }

        if (this._route === routes.INSPECT_URI_LIST ||
            this._route === routes.UNSUPPORTED)
            return Gdk.DragAction.NONE ?? 0;

        if (destination?.fileItem) {
            if (!destination.fileItem.dropCapable)
                return Gdk.DragAction.NONE ?? 0;

            if (destination.fileItem._fileExtra ===
                Enums.FileType.EXTERNAL_DRIVE)
                return Gdk.DragAction.COPY;
        } else if (this._route === routes.INTERNAL_DESKTOP_ITEMS &&
            destination && !this._selectionCanBeRepositioned) {
            return Gdk.DragAction.NONE ?? 0;
        }

        return Gdk.DragAction.MOVE;
    }

    _routeCreatesDesktopContent() {
        const routes = Enums.DndOfferRoute;
        return this._route === routes.READ_FILE_CONTENT ||
            this._route === routes.READ_TEXT_OR_WEB_LINK;
    }

    _chooseInitialDropRoute() {
        const routes = Enums.DndOfferRoute;
        const targets = Enums.DndTargetInfo;

        if (this._offersMime(targets.DING_ICON_LIST))
            return routes.INTERNAL_DESKTOP_ITEMS;

        if (this._offersMime(targets.GNOME_ICON_LIST))
            return routes.FILE_OPERATION;

        if (this._offersAnyMime(targets.URL_FORMATS))
            return routes.READ_TEXT_OR_WEB_LINK;

        if (this._offersMime(targets.URI_LIST))
            return routes.INSPECT_URI_LIST;

        if (this._offersType(Gdk.FileList.$gtype) ||
            this._offersType(Gio.File.$gtype))
            return routes.FILE_OPERATION;

        if (this._offersFileContents())
            return routes.READ_FILE_CONTENT;

        if (WebUtils.htmlFormats(this._mimeTypes).length ||
            this._offersAnyMime(targets.TEXT_FORMATS))
            return routes.READ_TEXT_OR_WEB_LINK;

        return routes.UNSUPPORTED;
    }

    _chooseResolvedDropRoute(contents) {
        const routes = Enums.DndOfferRoute;
        const types = Enums.DropContentsType;
        if (contents.type === types.FILE_REFERENCES)
            return routes.FILE_OPERATION;
        if (contents.type === types.UNSUPPORTED)
            return routes.UNSUPPORTED;
        return routes.READ_TEXT_OR_WEB_LINK;
    }

    _offersFileContents() {
        return this._mimeTypes.some(mime => WebUtils.contentName(mime)) ||
            WebUtils.imageFormats(this._mimeTypes).length > 0;
    }

    _applyDestinationPolicy(pointerDestination) {
        if (this._shouldTreatFileItemAsGridDestination(pointerDestination))
            return {...pointerDestination, fileItem: null};

        return pointerDestination;
    }

    _shouldTreatFileItemAsGridDestination(pointerDestination) {
        return this._route ===
            Enums.DndOfferRoute.INTERNAL_DESKTOP_ITEMS &&
            pointerDestination.fileItem?._hasToRouteDragToGrid();
    }

    _updateAction(destination = null) {
        this._effectiveDestination = destination
            ? this._applyDestinationPolicy(destination)
            : null;
        const action = this._preferredActionFor(this._effectiveDestination);
        this._advertiseAction(action);
        return action;
    }

    _advertiseAction(action) {
        if (!this._drop)
            return;

        const noAction = Gdk.DragAction.NONE ?? 0;
        if (!action) {
            this._drop.status(noAction, noAction);
            return;
        }

        const routes = Enums.DndOfferRoute;
        if (this._routeCreatesDesktopContent()) {
            this._drop.status(action, action);
            return;
        }

        if (this._route === routes.INSPECT_URI_LIST ||
            this._route === routes.UNSUPPORTED) {
            this._drop.status(noAction, noAction);
            return;
        }

        this._drop.status(this.supportedDropActions, action);
    }

    _classifyURIListForRouting(drop) {
        if (this._route !== Enums.DndOfferRoute.INSPECT_URI_LIST)
            return;

        const context = this._captureReadContext();
        void this._readAndClassifyURIListContents(context)
            .catch(() => ({
                type: Enums.DropContentsType.UNSUPPORTED,
                reason: 'Unable to read URI list',
            }))
            .then(contents => {
                if (this._destroyed || this._drop !== drop)
                    return contents;

                this._classifiedURIListContents = contents;
                this._route = this._chooseResolvedDropRoute(contents);

                if (this._route === Enums.DndOfferRoute.UNSUPPORTED)
                    this._rejectAndReleaseDrop(drop);
                else if (this._hovering)
                    this._updateAction(this._effectiveDestination);

                return contents;
            });
    }

    _rejectAndReleaseDrop(drop) {
        this._gtkDropController?.reject_drop(drop);
        this.release(drop);
    }

    // Reader delegation is the only place where the session knows how drop
    // representations are transferred and decoded. The reader receives one
    // captured context and never reads mutable session state.
    _readCapturedDropContents(context) {
        return this._createContentsReader(context).readDropContents();
    }

    _readAndClassifyURIListContents(context) {
        return this._createContentsReader(context).readAndClassifyURIList();
    }

    _createContentsReader(context = this._captureReadContext()) {
        return new DropContentsReader(context, this._thumbnailLoader);
    }

    // Cleanup disconnects cancellation before cancelling I/O, then clears every
    // reference owned by the current drop in one place.

    _cancelDrop(drop, cancellable) {
        if (this._drop !== drop ||
            this._cancellable !== cancellable)
            return;

        const noAction = Gdk.DragAction.NONE ?? 0;
        drop.status(noAction, noAction);
        this._clearCurrentDrop();
    }

    _releaseCurrentDrop() {
        const cancellable = this._cancellable;
        const cancellableSignalId = this._cancellableSignalId;
        try {
            if (cancellableSignalId)
                cancellable.disconnect(cancellableSignalId);
            cancellable?.cancel();
        } finally {
            this._clearCurrentDrop();
        }
    }

    _clearCurrentDrop() {
        this._drop = null;
        this._formats = null;
        this._mimeTypes = [];
        this._mimeTypeSet.clear();
        this._route = null;
        this._classifiedURIListContents = null;
        this._cancellable = null;
        this._cancellableSignalId = 0;
        this._effectiveDestination = null;
        this._selectionCanBeRepositioned = true;
        this._hovering = false;
    }

    // Getters expose the current synchronous state. `dropContext` is the one
    // exception: it returns a frozen snapshot for the asynchronous drop chain.
    get dropContext() {
        const destination = this._effectiveDestination;
        const effectiveDestination = destination
            ? Object.freeze({
                ...destination,
                localPosition: Object.freeze([...destination.localPosition]),
                globalPosition: Object.freeze([...destination.globalPosition]),
            })
            : null;
        const readContext = this._captureReadContext();

        return Object.freeze({
            ...readContext,
            selectedAction: this.selectedAction,
            effectiveDestination,
        });
    }

    get acceptsDrop() {
        return this._route !== Enums.DndOfferRoute.UNSUPPORTED;
    }

    get supportedDropActions() {
        return Gdk.DragAction.MOVE |
            Gdk.DragAction.COPY |
            Gdk.DragAction.LINK |
            Gdk.DragAction.ASK;
    }

    get selectedAction() {
        let action = this._drop.get_actions();

        if (!Gdk.DragAction.is_unique(action) &&
            action > (Gdk.DragAction.COPY | Gdk.DragAction.MOVE))
            action = Gdk.DragAction.ASK;

        return action;
    }

    get drop() {
        return this._drop;
    }

    get route() {
        return this._route;
    }
};
