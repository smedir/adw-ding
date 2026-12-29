/* eslint-env node */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');

function fixture(startingUp = false) {
    const executables = new Set(['/usr/bin/adw-ding']);
    let nextId = 1;
    const sources = new Map();
    const signals = new Map();
    const events = [];
    const clients = [];
    let launchCalls = 0;
    let resolveCleanup;
    const cleanup = new Promise(resolve => {
        resolveCleanup = resolve;
    });
    const finishCleanup = async () => {
        resolveCleanup();
        // Let enable()'s catch/finally chain finish before driving GLib sources.
        await new Promise(resolve => setImmediate(resolve));
    };
    const runSource = id => {
        const callback = sources.get(id);
        assert.equal(typeof callback, 'function', 'run a live GLib source');
        const keep = callback();
        assert.equal(typeof keep, 'boolean', 'return a GLib source disposition');
        if (!keep)
            sources.delete(id);
    };
    const connect = (_name, callback) => {
        const id = nextId++;
        signals.set(id, callback);
        return id;
    };
    const disconnect = id => {
        assert.ok(signals.delete(id), 'disconnect a live signal');
    };
    class Resource {
        enable() {
            this.enableCount = (this.enableCount ?? 0) + 1;
        }

        disable() {
            assert.equal(sources.size, 0);
            assert.equal(signals.size, 0);
            assert.equal(this.disabled, undefined, 'disable each resource once');
            this.disabled = true;
            events.push('disabled');
        }

        connect(...args) {
            return connect(...args);
        }

        disconnect(id) {
            assert.equal(this.disabled, undefined);
            disconnect(id);
        }

        set_wayland_client() {}
        setRemoteActionGroup() {}
    }
    const source = fs.readFileSync(path.join(__dirname, '..', 'dingManager.js'), 'utf8');
    const code = source.slice(source.indexOf('class DingManager'), source.indexOf('class LaunchSubprocess'));
    const layoutManager = {_startingUp: startingUp, connect, disconnect};
    const Manager = vm.runInNewContext(`${code}\nDingManager`, {
        LaunchSubprocess: class {
            constructor() {
                clients.push(this);
                this.cancelCount = 0;
                this.sentSignals = [];
                this.cancellable = {cancel: () => this.cancelCount++};
                this.subprocess = {
                    send_signal: signal => this.sentSignals.push(signal),
                    get_if_exited: () => true,
                    get_exit_status: () => 0,
                };
                this.promise = new Promise((resolve, reject) => {
                    this.resolve = () => resolve(this.subprocess);
                    this.reject = () => {
                        const error = new Error('failed');
                        error.matches = () => false;
                        reject(error);
                    };
                });
            }

            set_cwd() {}
            spawnv(argv) {
                this.argv = argv;
                return this.promise;
            }
        },
        GnomeShellVersion: 51, appID: 'test', appPath: '/test',
        DESKTOP_MARGIN_COALESCE_MS: 450,
        Main: {layoutManager},
        Meta: {is_wayland_compositor: () => true},
        GLib: {
            SOURCE_CONTINUE: true,
            SOURCE_REMOVE: false,
            find_program_in_path: () => null,
            FileTest: {IS_REGULAR: 1, IS_EXECUTABLE: 8},
            file_test: file => executables.has(file),
            build_filenamev: parts => parts.join('/'),
            get_home_dir: () => '/tmp',
            get_monotonic_time: () => 0,
            timeout_add: (_priority, _delay, callback) => {
                const id = nextId++;
                sources.set(id, callback);
                return id;
            },
            idle_add: (_priority, callback) => {
                const id = nextId++;
                sources.set(id, callback);
                return id;
            },
            source_remove: id => assert.ok(sources.delete(id)),
        },
        Gio: {
            IOErrorEnum: {CANCELLED: 1},
            DBus: {
                session: {
                    signal_subscribe: (...args) => connect(args[2], args[6]),
                    signal_unsubscribe: disconnect,
                },
            },
            DBusSignalFlags: {NONE: 0},
            DBusActionGroup: {get: () => ({})},
        },
        St: {ThemeContext: {get_for_stage: () => ({connect, disconnect})}},
        global: {display: {connect, disconnect}},
        GnomeShellOverride: {GnomeShellOverride: Resource},
        WindowTypeManager: {WindowTypeManager: Resource},
        VisibleArea: {VisibleArea: Resource},
        console: {log() {}, error() {}},
    });
    const manager = new Manager({getSettings: () => ({}), metadata: {}, path: ''});
    manager._doKillAllOldDesktopProcesses = () => cleanup;
    manager._launchDesktop = () => {
        launchCalls++;
        return Promise.resolve();
    };
    manager._acquireDBusName = () => 0;
    return {
        manager, sources, signals, events, layoutManager, clients,
        finishCleanup, runSource, executables,
        get launchCalls() {
            return launchCalls;
        },
    };
}

