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
let lastConfigurationEvent = null;
let configurationRevision = 0;
const SLOW_OPERATION_MS = 1000;

function publishConfiguration() {
    const details = {
        applicationId: configFile.get_parent().get_basename(),
        path: configFile.get_path(),
        mode: configuration ? 'selected' : 'full',
        operations: configuration ? [...configuration.operations].sort() : ['all'],
        verbose: configuration?.verbose ?? true,
        payloadPreviews: configuration?.payloadPreviews ?? true,
    };
    const fingerprint = JSON.stringify(details);
    if (fingerprint === lastConfigurationEvent)
        return;
    lastConfigurationEvent = fingerprint;
    configurationRevision++;
    // Control acknowledgement remains visible even when tracing is switched off.
    writeTrace('trace.configuration', details, {configuration: null});
}

function reloadConfiguration(announce = true) {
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
    if (announce)
        publishConfiguration();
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
    reloadConfiguration(false);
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
        publishConfiguration();
        writeTrace(stage, details, policyFor(stage, details));
    } catch (e) {
        console.error(`DING-STARTUP logging error: ${e.message}`);
    }
}

/** Emit a complete, lazily collected layout payload in journal-sized pieces.
 *
 * @param {string} stage
 * @param {Function} collect
 * @param {object} details
 */
export function traceLayoutPayload(stage, collect, details = {}) {
    try {
        const policy = policyFor(stage, details);
        if (!traceAllowed(policy.configuration, stage, {verboseOnly: true}, policy.category))
            return;
        const identities = new Map();
        const anonymous = value => {
            if (!identities.has(value))
                identities.set(value, `redacted-${identities.size + 1}`);
            return identities.get(value);
        };
        const redact = (value, parent = null) => {
            if (typeof value === 'string')
                return anonymous(value);
            if (Array.isArray(value))
                return value.map(entry => redact(entry));
            if (!value || typeof value !== 'object')
                return value;
            return Object.fromEntries(Object.entries(value).map(([key, entry]) => [
                !['profiles', 'registeredProfiles', 'icons', 'widgets', 'lastActiveProfileKeysByNamespace'].includes(parent) &&
                /^[a-zA-Z_][a-zA-Z_0-9-]*$/.test(key) ? key : anonymous(key), redact(entry, key),
            ]));
        };
        const serialized = JSON.stringify(collect(), (_key, value) => {
            if (value instanceof Map)
                return Object.fromEntries(value);
            return value === undefined ? {absent: true} : value;
        });
        const text = policy.configuration && !policy.configuration.payloadPreviews
            ? JSON.stringify(redact(JSON.parse(serialized))) : serialized;
        const payloadId = ++operation;
        // Small even after JSON escaping; concatenate chunks before JSON.parse.
        const chunks = Math.max(1, Math.ceil(text.length / 1500));
        for (let part = 0; part < chunks; part++) {
            writeTrace(stage, {
                ...details, verboseOnly: true, payloadId, part: part + 1, parts: chunks,
                redacted: Boolean(policy.configuration && !policy.configuration.payloadPreviews),
                chunk: text.slice(part * 1500, (part + 1) * 1500),
            }, policy);
        }
    } catch (error) {
        trace(stage, {...details, result: 'error', reason: 'diagnostic-payload-failed'});
    }
}

/**
 * Check selection before collecting optional diagnostic object details.
 *
 * @param {string} stage
 */
export function isTraceEnabled(stage) {
    publishConfiguration();
    return traceAllowed(configuration, stage);
}

/**
 * Identify effective configuration changes for diagnostic deduplication.
 */
export function traceConfigurationRevision() {
    return configurationRevision;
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
    publishConfiguration();
    const policy = policyFor(stage, details);
    if (policy.configuration && !policy.configuration.operations.includes(policy.category))
        return () => {};
    const id = ++operation;
    const time = GLib.get_monotonic_time();
    pending.set(id, {stage, ...details, time});
    writeTrace(stage, {id, result: 'begin', ...details}, policy);
    let slowSource = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SLOW_OPERATION_MS, () => {
        slowSource = 0;
        writeTrace(`${stage}.slow`, {
            ...details, id, waiting_stage: stage, threshold_ms: SLOW_OPERATION_MS,
            waiting_ms: Math.round((GLib.get_monotonic_time() - time) / 1000),
        }, policy);
        return GLib.SOURCE_REMOVE;
    });
    let finished = false;
    return (result = 'complete', extra = {}) => {
        if (finished)
            return;
        finished = true;
        if (slowSource)
            GLib.source_remove(slowSource);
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
 * Snapshot outstanding diagnostic work before shutdown cancellation begins.
 *
 * @param {object} details
 */
export function reportShutdownSummary(details = {}) {
    const now = GLib.get_monotonic_time();
    const spans = [...pending].map(([id, entry]) => ({
        id, stage: entry.stage, transferId: entry.transferId ?? null,
        waiting_ms: Math.round((now - entry.time) / 1000),
    }));
    trace('shutdown.summary', {
        ...details, outstandingSpans: spans.length,
        outstandingReadSpans: spans.filter(span => /content\.(bytes|typed).*read/.test(span.stage)).length,
        tracedTransferIds: [...new Set(spans.map(span => span.transferId).filter(Boolean))],
        spans: spans.slice(0, 20), spansTruncated: spans.length > 20,
    });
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
