const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {test} = require('node:test');
const vm = require('node:vm');

const source = file => readFileSync(require.resolve('../app/' + file), 'utf8');
const grid = source('desktopGrid.js');

class Controller {
    static new() { return new Controller(); }
    signals = {};
    connect(name, callback) { this.signals[name] = callback; }
    set_propagation_phase() {}
    set_exclusive() {}
    group() {}
    get_current_event_time() { return 1; }
    get_current_event_state() { return 0; }
}

function fixture(button) {
    const events = [];
    const ControlGrid = vm.runInNewContext(
        grid.slice(grid.indexOf('class ControlGrid'), grid.indexOf('const OffsetPicture')) +
        '\nControlGrid', {
            DrawGrid: class {},
            Gtk: {
                EventControllerKey: Controller, EventControllerMotion: Controller,
                GestureClick: Controller, GestureLongPress: Controller, PropagationPhase: {},
            },
            Gdk: {ModifierType: {}},
            logError: assert.fail,
        });
    const host = {add_controller() {}};
    const target = Object.assign(Object.create(ControlGrid.prototype), {
        _window: host, iconContainer: host,
        _setDropDestination() {}, _setDragSource() {},
        coordinatesLocalToGlobal: (x, y) => [x, y],
        _fileAt() {},
        _dragManager: {onReleaseButton() {}},
        _desktopManager: {
            closePopUps() {}, onPressButton() {},
            async onReleaseButton(x, y, localX, localY, released) {
                if (released === 3)
                    events.push(['menu', localX, localY]);
            },
            mainApp: {handleDesktopGesture: (...args) => events.push(args)},
        },
    });
    target._addDragControllers();
    const click = target._buttonClick;
    click.get_current_button = () => button;
    const emit = (signal, count) => click.signals[signal](click, count, 10, 20);
    return {target, events, emit};
}

test('only a completed single right-click opens a menu when GTK stops', () => {
    const {emit, events} = fixture(3);
    emit('pressed', 1);
    emit('released', 1);
    assert.deepEqual(events, []);
    emit('stopped');
    emit('stopped');
    assert.deepEqual(events, [['menu', 10, 20]]);
});

for (const button of [1, 3]) {
    test('GTK double-click forwards once without a menu, button ' + button, () => {
        const {emit, events} = fixture(button);
        for (const count of [1, 2]) {
            emit('pressed', count);
            emit('released', count);
        }
        assert.deepEqual(events, []);
        emit('stopped');
        emit('stopped');
        assert.deepEqual(events, [['double-click', button]]);
    });
}

test('cancel discards a pending menu', () => {
    const {emit, events} = fixture(3);
    emit('pressed', 1);
    emit('released', 1);
    emit('cancel');
    emit('stopped');
    assert.deepEqual(events, []);
});

for (const count of [1, 2]) {
    test('stopped discards an incomplete press, count ' + count, () => {
        const {emit, events} = fixture(3);
        if (count === 2) {
            emit('pressed', 1);
            emit('released', 1);
        }
        emit('pressed', count);
        emit('stopped');
        emit('released', count);
        emit('stopped');
        assert.deepEqual(events, []);
    });
}

test('rubber-band selection invalidates the first click', () => {
    const {target, emit, events} = fixture(1);
    emit('pressed', 1);
    target._dragManager.selectionRectangle = {};
    emit('released', 1);
    target._dragManager.selectionRectangle = null;
    emit('pressed', 2);
    emit('released', 2);
    emit('stopped');
    assert.deepEqual(events, []);
});

test('Omarchy checks for the shell and passes picker arguments directly', () => {
    const commands = [];
    const GLib = {find_program_in_path: () => null};
    const Gio = {
        SubprocessFlags: {NONE: 0},
        Subprocess: {new(argv) {
            commands.push([...argv]);
            return {async wait_check_async() {}};
        }},
    };
    const Integration = vm.runInNewContext(
        source('integrations/omarchyIntegration.js')
        .replace(/^import .*;$/m, '').replace(/^export .*;$/m, '') +
        '\nOmarchyIntegration', {GLib, Gio});
    assert.equal(new Integration().handleGesture('double-click', 1), false);
    GLib.find_program_in_path = name => '/bin/' + name;
    const integration = new Integration();
    assert.equal(integration.handleGesture('double-click', 2), false);
    assert.equal(integration.handleGesture('double-click', 1), true);
    assert.equal(integration.handleGesture('double-click', 3), true);
    assert.deepEqual(commands, ['backgrounds', 'themes'].map(name => [
        '/bin/omarchy-shell', 'shell', 'summon', 'omarchy.image-picker',
        JSON.stringify({source: name}),
    ]));
});

