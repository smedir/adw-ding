/* eslint-env node */
/* eslint-disable require-await -- Async doubles match the file utility contracts. */
const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const read = file => fs.readFileSync(`${__dirname}/../${file}`, 'utf8');
const strip = source => source.replace(/^import .*;\n/gm, '').replace(/^export /gm, '');

function fixture(configuration = null) {
    const records = [];
    const scope = vm.createContext({
        Map, Set, Promise, TextEncoder, TextDecoder, console,
        configuration, operation: 0,
        GLib: {PRIORITY_DEFAULT: 0, timeout_add: () => 0},
        Gio: {IOErrorEnum: {NOT_FOUND: 1}}, WebCola: {},
    });
    vm.runInContext(strip(read('utils/tracePolicy.js')), scope);
    scope.policyFor = stage => ({configuration, category: scope.traceCategory(stage)});
    scope.writeTrace = (stage, details, policy) => {
        if (scope.traceAllowed(policy.configuration, stage, details, policy.category))
            records.push({stage, ...JSON.parse(JSON.stringify(details))});
    };
    scope.trace = (stage, details = {}) => scope.writeTrace(stage, details, scope.policyFor(stage));
    scope.beginTrace = (stage, details) => {
        scope.trace(stage, {...details, result: 'begin'});
        return (result = 'complete', extra = {}) => scope.trace(stage, {...details, result, ...extra});
    };
    const startup = read('utils/startupTrace.js');
    const payload = startup.slice(startup.indexOf('export function traceLayoutPayload('),
        startup.indexOf('\n/**', startup.indexOf('export function traceLayoutPayload(')));
    vm.runInContext(strip(payload), scope);
    vm.runInContext(strip(read('utils/layoutTrace.js')), scope);
    const Layout = vm.runInContext(`${strip(read('app/layoutManager.js'))}\nLayoutManager`, scope);
    const utilSource = read('app/utils/desktopIconsUtil.js');
    const method = name => {
        const start = utilSource.indexOf(`    async ${name}(`);
        return utilSource.slice(start, utilSource.indexOf('\n    }', start) + 6);
    };
    const utilities = vm.runInContext(`({${method('readJsonFile')},${method('writeJsonFile')}})`, scope);
    let disk = JSON.stringify({version: 2, profiles: [], lastActiveProfileKeysByNamespace: {}});
    const file = {get_parent: () => null, load_contents_async: async () => [new TextEncoder().encode(disk)]};
    utilities.getLayoutsStateFile = () => file;
    utilities.replaceFileContentsAsync = async (_file, text) => {
        disk = text;
    };
    const manager = new Layout(utilities);
    const payloads = stage => {
        const groups = new Map();
        for (const record of records.filter(entry => entry.stage === stage && entry.chunk !== undefined)) {
            if (!groups.has(record.payloadId))
                groups.set(record.payloadId, []);
            groups.get(record.payloadId).push(record);
        }
        return [...groups.values()].map(parts => {
            assert.equal(parts.length, parts[0].parts);
            return JSON.parse(parts.sort((a, b) => a.part - b.part).map(part => part.chunk).join(''));
        });
    };
    return {
        scope, records, manager, utilities, file, payloads, disk: () => disk, setDisk: value => {
            disk = value;
        },
    };
}

async function configure(f) {
    await f.manager.waitForProfiles();
    f.manager.setNamespace('file:///private/Desktop');
    f.manager.updateMonitorConfiguration([{monitorIndex: 0, width: 1920, height: 1080, scaleFactor: 1, zoom: 1}], {});
    const config = f.manager._currentMonitorConfiguration;
    return {
        ...config, monitors: {m0: {...config.monitors[0], usableWidth: 1920, usableHeight: 1080}},
        placements: {icons: {secretFile: {monitor: 'm0', x: 20, y: 30, authority: 'baseline'}}, widgets: {}},
    };
}

