/* SPDX-License-Identifier: GPL-3.0-or-later */
import {trace, beginTrace, traceId, registerTransferTrace, reportShutdownSummary} from './startupTrace.js';

const PREVIEW_LIMIT = 1024;
const LIST_LIMIT = 20;

// Logging must never interrupt transfer handling, including destroyed GI objects.
/**
 * Record a transfer event without interrupting its operation.
 *
 * @param {string} stage
 * @param {object} details
 */
export function transferTrace(stage, details = {}) {
    try {
        trace(stage, details);
    } catch (_error) {
        // Keep diagnostics passive.
    }
}

/**
 * Bound a text payload preview and preserve its original character count.
 *
 * @param {string} text
 */
export function textPreview(text) {
    return {
        text: text.slice(0, PREVIEW_LIMIT),
        characters: text.length,
        truncated: text.length > PREVIEW_LIMIT,
    };
}

/**
 * Bound both the number and size of file-reference previews.
 *
 * @param {Array} values
 */
export function listPreview(values) {
    return {
        count: values.length,
        values: values.slice(0, LIST_LIMIT).map(value => textPreview(String(value))),
        truncated: values.length > LIST_LIMIT,
    };
}

/**
 * Link a source and its cancellation scope across transfer stages.
 *
 * @param {object} source
 * @param {object} cancellable
 */
export function transferIdentity(source, cancellable = null) {
    return {
        sourceId: source ? traceId(source) : null,
        transferId: cancellable ? traceId(cancellable) : null,
    };
}

/**
 * Describe decoded content without serializing GI objects or binary data.
 *
 * @param {object} contents
 */
export function payloadSummary(contents) {
    try {
        if (!contents)
            return {contents: null};
        const summary = {
            type: contents.type, format: contents.format,
            isCut: contents.isCut, reason: contents.reason,
        };
        if (typeof contents.text === 'string')
            summary.payload = textPreview(contents.text);
        if (typeof contents.references === 'string')
            summary.references = textPreview(contents.references);
        else if (contents.references?.get_files)
            summary.references = listPreview(contents.references.get_files().map(file => file.get_uri()));
        if (contents.links) {
            summary.links = contents.links.slice(0, LIST_LIMIT).map(link => ({
                url: textPreview(link.url), title: textPreview(link.title ?? ''),
            }));
            summary.linkCount = contents.links.length;
            summary.linksTruncated = contents.links.length > LIST_LIMIT;
        }
        if (contents.bytes)
            summary.bytes = contents.bytes.get_size();
        if (contents.name)
            summary.name = textPreview(contents.name);
        if (contents.customIcon) {
            summary.icon = {
                width: contents.customIcon.get_width(),
                height: contents.customIcon.get_height(),
            };
        }
        return summary;
    } catch (error) {
        return {summaryError: String(error)};
    }
}

// Observe the existing operation; never request another representation for logs.
/**
 * Trace synchronous and asynchronous outcomes while preserving their values.
 *
 * @param {string} stage
 * @param {Function} callback
 * @param {object} details
 * @param {Function} summarize
 */
export function observeTransfer(stage, callback, details = {}, summarize = () => ({})) {
    const finish = beginTrace(stage, details);
    const complete = result => {
        let summary;
        try {
            summary = summarize(result);
        } catch (error) {
            summary = {summaryError: String(error)};
        }
        finish('complete', {...details, ...summary});
        return result;
    };
    const fail = error => {
        finish('error', {...details, error: String(error), stack: error?.stack});
        throw error;
    };
    try {
        const result = callback();
        if (result && typeof result.then === 'function')
            return result.then(complete, fail);
        return complete(result);
    } catch (error) {
        return fail(error);
    }
}

export {registerTransferTrace, reportShutdownSummary};

/**
 * Observe the remote service reply independently of local dispatch completion.
 *
 * @param {object} details
 */
export function beginRemoteOperation(details) {
    return beginTrace('operations.remote', details);
}
