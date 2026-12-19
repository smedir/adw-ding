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
    constructor(ipc, namespaces) {
        this._ipc = ipc;
        this._namespaces = namespaces;
        this.ready = Promise.resolve();
    }

    start() {
        this._unsubscribe = this._ipc.subscribe(event => {
            if (event === 'configreloaded')
                this._setDesktopRule(true);
        });
        this._setDesktopRule(true);
    }

    stop() {
        this._unsubscribe();
        return this._setDesktopRule(false);
    }

    _setDesktopRule(enabled) {
        const lua = `hl.layer_rule({
            name = "${this._namespaces.desktop}",
            enabled = ${enabled},
            match = { namespace = "^${this._namespaces.desktop}$" },
            order = -1
        })`;

        this.ready = this.ready.then(() => this._ipc.evaluate(lua))
        .then(reply => {
            if (reply.trim() && reply.trim() !== 'ok')
                console.warn('Hyprland layer rule:', reply);
        }).catch(e => logError(e));

        console.log(`HyprlandIntegration: set desktop rule ${enabled}`);

        return this.ready;
    }
}
