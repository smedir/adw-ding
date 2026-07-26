#!/usr/bin/gjs -m
/* eslint-disable no-await-in-loop */

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk?version=4.0';
import Gdk from 'gi://Gdk?version=4.0';
import Graphene from 'gi://Graphene';
import Gsk from 'gi://Gsk';
import Pango from 'gi://Pango';

const BATCH_SIZE = Number.parseInt(GLib.getenv('BATCH_SIZE') ?? '500', 10);
const SMALL_BATCH_SIZE = Number.parseInt(GLib.getenv('SMALL_BATCH_SIZE') ?? '54', 10);
const ROUNDS = Number.parseInt(GLib.getenv('ROUNDS') ?? '15', 10);
const HOLD_MS = Number.parseInt(GLib.getenv('HOLD_MS') ?? '1000', 10);
const IDLE_MS = Number.parseInt(GLib.getenv('IDLE_MS') ?? '1000', 10);
const ICON_NAME = GLib.getenv('ICON_NAME') ?? 'text-x-generic-symbolic';
const ICON_SIZE = Number.parseInt(GLib.getenv('ICON_SIZE') ?? '48', 10);
const MODE = GLib.getenv('MODE') ?? 'picture-from-image';
const POPULATION = GLib.getenv('POPULATION') ?? 'constant';
const EMBLEM_NAME = GLib.getenv('EMBLEM_NAME') ?? 'emblem-ok-symbolic';

function readMemory() {
    const pid = 'self';

    try {
        const [okStatus, statusBytes] =
            GLib.file_get_contents(`/proc/${pid}/status`);

        if (!okStatus)
            return null;

        const status = new TextDecoder().decode(statusBytes);

        const valueFor = key => {
            const match = status.match(
                new RegExp(`^${key}:\\s+(\\d+)\\s+kB$`, 'm')
            );

            return match ? Number.parseInt(match[1], 10) : 0;
        };

        let pssKb = 0;

        try {
            const [okPss, pssBytes] =
                GLib.file_get_contents(`/proc/${pid}/smaps_rollup`);

            if (okPss) {
                const pssText = new TextDecoder().decode(pssBytes);
                const match = pssText.match(/^Pss:\s+(\d+)\s+kB$/m);

                if (match)
                    pssKb = Number.parseInt(match[1], 10);
            }
        } catch (error) {
            logError(error, 'Unable to read smaps_rollup');
        }

        return {
            pid: GLib.get_prgname() ?? 'self',
            rssMiB: valueFor('VmRSS') / 1024,
            pssMiB: pssKb / 1024,
            anonMiB: valueFor('RssAnon') / 1024,
            fileMiB: valueFor('RssFile') / 1024,
            threads: valueFor('Threads'),
        };
    } catch (error) {
        logError(error, 'Unable to read process memory');
        return null;
    }
}

function printMemory(label) {
    const memory = readMemory();

    if (!memory)
        return;

    print(
        `${new Date().toISOString()} ` +
        `${label} ` +
        `pid=${memory.pid} ` +
        `RSS=${memory.rssMiB.toFixed(1)} ` +
        `PSS=${memory.pssMiB.toFixed(1)} ` +
        `ANON=${memory.anonMiB.toFixed(1)} ` +
        `FILE=${memory.fileMiB.toFixed(1)} ` +
        `THREADS=${memory.threads}`
    );
}

function delay(milliseconds) {
    return new Promise(resolve => {
        GLib.timeout_add_once(GLib.PRIORITY_DEFAULT, milliseconds, resolve);
    });
}

function allowMainLoopToDrain() {
    return new Promise(resolve => {
        GLib.idle_add_once(GLib.PRIORITY_DEFAULT_IDLE, resolve);
    });
}

