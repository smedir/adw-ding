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
import {Gio, GLib} from '../../../dependencies/gi.js';

export {HyprlandIPC};

Gio._promisify(Gio.SocketClient.prototype, 'connect_async');
Gio._promisify(Gio.OutputStream.prototype, 'write_all_async');
Gio._promisify(Gio.OutputStream.prototype, 'splice_async');
Gio._promisify(Gio.DataInputStream.prototype, 'read_line_async');

class HyprlandIPC {
    constructor(directory = null) {
        if (!directory) {
            const signature = GLib.getenv('HYPRLAND_INSTANCE_SIGNATURE');
            if (!signature)
                throw new Error('Missing HYPRLAND_INSTANCE_SIGNATURE');

            directory = GLib.build_filenamev([
                GLib.get_user_runtime_dir(), 'hypr', signature,
            ]);
        }

        this._directory = directory;
    }

    _address(name) {
        const path = GLib.build_filenamev([this._directory, name]);
        return Gio.UnixSocketAddress.new(path);
    }

    async request(command, flags = '') {
        const client = new Gio.SocketClient({timeout: 2});
        const address = this._address('.socket.sock');
        const socket = await client.connect_async(address, null);

        try {
            const output = socket.get_output_stream();
            const bytes = new TextEncoder().encode(`${flags}/${command}`);
            await output.write_all_async(bytes, GLib.PRIORITY_DEFAULT, null);

            const reply = Gio.MemoryOutputStream.new_resizable();
            await reply.splice_async(
                socket.get_input_stream(),
                Gio.OutputStreamSpliceFlags.CLOSE_TARGET,
                GLib.PRIORITY_DEFAULT, null
            );

            return new TextDecoder().decode(reply.steal_as_bytes().get_data());
        } finally {
            socket.close(null);
        }
    }

    async query(command) {
        try {
            return JSON.parse(await this.request(command, 'j'));
        } catch (e) {
            if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.TIMED_OUT) &&
                !e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.WOULD_BLOCK))
                logError(e);
            return null;
        }
    }

    evaluate(code) {
        return this.request(`eval ${code}`);
    }

    subscribe(callback, onError = logError) {
        const cancellable = new Gio.Cancellable();

        this._listen(callback, cancellable).catch(error => {
            if (!cancellable.is_cancelled())
                onError(error);
        });

        return () => cancellable.cancel();
    }

    async _listen(callback, cancellable) {
        const client = new Gio.SocketClient();
        const address = this._address('.socket2.sock');
        const socket = await client.connect_async(address, cancellable);

        try {
            const stream = new Gio.DataInputStream({
                base_stream: socket.get_input_stream(),
            });

            const decoder = new TextDecoder();
            while (!cancellable.is_cancelled()) {
                // eslint-disable-next-line no-await-in-loop
                const [bytes] = await stream.read_line_async(
                    GLib.PRIORITY_DEFAULT, cancellable
                );

                if (bytes === null || cancellable.is_cancelled())
                    break;

                const line = decoder.decode(bytes);
                const split = line.indexOf('>>');
                if (split > 0)
                    callback(line.slice(0, split), line.slice(split + 2));
            }
        } finally {
            socket.close(null);
        }
    }
}
