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
    const tracing = vm.runInNewContext(`${source}\n({transferTrace, observeTransfer, transferIdentity, payloadSummary, textPreview, listPreview, registerTransferTrace})`, {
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
