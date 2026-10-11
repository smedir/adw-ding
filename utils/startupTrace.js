/* Runtime diagnostics for the startup debug branch. */
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import {parseTraceConfiguration, traceAllowed, traceCategory, traceDetails} from './tracePolicy.js';

const started = GLib.get_monotonic_time();
const pid = new Gio.Credentials().get_unix_pid();
let sequence = 0;
let operation = 0;
let objectSequence = 0;
const objects = new WeakMap();
const pending = new Map();
let configuration = null;
const transferPolicies = new Map();
let configFile = Gio.File.new_for_path(GLib.build_filenamev([
    GLib.get_user_config_dir(), 'com.desktop.ding', 'trace.json',
]));
let monitor = null;
let monitoredPath = null;
let reloadSource = 0;
let lastWarning = null;

function reloadConfiguration() {
    try {
        const [, bytes] = configFile.load_contents(null);
        configuration = parseTraceConfiguration(new TextDecoder().decode(bytes));
        lastWarning = null;
    } catch (error) {
        if (error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND)) {
            configuration = null;
            lastWarning = null;
        } else {
            const warning = String(error);
            if (warning !== lastWarning)
                console.warn(`DING-STARTUP trace configuration: ${warning}; retaining previous configuration`);
            lastWarning = warning;
        }
    }
    // Watch the nearest existing directory, including creation of the application directory.
    let directory = configFile.get_parent();
    while (directory && !directory.query_exists(null))
        directory = directory.get_parent();
    if (!directory || directory.get_path() === monitoredPath)
        return;
    monitor?.cancel();
    monitor = directory.monitor_directory(Gio.FileMonitorFlags.NONE, null);
    monitoredPath = directory.get_path();
    monitor.connect('changed', () => {
        if (reloadSource)
            GLib.source_remove(reloadSource);
        reloadSource = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 100, () => {
            reloadSource = 0;
            try {
                reloadConfiguration();
            } catch (error) {
                console.warn(`DING-STARTUP trace monitor: ${error}`);
            }
            return GLib.SOURCE_REMOVE;
        });
    });
}

/**
 * Select the app-owned configuration directory before emitting app entry logs.
 * Shell uses the desktop app ID by default.
 *
 * @param {string} applicationId
 */
export function setTraceApplicationId(applicationId) {
    if (!['com.desktop.ding', 'com.desktop.dingtest'].includes(applicationId))
        throw new Error(`Unknown trace application ID: ${applicationId}`);
    if (reloadSource) {
        GLib.source_remove(reloadSource);
        reloadSource = 0;
    }
    monitor?.cancel();
    monitor = null;
    monitoredPath = null;
    configuration = null;
    lastWarning = null;
    configFile = Gio.File.new_for_path(GLib.build_filenamev([
        GLib.get_user_config_dir(), applicationId, 'trace.json',
    ]));
    try {
        reloadConfiguration();
    } catch (error) {
        console.warn(`DING-STARTUP trace monitor: ${error}`);
    }
}

try {
    reloadConfiguration();
} catch (error) {
    console.warn(`DING-STARTUP trace monitor: ${error}`);
}

/**
 * Capture runtime selection for a transfer and its nested operations.
 *
 * @param {object} cancellable
 * @param {string} category
 */
export function registerTransferTrace(cancellable, category) {
    const id = traceId(cancellable);
    transferPolicies.set(id, {configuration, category});
    // Bound diagnostic state; cancellables themselves are never retained.
    if (transferPolicies.size > 256)
        transferPolicies.delete(transferPolicies.keys().next().value);
}

function policyFor(stage, details) {
    return transferPolicies.get(details.transferId) ?? {
        configuration, category: traceCategory(stage, details),
    };
}

function writeTrace(stage, details, policy) {
    if (!traceAllowed(policy.configuration, stage, details, policy.category))
        return;
    try {
        console.log(`DING-STARTUP ${JSON.stringify({
            pid, seq: ++sequence,
            elapsed_ms: Math.round((GLib.get_monotonic_time() - started) / 1000),
            stage, ...traceDetails(policy.configuration, details),
        })}`);
    } catch (error) {
        console.error(`DING-STARTUP logging error: ${error.message}`);
    }
}


/**
 * Write one journal record, tagged by process and elapsed time.
 *
 * @param {string} stage
 * @param {object} details
 */
export function trace(stage, details = {}) {
    try {
        writeTrace(stage, details, policyFor(stage, details));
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
    const policy = policyFor(stage, details);
    if (!traceAllowed(policy.configuration, stage, details, policy.category)) {
        return (result = 'complete', extra = {}) => {
            if (result === 'error' || traceAllowed(policy.configuration, stage, {...details, result}, policy.category))
                writeTrace(stage, {result, ...details, ...extra}, policy);
        };
    }
    const id = ++operation;
    const time = GLib.get_monotonic_time();
    pending.set(id, {stage, ...details, time});
    writeTrace(stage, {id, result: 'begin', ...details}, policy);
    return (result = 'complete', extra = {}) => {
        pending.delete(id);
        writeTrace(stage, {
            id, result,
            duration_ms: Math.round((GLib.get_monotonic_time() - time) / 1000),
            ...details, ...extra,
        }, policy);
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
                if (!traceAllowed(policyFor('startup.state', {}).configuration, 'startup.state'))
                    return GLib.SOURCE_REMOVE;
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
