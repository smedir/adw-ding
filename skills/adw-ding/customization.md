# Appearance requests in everyday language

Start with the result the user wants. Identify the affected item, state and scope from context. For “make that darker”, change the last edited surface and preserve its other properties. Ask only when different targets or scopes would produce materially different results.

## Choose the smallest change

1. Use a built-in preference when it expresses the request. Check current value, allowed range and writability using [persistent preferences](SKILL.md#persistent-preferences). Record the original value for undo. Inspect existing CSS if a setting seems ineffective.
2. For native GTK elements, use the [live override workflow](appearance.md#live-workflow). For HTML inside a WebView, use the widget's settings or its own web CSS.
3. For “match Omarchy” or “follow my theme”, use [Omarchy theming](omarchy-theming.md). Distinguish a one-time match from ongoing synchronization.
4. If the app exposes no suitable selector, preference or API, explain the limitation. Source work such as adding a CSS class belongs to the developer skill when requested.

| Request | First choice |
| --- | --- |
| “Make my icons bigger” | Increase `icon-size` one available step. Check grid spacing and clipping afterward. |
| “Make the names bigger, keep the icons” | Change label `font-size` only. Check long filenames and wrapping. |
| “Black text on this bright wallpaper” | Set `dark-text-in-labels` to `true`. For white labels use `false`. Read back the setting. |
| “I can't read filenames” | Check contrast on the wallpaper. Try the label preference first, then a shadow or translucent backing for mixed backgrounds. |
| “Highlight selected icons in orange” | Style the selected item. Preserve a distinct keyboard focus indicator. |
| “Square off the corners” | Scope `border-radius` to the requested icons, menus or widget frames. Keep button hit areas and focus cues. |
| “Style my right-click menu” | Inspect the native popover. Confirm whether the request covers desktop, file or all in-app menus. |
| “Make preferences match too” | Inspect the window and header bar. WebWidget preference forms use a separate HTML document. |
| “Make a widget transparent” | Determine whether the opaque pixels belong to the native frame, HTML card or edit overlay. Keep text and controls opaque. |
| “Undo that” | Restore the most recent change for that feature. Preserve earlier customizations and unrelated edits. |

## Native GTK recipes

Use only the requested declarations. These examples illustrate individual features. Choose colors for the user's wallpaper and state. Use separate managed sections for independently reversible changes.

### Readable filenames

This version intentionally fixes white text on a dark translucent backing across both label variants. Omit the color and backing when the request is only for font weight. A fixed text color overrides the label preference.

```css
/* BEGIN ADW-DING MANAGED: icon-labels */
box > label.file-label,
box > label.file-label-dark {
    color: #ffffff;
    background-color: rgba(0, 0, 0, 0.58);
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9);
    font-weight: 600;
    border-radius: 4px;
}
/* END ADW-DING MANAGED: icon-labels */
```

### Selection without moving icons

An inset shadow avoids changing allocation. The keyboard-selected container can suppress the inner item's shading. Check pointer selection, keyboard focus, combined selection and hover separately.

```css
/* BEGIN ADW-DING MANAGED: icon-selection */
box > #file-item.desktop-icons-selected {
    background-color: rgba(230, 142, 13, 0.28);
    box-shadow: inset 0 0 0 2px #e68e0d;
}
/* END ADW-DING MANAGED: icon-selection */
```

### Squarer widgets and buttons

```css
#ding-widget,
#ding-widget-window-content,
#ding-widget-add-button {
    border-radius: 0;
}
#ding-widget-pin-button.pinned {
    background-color: #386641;
}
```

A CSS radius cannot remove a host clipping mask. For a pinned control bar, inspect `#ding-pinned-overlay-controls.active`. Avoid forcing inactive controls visible or changing the opacity of an entire widget to remove its background.

### Menus and preferences

For a menu palette and square rows see [the popover recipe](omarchy-theming.md#native-menu-example). For preferences, inspect the process owning the window and its actual GTK nodes. A provider installed in the desktop process cannot style another process. Avoid blanket `window`, `button` or `label` rules. The WebWidget preferences host uses `#ding-prefs-frame` for its native content frame. Its title bar is a sibling surface, outside that frame.

## Edit a specific WebWidget

For “make my small weather widget translucent” or “change the clock font”, identify the widget, size variant and intended instances. Prefer instance preferences when the change should affect only one of several copies. A stylesheet edit affects every instance loading that widget definition, including future instances.

### Find the effective widget

1. Use the application ID of the running instance. For desktop mode inspect `${XDG_DATA_HOME:-$HOME/.local/share}/com.desktop.ding/widgets/` first. For windowed tests substitute `com.desktop.dingtest`.
2. Inspect each `<data-dir>/<app-id>/widgets/` in `XDG_DATA_DIRS` order (default `/usr/local/share:/usr/share`). Match the **id inside widget.json**. A valid user definition wins over every system definition with the same ID. Otherwise the first valid system match wins. Avoid duplicate IDs within the user root. Check registry warnings if an override is ignored.
3. If the user copy exists, edit that directory. For a system-only widget, stage a complete copy of the trusted effective widget outside the scanned roots. Preserve its ID, relative paths, assets and backend. Inspect for symlinks, missing assets and destination conflicts. Install it as a new directory directly under the user widget root without overwriting anything. A CSS-only folder cannot override a system widget. Use a new ID only for a genuinely separate widget.
4. Inspect the entry HTML, linked stylesheets, imports and any inline rules. Inspect the manifest's `prefs` document separately. For example, one shipped variant uses folder `Metrics_Small`, ID `metrics-small`, `index.html` loading `ding-widget.css` followed by `metrics.css`, and `prefs.html` loading `prefs.css`. Verify the installed version before editing. Change the narrowest applicable rule in the widget directory. Keep backups [outside the registry](recovery.md) so copies are never discovered as extra widgets.
5. Record whether the local override was newly created. It shadows future system updates for that ID, and **Download Latest** can replace local widget files. Keep a recoverable diff. To undo, restore the edited file or move only a newly created, otherwise unchanged override outside the registry after checking that the system definition still exists. Refresh discovery and restart the view after rollback too.

### Apply widget CSS changes

- Save pending widget edits. If an override was added or removed, refresh registry discovery before recreating the view. Opening the **Add Widget** picker calls the registry reload. Dismiss it without adding an instance. Rescanning alone does not restart existing views.
- Restart the affected widget view to load changed HTML or CSS. For preferences only, close and reopen the preferences window. The current application action inventory has no dedicated single-widget restart. `closeWidget` deletes the selection and `reloadCSS` reloads native GTK styles only.
- For widget content, the preferred reload method is to turn **Show desktop widgets** off in Adw-DING Preferences, wait for the widgets to disappear, then turn it back on. The corresponding GSettings key is `show-desktop-widgets`. When automating, verify the initial state, wait for shutdown, restore the enabled state even if verification fails and read it back. This recreates **all** widget hosts from saved state and interrupts active widgets. Mention the shared restart when editing one widget. Batch related edits into a single reload. Leave an initially disabled display disabled. Avoid rapid back-to-back settings writes. Do not delete instances or kill backend processes.
- Verify the new appearance, instance settings, placement and pinning. Check other variants stayed unchanged. Report if a restart or visual verification is pending.

## HTML content and WebWidget preferences

Use the WebWidget development skill for widget internals. Keep markup and local assets inside the widget's trusted directory.

For example, if the relevant element is actually `.card`, change its background in the web stylesheet. Preserve host-provided state and focus indicators.

```css
body[data-theme="dark"] .card {
    background-color: rgba(18, 18, 18, 0.72);
    color: #ffffff;
}
body[data-theme="light"] .card {
    background-color: rgba(255, 255, 255, 0.82);
    color: #181818;
}
```

Use `transparent` for a fully clear backing. Reload the affected document through its supported lifecycle, preserving instance state. GTK `reloadCSS` does not reload HTML. Check the widget and its preferences independently.

## Reversible edits

- Follow [persistent backup and recovery](recovery.md) for each operation. Before the first write, inspect the override path and any symlink, save a recoverable copy outside the active stylesheet and record whether it existed. Preserve permissions. Capture the current section before each subsequent edit.
- Use a unique pair of `BEGIN ADW-DING MANAGED: feature` and `END ADW-DING MANAGED: feature` CSS comments, as above. Update only the intended declarations inside one matching pair. Append only when both markers are absent. Resolve duplicate, nested or unmatched markers before writing.
- Preserve user rules, comments and imports. Check the original has not changed before replacing it. Write through a temporary file in the same directory and rename only after validation. Never replace a symlink with a regular file.
- “Remove the backing but keep my font” means remove only the backing declaration. “Undo the last change” restores that section's prior contents. “Reset selection” removes only the managed selection section or restores the original setting. If the user changed the same section since, reconcile their edits first.
- For automatic styling, update the generator or its inputs so the next switch preserves the change. Follow the [removal instructions](omarchy-theming.md#stop-following-the-theme) to disable synchronization.
- Reload and verify the affected surface after edits and rollback. Report the setting or path changed, scope, and anything still unverified.
