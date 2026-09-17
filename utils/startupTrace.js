/* Always-on diagnostics for the startup debug branch. No environment switch. */
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

const started = GLib.get_monotonic_time();
const pid = new Gio.Credentials().get_unix_pid();
let sequence = 0;
let operation = 0;
let objectSequence = 0;
const objects = new WeakMap();
const pending = new Map();

/**
 * Write one journal record, tagged by process and elapsed time.
 *
 * @param {string} stage
 * @param {object} details
 */
export function trace(stage, details = {}) {
    try {
        console.log(`DING-STARTUP ${JSON.stringify({
            pid, seq: ++sequence,
            elapsed_ms: Math.round((GLib.get_monotonic_time() - started) / 1000),
            stage, ...details,
        })}`);
    } catch (e) {
        console.error(`DING-STARTUP logging error: ${e.message}`);
    }
}

/**
 * Assign an anonymous, process-local identity without retaining the object.
 *
 * @param {object} object
 */
export function traceId(object) {
    if (!objects.has(object))
        objects.set(object, ++objectSequence);
    return objects.get(object);
}

/**
 * Track an operation until the returned completion callback runs.
 *
 * @param {string} stage
 * @param {object} details
 */
export function beginTrace(stage, details = {}) {
    const id = ++operation;
    const time = GLib.get_monotonic_time();
    pending.set(id, {stage, ...details, time});
    trace(stage, {id, result: 'begin', ...details});
    return (result = 'complete', extra = {}) => {
        pending.delete(id);
        trace(stage, {
            id, result,
            duration_ms: Math.round((GLib.get_monotonic_time() - time) / 1000),
            ...details, ...extra,
        });
    };
}

/**
 * Observe completion or rejection while preserving the result or error.
 *
 * @param {string} stage
 * @param {Function} callback
 * @param {object} details
 */
export async function traceAsync(stage, callback, details = {}) {
    const finish = beginTrace(stage, details);
    try {
        const result = await callback();
        finish();
        return result;
    } catch (e) {
        finish('error', {error: String(e), stack: e?.stack});
        throw e;
    }
}

/**
 * Read visibility and allocation without requesting a layout or redraw.
 *
 * @param {object} widget
 */
export function widgetState(widget) {
    if (!widget)
        return null;
    return {
        visible: widget.get_visible(), mapped: widget.get_mapped(),
        realized: widget.get_realized(), width: widget.get_allocated_width(),
        height: widget.get_allocated_height(), opacity: widget.get_opacity(),
    };
}

/**
 * Report state and outstanding operations at bounded startup intervals.
 *
 * @param {Function} getState
 */
export function watchStartup(getState) {
    const sources = new Set();
    for (const seconds of [5, 15, 30]) {
        const source = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, seconds, () => {
            sources.delete(source);
            try {
                trace('startup.state', {seconds, ...getState()});
                for (const [id, entry] of pending) {
                    const {time, stage, ...details} = entry;
                    trace('startup.pending', {
                        id, waiting_stage: stage, ...details,
                        waiting_ms: Math.round((GLib.get_monotonic_time() - time) / 1000),
                    });
                }
            } catch (e) {
                trace('startup.state.error', {error: String(e), stack: e.stack});
            }
            return GLib.SOURCE_REMOVE;
        });
        sources.add(source);
    }
    return () => {
        for (const source of sources)
            GLib.source_remove(source);
        sources.clear();
    };
}