const PictureChurnApplication = GObject.registerClass(
class PictureChurnApplication extends Gtk.Application {
    constructor() {
        super({
            application_id: 'com.example.GtkPictureChurn',
            flags: Gio.ApplicationFlags.DEFAULT_FLAGS,
        });

        this._window = null;
        this._container = null;
        this._rows = [];
        this._theme = null;
        this._reportSourceId = 0;
        this._running = false;
        this._fakeDesktopManager = null;
    }

    vfunc_activate() {
        if (!this._window)
            this._buildUi();

        this._window.present();

        if (this._running)
            return;

        this._running = true;
        this._run().catch(error => {
            logError(error, 'Stress test failed');
            this.quit();
        });
    }

    vfunc_shutdown() {
        if (this._reportSourceId) {
            GLib.Source.remove(this._reportSourceId);
            this._reportSourceId = 0;
        }

        this._destroyBatch();
        super.vfunc_shutdown();
    }

    _buildUi() {
        this._container = new Gtk.Box({
            orientation: Gtk.Orientation.VERTICAL,
            spacing: 4,
            margin_top: 12,
            margin_bottom: 12,
            margin_start: 12,
            margin_end: 12,
        });

        const scroller = new Gtk.ScrolledWindow({
            child: this._container,
            hexpand: true,
            vexpand: true,
        });

        this._window = new Gtk.ApplicationWindow({
            application: this,
            title: `GTK icon churn: ${MODE}`,
            default_width: 700,
            default_height: 800,
            child: scroller,
        });

        this._window.connect('close-request', () => {
            this.quit();
            return false;
        });

        this._theme = Gtk.IconTheme.get_for_display(Gdk.Display.get_default());
        this._fakeDesktopManager = this._createFakeDesktopManager();
    }

    _createFakeDesktopManager() {
        return {
            dragManager: {
                activeDragItems: [],
                lastPointer: {x: 0, y: 0},
            },
            DesktopIconsUtil: {
                marker: 'DesktopIconsUtil',
            },
            FileUtils: {
                marker: 'FileUtils',
            },
            Prefs: {
                freePositionIcons: false,
            },
            Enums: {
                FileType: {
                    NONE: 0,
                },
            },
            ThumbnailLoader: {
                marker: 'ThumbnailLoader',
            },
            activeFileItem: null,
            trackedItems: new Set(),
            lastHoverItem: null,
        };
    }

    _lookupIconPaintable() {
        return this._theme.lookup_icon(
            ICON_NAME,
            null,
            ICON_SIZE,
            1,
            Gtk.TextDirection.NONE,
            Gtk.IconLookupFlags.FORCE_SYMBOLIC
        );
    }

    _lookupEmblemPaintable() {
        return this._theme.lookup_icon(
            EMBLEM_NAME,
            null,
            Math.max(16, Math.floor(ICON_SIZE / 2)),
            1,
            Gtk.TextDirection.NONE,
            Gtk.IconLookupFlags.FORCE_SYMBOLIC
        );
    }

    _renderThemePaintableToTexture() {
        const sourcePaintable = this._lookupIconPaintable();
        const snapshot = Gtk.Snapshot.new();
        sourcePaintable.snapshot(snapshot, ICON_SIZE, ICON_SIZE);
        const node = snapshot.to_node();

        if (!node)
            return sourcePaintable;

        return this._window.get_renderer().render_texture(node, null);
    }

    _renderSnapshotPaintable() {
        const sourcePaintable = this._lookupIconPaintable();
        const snapshot = Gtk.Snapshot.new();
        sourcePaintable.snapshot(snapshot, ICON_SIZE, ICON_SIZE);
        return snapshot.to_paintable(null);
    }

    _renderEmblemedPaintable() {
        const basePaintable = this._lookupIconPaintable();
        const emblemPaintable = this._lookupEmblemPaintable();
        const snapshot = Gtk.Snapshot.new();

        basePaintable.snapshot(snapshot, ICON_SIZE, ICON_SIZE);

        const emblemSize = Math.max(16, Math.floor(ICON_SIZE / 2));
        const inset = Math.max(2, Math.floor(ICON_SIZE / 16));
        const x = ICON_SIZE - emblemSize - inset;
        const y = ICON_SIZE - emblemSize - inset;

        snapshot.push_shadow([
            new Gsk.Shadow({
                color: new Gdk.RGBA({red: 0, green: 0, blue: 0, alpha: 0.25}),
                dx: 0,
                dy: 1,
                radius: 1,
            }),
        ]);
        snapshot.translate(new Graphene.Point({x, y}));
        emblemPaintable.snapshot(snapshot, emblemSize, emblemSize);
        snapshot.translate(new Graphene.Point({x: -x, y: -y}));
        snapshot.pop();

        return snapshot.to_paintable(null);
    }

    _createIconWidget() {
        switch (MODE) {
        case 'image-only':
            return new Gtk.Image({
                icon_name: ICON_NAME,
                pixel_size: ICON_SIZE,
                halign: Gtk.Align.CENTER,
            });
        case 'picture-from-theme': {
            const picture = new Gtk.Picture({
                can_shrink: false,
                keep_aspect_ratio: true,
                width_request: ICON_SIZE,
                height_request: ICON_SIZE,
                halign: Gtk.Align.CENTER,
            });
            picture.set_paintable(this._lookupIconPaintable());
            return picture;
        }
        case 'picture-from-texture': {
            const picture = new Gtk.Picture({
                can_shrink: false,
                keep_aspect_ratio: true,
                width_request: ICON_SIZE,
                height_request: ICON_SIZE,
                halign: Gtk.Align.CENTER,
            });
            picture.set_paintable(this._renderThemePaintableToTexture());
            return picture;
        }
        case 'picture-from-snapshot': {
            const picture = new Gtk.Picture({
                can_shrink: false,
                keep_aspect_ratio: true,
                width_request: ICON_SIZE,
                height_request: ICON_SIZE,
                halign: Gtk.Align.CENTER,
            });
            picture.set_paintable(this._renderSnapshotPaintable());
            return picture;
        }
        case 'picture-emblemed': {
            const picture = new Gtk.Picture({
                can_shrink: false,
                keep_aspect_ratio: true,
                width_request: ICON_SIZE,
                height_request: ICON_SIZE,
                halign: Gtk.Align.CENTER,
            });
            picture.set_paintable(this._renderEmblemedPaintable());
            return picture;
        }
        case 'drag-paintable-idle':
        case 'drag-paintable-snapshot':
        case 'picture-from-image':
        default: {
            const image = new Gtk.Image({
                icon_name: ICON_NAME,
                pixel_size: ICON_SIZE,
            });
            const picture = new Gtk.Picture({
                can_shrink: false,
                keep_aspect_ratio: true,
                width_request: ICON_SIZE,
                height_request: ICON_SIZE,
                halign: Gtk.Align.CENTER,
            });
            picture.set_paintable(image.get_paintable() ?? this._lookupIconPaintable());
            return {picture, image};
        }
        }
    }

    _createDingIconTree(index) {
        const container = new Gtk.Box({
            orientation: Gtk.Orientation.VERTICAL,
            halign: Gtk.Align.CENTER,
            focusable: true,
            can_focus: true,
            accessible_role: Gtk.AccessibleRole.LABEL,
        });
        container.add_css_class('desktop-icon-container');

        const destroyHandlerId = container.connect('destroy', () => {
        });

        const icon = new Gtk.Picture({
            can_shrink: false,
            keep_aspect_ratio: true,
            halign: Gtk.Align.CENTER,
            width_request: ICON_SIZE,
            height_request: ICON_SIZE,
        });

        const image = new Gtk.Image({
            icon_name: ICON_NAME,
            pixel_size: ICON_SIZE,
        });
        icon.set_paintable(image.get_paintable() ?? this._lookupIconPaintable());

        const iconContainer = new Gtk.Box({
            orientation: Gtk.Orientation.HORIZONTAL,
            halign: Gtk.Align.CENTER,
            hexpand: false,
            baseline_position: Gtk.BaselinePosition.CENTER,
        });
        iconContainer.append(icon);

        const label = new Gtk.Label({
            label: `Item ${index + 1}`,
            halign: Gtk.Align.CENTER,
            natural_wrap_mode: Gtk.NaturalWrapMode.WORD,
            ellipsize: Pango.EllipsizeMode.END,
            wrap: true,
            wrap_mode: Pango.WrapMode.WORD_CHAR,
            yalign: 0.0,
            xalign: 0.0,
            justify: Gtk.Justification.CENTER,
            lines: 2,
        });

        const labelContainer = new Gtk.Box({
            orientation: Gtk.Orientation.VERTICAL,
            name: 'file-item',
        });

        label.add_css_class('file-label-vertical');
        labelContainer.append(iconContainer);
        labelContainer.append(label);
        container.append(labelContainer);

        const motionController = new Gtk.EventControllerMotion({
            propagation_phase: Gtk.PropagationPhase.CAPTURE,
        });
        icon.add_controller(motionController);

        const motionEnterId = motionController.connect('enter', () => {
        });
        const motionLeaveId = motionController.connect('leave', () => {
        });

        const labelStateId = labelContainer.connect('state-flags-changed', () => {
        });

        const dragPaintable = Gtk.WidgetPaintable.new(container);
        const dragPaintableInvalidateId = dragPaintable.connect('invalidate-size', () => {
        });

        this._container.append(container);

        return {
            row: container,
            container,
            destroyHandlerId,
            picture: icon,
            image,
            iconContainer,
            label,
            labelContainer,
            motionController,
            motionEnterId,
            motionLeaveId,
            labelStateId,
            dragPaintable,
            dragPaintableInvalidateId,
            dragSnapshot: null,
        };
    }

    _createDingLikeObject(index, tree) {
        const file = Gio.File.new_for_path(`/tmp/picture-chrun-item-${index}`);
        const fileInfo = new Gio.FileInfo();
        fileInfo.set_attribute_string(Gio.FILE_ATTRIBUTE_STANDARD_NAME, `Item ${index + 1}`);
        fileInfo.set_attribute_string(Gio.FILE_ATTRIBUTE_STANDARD_DISPLAY_NAME, `Item ${index + 1}`);
        fileInfo.set_attribute_string(Gio.FILE_ATTRIBUTE_STANDARD_CONTENT_TYPE, 'text/plain');

        const item = {
            _desktopManager: this._fakeDesktopManager,
            _dragManager: this._fakeDesktopManager.dragManager,
            DesktopIconsUtil: this._fakeDesktopManager.DesktopIconsUtil,
            FileUtils: this._fakeDesktopManager.FileUtils,
            Prefs: this._fakeDesktopManager.Prefs,
            Enums: this._fakeDesktopManager.Enums,
            ThumbnailLoader: this._fakeDesktopManager.ThumbnailLoader,
            _fileTypeEnum: 0,
            _queryFileInfoCancellable: new Gio.Cancellable(),
            _grid: null,
            _column: null,
            _row: null,
            _lastClickTime: 0,
            _lastClickButton: 0,
            _clickCount: 0,
            _isSelected: false,
            _isSpecial: false,
            _keyboardSelected: false,
            _savedCoordinates: null,
            _dropCoordinates: null,
            _normalCoordinates: null,
            _monitorIndex: null,
            _destroyed: false,
            thumbnail: null,
            thumbnailFile: null,
            DBusUtils: {
                marker: 'DBusUtils',
            },
            _fileInfo: fileInfo,
            _gioMount: null,
            _file: file,
            isStackTop: false,
            stackUnique: false,
            container: tree.container,
            _icon: tree.picture,
            _iconContainer: tree.iconContainer,
            _label: tree.label,
            _labelContainer: tree.labelContainer,
            iconRectangle: new Gdk.Rectangle(),
            iconLocalWindowRectangle: new Gdk.Rectangle(),
            labelRectangle: new Gdk.Rectangle(),
            _showToolTip() {
                this._desktopManager.lastHoverItem = this;
            },
            _destroyToolTip() {
                if (this._desktopManager.lastHoverItem === this)
                    this._desktopManager.lastHoverItem = null;
            },
            onDestroy() {
                this._destroyed = true;
                this._desktopManager.trackedItems.delete(this);
                if (this._desktopManager.activeFileItem === this)
                    this._desktopManager.activeFileItem = null;
            },
        };

        this._fakeDesktopManager.trackedItems.add(item);
        this._fakeDesktopManager.activeFileItem = item;

        return item;
    }

    _createRow(index) {
        if (MODE === 'ding-icon-tree') {
            this._rows.push(this._createDingIconTree(index));
            return;
        }

        if (MODE === 'ding-icon-object') {
            const tree = this._createDingIconTree(index);
            const item = this._createDingLikeObject(index, tree);
            tree.item = item;
            this._rows.push(tree);
            return;
        }

        const row = new Gtk.Box({
            orientation: Gtk.Orientation.HORIZONTAL,
            spacing: 8,
        });

        const label = new Gtk.Label({
            label: `Item ${index + 1}`,
            xalign: 0,
            hexpand: true,
        });

        let iconWidget;
        let picture = null;
        let image = null;

        if (
            MODE === 'picture-from-image' ||
            MODE === 'drag-paintable-idle' ||
            MODE === 'drag-paintable-snapshot'
        ) {
            const widgets = this._createIconWidget();
            picture = widgets.picture;
            image = widgets.image;
            iconWidget = picture;
        } else {
            iconWidget = this._createIconWidget();
            if (iconWidget instanceof Gtk.Picture)
                picture = iconWidget;
            else if (iconWidget instanceof Gtk.Image)
                image = iconWidget;
        }

        row.append(iconWidget);
        row.append(label);

        this._container.append(row);

        let dragPaintable = null;
        let dragSnapshot = null;

        if (MODE === 'drag-paintable-idle' || MODE === 'drag-paintable-snapshot')
            dragPaintable = Gtk.WidgetPaintable.new(row);

        if (MODE === 'drag-paintable-snapshot' && dragPaintable) {
            const snapshot = Gtk.Snapshot.new();
            dragPaintable.snapshot(snapshot, ICON_SIZE * 2, ICON_SIZE);
            dragSnapshot = snapshot.to_paintable(null);
        }

        this._rows.push({
            row,
            label,
            picture,
            image,
            dragPaintable,
            dragSnapshot,
        });
    }

    _batchSizeForRound(round) {
        if (POPULATION === 'alternate')
            return round % 2 === 1 ? BATCH_SIZE : SMALL_BATCH_SIZE;

        return BATCH_SIZE;
    }

    _createBatch(round) {
        const batchSize = this._batchSizeForRound(round);

        for (let index = 0; index < batchSize; index++)
            this._createRow(index);
    }

    _destroyBatch() {
        for (const item of this._rows) {
            if (item.motionController) {
                if (item.motionEnterId)
                    item.motionController.disconnect(item.motionEnterId);
                if (item.motionLeaveId)
                    item.motionController.disconnect(item.motionLeaveId);
            }

            if (item.labelContainer && item.labelStateId)
                item.labelContainer.disconnect(item.labelStateId);

            if (item.dragPaintable && item.dragPaintableInvalidateId)
                item.dragPaintable.disconnect(item.dragPaintableInvalidateId);

            if (item.picture)
                item.picture.set_paintable(null);

            if (item.image)
                item.image.set_from_paintable(null);

            if (item.dragPaintable)
                item.dragPaintable.set_widget(null);
            item.dragPaintable = null;
            item.dragSnapshot = null;

            if (item.item) {
                item.item.onDestroy();
                if (item.item._queryFileInfoCancellable)
                    item.item._queryFileInfoCancellable.cancel();
                item.item._queryFileInfoCancellable = null;
                item.item._fileInfo = null;
                item.item._file = null;
                item.item.container = null;
                item.item._icon = null;
                item.item._iconContainer = null;
                item.item._label = null;
                item.item._labelContainer = null;
                item.item = null;
            }

            if (item.container && item.destroyHandlerId)
                item.container.disconnect(item.destroyHandlerId);

            if (item.row.get_parent() === this._container)
                this._container.remove(item.row);
        }

        this._rows.length = 0;
    }

    async _run() {
        print(
            `Starting mode=${MODE} rounds=${ROUNDS} batch=${BATCH_SIZE} ` +
            `smallBatch=${SMALL_BATCH_SIZE} population=${POPULATION} ` +
            `hold=${HOLD_MS}ms idle=${IDLE_MS}ms icon=${ICON_NAME} size=${ICON_SIZE} ` +
            `emblem=${EMBLEM_NAME}`
        );

        printMemory('baseline');

        for (let round = 1; round <= ROUNDS; round++) {
            this._createBatch(round);

            await allowMainLoopToDrain();
            await delay(HOLD_MS);
            printMemory(`round=${round} created batch=${this._rows.length}`);

            this._destroyBatch();

            await allowMainLoopToDrain();
            await delay(IDLE_MS);
            printMemory(`round=${round} destroyed batch=0`);
        }

        print('');
        print('Stress rounds complete.');
        print('The application will remain open for observation.');
        print('Close the window or press Ctrl+C to exit.');
        print('');

        this._reportSourceId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            5000,
            () => {
                printMemory('post-test');
                return GLib.SOURCE_CONTINUE;
            }
        );
    }
});

const app = new PictureChurnApplication();
app.run([]);
