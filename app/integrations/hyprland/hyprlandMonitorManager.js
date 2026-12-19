/* Adw.DING
 *
 * Copyright (C) 2022 - 2026 Sundeep Mediratta (smedius@gmail.com)
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, version 3 of the License.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <http://www.gnu.org/licenses/>.
 */
import {GtkWindowMonitorManager} from '../../monitorManager.js';
import {HyprlandIPC} from './hyprlandIPC.js';

export {HyprlandMonitorManager};

class HyprlandMonitorManager extends GtkWindowMonitorManager {
    constructor(options) {
        super(options);
        this._ipc = options.ipc ?? new HyprlandIPC();
        this._offsets = new Map();
    }

    start() {
        super.start();
        this._unsubscribe = this._ipc.subscribe(event => {
            if (['openlayer', 'closelayer', 'configreloaded'].includes(event))
                this.requestRefresh().catch(e => logError(e));
        });
    }

    stop() {
        this._unsubscribe?.();
        this._pending = null;
        super.stop();
    }

    async _publishMonitors() {
        const pending = this._ipc.query('monitors');
        this._pending = pending;
        const monitors = await pending.catch(e => {
            logError(e);
            return [];
        });

        if (this._pending !== pending)
            return;

        this._offsets.clear();
        for (const {name, x, y, reserved} of monitors) {
            const [left, top] = reserved ?? [];
            if (![x, y, left, top].every(Number.isFinite))
                continue;

            this._offsets.set(name, {x: x + left, y: y + top});
        }

        await super._publishMonitors();
    }

    getSurfaceOffset(index) {
        return this._offsets.get(this.getMonitor(index)?.get_connector());
    }
}
