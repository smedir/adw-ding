# Operational verification and safe theming

The inventory below comes from the local source investigation at commit `36c49165f6b64717d31d5e9426b4167028bf4269`; it is not a runtime-tested or guaranteed exhaustive selector list. Verify dynamic classes with GTK Inspector or current source (`git grep -nE 'add_css_class|remove_css_class|set_css_classes|set_name|css_classes|css_name' -- app data`). Inspect `data/stylesheet.css` and UI definitions for additional selectors. Locate installed resources through the package manifest; do not assume a loose installed stylesheet exists. Check the actual configuration path if XDG_CONFIG_HOME is customized.

## Graphical CSS editor (Easter egg)

1. Open Adw-DING Preferences. If **More** is already selected, switch to another tab first.
2. Hold **Alt** while clicking **More** to reveal the hidden **CSS Override** section.
3. Click **Edit CSS Override File...**. Adw-DING creates `stylesheet-override.css` if needed and opens it in your default application for CSS files.
4. Edit the CSS and save the file.
5. Return to Preferences and click **Reload** under **Apply CSS Changes Now**.

Repeat steps 4 and 5 to try changes without restarting Adw-DING. **Reload** runs the same `reloadCSS` action as the command below.

## Live workflow

1. Discover `reloadCSS` with `gapplication list-actions com.desktop.ding` and inspect its enabled state and signature with `gdbus call --session --dest com.desktop.ding --object-path /com/desktop/ding --method org.gtk.Actions.Describe reloadCSS` (verify object path by introspection).
2. Inspect existing override file and any symlink. Preserve its contents and back it up before editing. Do not overwrite a theme-managed symlink or unrelated rules. Create the parent directory if necessary. Apply narrowly scoped GTK CSS, preferably in a marked managed block; preserve all other user rules. Never write the bundled resource or global GTK stylesheet for an app-only request.
3. After editing, run `gapplication action com.desktop.ding reloadCSS` if verified enabled and parameterless. No restart is required according to the report. Reload again after each edit; a file watcher is not reported.
4. Check for CSS parsing errors in application logs where available and verify the visible result. A successful action call alone does not prove CSS was accepted. Restore the backup and reload if the change fails. If no override existed originally, remove only the file created for this operation when rolling back.
5. For Omarchy theme changes, generate scoped CSS from the active palette and reload explicitly after the theme update. Do not install hooks or change global theme configuration without approval. Do not assume GTK accent changes propagate automatically; verify.

The examples below are candidates. GTK CSS support depends on the installed GTK version; HTML widget DOM selectors do not work in GTK CSS. Do not modify packaged HTML widget files to achieve native styling. The `.active` overlay example requires confirming that class exists.

# Adw-DING CSS Customization Reference

This document provides a source-report-derived technical reference for customizing the appearance of **Adw-DING** (Desktop Icons New Generation) using GTK4 CSS and HTML widget styling, based on the pinned source commit `36c49165f6b64717d31d5e9426b4167028bf4269`.

## 1. Application CSS Files & Resource Paths

Adw-DING uses two distinct styling layers: native GTK4 widgets and embedded HTML widget content (WebKit2).

### Native GTK4 Stylesheet
*   **Source Path:** `data/stylesheet.css`
*   **GResource Alias:** `/com/desktop/ding/stylesheet.css`
*   **Resource Bundle:** `data/com.desktop.ding.data.gresource.xml`
*   **Loading Mechanism:** Loaded via `Gtk.CssProvider.load_from_resource()` at runtime.

### User-Override Stylesheet
*   **Path:** `~/.config/com.desktop.ding/stylesheet-override.css`
*   **Purpose:** Allows users to override application styles without modifying source code or rebuilding resources.
*   **Loading Mechanism:** Loaded via `Gtk.CssProvider.load_from_path()` if the file exists; otherwise, an empty string is loaded.

### HTML Widget Stylesheets
HTML widgets (e.g., Weather, Clock) use standard web CSS but are styled by a shared host stylesheet:
*   **Shared Host Helper:** `Widget Helpers/ding-widget.css`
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
| `box > #file-item:hover` | Hover State | Semi-transparent foreground color overlay on hover. |
| `box > #file-item.desktop-icons-selected` | Selection State | Semi-transparent background color overlay for selected icons. |
| `box.desktop-icon-container.keyboard-selected` | Keyboard Focus | Inset box-shadow and background to indicate keyboard focus. |
| `box > label.file-label` | Icon Labels (Light) | White text with black text-shadow for readability. |
| `box > label.file-label-dark` | Icon Labels (Dark) | Black text with white text-shadow for readability. |
| `.widget-picker-row` | Widget Picker UI | Padding and styling for the "Add Widget" dialog rows. |
| `.widget-picker-row-alt:not(:selected)` | Widget Picker Rows | Subtle background tint for alternating rows. |
| `#ding-widget.dragging` | Draggable Widget | Blue outline, slight scale transform, and background tint during drag. |
| `#ding-widget.ding-widget-selected` | Selected Widget | Blue-tinted box-shadow and background for selected widgets. |
| `#ding-widget-close-button` | Widget Close Button | Circular button styling with hover states. |
| `#ding-widget-pin-button` | Widget Pin Button | Circular button; adds `.pinned` class when active. |
| `#ding-widget-add-button` | Add Widget Button | Large circular button for the widget grid overlay. |
| `#ding-pinned-overlay-controls` | Pinned Overlay Controls | Floating control bar styling (opacity transitions). |