function marginFixture() {
    const f = fixture();
    const sent = [];

    f.layoutManager.monitors = [{}];
    f.manager.remoteDingActions = {
        activate_action(name, geometry) {
            assert.equal(name, 'updateGridWindows');
            sent.push(geometry);
        },
    };

    return {
        ...f, sent,
        update(geometry, signal) {
            f.manager._getDesktopGeometry = () => geometry;
            f.manager._updateDesktopGeometry(signal);
        },
    };
}

test('both margin signals restart the same debounce', () => {
    const f = marginFixture();

    f.update('initial');
    f.update('left margin', 'workareas-changed');
    const first = f.manager._desktopMarginUpdateId;

    f.update('both margins', 'updated-usable-area');
    assert.ok(!f.sources.has(first));

    f.update('right margin', 'workareas-changed');
    assert.equal(f.sources.size, 1);
    assert.deepEqual(f.sent, ['initial']);

    f.runSource(f.manager._desktopMarginUpdateId);
    assert.deepEqual(f.sent, ['initial', 'right margin']);
    assert.equal(f.sources.size, 0);
});

test('an immediate geometry request supersedes the margin update', () => {
    const f = marginFixture();

    f.update('pending margins', 'updated-usable-area');
    assert.equal(f.sources.size, 1);
    f.update('new monitor geometry');
    assert.deepEqual(f.sent, ['new monitor geometry']);
    assert.equal(f.sources.size, 0);
});

test('disabling Shell integration cancels a pending margin update', () => {
    const f = marginFixture();

    f.update('pending margins', 'workareas-changed');
    assert.equal(f.sources.size, 1);

    f.manager.disable();
    assert.equal(f.sources.size, 0);
    assert.deepEqual(f.sent, []);
});

async function startActiveManager(installed = true) {
    const f = fixture();

    if (!installed)
        f.executables.clear();

    delete f.manager._launchDesktop;
    f.manager.enable();
    await f.finishCleanup();
    f.runSource(f.manager.startupProcessKillWaitId);
    return f;
}

async function settleClient(client, outcome = 'resolve') {
    client[outcome]();
    await new Promise(resolve => setImmediate(resolve));
}

for (const startingUp of [true, false]) {
    test(`disable during ${startingUp ? 'startup signal' : 'process cleanup'} wait`, async () => {
        const f = fixture(startingUp);
        f.manager.enable();
        assert.equal(f.sources.size + f.signals.size, 1);
        f.manager.disable();
        assert.equal(f.sources.size + f.signals.size, 0);
        assert.equal(f.manager.visibleArea, null);
        assert.equal(f.manager.windowTypeManager, null);
        f.manager.disable();
        assert.equal(f.events.length, 2);
        await f.finishCleanup();
        assert.equal(f.manager.killingProcess, false);
        assert.equal(f.sources.size + f.signals.size, 0);
        assert.equal(f.launchCalls, 0);
        assert.equal(f.manager.windowTypeManager, null);
    });

    test(`cleanup completion activates once ${startingUp ? 'after startup signal' : 'without startup wait'}`, async () => {
        const f = fixture(startingUp);
        f.manager.enable();
        const startupId = f.manager.startupPreparedId;
        if (startingUp)
            f.signals.get(startupId)();

        const idleId = f.manager.startupProcessKillWaitId;
        f.runSource(idleId);
        assert.ok(f.sources.has(idleId), 'keep waiting while cleanup is pending');
        assert.equal(f.launchCalls, 0);
        assert.equal(f.manager.windowTypeManager.enableCount, undefined);

        await f.finishCleanup();
        f.runSource(idleId);
        assert.equal(f.sources.size, 0);
        assert.equal(f.manager.startupProcessKillWaitId, 0);
        assert.ok(!f.signals.has(startupId));
        assert.equal(f.launchCalls, 1);
        assert.equal(f.manager.windowTypeManager.enableCount, 1);
        f.manager.disable();
        assert.equal(f.signals.size, 0);
    });
}

test('disable after startup completes while cleanup is pending prevents late activation', async () => {
    const f = fixture(true);
    f.manager.enable();
    f.signals.get(f.manager.startupPreparedId)();
    assert.equal(f.sources.size, 1);
    f.manager.disable();
    await f.finishCleanup();
    assert.equal(f.sources.size + f.signals.size, 0);
    assert.equal(f.launchCalls, 0);
    assert.equal(f.manager.windowTypeManager, null);
});