test('layout selectors, verbose collection, redaction and complete chunk reconstruction', async () => {
    const f = fixture({operations: ['layout'], verbose: true, payloadPreviews: false});
    await f.manager.waitForProfiles();
    f.scope.traceLayoutPayload('layout.plan.manifest', () => ({
        operationFlags: {applyAffine: false},
        profiles: {privateKey: {namespace: 'file:///private', placements: {widgets: {secretWidget: {x: 5}}}}},
    }));
    const payload = f.payloads('layout.plan.manifest')[0];
    assert.equal(payload.operationFlags.applyAffine, false);
    assert.doesNotMatch(JSON.stringify(payload), /privateKey|secretWidget|file:\/\/\/private/);
    assert.equal(f.records.some(record => record.stage.startsWith('layout.io.')), false);
    for (const category of ['layout', 'layout-io', 'layout-format']) {
        const config = {operations: [category], verbose: true};
        for (const [stage, expected] of [['layout.plan', 'layout'], ['layout.io.read', 'layout-io'], ['layout.format.decode', 'layout-format']])
            assert.equal(f.scope.traceAllowed(config, stage), category === expected);
    }
    const quiet = fixture({operations: ['layout'], verbose: false});
    await quiet.manager.waitForProfiles();
    quiet.scope.traceLayoutPayload('layout.plan.manifest', () => assert.fail('must stay lazy'));
    const full = fixture();
    await full.manager.waitForProfiles();
    full.scope.traceLayoutPayload('layout.plan.manifest', () => ({rawJson: 'a"\n'.repeat(3000)}));
    assert.equal(full.payloads('layout.plan.manifest')[0].rawJson, 'a"\n'.repeat(3000));
});

test('planned flags and executed stages share the desktop mutation identity', async () => {
    const f = fixture();
    await configure(f);
    f.manager.traceMutation = () => ({mutationId: 42, trigger: 'preference-snap-to-grid'});
    const request = f.manager.selectLayoutAdaptations({operationFlags: {snapToGrid: true, initialRead: false}}, [],
        {keepArranged: false, keepStacked: false, freePositionIcons: false});
    f.scope.traceDisplayPlan(f.manager, request, [], 'icons-before-display');
    f.manager._adaptIconPositions([], {...request, desktops: [], preferences: {}}, null);
    const manifest = f.payloads('layout.plan.manifest').at(-1);
    assert.equal(manifest.operationFlags.initialRead, false);
    assert.equal(manifest.operationFlags.applyAffine, false);
    assert.equal(manifest.operationFlags.applyHungarian, true);
    assert.deepEqual(manifest.operationFlags.marginsChanged, {absent: true});
    const assignment = f.records.find(record => record.stage === 'layout.assign' && record.result === 'complete');
    assert.equal(assignment.mutationId, 42);
    assert.equal(assignment.layoutId, f.records.find(record => record.stage === 'layout.plan' && record.result === 'begin').layoutId);
});

test('read, reconcile and write expose actual state, authority changes and serialized JSON', async () => {
    const f = fixture();
    const snapshot = await configure(f);
    f.manager.reconcileLayout(snapshot);
    const changed = JSON.parse(JSON.stringify(snapshot));
    changed.placements.icons.secretFile.x = 80;
    assert.equal(f.manager.reconcileLayout(changed, ['secretFile']), undefined);
    const reconciliation = f.payloads('layout.reconcile.output').at(-1);
    assert.equal(reconciliation.changes[0].action, 'updated');
    assert.equal(reconciliation.changes[0].after.authority, 'user');
    await f.manager._savePendingProfiles();
    const encoded = f.payloads('layout.format.encode.payload').at(-1);
    assert.equal(encoded.rawJson, f.disk());
    assert.equal(JSON.parse(f.disk()).profiles[0].placements.icons.secretFile.x, 80);
    const write = f.records.find(record => record.stage === 'layout.io.write' && record.result === 'complete');
    assert.equal(write.saveId, reconciliation.pendingSaveId);
    assert.equal(f.payloads('layout.format.decode.payload')[0].version, 2);
    assert.equal(f.manager._pendingSave, null);
});

test('malformed JSON and failed writes remain distinct and retain existing retry behavior', async () => {
    const f = fixture();
    const snapshot = await configure(f);
    f.setDisk('{broken json');
    await assert.rejects(f.utilities.readJsonFile(f.file, null, true, {}), /JSON/);
    assert.ok(f.records.some(record => record.stage === 'layout.format.decode' && record.result === 'error'));
    assert.equal(f.payloads('layout.io.read.payload').at(-1).rawJson, '{broken json');
    f.manager.reconcileLayout(snapshot);
    const failure = new Error('disk full');
    f.utilities.replaceFileContentsAsync = async () => {
        throw failure;
    };
    await assert.rejects(f.manager._savePendingProfiles(), error => error === failure);
    assert.ok(f.manager._pendingSave);
    assert.ok(f.records.some(record => record.stage === 'layout.io.write' && record.result === 'error'));
});
