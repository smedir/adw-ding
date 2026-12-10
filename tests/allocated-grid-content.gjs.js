// Run under a disposable Wayland compositor (see allocated-grid-content.test.cjs).
import {Gtk, GLib} from '../dependencies/gi.js';
import {AllocatedGridContent} from '../dependencies/localFiles.js';

Gtk.init();
function assert(condition, message) {
    if (!condition)
        throw new Error(message);
}

function pause() {
    return new Promise(resolve => {
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 10, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        });
    });
}

async function waitFor(predicate, message) {
    const deadline = GLib.get_monotonic_time() + 3000000;
    while (!predicate()) {
        assert(GLib.get_monotonic_time() < deadline, message);
        // eslint-disable-next-line no-await-in-loop
        await pause();
    }
}

const reports = [];
const content = new AllocatedGridContent({
    onGeometryChanged: allocation => {
        reports.push(allocation);
        content.applyGeometry({
            windowWidth: allocation.width, windowHeight: allocation.height,
            gridWidth: allocation.width - 20, gridHeight: allocation.height - 20,
            margins: {top: 10, bottom: 10, left: 10, right: 10},
        });
    },
});
const widgets = content.createWidgetLayer();
content.setWidgetLayerOnTop(false);
const drawing = new Gtk.DrawingArea();
content.addDrawingLayer(drawing, {
    margins: {top: 10, bottom: 10, left: 10, right: 10},
});
// Existing positioned items must not become the window's minimum size.
const icon = new Gtk.Button({label: 'Far-away icon'});
const widget = new Gtk.Button({label: 'Far-away widget'});
content.iconContainer.put(icon, 2000, 1500);
widgets.put(widget, 2400, 1800);
const window = new Gtk.Window({decorated: false});
window.set_child(content.overlay);

try {
    window.set_default_size(300, 200);
    window.present();
    await waitFor(() => reports.some(r => r.width === 300 && r.height === 200),
        'Initial content allocation did not follow the window');
    // Wait until the initial configure has been painted before requesting
    // another size; otherwise GTK may still be completing its first map.
    let painted = false;
    const clock = window.get_frame_clock();
    const paintSignal = clock.connect('after-paint', () => {
        painted = true;
    });
    window.queue_draw();
    await waitFor(() => painted, 'Initial window frame was not painted');
    clock.disconnect(paintSignal);
    window.set_default_size(450, 350);
    await waitFor(() => content.allocation?.width === 450 &&
        reports.at(-1)?.height === 350, 'Content did not grow');
    window.set_default_size(180, 120);
    await waitFor(() => reports.at(-1)?.width === 180 && reports.at(-1)?.height === 120,
        'Positioned children or old requests prevented shrinking');
    const [minimum] = content.overlay.measure(Gtk.Orientation.HORIZONTAL, -1);
    assert(minimum === 0, 'Positioned content leaked into root minimum size');
    assert(drawing.get_size_request().every(value => value === -1),
        'Drawing layer acquired a fixed size request');
    assert(content.overlay.get_clip_overlay(content.actorLayer),
        'Overflowing positioned content must be clipped');
    assert(icon.get_parent() === content.iconContainer && widget.get_parent() === widgets,
        'Resizing reparented positioned items');

    // Resize notifications are deferred and coalesced, including duplicate sizes.
    const before = reports.length;
    content._allocationArea.emit('resize', 210, 130);
    content._allocationArea.emit('resize', 220, 140);
    content._allocationArea.emit('resize', 220, 140);
    assert(reports.length === before, 'Relayout notification ran during allocation');
    await waitFor(() => reports.length > before, 'Queued allocation was not reported');
    assert(reports.length === before + 1 && reports.at(-1).width === 220,
        'Allocation burst did not collapse to its latest dimensions');

    const settled = reports.length;
    content._allocationArea.emit('resize', 0, 0);
    content._allocationArea.emit('resize', 230, 150);
    content.destroy();
    await pause();
    assert(reports.length === settled, 'Disposed content delivered a stale notification');
    print('native allocated content checks passed');
} finally {
    content.destroy();
    window.destroy();
}
