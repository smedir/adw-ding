# Frontend patterns

These are implementation fragments, not a complete widget manifest. Copy `helpers/widgetHelper.js` and `helpers/ding-widget.css` into the widget directory.

`index.html`:
```html
<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="ding-widget.css">
<style>body{margin:0;padding:12px;font-family:system-ui;color:CanvasText;background:Canvas} button{font:inherit}</style>
</head><body><output id="value"></output><button id="increment">Increment</button>
<script type="module" src="main.js"></script></body></html>
```

`main.js`:
```js
import {dingClient} from './widgetHelper.js';
const client = dingClient({mode:'widget'});
const output = document.querySelector('#value');
const button = document.querySelector('#increment');
button.disabled = true;
let count = 0;
function render(config) {
    count = Number.isSafeInteger(config?.count) ? config.count : 0;
    output.textContent = String(count);
}
client.onConfigChanged(render);
try {
    render(await client.getConfig());
    button.disabled = false;
} catch (e) { client.error(e.message); output.textContent = 'Configuration unavailable'; }
button.addEventListener('click', async () => {
    button.disabled = true;
    try { render(await client.patchConfig({count:count+1})); }
    catch (e) { client.error(e.message); }
    finally { button.disabled = false; }
});
window.addEventListener('pagehide', () => client.destroy(), {once:true});
```

Preferences: use a separate HTML page and `dingClient({mode:'prefs'})`. Read config asynchronously, subscribe to changes, and save only on explicit user input. Use `patchConfig` for partial updates. The host manages opening and closing.

Native backend minimal example (`backend.js`, adjacent to copied `backEndApp.js`):
```js
import GObject from 'gi://GObject';
import GLib from 'gi://GLib';
import {BackendApp, runBackend} from './backEndApp.js';
const ClockBackend = GObject.registerClass(class ClockBackend extends BackendApp {
    constructor(params) {
        super(params);
        this.registerMethod('getSnapshot', () => ({unix:GLib.get_real_time()/1e6}));
    }
});
runBackend(ClockBackend);
```
Frontend call: `await client.backendRequest('getSnapshot', {})`. For local protocol smoke testing (requires GJS):
```sh
printf '%s\n' '{"type":"hello","instanceId":"test","widgetId":"clock","mode":"widget","config":{}}' '{"type":"request","id":1,"method":"getSnapshot","params":{}}' '{"type":"shutdown"}' | gjs -m backend.js
```
Expect a JSON response with id 1 and ok true. This does not verify host launch configuration or WebView integration.
