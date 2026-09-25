/* SPDX-License-Identifier: GPL-3.0-or-later */
/* eslint-disable no-await-in-loop -- Drop representations are read sequentially. */
import {Gdk, Gio, GLib, GdkPixbuf} from '../dependencies/gi.js';
import {WebUtils} from '../dependencies/localFiles.js';

export {DropSession};

/** Keep all state belonging to one Gdk.Drop in one place. */
const DropSession = class {
    constructor(Enums, dropTarget = null,
        getSelectionCanBeRepositioned = () => true) {
        this._Enums = Enums;
        this._dropTarget = dropTarget;
        this._getSelectionCanBeRepositioned =
            getSelectionCanBeRepositioned;
        this._drop = null;
        this._formats = null;
        this._mimeTypes = [];
        this._mimeTypeSet = new Set();
        this._route = null;
        this._resolvedContents = null;
        this._textByMimeType = new Map();
        this._cancellable = null;
        this._cancellableSignalId = 0;
        this._uriListResolution = null;
        this._effectiveDestination = null;
        this._selectionCanBeRepositioned = true;
        this._hovering = false;
        this._processingContext = null;
        this._destroyed = false;
    }

    _updateDrop(drop) {
        if (this._drop === drop)
            return;

        this._releaseCurrentDrop();

        this._drop = drop;
        this._selectionCanBeRepositioned =
            this._getSelectionCanBeRepositioned();
        this._formats = drop.get_formats();
        this._mimeTypes = this._formats.get_mime_types();
        this._mimeTypeSet = new Set(this._mimeTypes);
        this._route = this._chooseInitialDropRoute();

        const cancellable = new Gio.Cancellable();
        this._cancellableSignalId = cancellable.connect(() =>
            this._cancelDrop(drop, cancellable));
        this._cancellable = cancellable;
        this._resolveURIList(drop);
    }

    accept(drop) {
        this._updateDrop(drop);
        return this.acceptsDrop;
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

    // Cached format queries

    offersMime(mimeType) {
        return this._mimeTypeSet.has(mimeType);
    }

    offersAnyMime(mimeTypes) {
        return mimeTypes.some(mimeType => this.offersMime(mimeType));
    }

    offersType(gtype) {
        return this._formats.contain_gtype(gtype);
    }

    async readText(mimeType) {
        if (!this.offersMime(mimeType))
            return '';

        if (this._textByMimeType.has(mimeType))
            return this._textByMimeType.get(mimeType);

        const cancellable = this._cancellable;
        let text = '';
        try {
            const bytes = await this._readDropRepresentationBytes(
                mimeType,
                1024 * 1024
            );
            text = WebUtils.decodeText(bytes).text;
        } catch (e) {
            this._rethrowIfDropWasCancelled(e, cancellable);
        }

        this._textByMimeType.set(mimeType, text);
        return text;
    }

    get acceptsDrop() {
        return this._route !== this._Enums.DndOfferRoute.UNSUPPORTED;
    }

    get supportedDropActions() {
        return Gdk.DragAction.MOVE |
            Gdk.DragAction.COPY |
            Gdk.DragAction.LINK |
            Gdk.DragAction.ASK;
    }

    // Action negotiation and routing policy

    preferredActionFor(destination = null) {
        const routes = this._Enums.DndOfferRoute;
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
                this._Enums.FileType.EXTERNAL_DRIVE)
                return Gdk.DragAction.COPY;
        } else if (this._route === routes.INTERNAL_DESKTOP_ITEMS &&
            destination && !this._selectionCanBeRepositioned) {
            return Gdk.DragAction.NONE ?? 0;
        }

        return Gdk.DragAction.MOVE;
    }

    canDropOn(destination) {
        if (!this.preferredActionFor(destination))
            return false;

        if (this._routeCreatesDesktopContent()) {
            return !destination.fileItem &&
                (this._drop.get_actions() & Gdk.DragAction.COPY) !== 0;
        }

        return !destination.fileItem || destination.fileItem.dropCapable;
    }

    get selectedAction() {
        if (this._processingContext)
            return this._processingContext.selectedAction;

        let action = this._drop.get_actions();

        if (!Gdk.DragAction.is_unique(action) &&
            action > (Gdk.DragAction.COPY | Gdk.DragAction.MOVE))
            action = Gdk.DragAction.ASK;

        return action;
    }

    _routeCreatesDesktopContent() {
        const routes = this._Enums.DndOfferRoute;
        return this._route === routes.READ_FILE_CONTENT ||
            this._route === routes.READ_TEXT_OR_WEB_LINK;
    }

    _chooseInitialDropRoute() {
        const routes = this._Enums.DndOfferRoute;
        const targets = this._Enums.DndTargetInfo;

        if (this.offersMime(targets.DING_ICON_LIST))
            return routes.INTERNAL_DESKTOP_ITEMS;

        if (this.offersMime(targets.GNOME_ICON_LIST))
            return routes.FILE_OPERATION;

        if (this.offersAnyMime(targets.URL_FORMATS))
            return routes.READ_TEXT_OR_WEB_LINK;

        if (this.offersMime(targets.URI_LIST))
            return routes.INSPECT_URI_LIST;

        if (this.offersType(Gdk.FileList.$gtype) ||
            this.offersType(Gio.File.$gtype))
            return routes.FILE_OPERATION;

        if (this._offersFileContents())
            return routes.READ_FILE_CONTENT;

        if (WebUtils.htmlFormats(this._mimeTypes).length ||
            this.offersAnyMime(targets.TEXT_FORMATS))
            return routes.READ_TEXT_OR_WEB_LINK;

        return routes.UNSUPPORTED;
    }

    _chooseResolvedDropRoute(contents) {
        const routes = this._Enums.DndOfferRoute;
        const types = this._Enums.DropContentsType;
        if (contents.type === types.FILE_REFERENCES)
            return routes.FILE_OPERATION;
        if (contents.type === types.UNSUPPORTED)
            return routes.UNSUPPORTED;
        return routes.READ_TEXT_OR_WEB_LINK;
    }

    _offersFileContents() {
        return this._mimeTypes.some(mime => WebUtils.contentName(mime)) ||
            this.offersAnyMime(this._Enums.DndTargetInfo.IMAGE_FORMATS);
    }

    _applyDestinationPolicy(pointerDestination) {
        if (this._shouldTreatFileItemAsGridDestination(pointerDestination))
            return {...pointerDestination, fileItem: null};

        return pointerDestination;
    }

    _shouldTreatFileItemAsGridDestination(pointerDestination) {
        return this._route ===
            this._Enums.DndOfferRoute.INTERNAL_DESKTOP_ITEMS &&
            pointerDestination.fileItem?._hasToRouteDragToGrid();
    }

    _updateAction(destination = null) {
        this._effectiveDestination = destination
            ? this._applyDestinationPolicy(destination)
            : null;
        const action = this.preferredActionFor(this._effectiveDestination);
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

        const routes = this._Enums.DndOfferRoute;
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

    // Native drop lifecycle

    _beginProcessing(drop) {
        this._updateDrop(drop);
        this._hovering = false;
        this._processingContext = {
            drop: this._drop,
            cancellable: this._cancellable,
            effectiveDestination: this._effectiveDestination,
            selectedAction: this.selectedAction,
        };
        return this;
    }

    /**
     * Read all contents offered by one accepted drop.
     *
     * @param {Gdk.Drop} drop accepted native drop
     * @returns {Promise<DropContents>} fully decoded contents
     */
    async readDropContents(drop) {
        this._beginProcessing(drop);
        const context = this._processingContext;
        const contents = await this._readCompleteDropContents();

        if (context.cancellable.is_cancelled() ||
            this._drop !== context.drop)
            throw new Error('Drop was cancelled while reading its contents');

        return contents;
    }

    finishWithPerformedAction(action) {
        const context = this._processingContext;
        const noAction = Gdk.DragAction.NONE ?? 0;
        if (!context)
            return;

        try {
            this.completeDrop(context.drop, action ?? noAction);
        } finally {
            this._processingContext = null;
        }
    }

    failDrop(error) {
        const context = this._processingContext;
        if (!context)
            return;

        if (!context.cancellable.is_cancelled())
            console.error(error);

        this.finishWithPerformedAction(Gdk.DragAction.NONE ?? 0);
    }

    completeDrop(drop, action) {
        try {
            drop.finish(action);
        } finally {
            this.release(drop);
        }
    }

    leave(drop) {
        if (this._drop !== drop)
            return;

        this._hovering = false;
        if (!this._processingContext)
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
        this._dropTarget = null;
        this._getSelectionCanBeRepositioned = null;
        this._destroyed = true;
    }

    _resolveURIList(drop) {
        if (this._route !== this._Enums.DndOfferRoute.INSPECT_URI_LIST)
            return;

        this._uriListResolution = this._readURIListDropContents()
            .catch(() => ({
                type: this._Enums.DropContentsType.UNSUPPORTED,
                reason: 'Unable to read URI list',
            }))
            .then(contents => {
                if (this._destroyed || this._drop !== drop)
                    return contents;

                this._resolvedContents = contents;
                this._route = this._chooseResolvedDropRoute(contents);

                if (this._route === this._Enums.DndOfferRoute.UNSUPPORTED)
                    this._rejectAndReleaseDrop(drop);
                else if (this._hovering)
                    this._updateAction(this._effectiveDestination);

                return contents;
            });
    }

    _rejectAndReleaseDrop(drop) {
        this._dropTarget?.reject_drop(drop);
        this.release(drop);
    }

    // Drop representation reading and decoding

    _createDropContentsFromURIList(text) {
        const types = this._Enums.DropContentsType;
        const targets = this._Enums.DndTargetInfo;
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
                icon: null,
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

    async _readDropRepresentationBytes(mime, limit) {
        const drop = this._drop;
        const cancellable = this._cancellable;
        let timedOut = false;

        const timeout = GLib.timeout_add(GLib.PRIORITY_DEFAULT,
            this._Enums.DND_DATA_TRANSFER_TIMEOUT, () => {
                timedOut = true;
                cancellable.cancel();
                return GLib.SOURCE_REMOVE;
            });

        let stream;
        try {
            [stream] = await drop.read_async(
                [mime],
                GLib.PRIORITY_DEFAULT,
                cancellable
            );

            const chunks = [];
            let length = 0;

            while (true) {
                const bytes = await stream.read_bytes_async(
                    65536,
                    GLib.PRIORITY_DEFAULT,
                    cancellable
                );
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

    _rethrowIfDropWasCancelled(error, cancellable) {
        if (cancellable?.is_cancelled())
            throw error;
    }

    async _readURIListDropContents() {
        const text = await this.readText(this._Enums.DndTargetInfo.URI_LIST);
        return this._createDropContentsFromURIList(text);
    }

    async _readExternalDropContents() {
        const routes = this._Enums.DndOfferRoute;
        const types = this._Enums.DropContentsType;

        if (this._route === routes.READ_FILE_CONTENT)
            return this._readOfferedFileContents();

        let uriListContents = null;
        let uriListInspected = false;

        if (this._route === routes.INSPECT_URI_LIST) {
            uriListContents = await this._readURIListDropContents();
            uriListInspected = true;

            if (uriListContents?.type !== types.WEB_LINKS)
                return uriListContents ?? this._unsupportedDropContents();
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
                uriListContents = await this._readURIListDropContents();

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
                icon: null,
            };
        }

        if (!plainText &&
            this.offersAnyMime(this._Enums.DndTargetInfo.IMAGE_FORMATS))
            return this._readOfferedFileContents();

        return plainText
            ? {type: types.TEXT, text: plainText}
            : this._unsupportedDropContents();
    }

    async _readExplicitWebLink(currentLink) {
        const targets = this._Enums.DndTargetInfo;
        let link = currentLink;

        for (const mime of targets.URL_FORMATS) {
            if (link?.title)
                break;

            const text = await this.readText(mime);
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
        const targets = this._Enums.DndTargetInfo;
        const description = await this.readText(targets.MOZ_URL_DESC);
        const describedURL = WebUtils.webURL(
            await this.readText(targets.MOZ_URL_DATA)
        );

        return describedURL === link.url
            ? {...link, title: description.trim()}
            : link;
    }

    async _readLinkFromHTML(currentLink) {
        for (const mime of WebUtils.htmlFormats(this._mimeTypes)) {
            const html = await this.readText(mime);
            const candidate = WebUtils.parseHTMLLink(html);
            if (candidate &&
                (!currentLink || candidate.url === currentLink.url))
                return candidate;
        }

        return currentLink;
    }

    async _readFirstPlainText() {
        for (const mime of this._Enums.DndTargetInfo.TEXT_FORMATS) {
            const text = await this.readText(mime);
            if (text)
                return text;
        }

        return '';
    }

    _unsupportedDropContents() {
        return {
            type: this._Enums.DropContentsType.UNSUPPORTED,
            reason: 'No unambiguous web link or usable plain text',
        };
    }

    async _readCompleteDropContents() {
        const drop = this._drop;
        const cancellable = this._cancellable;
        const targets = this._Enums.DndTargetInfo;
        const routes = this._Enums.DndOfferRoute;
        const types = this._Enums.DropContentsType;

        if (this._route === routes.INTERNAL_DESKTOP_ITEMS) {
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

        if (this.offersMime(targets.GNOME_ICON_LIST)) {
            const bytes = await this._readDropRepresentationBytes(
                targets.GNOME_ICON_LIST,
                1024 * 1024
            );
            return {
                type: types.FILE_REFERENCES,
                references: WebUtils.decodeText(bytes).text,
                format: targets.GNOME_ICON_LIST,
            };
        }

        if (this._route === routes.FILE_OPERATION &&
            !this._resolvedContents) {
            const type = this.offersType(Gdk.FileList.$gtype)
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

        const contents = this._resolvedContents ??
            await this._readExternalDropContents();

        if (contents.type !== types.WEB_LINKS)
            return contents;

        let icon = null;
        try {
            icon = await this._readOptionalWebLinkIcon();
        } catch (e) {
            this._rethrowIfDropWasCancelled(e, cancellable);
            // A missing optional image must not prevent link creation.
        }

        return {...contents, icon};
    }

    async _readOfferedFileContents() {
        const cancellable = this._cancellable;
        const named = this._mimeTypes.filter(mime =>
            WebUtils.contentName(mime));
        const images = this._Enums.DndTargetInfo.IMAGE_FORMATS.filter(mime =>
            this.offersMime(mime));

        for (const mime of [...named, ...images]) {
            try {
                const bytes = await this._readDropRepresentationBytes(
                    mime,
                    32 * 1024 * 1024
                );
                const name = WebUtils.contentName(mime);
                if (name) {
                    return {
                        type: this._Enums.DropContentsType.FILE_CONTENT,
                        name,
                        bytes: new GLib.Bytes(bytes),
                    };
                }

                return this._createImageFileContents(mime, bytes);
            } catch (e) {
                this._rethrowIfDropWasCancelled(e, cancellable);
            }
        }

        throw new Error('No usable file-content or image representation');
    }

    _createImageFileContents(mime, bytes) {
        const loader = GdkPixbuf.PixbufLoader.new_with_mime_type(
            mime === 'image/jpg' ? 'image/jpeg' : mime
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

        const extensions = {
            png: 'png',
            jpeg: 'jpg',
            gif: 'gif',
            webp: 'webp',
            tiff: 'tiff',
            bmp: 'bmp',
        };
        const extension = extensions[loader.get_format().get_name()];

        if (!suitable || !extension)
            throw new Error('Unsupported or oversized raster image');

        return {
            type: this._Enums.DropContentsType.FILE_CONTENT,
            name: `Image.${extension}`,
            // Preserve the source encoding and animation.
            bytes: new GLib.Bytes(bytes),
        };
    }

    async _readOptionalWebLinkIcon() {
        const cancellable = this._cancellable;
        const offeredImages =
            this._Enums.DndTargetInfo.IMAGE_FORMATS.filter(mime =>
                this.offersMime(mime));

        for (const mime of offeredImages) {
            try {
                const bytes = await this._readDropRepresentationBytes(
                    mime,
                    4 * 1024 * 1024
                );
                const icon = this._createWebLinkIcon(mime, bytes);
                if (icon)
                    return icon;
            } catch (e) {
                this._rethrowIfDropWasCancelled(e, cancellable);
            }
        }

        return null;
    }

    _createWebLinkIcon(mime, bytes) {
        const loader = GdkPixbuf.PixbufLoader.new_with_mime_type(
            mime === 'image/jpg' ? 'image/jpeg' : mime
        );
        let suitable = false;

        loader.connect('size-prepared', (_loader, width, height) => {
            suitable = width >= 8 && height >= 8 &&
                width <= 16384 && height <= 16384 &&
                width * height <= 16 * 1024 * 1024 &&
                width / height >= 0.5 && width / height <= 2;

            if (!suitable) {
                loader.set_size(1, 1);
                return;
            }

            const scale = Math.min(1, 512 / width, 512 / height);
            if (scale < 1) {
                loader.set_size(
                    Math.max(1, Math.round(width * scale)),
                    Math.max(1, Math.round(height * scale))
                );
            }
        });

        try {
            loader.write(bytes);
        } finally {
            loader.close();
        }

        if (!suitable)
            return null;

        return Gdk.Texture.new_for_pixbuf(loader.get_pixbuf())
            .save_to_png_bytes();
    }

    // Session cleanup and observable state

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
        this._resolvedContents = null;
        this._textByMimeType.clear();
        this._cancellable = null;
        this._cancellableSignalId = 0;
        this._uriListResolution = null;
        this._effectiveDestination = null;
        this._selectionCanBeRepositioned = true;
        this._hovering = false;
    }

    get drop() {
        return this._drop;
    }

    get effectiveDestination() {
        return this._processingContext?.effectiveDestination ??
            this._effectiveDestination;
    }

    get formats() {
        return this._formats;
    }

    get mimeTypes() {
        return this._mimeTypes;
    }

    get route() {
        return this._route;
    }

    get resolvedContents() {
        return this._resolvedContents;
    }

    get cancellable() {
        return this._cancellable;
    }
};
