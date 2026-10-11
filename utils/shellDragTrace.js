/* SPDX-License-Identifier: GPL-3.0-or-later */
import GLib from 'gi://GLib';
import {trace, traceId, beginTrace, isTraceEnabled, traceConfigurationRevision} from './startupTrace.js';

const histories = new WeakMap();
let requestSequence = 0;

/**
 * Describe an actor/delegate without retaining it or serializing GI objects.
 *
 * @param {object} object
 */
export function objectSummary(object) {
    if (!object || !isTraceEnabled('shell.drag.object'))
        return null;
    try {
        return {
            objectId: traceId(object),
            type: String(object.constructor?.name ?? '<unknown>').slice(0, 80),
            name: object.get_name?.()?.slice(0, 80),
        };
    } catch (error) {
        return {summaryError: String(error)};
    }
}

/**
 * Suppress unchanged decisions in normal mode, preserving every verbose event.
 *
 * @param {object} owner
 * @param {string} stage
 * @param {object} details
 * @param {object} options
 * @param {boolean} options.verboseOnly
 * @param {object} options.signature
 */
export function event(owner, stage, details = {}, {verboseOnly = false, signature = details} = {}) {
    try {
        if (!isTraceEnabled(`shell.drag.${stage}`))
            return;
        let entry = histories.get(owner);
        const revision = traceConfigurationRevision();
        if (!entry || entry.revision !== revision) {
            entry = {revision, history: new Map()};
            histories.set(owner, entry);
        }
        const {history} = entry;
        const fingerprint = JSON.stringify(signature);
        const repeated = history.get(stage) === fingerprint;
        history.set(stage, fingerprint);
        trace(`shell.drag.${stage}`, {...details, verboseOnly, repeated});
    } catch (_error) {
        // Diagnostics must not affect Shell drag handling.
    }
}

/**
 * Observe one D-Bus request on either side; IDs are process-local.
 *
 * @param {object} owner
 * @param {string} method
 * @param {object} details
 */
export function call(owner, method, details = {}) {
    const requestId = ++requestSequence;
    const started = GLib.get_monotonic_time();
    const finishSpan = beginTrace('shell.drag.dbus.call', {method, requestId, ...details, verboseOnly: true});
    let finished = false;
    const finish = (returnedValue, error = null) => {
        if (finished)
            return;
        finished = true;
        const result = {
            method, requestId, ...details, returnedValue,
            duration_ms: Math.round((GLib.get_monotonic_time() - started) / 1000),
            error: error ? String(error) : undefined,
        };
        finishSpan(error ? 'error' : 'complete', result);
        event(owner, `dbus.result.${method}`, result, {
            signature: {method, cursor: details.cursor, returnedValue, error: result.error},
            verboseOnly: method === 'getShellGlobalCoordinates',
        });
    };
    finish.requestId = requestId;
    return finish;
}
