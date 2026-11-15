/* SPDX-License-Identifier: GPL-3.0-or-later */
export const TRACE_OPERATIONS = [
    'layout', 'layout-profile', 'layout-solver', 'layout-reconcile', 'layout-io', 'layout-format',
    'startup', 'shutdown', 'windows', 'widgets', 'files', 'icons', 'desktop-mutation',
    'drag-drop', 'shell-drag-drop', 'clipboard', 'copy', 'paste', 'paste-as-link', 'file-operations',
];

// Pure policy: safe to share between Shell, the app, and diagnostic tests.
/**
 * Validate a runtime trace configuration without accepting misspelled controls.
 *
 * @param {string} text
 */
export function parseTraceConfiguration(text) {
    const value = JSON.parse(text);
    if (!value || Array.isArray(value) || typeof value !== 'object' ||
        !Array.isArray(value.operations) ||
        value.operations.some(name => !TRACE_OPERATIONS.includes(name)) ||
        Object.keys(value).some(key => !['operations', 'verbose', 'payloadPreviews'].includes(key)) ||
        ['verbose', 'payloadPreviews'].some(key => key in value && typeof value[key] !== 'boolean'))
        throw new Error('Expected operations with known names and optional boolean verbose/payloadPreviews');
    return {
        operations: [...new Set(value.operations)], verbose: value.verbose ?? false,
        payloadPreviews: value.payloadPreviews ?? false,
    };
}

/**
 * Classify unscoped events by their operation.
 *
 * @param {string} stage
 * @param {object} details
 */
export function traceCategory(stage, details = {}) {
    if (stage.startsWith('layout.profile.'))
        return 'layout-profile';
    if (stage.startsWith('layout.solver.'))
        return 'layout-solver';
    if (stage.startsWith('layout.reconcile.'))
        return 'layout-reconcile';
    if (stage.startsWith('layout.io.'))
        return 'layout-io';
    if (stage.startsWith('layout.format.'))
        return 'layout-format';
    if (stage.startsWith('layout.'))
        return 'layout';
    if (stage.startsWith('desktop.mutation.'))
        return 'desktop-mutation';
    if (stage.startsWith('shell.drag.'))
        return 'shell-drag-drop';
    if (/destroy|terminate|shutdown|disable|unmap|unrealize/.test(stage))
        return 'shutdown';
    if (stage.startsWith('clipboard.publish'))
        return 'copy';
    if (stage.startsWith('clipboard.paste'))
        return details.asLink ? 'paste-as-link' : 'paste';
    if (stage.startsWith('clipboard.') || stage.startsWith('content.'))
        return 'clipboard';
    if (stage.startsWith('drop.'))
        return 'drag-drop';
    if (stage.startsWith('operations.'))
        return 'file-operations';
    if (/^(widgets?|shell\.widget)\./.test(stage))
        return 'widgets';
    if (/^(windows?|grid|geometry|shell\.window|shell\.geometry)\./.test(stage))
        return 'windows';
    if (stage.startsWith('icon.'))
        return 'icons';
    if (/^(files|desktop)\./.test(stage))
        return 'files';
    return 'startup';
}

/**
 * Select event detail while retaining errors for enabled operations.
 *
 * @param {object} configuration
 * @param {string} stage
 * @param {object} details
 * @param {string} category
 */
export function traceAllowed(configuration, stage, details = {}, category = traceCategory(stage, details)) {
    if (!configuration)
        return true;
    const sharedMonitor = stage.startsWith('layout.profile.monitors.');
    if (!configuration.operations.includes(category) &&
        !(sharedMonitor && configuration.operations.includes('windows')))
        return false;
    if (stage.startsWith('layout.'))
        return !details.verboseOnly || configuration.verbose;
    if (stage.startsWith('shell.drag.') && !configuration.verbose &&
        (details.verboseOnly || details.repeated) && details.result !== 'error' &&
        !details.error && !stage.endsWith('.slow'))
        return false;
    const decoded = details.result === 'complete' &&
        (stage === 'content.decoded' && category === 'drag-drop' ||
         stage === 'content.clipboard.decoded' && ['clipboard', 'paste', 'paste-as-link'].includes(category));
    return configuration.verbose || decoded || details.result === 'error' || /error|cancel|reject|\.slow$/.test(stage) ||
        !/desktop\.mutation\.(wait|hold)$|firstSnapshot|placement\.|stream\.open|bytes\.read|text\.decoded|\.read$|\.decoded$|\.queue$|\.mutation$/.test(stage);
}

/**
 * Remove payload previews while preserving summary metadata.
 *
 * @param {object} configuration
 * @param {object} details
 */
export function traceDetails(configuration, details) {
    if (!configuration || configuration.payloadPreviews)
        return details;
    // Strip already bounded previews while keeping type, sizes and item counts.
    const clean = value => {
        if (!value || typeof value !== 'object')
            return value;
        if (Array.isArray(value))
            return value.map(clean);
        const result = {};
        for (const [key, entry] of Object.entries(value)) {
            if (['returnedValue', 'target'].includes(key)) {
                const redact = item => {
                    if (typeof item === 'string' && item !== 'null')
                        return {characters: item.length, redacted: true};
                    if (Array.isArray(item))
                        return item.map(redact);
                    return clean(item);
                };
                result[key] = redact(entry);
                continue;
            }
            if (!['text', 'values', 'executable', 'destinationUri', 'destination', 'file', 'uri', 'url', 'title', 'name'].includes(key))
                result[key] = clean(entry);
        }
        return result;
    };
    return clean(details);
}
