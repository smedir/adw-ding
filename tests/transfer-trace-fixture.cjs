/* eslint-env node */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

/**
 *
 */
function createTransferTracing() {
    const records = [];
    const ids = new WeakMap();
    let sequence = 0;
    const trace = (stage, details) => records.push({stage, ...details});
    const source = fs.readFileSync(path.join(__dirname, '../utils/transferTrace.js'), 'utf8')
        .replace(/^import .*;\n/gm, '').replace(/^export \{.*\};\n/gm, '').replace(/^export /gm, '');
    const tracing = vm.runInNewContext(`${source}\n({transferTrace, observeTransfer, transferIdentity, payloadSummary, textPreview, listPreview, registerTransferTrace, beginRemoteOperation})`, {
        trace,
        registerTransferTrace: () => {},
        traceId: object => {
            if (!ids.has(object))
                ids.set(object, ++sequence);
            return ids.get(object);
        },
        beginTrace: (stage, details) => {
            trace(stage, {result: 'begin', ...details});
            return (result, extra) => trace(stage, {...details, result, ...extra});
        },
    });
    return {...tracing, TransferTrace: tracing, records};
}

module.exports = {createTransferTracing};

/**
 * Load the real Shell trace helper and policy with deterministic timing.
 *
 * @param {object} configuration
 */
function createShellDragTracing(configuration = null) {
    const tracing = createTransferTracing();
    const records = [];
    const policySource = fs.readFileSync(path.join(__dirname, '../utils/tracePolicy.js'), 'utf8').replace(/^export /gm, '');
    const policy = vm.runInNewContext(`${policySource}\n({traceAllowed, traceDetails})`);
    const record = (stage, details) => {
        if (policy.traceAllowed(configuration, stage, details))
            records.push({stage, ...policy.traceDetails(configuration, details)});
    };
    const shellSource = fs.readFileSync(path.join(__dirname, '../utils/shellDragTrace.js'), 'utf8')
        .replace(/^import .*;\n/gm, '').replace(/^export /gm, '');
    let revision = 0;
    const ShellDragTrace = vm.runInNewContext(`${shellSource}\n({event, call, objectSummary})`, {
        GLib: {get_monotonic_time: () => 0},
        trace: record,
        traceId: object => tracing.transferIdentity(object).sourceId,
        isTraceEnabled: stage => policy.traceAllowed(configuration, stage),
        traceConfigurationRevision: () => revision,
        beginTrace: (stage, details) => {
            record(stage, {...details, result: 'begin'});
            return (result, extra) => record(stage, {...details, ...extra, result});
        },
    });
    return {
        ShellDragTrace, records, tracing, configure(value) {
            configuration = value;
            revision++;
        },
    };
}

module.exports.createShellDragTracing = createShellDragTracing;
