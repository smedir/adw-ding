/* eslint-env node */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');

function loadClass(file, name, globals = {}) {
    const source = fs.readFileSync(path.join(__dirname, '../app', file), 'utf8');
    return vm.runInNewContext(`${source.slice(source.indexOf(`const ${name} = class`))}\n${name}`, globals);
}

function fixture() {
    const timers = new Map();
    let nextTimer = 0;
    let visible = null;
    const Manager = loadClass('desktopManager.js', 'DesktopManager');
    const Item = loadClass('desktopIconItem.js', 'DesktopIconItem', {
        GLib: {
            timeout_add: (_priority, _delay, callback) => {
                timers.set(++nextTimer, callback);
                return nextTimer;
            },
            Source: {remove: id => timers.delete(id)},
            SOURCE_REMOVE: false,
        },
    });
    const manager = Object.create(Manager.prototype);
    manager.tooltipsSuppressed = false;
    manager.desktopActions = {};
    manager.fileItemMenu = {
        showToolTip: item => {
            visible = item;
        },
        hideToolTip: () => {
            visible = null;
        },
    };
    const items = Array.from({length: 3}, () => Object.assign(Object.create(Item.prototype), {
        _desktopManager: manager,
        container: {set_opacity() {}},
        Enums: {TOOLTIP_HOVER_TIMEOUT: 100},
    }));
    manager._displayList = items;
    return {manager, items, timers, visible: () => visible};
}

test('keyboard selection closes another icon tooltip and cancels all pending hovers', () => {
    const f = fixture();
    f.manager.fileItemMenu.showToolTip(f.items[1]);
    f.items.forEach(item => item._showToolTip());
    assert.equal(f.timers.size, 3);
    f.manager.setKeyboardSelected(f.items[0]);
    assert.equal(f.visible(), null);
    assert.equal(f.timers.size, 0);
    f.items.forEach(item => item._showToolTip());
    assert.equal(f.timers.size, 0);
});

test('a pending callback cannot show a tooltip after suppression begins', () => {
    const f = fixture();
    f.items[1]._showToolTip();
    const callback = [...f.timers.values()][0];
    f.manager.setKeyboardSelected(f.items[0]);
    callback();
    assert.equal(f.visible(), null);
    assert.equal(f.items[1]._toolTipTimer, 0);
});

test('unselectAll clears keyboard selection with null focus', () => {
    const f = fixture();
    f.manager.setKeyboardSelected(f.items[0]);
    f.items[1].keyboardSelected();
    f.manager.unselectAll();
    assert.equal(f.manager.tooltipsSuppressed, false);
    f.items.forEach(item => {
        assert.equal(item.KeyboardSelected, false);
    });
});

test('selection replacement stays suppressed and clearing restores future hovers', () => {
    const f = fixture();
    f.manager.setKeyboardSelected(f.items[0]);
    f.manager.unselectAll();
    assert.equal(f.manager.tooltipsSuppressed, false);
    assert.equal(f.items[0].KeyboardSelected, false);
    f.items[1].setSelected();
    f.manager.setKeyboardSelected(f.items[1]);
    assert.equal(f.manager.tooltipsSuppressed, true);
    assert.equal(f.items[0].KeyboardSelected, false);
    assert.equal(f.items[1].KeyboardSelected, true);
    f.manager.setKeyboardSelected(null);
    assert.equal(f.manager.tooltipsSuppressed, false);
    assert.equal(f.timers.size, 0);
    f.items[2]._showToolTip();
    [...f.timers.values()][0]();
    assert.equal(f.visible(), f.items[2]);
});
