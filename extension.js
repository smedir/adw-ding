import {trace, traceId} from './utils/startupTrace.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {DingManager} from './dingManager.js';

export default class DingExtension extends Extension {
    constructor(metadata) {
        super(metadata);
        this.dingManager = null;
        this.DesktopIconsUsableArea = null;
    }

    enable() {
        const details = {
            extensionId: traceId(this),
            managerId: this.dingManager ? traceId(this.dingManager) : null,
            timestamp: new Date().toISOString(),
            stack: new Error().stack,
        };
        trace('shell.extension.enable.enter', details);
        try {
            if (!this.dingManager)
                this.dingManager = new DingManager(this);

            this.dingManager.enable();
            this.DesktopIconsUsableArea = this.dingManager.DesktopIconsUsableArea;
            trace('shell.extension.enable.return', {
                ...details, timestamp: new Date().toISOString(),
                managerId: this.dingManager ? traceId(this.dingManager) : null,
            });
        } catch (error) {
            trace('shell.extension.enable.error', {
                ...details, timestamp: new Date().toISOString(), error: String(error), stack: error.stack,
            });
            throw error;
        }
    }

    // This extension uses the 'unlock-dialog' session mode so it keeps the
    // desktop process alive while the screen is locked. disable() is the real
    // extension shutdown path and must explicitly tear everything down.
    disable() {
        const details = {
            extensionId: traceId(this),
            managerId: this.dingManager ? traceId(this.dingManager) : null,
            timestamp: new Date().toISOString(),
            stack: new Error().stack,
        };
        trace('shell.extension.disable.enter', details);
        try {
            this.dingManager?.disable();
            this.dingManager = null;
            this.DesktopIconsUsableArea = null;
            trace('shell.extension.disable.return', {
                ...details, timestamp: new Date().toISOString(),
                managerId: this.dingManager ? traceId(this.dingManager) : null,
            });
        } catch (error) {
            trace('shell.extension.disable.error', {
                ...details, timestamp: new Date().toISOString(), error: String(error), stack: error.stack,
            });
            throw error;
        }
    }
}
