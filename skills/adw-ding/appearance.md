# Adw-DING appearance and live GTK overrides

See [customization recipes](customization.md) for intent, per-feature edits and undo, and [Omarchy theming](omarchy-theming.md) for palette integration. Verify dynamic classes with GTK Inspector or current source (`git grep -nE 'add_css_class|remove_css_class|set_css_classes|set_name|css_classes|css_name' -- app data`). Inspect `data/stylesheet.css` and UI definitions for additional selectors. Locate installed resources through the package manifest; do not assume a loose installed stylesheet exists. Check the actual configuration path if XDG_CONFIG_HOME is customized.

## Graphical CSS editor (Easter egg)

1. Open Adw-DING Preferences. If **More** is already selected, switch to another tab first.
2. Hold **Alt** while clicking **More** to reveal the hidden **CSS Override** section.
3. Click **Edit CSS Override File...**. Adw-DING creates `stylesheet-override.css` if needed and opens it in your default application for CSS files.
4. Edit the CSS and save the file.
5. Return to Preferences and click **Reload** under **Apply CSS Changes Now**.

Repeat steps 4 and 5 to try changes without restarting Adw-DING. **Reload** runs the same `reloadCSS` action as the command below.

## Live workflow

Use the [persistent recovery procedure](recovery.md) before changing files or settings. Validate candidates before activation. Restore only the requested scope.

