/* DING: Desktop Icons New Generation for GNOME Shell
 *
 * Copyright (C) 2022 - 2026 Sundeep Mediratta (smedius@gmail.com)
 * Copyright (C) 2019 Sergio Costas (rastersoft@gmail.com)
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
import {GObject, Gtk, GLib} from '../dependencies/gi.js';

export {GridContent, ExplicitGridContent, AllocatedGridContent};

const DesktopActorLayer = GObject.registerClass(
class DesktopActorLayer extends Gtk.Fixed {
    setDrawingSuppressed(suppressed) {
        this._drawingSuppressed = suppressed;
        this.queue_draw();
    }

    vfunc_snapshot(snapshot) {
        // Let GTK snapshot the live children without drawing them on screen.
        const target = this._drawingSuppressed ? new Gtk.Snapshot() : snapshot;

        super.vfunc_snapshot(target);
    }
});

// Shared GTK content tree. Geometry calculations and placement stay with
// DesktopGrid; window configuration and presentation stay with the host.
class GridContent {
    constructor() {
        this.actorLayer = new DesktopActorLayer();

        this.iconContainer = new Gtk.Fixed();
        this.iconContext = this.iconContainer.get_style_context();
        this.iconContext.add_class('unhighlightdroptarget');
        this.actorLayer.put(this.iconContainer, 0, 0);

        this.overlay = new Gtk.Overlay();
        this.overlay.set_hexpand(true);
        this.overlay.set_vexpand(true);
        this.overlay.set_child(this.actorLayer);
    }

    applyGeometry({margins}) {
        this.setMargins(this.iconContainer, margins);
        if (this._drawingLayer)
            this.setMargins(this._drawingLayer, margins);
        if (this.widgetContainer)
            this.setMargins(this.widgetContainer, margins);
    }

    addDrawingLayer(layer, {margins}) {
        this._drawingLayer = layer;
        this.setMargins(layer, margins);
        this.overlay.add_overlay(layer);
        layer.set_can_target(false);
        layer.set_visible(true);
    }

    createWidgetLayer() {
        this.widgetContainer = new Gtk.Fixed();
        this.actorLayer.put(this.widgetContainer, 0, 0);
        this.widgetContainer.set_name('widget-container');
        this.widgetContainer.set_focusable(true);
        return this.widgetContainer;
    }

    setWidgetLayerOnTop(onTop) {
        // Reorder siblings without unparenting either layer.
        if (onTop) {
            this.widgetContainer.insert_after(this.actorLayer, this.iconContainer);
            this.widgetContainer.add_css_class('widgets-on-top');
        } else {
            this.iconContainer.insert_after(this.actorLayer, this.widgetContainer);
            this.widgetContainer.remove_css_class('widgets-on-top');
        }

        this.iconContainer.opacity = onTop ? 0.05 : 1.0;
        this.iconContainer.set_can_target(!onTop);
        this.widgetContainer.set_can_target(onTop);
    }

    setMargins(widget, {top, bottom, left, right}) {
        widget.margin_top = top;
        widget.margin_bottom = bottom;
        const leftToRight = widget.get_direction() === Gtk.TextDirection.LTR;
        if (leftToRight) {
            widget.margin_start = left;
            widget.margin_end = right;
        } else {
            widget.margin_start = right;
            widget.margin_end = left;
        }
    }

    ensureAllocationComplete() {
        if (this._allocPromise)
            return this._allocPromise;

        const container = this.iconContainer;
        const overlay = this.overlay;

        this._allocPromise = new Promise(resolve => {
            let tickId = 0;
            let stableFrames = 0;

            const cleanup = () => {
                if (tickId)
                    container.remove_tick_callback(tickId);
                this._allocPromise = null;
            };

            const isAllocated = widget => {
                const aw = widget.get_allocated_width();
                const ah = widget.get_allocated_height();
                return aw > 0 && ah > 0;
            };

            const isLayoutReady = () => {
                return isAllocated(container) && isAllocated(overlay);
            };

            if (isLayoutReady()) {
                this.overlay.queue_draw();
                resolve();
                cleanup();
                return;
            }

            tickId = container.add_tick_callback(() => {
                if (isLayoutReady())
                    stableFrames++;
                else
                    stableFrames = 0;

                if (stableFrames >= 2) {
                    cleanup();
                    this.overlay.queue_draw();
                    resolve();
                    return GLib.SOURCE_REMOVE;
                }

                return GLib.SOURCE_CONTINUE;
            });
        });

        return this._allocPromise;
    }

    queue_draw() {
        this.iconContainer.queue_draw();
        this.overlay.queue_draw();
    }
}

// External geometry remains authoritative for the existing desktop modes.
// Keep their minimum-size requests out of the shared content implementation.
class ExplicitGridContent extends GridContent {
    constructor(width, height) {
        super();
        this.actorLayer.set_size_request(width, height);
        this.iconContainer.set_size_request(width, height);
        this.overlay.set_size_request(width, height);
    }

    applyGeometry(geometry) {
        const {windowWidth, windowHeight, gridWidth, gridHeight} = geometry;
        // The overlay retains its initial request, matching existing behavior.
        this.iconContainer.set_size_request(windowWidth, windowHeight);
        this.actorLayer.set_size_request(windowWidth, windowHeight);
        if (this._drawingLayer)
            this._drawingLayer.set_size_request(windowWidth, windowHeight);
        if (this.widgetContainer)
            this.widgetContainer.set_size_request(gridWidth, gridHeight);
        super.applyGeometry(geometry);
    }

    addDrawingLayer(layer, geometry) {
        layer.set_size_request(geometry.windowWidth, geometry.windowHeight);
        super.addDrawingLayer(layer, geometry);
    }
}

// The measuring child follows GTK allocation; positioned content is an
// unmeasured, clipped overlay so off-screen icons cannot prevent shrinking.
class AllocatedGridContent extends GridContent {
    constructor({onGeometryChanged} = {}) {
        super();
        this._onGeometryChanged = onGeometryChanged;
        this._geometryIdle = 0;
        this._destroyed = false;
        this._allocation = null;
        this._reportedAllocation = null;

        this.overlay.set_child(null);
        this._allocationArea = new Gtk.DrawingArea();
        this.overlay.set_child(this._allocationArea);
        this.overlay.add_overlay(this.actorLayer);
        this.overlay.set_measure_overlay(this.actorLayer, false);
        this.overlay.set_clip_overlay(this.actorLayer, true);
        this._allocationSignal = this._allocationArea.connect('resize',
            (_area, width, height) => this._recordAllocation(width, height));
    }

    get allocation() {
        return this._allocation;
    }

    _recordAllocation(width, height) {
        if (this._destroyed || width <= 0 || height <= 0)
            return;
        if (this._allocation?.width === width &&
            this._allocation?.height === height)
            return;

        this._allocation = Object.freeze({width, height});
        if (this._geometryIdle)
            return;

        // Icon placement must not run inside GTK's allocation callback.
        this._geometryIdle = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._geometryIdle = 0;
            const allocation = this._allocation;
            if (this._reportedAllocation?.width !== allocation.width ||
                this._reportedAllocation?.height !== allocation.height) {
                this._reportedAllocation = allocation;
                this._onGeometryChanged?.(allocation);
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    applyGeometry(geometry) {
        const {windowWidth, windowHeight, gridWidth, gridHeight} = geometry;
        // These requests cover the input layers only. The actor layer is not
        // measured by the outer overlay and cannot impose a window minimum.
        this.iconContainer.set_size_request(windowWidth, windowHeight);
        this.actorLayer.set_size_request(windowWidth, windowHeight);
        if (this.widgetContainer)
            this.widgetContainer.set_size_request(gridWidth, gridHeight);
        super.applyGeometry(geometry);
    }

    destroy() {
        this._destroyed = true;
        if (this._geometryIdle) {
            GLib.source_remove(this._geometryIdle);
            this._geometryIdle = 0;
        }
        if (this._allocationSignal) {
            this._allocationArea.disconnect(this._allocationSignal);
            this._allocationSignal = 0;
        }
        this._onGeometryChanged = null;
    }
}
