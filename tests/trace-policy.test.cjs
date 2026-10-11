/* eslint-env node */
const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const {spawnSync} = require('node:child_process');
const source = fs.readFileSync(path.join(__dirname, '../utils/tracePolicy.js'), 'utf8').replace(/^export /gm, '');
const policy = vm.runInNewContext(`${source}\n({parseTraceConfiguration, traceAllowed, traceDetails})`);

test('configuration rejects mistakes and supports off and full modes', () => {
    for (const text of ['null', '{}', '{"operations":["typo"]}', '{"operations":[],"verbose":1}', '{"operations":[],"extra":true}'])
        assert.throws(() => policy.parseTraceConfiguration(text));
    assert.equal(policy.traceAllowed(null, 'icon.firstSnapshot'), true);
    assert.equal(policy.traceAllowed(policy.parseTraceConfiguration('{"operations":[]}'), 'drop.error'), false);
    const config = policy.parseTraceConfiguration('{"operations":["drag-drop"]}');
    assert.equal(policy.traceAllowed(config, 'drop.offered'), true);
    assert.equal(policy.traceAllowed(config, 'clipboard.publish'), false);
    assert.equal(policy.traceAllowed(config, 'content.decoded', {result: 'complete'}, 'drag-drop'), true);
    assert.equal(policy.traceAllowed(config, 'content.bytes.read', {}, 'drag-drop'), false);
    assert.equal(policy.traceAllowed(config, 'content.bytes.read', {result: 'error'}, 'drag-drop'), true);
    assert.equal(policy.traceDetails(config, {payload: {text: 'private', characters: 7}}).payload.text, undefined);
});

test('real GJS monitor reloads selections and keeps desktop/test app IDs independent', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ding-trace-config-'));
    const script = path.join(directory, 'check.js');
    const moduleUrl = `file://${path.resolve(__dirname, '../utils/startupTrace.js')}`;
    fs.writeFileSync(script, `
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import {trace, beginTrace, registerTransferTrace, traceId, setTraceApplicationId} from '${moduleUrl}';
const directory = GLib.build_filenamev([GLib.get_user_config_dir(), 'com.desktop.ding']);
const file = Gio.File.new_for_path(directory + '/trace.json');
const loop = new GLib.MainLoop(null, false);
const cancellable = new Gio.Cancellable();
let finish;
const steps = [
 () => {trace('icon.created', {check: 'initial'}); GLib.mkdir_with_parents(directory, 448); file.replace_contents('{"operations":["paste"],"verbose":true}', null, false, Gio.FileCreateFlags.NONE, null);},
 () => {trace('icon.created', {check: 'hidden'}); trace('clipboard.paste.begin', {check: 'selected'}); registerTransferTrace(cancellable, 'paste'); finish = beginTrace('content.bytes.read', {transferId: traceId(cancellable)}); const hidden = beginTrace('clipboard.read', {}); hidden('error', {error: 'expected'}); file.replace_contents('{broken', null, false, Gio.FileCreateFlags.NONE, null);},
 () => {trace('clipboard.paste.begin', {check: 'retained'}); file.replace_contents('{"operations":[]}', null, false, Gio.FileCreateFlags.NONE, null);},
 () => {trace('clipboard.paste.begin', {check: 'off'}); trace('content.decoded', {transferId: traceId(cancellable), check: 'scope'}); finish(); file.delete(null);},
 () => {trace('icon.created', {check: 'restored'}); file.replace_contents('{"operations":[]}', null, false, Gio.FileCreateFlags.NONE, null);},
 () => {trace('icon.created', {check: 'desktop-hidden'}); setTraceApplicationId('com.desktop.dingtest'); trace('icon.created', {check: 'test-independent'}); const testDirectory = directory + 'test'; GLib.mkdir_with_parents(testDirectory, 448); Gio.File.new_for_path(testDirectory + '/trace.json').replace_contents('{"operations":["copy"]}', null, false, Gio.FileCreateFlags.NONE, null);},
 () => {trace('icon.created', {check: 'test-hidden'}); trace('clipboard.publish', {check: 'test-selected'}); setTraceApplicationId('com.desktop.ding'); trace('clipboard.publish', {check: 'desktop-still-hidden'}); loop.quit();},
];
let index = 0;
GLib.timeout_add(GLib.PRIORITY_DEFAULT, 350, () => {steps[index++](); return index < steps.length ? GLib.SOURCE_CONTINUE : GLib.SOURCE_REMOVE;});
loop.run();
`);
    try {
        const result = spawnSync('gjs', ['-m', script], {encoding: 'utf8', env: {...process.env, XDG_CONFIG_HOME: directory}, timeout: 10000});
        assert.equal(result.status, 0, result.stderr);
        const records = (result.stdout + result.stderr).split('\n').filter(line => line.includes('DING-STARTUP {'))
            .map(line => JSON.parse(line.split('DING-STARTUP ')[1]));
        assert.deepEqual(records.filter(record => record.check).map(record => record.check), ['initial', 'selected', 'retained', 'scope', 'restored', 'test-independent', 'test-selected']);
        assert.equal(records.filter(record => record.stage === 'content.bytes.read').length, 2);
        assert.match(result.stdout + result.stderr, /retaining previous configuration/);
    } finally {
        fs.rmSync(directory, {recursive: true, force: true});
    }
});