test('dismissing a menu with left-click leaves the next right-click menu open', async () => {
    const idle = [];
    class PopoverMenu {
        static new_from_model() { return new PopoverMenu(); }
        set_parent() {}
        set_pointing_to() {}
        set_has_arrow() {}
        connect(signal, callback) { this[signal] = callback; }
        popup() { this.visible = true; }
        unparent() { this.visible = false; }
    }
    const menuSource = source('desktopMenu.js');
    const Menu = vm.runInNewContext(
        menuSource.slice(menuSource.indexOf('class DesktopBackgroundMenu')) +
        '\nDesktopBackgroundMenu', {
            Gtk: {PopoverMenu}, Gdk: {Rectangle: class {}},
            GLib: {idle_add: (_, callback) => idle.push(callback)},
        });
    const manager = Object.assign(Object.create(Menu.prototype), {
        _desktopActions: {async updateClipboard() {}},
        _createDesktopBackgroundGioMenu() {},
    });
    const {target, emit} = fixture(3);
    target.getIntelligentPosition = () => null;
    let opening;
    target._desktopManager.onReleaseButton = (X, Y, x, y) => {
        opening = manager.showDesktopMenu(x, y, target);
        return opening;
    };
    async function rightClick() {
        emit('pressed', 1);
        emit('released', 1);
        emit('stopped');
        await opening;
        return manager.popupmenu;
    }
    const first = await rightClick();
    first.closed();
    emit('unpaired-release');
    const second = await rightClick();
    assert.notEqual(first, second);
    idle.shift()();
    assert.equal(first.visible, false);
    assert.equal(manager.popupmenu, second);
    assert.equal(second.visible, true);
});

test('rubber-band modifiers apply from press through repeated motion and retreat', () => {
    const DragManager = vm.runInNewContext(
        source('dragManager.js').replace(/^(import|export) .*;$/gm, '') + '\nDragManager',
        {Gdk: {Rectangle: class {
            constructor(bounds) { Object.assign(this, bounds); }
        }}});
    const manager = source('desktopManager.js');
    const onPressButton = vm.runInNewContext('({' + manager.slice(
        manager.indexOf('    onPressButton('), manager.indexOf('    async onReleaseButton(')
    ) + '}).onPressButton');

    function icon(x, isSelected) {
        return {
            isSelected,
            iconRectangle: {intersect: rect => [rect.width >= x]},
            labelRectangle: {intersect: () => [false]},
            setSelected() { this.isSelected = true; },
            unsetSelected() { this.isSelected = false; },
            toggleSelected() { this.isSelected = !this.isSelected; },
        };
    }

    for (const [shift, ctrl, inside, retreat] of [
        [false, false, [true, true, false], [false, false, false]],
        [true, false, [true, true, true], [false, false, true]],
        [false, true, [false, true, true], [true, false, true]],
        [true, true, [false, false, true], [true, false, true]],
    ]) {
        const items = [icon(10, true), icon(20, false), icon(40, true)];
        const desktop = {
            _displayList: items, _desktops: [], onPressButton,
            getCurrentSelection: () => items.filter(item => item.isSelected),
            unselectAll: () => items.forEach(item => item.unsetSelected()),
        };
        const drag = new DragManager(desktop);
        desktop.dragManager = drag;
        desktop.onPressButton(0, 0, 0, 0, 1, shift, ctrl);
        for (const [x, expected] of [[25, inside], [26, inside], [5, retreat], [25, inside]]) {
            drag.onMotion(x, 10);
            assert.deepEqual(items.map(item => item.isSelected), expected);
        }
        drag.onReleaseButton();
        assert.deepEqual(items.map(item => item.isSelected), inside);
    }
});