1. Discover `reloadCSS` with the [live action query](SKILL.md#application-actions) and inspect its enabled state and signature with `gdbus call --session --dest com.desktop.ding --object-path /com/desktop/ding --method org.gtk.Actions.Describe reloadCSS` (verify object path by introspection).
2. Inspect existing override file and any symlink. Preserve its contents and back it up before editing. Do not overwrite a theme-managed symlink or unrelated rules. Create the parent directory if necessary. Apply narrowly scoped GTK CSS, preferably in a marked managed block; preserve all other user rules. Never write the bundled resource or global GTK stylesheet for an app-only request.
3. After editing, run `gapplication action com.desktop.ding reloadCSS` if verified enabled and parameterless. Reload after each edit or restoration. No restart is needed.
4. Check for CSS parsing errors in application logs where available and verify the visible result. A successful action call alone does not prove CSS was accepted. Restore the backup and reload if the change fails. If no override existed originally, remove only the file created for this operation when rolling back.
5. For a persistent theme integration, follow the [hook workflow](omarchy-theming.md#follow-future-theme-switches) only when requested.

## 1. Application CSS Files & Resource Paths

Adw-DING uses two distinct styling layers: native GTK4 widgets and embedded HTML widget content (WebKit2).

### Native GTK4 Stylesheet
*   **Source Path:** `data/stylesheet.css`
*   **GResource Alias:** `/com/desktop/ding/stylesheet.css`
*   **Resource Bundle:** `data/com.desktop.ding.data.gresource.xml`
*   **Loading Mechanism:** Loaded via `Gtk.CssProvider.load_from_resource()` at runtime.

### User-Override Stylesheet
*   **Path:** `${XDG_CONFIG_HOME:-$HOME/.config}/com.desktop.ding/stylesheet-override.css` for desktop mode. Windowed tests use the application ID `com.desktop.dingtest` and a separate directory.
*   **Purpose:** Allows users to override application styles without modifying source code or rebuilding resources.
*   **Loading Mechanism:** Loaded via `Gtk.CssProvider.load_from_path()` if the file exists; otherwise, an empty string is loaded.

### HTML Widget Stylesheets

For [widget-specific overrides and restart](customization.md#edit-a-specific-webwidget), resolve the active user-first manifest ID and edit the CSS its HTML loads. The app override affects GTK only.

HTML widgets and their separate preferences documents choose which web stylesheets to import.
*   **Optional helper:** `adw-ding-webwidgets/helpers/ding-widget.css` in the developer skill
*   **Per-Widget Files:** `<widget_dir>/ding-widget.css`, `<widget_dir>/style.css`, etc.
*   **Injection:** A transparency stylesheet is injected into every widget's WebView to ensure it blends with the desktop background:
    ```css
    html, body {
        background: transparent !important;
        background-color: transparent !important;
        background-image: none !important;
    }
    ```

## 2. CSS Classes, Widget IDs & Selectors

### Native GTK4 Selectors (`data/stylesheet.css`)
| Selector | Target | Purpose |
| :--- | :--- | :--- |
| `#desktopwindow.background` | Main Desktop Window | Background styling for the desktop layer. |
| `#errorstate.background` | Error State Window | Red-tinted background for error states. |
| `#testwindow.background` | Test/Windowed Mode | Black background for standalone test windows. |
| `box > #file-item` | Icon Container | Padding, border-radius (5px), and base styling for icon items. |
| `box > #file-item:hover`, `box > #file-item.mimic-hovered` | Hover State | Semi-transparent foreground color overlay on hover. |
| `box > #file-item.desktop-icons-selected` | Selection State | Semi-transparent background color overlay for selected icons. |
| `box.desktop-icon-container.keyboard-selected` | Keyboard Focus | Inset box-shadow and background to indicate keyboard focus. |
| `box > label.file-label` | White label preference | White text with black text-shadow for readability. |
| `box > label.file-label-dark` | Black label preference | Black text with white text-shadow for readability. |
| `.widget-picker-row` | Widget Picker UI | Padding and styling for the "Add Widget" dialog rows. |
| `.widget-picker-row-alt:not(:selected)` | Widget Picker Rows | Subtle background tint for alternating rows. |
| `#ding-widget.dragging` | Draggable Widget | Blue outline, slight scale transform, and background tint during drag. |
| `#ding-widget.ding-widget-selected` | Selected Widget | Accent-tinted box-shadow and background for selected widgets. |
| `#ding-widget-close-button` | Widget Close Button | Circular button styling with hover states. |
| `#ding-widget-pin-button` | Widget Pin Button | Circular button; adds `.pinned` class when active. |
| `#ding-widget-add-button` | Add Widget Button | Large circular button for the widget grid overlay. |
| `#ding-pinned-overlay-controls` | Pinned Overlay Controls | Floating control bar styling (opacity transitions). |

### HTML Widget DOM State Classes (`app/widgetApi.js`)
The host dynamically applies these classes to the `<body>` of HTML widgets to reflect state:
*   `body[data-theme="dark"]` / `body[data-theme="light"]`: System theme hint.
*   `body.ding-selected`: Widget is currently selected.
*   `body.ding-edit-mode`: Widget grid is active (edit mode).
*   `body.ding-pinned`: Widget is pinned to a floating window.
*   `body.ding-reduced-motion`: System "Reduce Animations" setting is enabled.
*   `html[dir="rtl"]`: Text direction override for RTL languages.

**Conditional visibility helpers when the optional CSS is loaded**

*   `.ding-only-edit` / `.ding-only-selected` / `.ding-only-pinned`: Elements with these classes are hidden by default and shown only when the corresponding body class is present.

## 3. CSS Provider Loading & Precedence

CSS providers are registered in `app/preferences.js` (`_initLocalCSSprovider`) using `Gtk.StyleContext.add_provider_for_display()`.

1.  **Application Priority:** `Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION`
    *   Loaded from the bundled GResource (`/com/desktop/ding/stylesheet.css`).
2.  **User Priority:** `Gtk.STYLE_PROVIDER_PRIORITY_USER`
    *   Loaded from `~/.config/com.desktop.ding/stylesheet-override.css`.

**Precedence Rule:** In GTK4, higher priority values override lower ones. Therefore, the user override file (`USER`) always takes precedence over the bundled application stylesheet (`APPLICATION`).

## 4. Runtime Stylesheet Monitoring & Reloading

Adw-DING does **not** implement an automatic file watcher for the user override CSS. Changes to `stylesheet-override.css` are not applied until explicitly reloaded.

### Manual Reload Mechanism
A `SimpleAction` named `reloadCSS` is registered in `app/preferences.js` (`_createReloadCSSAction`). Activating this action calls `_loadCSSOverride()`, which:
1.  Checks if `~/.config/com.desktop.ding/stylesheet-override.css` exists.
2.  If it exists, calls `_cssOverrideProvider.load_from_path(cssOverridePath)`.
3.  If it does not exist, loads an empty string to clear previous overrides.

### Triggering a Reload
You can trigger a reload without restarting the application via D-Bus:
```bash
gapplication action com.desktop.ding reloadCSS
```

## 5. Theme Colors, Variables & Appearance

### Dynamic Color Injection
The opening color declarations in `data/stylesheet.css` are comments. In `app/preferences.js`, `_configureSelectionColor()` reads the libadwaita accent RGBA when available or looks up `accent_bg_color`. `_configureHoverColor()` looks up `accent_fg_color`. Both have fallbacks. `_setCSSColors()` publishes `@desktop_icons_bg_color` and `@desktop_icons_fg_color` through a GTK CSS provider. These are selection and hover colors, independent of filename text color.

### Dark/Light Appearance
*   **GTK Side:** Relies on Adwaita's automatic dark mode detection via `Adw.StyleManager`.
*   **HTML Widgets:** The host explicitly sets `body[data-theme="dark"]` or `light` based on `this._preferences.darkmode`. Widget authors can use this attribute to switch color palettes.

### Selection & Hover Styling
*   **Selection:** Uses `alpha(@desktop_icons_bg_color, 0.3)` for selected icons. Selected widgets use 0.12 background alpha and 0.9 shadow alpha.
*   **Hover:** Uses `alpha(@desktop_icons_fg_color, 0.3)` for hover states.
*   **Keyboard Focus:** Draws an inset box-shadow (`inset 0 0 0 2px alpha(@desktop_icons_fg_color, 0.6)`) on the container when focused via keyboard navigation.

## 6. Styling boundaries

- GTK styles native nodes such as icon labels, popover rows, widget frames and controls. Check node names and ancestry in the target process. Browser layout properties and DOM selectors do not apply here.
- WebKit styles the HTML widget and its preference form independently. The host provides a light/dark hint and transparent document background. A child element may still paint a solid card. See [web CSS examples](customization.md#html-content-and-webwidget-preferences).
- For external themes, read the [Omarchy palette mapping](omarchy-theming.md#read-the-current-design). Automatic light/dark detection alone does not synchronize selection, hover, font or popup colors.
