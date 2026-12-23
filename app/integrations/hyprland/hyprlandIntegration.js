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
import {AsyncQueue} from '../../../dependencies/localFiles.js';

export {HyprlandIntegration};

class HyprlandIntegration {
    constructor(ipc, namespaces, appId) {
        this._ipc = ipc;
        this._namespaces = namespaces;
        this._windowClass = appId.replaceAll('.', '[.]');
        this._hyprlandQueue = new AsyncQueue();
    }

    get ready() {
        return this._hyprlandQueue.ready;
    }

    runSerializedHyprlandCommand(commandFn) {
        return this._hyprlandQueue.enqueue(commandFn);
    }

    start() {
        this._unsubscribe = this._ipc.subscribe(event => {
            if (event === 'configreloaded')
                this.enableRules();
        });
        this.enableRules();
        console.log('Hyprland integration started');
    }

    async stop() {
        this._unsubscribe();
        await this.disableRules();
        console.log('Hyprland integration stopped');
    }

    enableRules() {
        return this.runSerializedHyprlandCommand(
            this._setRules.bind(this, true)
        ).catch(e => logError(e));
    }

    disableRules() {
        return this.runSerializedHyprlandCommand(
            this._setRules.bind(this, false)
        ).catch(e => logError(e));
    }

    async _setRules(enabled) {
        const lua = `hl.layer_rule({
            name = "${this._namespaces.desktop}",
            enabled = ${enabled},
            match = { namespace = "^${this._namespaces.desktop}$" },
            order = -1
        })

        local rule = {
            name = "${this._namespaces.windows}",
            enabled = ${enabled},
            match = { class = "^${this._windowClass}$" },
            float = true,
            decorate = false
        }
        if hl.plugin and hl.plugin.hyprbars then
            rule["hyprbars:no_bar"] = true
        end
        hl.window_rule(rule)`;

        const reply = await this._ipc.evaluate(lua);

        if (reply.trim() && reply.trim() !== 'ok')
            console.warn('Hyprland rules:', reply);
    }
}
