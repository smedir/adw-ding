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
import {Gio, GLib} from '../../dependencies/gi.js';

export {OmarchyIntegration};

class OmarchyIntegration {
    constructor() {
        this._shell = GLib.find_program_in_path('omarchy-shell');
    }

    handleGesture(gesture, button) {
        const source = {1: 'backgrounds', 3: 'themes'}[button];
        if (!this._shell || gesture !== 'double-click' || !source)
            return false;

        this._summonPicker(source);
        return true;
    }

    async _summonPicker(source) {
        try {
            const process = Gio.Subprocess.new([
                this._shell, 'shell', 'summon', 'omarchy.image-picker',
                JSON.stringify({source}),
            ], Gio.SubprocessFlags.NONE);
            await process.wait_check_async(null);
        } catch (error) {
            console.warn(`Omarchy image picker failed: ${error.message}`);
        }
    }
}