test('disable cancels and terminates the current process exactly once', async () => {
    const f = await startActiveManager();
    const client = f.clients[0];
    f.manager.disable();
    assert.equal(client.cancelCount, 1);
    assert.deepEqual(client.sentSignals, [15]);
    assert.equal(f.manager.waylandClient, null);
    f.manager.disable();
    assert.equal(client.cancelCount, 1);
    assert.deepEqual(client.sentSignals, [15]);
    await settleClient(client);
    assert.equal(f.sources.size, 0);
});

test('completed activation disconnects startup and releases managers before re-enable', () => {
    const f = fixture(true);
    f.manager.enable();
    f.manager.killingProcess = false;
    const startupId = f.manager.startupPreparedId;
    f.signals.get(startupId)();
    assert.ok(!f.signals.has(startupId));
    const windows = f.manager.windowTypeManager;
    const area = f.manager.visibleArea;
    f.manager.disable();
    assert.equal(f.events.length, 2);
    assert.equal(f.manager.windowTypeManager, null);
    f.manager.disable();
    f.manager.enable();
    f.manager.killingProcess = false;
    f.signals.get(f.manager.startupPreparedId)();
    assert.notEqual(f.manager.windowTypeManager, windows);
    assert.notEqual(f.manager.visibleArea, area);
    f.manager.disable();
});

test('disable before initialization and late relaunch cleanup tolerate absent managers', () => {
    const {manager} = fixture();
    manager.disable();
    manager._doRelaunch(1000);
    assert.equal(manager.launchDesktop, 0);
});

test('disable after subprocess exit but before launch resumes prevents relaunch', async () => {
    const f = await startActiveManager();
    const client = f.clients[0];
    client.cancellable = null;
    client.resolve();
    f.manager.disable();
    await client.promise;
    assert.equal(f.manager.waylandClient, null);
    assert.equal(f.sources.size, 0);
});

for (const outcome of ['resolve', 'reject']) {
    for (const replaced of [false, true]) {
        test(`late process ${outcome} after ${replaced ? 'replacement' : 'disable'} cannot relaunch`, async () => {
            const f = await startActiveManager();
            const old = f.clients[0];
            let replacement;
            if (replaced)
                replacement = f.manager._launchDesktop();
            else
                f.manager.disable();

            await settleClient(old, outcome);
            assert.equal(f.sources.size, 0);
            assert.equal(f.manager.waylandClient, replaced ? f.clients[1] : null);
            if (replaced) {
                f.manager.disable();
                f.clients[1].resolve();
                await replacement;
            }
        });
    }

    test(`current process ${outcome} queues a relaunch that disable cancels`, async () => {
        const f = await startActiveManager();
        await settleClient(f.clients[0], outcome);
        assert.equal(f.sources.size, 1);
        assert.equal(f.manager.waylandClient, null);
        f.manager.disable();
        assert.equal(f.sources.size, 0);
        assert.equal(f.manager.launchDesktop, 0);
    });

    test(`current process ${outcome} relaunches a new client when the timeout runs`, async () => {
        const f = await startActiveManager();
        assert.equal(f.clients.length, 1);
        const old = f.clients[0];

        await settleClient(old, outcome);
        assert.equal(f.sources.size, 1);
        f.runSource(f.manager.launchDesktop);
        assert.equal(f.sources.size, 0);
        assert.equal(f.manager.launchDesktop, 0);
        assert.equal(f.clients.length, 2);
        assert.notEqual(f.clients[1], old);
        assert.equal(f.manager.waylandClient, f.clients[1]);

        f.manager.disable();
        await settleClient(f.clients[1]);
        assert.equal(f.sources.size + f.signals.size, 0);
    });
}

for (const outcome of ['system', 'zip', 'missing', 'cancel', 'reject']) {
    test(`installer exit handles ${outcome}`, async () => {
        const f = await startActiveManager(false);
        const installer = f.clients[0];

        assert.equal(installer.argv[2], `${f.manager.path}/dinginstaller.js`);
        installer.subprocess.get_successful = () => outcome !== 'cancel';

        const executable = outcome === 'system'
            ? '/usr/bin/adw-ding' : `${f.manager.path}/app/adw-ding.js`;

        if (outcome === 'system' || outcome === 'zip')
            f.executables.add(executable);

        const result = outcome === 'reject' ? 'reject' : 'resolve';
        await settleClient(installer, result);

        if (outcome === 'cancel' || outcome === 'reject')
            assert.equal(f.sources.size, 0);
        else
            f.runSource(f.manager.launchDesktop);

        if (f.executables.size) {
            assert.equal(f.clients[1].argv[0], executable);
        } else {
            await f.manager._launchDesktop();
            assert.equal(f.clients.length, 1);
        }

        f.manager.disable();
    });
}
