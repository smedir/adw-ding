/* DING: Desktop Icons New Generation for GNOME Shell
 *
 * Copyright (C) 2022 - 2026 Sundeep Mediratta (smedius@gmail.com)
 * Copyright (C) 2019 Sergio Costas (rastersoft@gmail.com)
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
import {Gtk} from '../dependencies/gi.js';
import {_} from '../dependencies/gettext.js';

export {TestWindowHost};

// Preserves the existing test window, including externally supplied sizing.
class TestWindowHost {
    constructor({application, title, onClose}) {
        this._destroying = false;
        this._title = title;
        this.window = new Gtk.ApplicationWindow({application, title});
        this.window.update_property(
            [Gtk.AccessibleProperty.LABEL],
            [_('Desktop Icons')]
        );
        this.window.set_name('testwindow');
        this.window.set_css_classes(['background']);
        this.window.connect('notify::css_classes', () => {
            this.window.set_css_classes(['background']);
        });
        this.window.connect('close-request', () => {
            if (this._destroying)
                return false;
            onClose();
            return false;
        });
    }

    ensureMapped(hidden) {
        // The test window has never waited for a map signal here.
        this.window.set_visible(!hidden);
        this.window.present();
    }

    resize({width, height}) {
        this.window.set_title(this._title);
        this.window.set_default_size(width, height);
        this.window.set_size_request(width, height);
    }

    setErrorState() {
        this.window.set_name('errorstate');
    }

    unsetErrorState() {
        this.window.set_name('testwindow');
    }

    hide() {
        this.window.hide();
    }

    show() {
        this.window.present();
    }

    destroy() {
        this._destroying = true;
        this.window.destroy();
    }
}
