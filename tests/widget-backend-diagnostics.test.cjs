/* eslint-env node */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');
const {createTransferTracing} = require('./transfer-trace-fixture.cjs');
const source = fs.readFileSync(path.join(__dirname, '../app/htmlWidgetHostWithBackend.js'), 'utf8')
    .replace(/^import .*;\n/gm, '').replace(/^export .*;\n/gm, '');

/**
 * Construct the real host class with a minimal widget and subprocess boundary.
 */
function fixture() {
    const tracing = createTransferTracing();
    const proc = {
        get_identifier: () => '123', get_stdin_pipe() {}, get_stdout_pipe() {}, get_stderr_pipe() {},
        wait_check_async: (_cancel, callback) => callback(proc, {}),
        wait_check_finish: () => true, get_if_exited: () => true,
        get_if_signaled: () => false, get_exit_status: () => 0,
    };
    const Host = vm.runInNewContext(`${source}\nHtmlWidgetHostWithBackend`, {
        HtmlWidgetHost: class {
            constructor() {
                this._widgetId = 'clock';
                this._instanceId = 'instance-1';
                this._mainApp = {get_application_id: () => 'com.desktop.dingtest'};
            }

            postMessage() {}
            destroy() {}
        },
        TransferTrace: tracing,
        TextDecoder,
        console: {log() {}, warn() {}, error() {}},
        GLib: {},
        Gio: {
            SubprocessFlags: {},
            SubprocessLauncher: class {
                spawnv() {
                    return proc;
                }
            },
            DataOutputStream: class {}, DataInputStream: class {},
        },
    });
    const host = new Host({});
    host._movePidToScope = () => {};
    host._readBackendStream = () => Promise.resolve();
    host._sendBackend = () => {};
    const inst = {widgetId: 'clock', instanceId: 'instance-1', backendSpec: {argv: ['gjs', 'backend.js']}};
    return {host, inst, tracing, proc};
}

test('widget tracing distinguishes launch from protocol readiness and actual exit', async () => {
    const {host, inst, tracing} = fixture();
    assert.equal((await host._startBackend(inst)).ok, true);
    assert.equal(tracing.records.some(record => record.stage === 'widget.backend.spawned'), true);
    assert.equal(tracing.records.some(record => record.stage === 'widget.backend.ready'), false);
    host._handleBackendMessage(inst, {type: 'response', id: 'request', ok: true});
    host._handleBackendMessage(inst, {type: 'event', name: 'update'});
    const ready = tracing.records.filter(record => record.stage === 'widget.backend.ready');
    assert.equal(ready.length, 1);
    assert.equal(ready[0].evidence, 'protocol-message');
    assert.equal(ready[0].instanceId, 'instance-1');
    assert.equal(tracing.records.find(record => record.stage === 'widget.backend.exit').status, 0);
    host.destroy();
    const shutdown = tracing.records.find(record => record.stage === 'widget.backend.shutdown');
    assert.equal(shutdown.widgetId, 'clock');
    assert.equal(shutdown.pendingRequests, 0);
});

test('missing backend and intentional signaled exit retain widget identity', async () => {
    const {host, inst, tracing, proc} = fixture();
    inst.backendSpec = {argv: []};
    assert.equal((await host._startBackend(inst)).ok, false);
    assert.equal(tracing.records.find(record => record.stage === 'widget.backend.missing.error').instanceId, 'instance-1');
    host._backendProc = proc;
    host._destroyed = true;
    proc.wait_check_finish = () => {
        throw new Error('terminated');
    };
    proc.get_if_exited = () => false;
    proc.get_if_signaled = () => true;
    proc.get_term_sig = () => 15;
    await host._waitBackend(inst);
    const exit = tracing.records.find(record => record.stage === 'widget.backend.exit');
    assert.equal(exit.signal, 15);
    assert.equal(exit.destroyed, true);
});