### HTML Widget DOM State Classes (`Widget Helpers/ding-widget.css`)
The host dynamically applies these classes to the `<body>` of HTML widgets to reflect state:
*   `body[data-theme="dark"]` / `body[data-theme="light"]`: System theme hint.
*   `body.ding-selected`: Widget is currently selected.
*   `body.ding-edit-mode`: Widget grid is active (edit mode).
*   `body.ding-pinned`: Widget is pinned to a floating window.
*   `body.ding-reduced-motion`: System "Reduce Animations" setting is enabled.
*   `html[dir="rtl"]`: Text direction override for RTL languages.

**Conditional Visibility Helpers:**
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
The file `data/stylesheet.css` defines custom CSS variables that depend on the system theme:
```css
@define-color desktop_icons_bg_color @theme_selected_accent_color;
@define-color desktop_icons_fg_color @theme_selected_fg_color;
```
*Note:* The source comments indicate these colors are dynamically injected into `Gdk.Display` CSS by JavaScript code in `DesktopManager` before the stylesheet is loaded, with fallbacks if the theme variables do not exist.

### Dark/Light Appearance
*   **GTK Side:** Relies on Adwaita's automatic dark mode detection via `Adw.StyleManager`.
*   **HTML Widgets:** The host explicitly sets `body[data-theme="dark"]` or `light` based on `this._preferences.darkmode`. Widget authors can use this attribute to switch color palettes.

### Selection & Hover Styling
*   **Selection:** Uses `alpha(@desktop_icons_bg_color, 0.3)` for selected icons and widgets.
*   **Hover:** Uses `alpha(@desktop_icons_fg_color, 0.3)` for hover states.
*   **Keyboard Focus:** Draws an inset box-shadow (`inset 0 0 0 2px alpha(@desktop_icons_fg_color, 0.6)`) on the container when focused via keyboard navigation.

## 6. GTK CSS vs. HTML Widget CSS Differences

| Feature | GTK CSS (`data/stylesheet.css`) | HTML Widget CSS (`ding-widget.css`) |
| :--- | :--- | :--- |
| **Target** | Native `Gtk.Widget` actors (buttons, windows, labels). | WebKit2 WebView content (HTML/CSS). |
| **State Handling** | Uses GTK widget classes (`.selected`, `.hovered`). | Uses DOM attributes/classes (`body[data-theme]`, `body.ding-selected`). |
| **Theming** | Inherits from Adwaita/GTK theme engine. | Must explicitly handle dark/light via CSS selectors or JS. |
| **Transparency** | Managed by GTK window compositor. | Explicitly forced via injected `!important` rules in `widgetApi.js`. |
| **Animations** | Uses GTK animations (e.g., `shadow-descend`). | Uses standard CSS `@keyframes` and `transition`. |

## 7. GTK4 CSS Limitations & Unsupported Properties

When writing custom CSS for Adw-DING, be aware of GTK4's limitations compared to web CSS:
*   **Pseudo-classes:** Not all widgets support `:hover` or `:active` without specific flags (e.g., `can-target`).
*   **Custom Properties:** While `var()` is supported in modern GTK4, complex fallbacks may behave differently than in browsers.
*   **Box Shadows:** Support varies by theme engine; some Adwaita themes may ignore or flatten `box-shadow`.
*   **Transforms:** `transform: scale()` and `translate()` are supported but may interact unpredictably with GTK's layout system if not used carefully on fixed-size actors.
*   **Background Images:** `background-image` is supported but must reference valid resources or file paths; web URLs are generally ignored unless explicitly handled by the theme engine.

## 8. Practical CSS Examples for Customization

Create or edit `~/.config/com.desktop.ding/stylesheet-override.css`.

### Example 1: Change Icon Label Colors
```css
/* Force white labels regardless of theme */
box > label.file-label,
box > label.file-label-dark {
    color: #ffffff;
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.8);
}
```

### Example 2: Modify Widget Chrome Buttons
```css
/* Make pin button red when active */
#ding-widget-pin-button.pinned {
    background-color: #e01b24;
}

/* Remove border-radius from add button */
#ding-widget-add-button {
    border-radius: 0px;
}
```

### Example 3: Adjust Widget Grid Overlay
```css
/* Make the pinned overlay controls more opaque */
#ding-pinned-overlay-controls.active {
    opacity: 1.0;
    background-color: rgba(0, 0, 0, 0.5);
}
```

### Example 4: HTML Widget Theme Override
If you want to force a specific look on all HTML widgets regardless of system theme:
```css
/* This requires injecting into the widget's own CSS or using a browser extension-like approach, 
   as GTK cannot directly style WebKit content. However, you can influence it via the host state classes 
   if the widget respects them. */

body[data-theme="dark"] .some-widget-class {
    background: #1a1a1a;
}
```

## 9. External Theme Managers (e.g., Omarchy)

Theme managers like **Omarchy** typically manage GTK themes, icons, and cursors via `~/.config/gtk-4.0/settings.ini` or similar configuration files. They do not natively manage Adw-DING's specific override path.

### How to Integrate
1.  **Manual Symlink:** You can symlink your theme manager's CSS output to DING's override path:
    ```bash
    # Only after backing up existing overrides and obtaining approval:
ln -s /path/to/omarchy/output.css ~/.config/com.desktop.ding/stylesheet-override.css
    ```
2.  **Accent Color Reliance:** Since Adw-DING uses `@theme_selected_accent_color` for selection and hover states, changing the system accent color via Omarchy will automatically update DING's selection colors without needing a CSS override.
3.  **Widget Styling:** For HTML widgets, you would need to modify the individual widget's `ding-widget.css` or `style.css` files directly, as they are not controlled by the GTK theme engine.

### Restoring Defaults
To restore default styling:
1.  Back up and rename `~/.config/com.desktop.ding/stylesheet-override.css`.
2.  Trigger a reload via D-Bus (see Section 4).
