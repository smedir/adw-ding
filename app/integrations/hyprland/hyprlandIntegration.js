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
export {HyprlandIntegration};

class HyprlandIntegration {
    constructor(ipc, namespaces, appId) {
        this._ipc = ipc;
        this._namespaces = namespaces;
        this._windowClass = appId.replaceAll('.', '[.]');
        this.ready = Promise.resolve();
    }

    start() {
        this._unsubscribe = this._ipc.subscribe(event => {
            if (event === 'configreloaded')
                this._setRules(true);
        });
        this._setRules(true);
    }

    stop() {
        this._unsubscribe();
        return this._setRules(false);
    }

    _setRules(enabled) {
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

        this.ready = this.ready.then(() => this._ipc.evaluate(lua))
        .then(reply => {
            if (reply.trim() && reply.trim() !== 'ok')
                console.warn('Hyprland rules:', reply);
        }).catch(e => logError(e));

        console.log(`HyprlandIntegration: set rules ${enabled}`);

        return this.ready;
    }
}
