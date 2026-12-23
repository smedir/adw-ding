# Adw-DING — A programmable desktop for Wayland

**A clean workspace, with a traditional desktop one shortcut away.**

Arrange files across monitors, pin interactive widgets above your apps, and add your own actions to the desktop’s right-click menu.

Prefer a clean workspace? Press a global shortcut to bring back your desktop icons and widgets exactly where you left them. Press it again to hide them. Your windows stay tiled, and you can keep your favorite floating widgets in sight either way.

[Install Adw-DING](Install.md) · [Explore widgets](Desktop_Widgets.md) · [See all features](FEATURES.md)

<table>
  <tr>
    <th width="50%">GNOME Desktop</th>
    <th width="50%">Hyprland Desktop</th>
  </tr>
  <tr>
    <td width="50%">
      <a href="https://extensions.gnome.org/extension/5263/gtk4-desktop-icons-ng-ding/">
        <img src="media/Screenshot7.png" alt="GNOME Desktop" width="100%" style="aspect-ratio: 16/10; object-fit: contain;">
      </a>
    </td>
    <td width="50%">
      <a href="media/HyprlandDesktop.png">
        <img src="media/HyprlandDesktop.png" alt="Hyprland Desktop" width="100%" style="aspect-ratio: 16/10; object-fit: contain;">
      </a>
    </td>
  </tr>
  <tr>
    <th width="50%">COSMIC Desktop</th>
    <th width="50%">Sway Desktop</th>
  </tr>
  <tr>
    <td width="50%">
      <a href="media/ding-on-cosmic.png">
        <img src="media/cosmic-desktop.png" alt="COSMIC Desktop" width="100%" style="aspect-ratio: 16/10; object-fit: contain;">
      </a>
    </td>
    <td width="50%">
      <a href="media/sway-screenshot.png">
        <img src="media/sway-screenshot.png" alt="Sway Desktop" width="100%" style="aspect-ratio: 16/10; object-fit: contain;">
      </a>
    </td>
  </tr>
</table>

## What is it?

Adw-DING brings desktop icons and interactive widgets to Wayland. On Hyprland, Sway and other compositors that support layer shell, it runs as a standalone application. On GNOME, a companion extension integrates the desktop with GNOME Shell. You can also run Adw-DING in a regular window.

Built with GTK4 and libadwaita, Adw-DING is developed independently of the original DING project.

## Overview of capabilities

| What you want to do | How Adw-DING helps |
| --- | --- |
| **Show or hide desktop icons on demand** | Switch between a clean workspace and a desktop full of files with one hotkey. Adw-DING requests **Super+Shift+D** for this [global shortcut](skills/adw-ding/SKILL.md#global-shortcuts-and-desktop-visibility). Check **Show Shortcuts** for your assigned keys. |
| **Keep your layout when you undock** | Place icons freely or snap them to a grid. The [Layout Manager](#layout-manager) remembers where your icons and widgets belong when you reconnect a monitor. |
| **Keep a sticky note handy** | Pin a **Sticky Note** checklist above your apps. With the desktop hidden, use a second shortcut to hide all floating widgets and bring them back when you need them. |
| **See what’s happening at a glance** | Check today’s events in **Calendar**, local conditions in **Weather**, and the current track in **Media Player**. |
| **Collect files and ideas** | Drag files between windows and the desktop. Drop browser links, text or images, paste symbolic links, and organize files into stacks. |
| **Make the right-click menu your own** | Right-click empty space to create meeting notes from a [template](skills/adw-ding/templates.md). Right-click selected files to run a [script](skills/adw-ding/scripts.md) on them together. |
| **Send files to your phone** | Choose a paired GSConnect device on GNOME, or add a [LocalSend script](skills/adw-ding/sharing.md) to the menu. |
| **Change the look** | [Style labels, highlights and menus](skills/adw-ding/customization.md) with live GTK CSS overrides. The standalone package includes an optional [Omarchy theme helper](skills/adw-ding/omarchy-theming.md). |
| **Build your own widgets** | Use [HTML, CSS and JavaScript](Desktop_Widgets.md) to create a widget with its own preferences and an optional native backend. |
| **Control your desktop in plain language** | The standalone package includes [optional agent skills](#ai-agent-integration) for desktop controls, customization and widget creation. |

<details>
<summary>Follow Omarchy theme changes automatically</summary>

With the standalone package, run the following as your desktop user. Adjust the prefix for a local install. The helper requires Python 3.11+, PyGObject and GTK4.

```sh
helper=/usr/share/adw-ding/skills/adw-ding/helpers/omarchy-theme-sync.py
python3 "$helper" install --surfaces icons menus
```

Run `python3 "$helper" uninstall` before removing the package.

</details>

See [all features](FEATURES.md) and the [release history](HISTORY.md).

## AI agent integration

**Adw-DING works without an AI service, account or model.** The standalone package includes optional skills that teach a compatible assistant how to use the desktop’s existing controls. Both GNOME extension ZIPs and extension-only installations exclude these skills and their helpers.

On Omarchy, run `adw-ding skill install` as your regular user to register the skills with supported agents. On other desktops, point your assistant to the [installed skills](Install.md#installed-ai-agent-skills). Try asking:

- “Make my filenames easier to read against this wallpaper.”
- “Add a meeting notes template to my right-click menu.”
- “Show me how to hide the icons but keep my clock above my apps.”
- “Build a countdown widget for my next project deadline.”

The [desktop control guide](skills/adw-ding/SKILL.md) covers shortcuts, file operations and preferences. The [appearance guide](skills/adw-ding/appearance.md) explains live GTK styling and [how to undo changes](skills/adw-ding/recovery.md). For custom widgets, start with the [WebWidget development skill](skills/adw-ding-developer/adw-ding-webwidgets/SKILL.md) and [example workflow](Desktop_Widgets.md#ai-assisted-widget-creation).

## Layout Manager

I've been thinking about what happens to desktop icons when monitors are disconnected, resolutions change, or the usable area changes. A desktop is more than a collection of coordinates: I remember where groups of files are, which icons sit near an edge, and the space I've left between them. I want Adw-DING to preserve that familiar arrangement rather than make me reorganize it every time my desktop changes.

My starting principle is simple: **the positions the user chose matter more than positions calculated to accommodate a temporary change**. When a familiar monitor configuration returns, the Layout Manager can restore its remembered arrangement. When the configuration is new, it tries to adapt the positions without losing the recognizable layout or unnecessarily moving icons that are already in the right place. I don't want a separate interface for defining groups and anchors; the positions themselves should provide that information.

The Layout Manager keeps persistent profiles for different monitor configurations, with icon and widget positions stored together in an application-owned `layouts.json` file rather than relying only on individual GVfs position metadata. Monitor identity is kept separate from temporary changes in monitor ordering, primary monitor designation and margins. This also allows the application to distinguish between a familiar configuration returning and a new configuration that needs adaptation.

Affine coordinate mapping provides the initial placement when geometry changes. Where needed, WebCoLa refines the spatial relationships between icons, and Hungarian assignment finds suitable distinct grid cells while minimizing movement. The existing sequential placement still resolves any remaining conflicts. The stages are selected according to the type of change, rather than running every solver on every update; free positioning does not need grid assignment. Not every arrangement can be preserved exactly when the available space changes, but the aim is to disturb the familiar desktop as little as possible.

[WebCoLa](https://github.com/tgdwyer/WebCola) is a JavaScript library for constraint-based graph layout by Tim Dwyer and contributors. Version 3.4.0 is bundled with Adw-DING, so there is nothing extra to install. The upstream unminified library is used through its API, with its embedded source map removed, formatting for readability, and a wrapper for GJS ESM. The full attribution and license information are in the credits below.

See [Layout_Manager_Design.md](Layout_Manager_Design.md) for the design, profile structure, and details of the layout algorithms.

## Desktop Widgets

Adw-DING provides a desktop web-widget layer across supported desktops, including GNOME, Hyprland. Widgets use a pure HTML/CSS/JavaScript web stack independent of the desktop environment, with WebKit as their rendering dependency and no desktop-specific toolkit required by the widget frontend. They run in WebKit WebViews with a shared WebContext and a confined `ding-widget://` resource scheme, on per-monitor layers you can toggle above or below icons.

- Available widgets include Sticky Note, Media Player, Calendar (Today), Weather, World Clock and Metrics.
- Widgets support preferences via `widget.json` `prefs` paths (any subdirectory) and per-instance config (overwrites on save).
- Widgets can now be pinned out of the normal desktop widget container into floating widget windows and returned back again. Pinned widgets keep their monitor-relative placement when moved into the floating layer.
- Added an option in Settings/Tweaks to keep pinned widgets in windows below all applications, directly over the icon layer, instead of floating dock-like windows. A configurable shortcut moves pinned windows between the two layers.
- HTML widget hosts detect parent changes between the desktop container and floating windows and recover WebKit rendering by reloading the WebView when needed. Widget authors should therefore persist meaningful state outside transient page memory.
- The media widgets include on-widget MPRIS transport and volume controls, track multiple players, and display the last interacted player automatically.
- The Sticky Note widget has local config-backed note storage, rich-text editing, checklist support, links, color themes, and explicit pin/move controls for floating mode.
- The heavier widgets were tuned to reduce idle CPU use: weather animations are off by default, the Today calendar backend preserves event timezone semantics correctly for local display, and media widgets use a lighter DOM with signal-driven refreshes.
- The widget runtime is initialized lazily: if no widgets are enabled or instantiated, no WebKit processes are started, no additional resources are used, and there is no added widget attack surface beyond normal DING operation.

The new web-widget layer can optionally launch helper backends defined per widget via `widget.json`. `HtmlWidgetHostWithBackend` spawns those commands directly from the widget bundle and exchanges newline-delimited JSON so widgets can render data produced by applications written in any language. This gives widget authors the power to integrate local system information or custom services well beyond what WebKit alone can access, so treat backend-enabled widgets like local applications and install only from trusted sources.

Widgets can still be installed manually by copying folders into the widget directories described in the widget guide, or automatically by using the Add Widget dialog's `Download Latest` button.

Documentation: [Desktop_Widgets.md](Desktop_Widgets.md), [Widget_API.md](Widget_API.md), [Widget_CSP_Profiles.md](Widget_CSP_Profiles.md). An optional shared stylesheet is available in [Widget Helpers/ding-widget.css](Widget%20Helpers/ding-widget.css) and covered in [Widget_API.md](Widget_API.md#optional-helper-stylesheet-ding-widgetcss).

Have an idea for a widget? Use the [AI-assisted widget creation guide](Desktop_Widgets.md#ai-assisted-widget-creation) to turn it into a working HTML/CSS/JavaScript widget with the bundled development skill, helpers and examples. For application internals and diagnostic procedures, see [DEBUGGING.md](DEBUGGING.md).

## Architecture and GNOME integration

adw-ding is a Gtk4/libadwaita application with separate backends for standalone Wayland operation and GNOME Shell integration. Both use the same desktop icons, widgets, preferences and Layout Manager.

On Wayland compositors supporting the layer-shell protocol (`zwp_linux_layer_shell_v1`), adw-ding runs independently without an extension. It automatically selects the layer-shell backend, creates a desktop surface for each monitor, and tracks monitor connections and geometry changes through GDK. Pinned widgets use separate layer-shell windows above applications, with on-demand keyboard interaction and draggable placement.

Start standalone desktop mode with the installed `adw-ding` launcher, which preloads gtk4-layer-shell before GTK starts. This mode requires gtk4-layer-shell and its introspection data. Add the launcher to your compositor's startup configuration to run it at login. If layer-shell support is unavailable, desktop startup fails; `adw-ding --windowed` provides an explicit windowed mode for testing.

On Hyprland, Adw-DING places the desktop above background wallpapers and accounts for panels when you drag or select icons across monitors. Preferences and shortcuts open as floating windows with their own title bars. Adw-DING applies these rules at runtime and leaves your Hyprland configuration files unchanged. See [Hyprland setup](Install.md#hyprland).

On Omarchy hyprland, Adw-DING forwards left and right double-clicks on empty desktop space to the actions assigned to those gestures in the current Omarchy release.

On GNOME Shell, which lacks layer-shell support, a small companion extension launches adw-ding, integrates its desktop windows with the shell, and passes monitor geometry and usable-area margins to the application. This extension is used both when the application is bundled with the extension and when it is installed separately.

Desktop-state mutations now run through a single FIFO async queue, covering file updates, geometry changes, preferences, drag and drop, sorting, and other user-driven actions. File and geometry updates remain independently coalesced before entering the queue, preventing concurrent state races and stale icon positions while keeping the queue alive when a mutation fails.

Desktop icon GTK initialization is now lazy: the icon widget tree is only created once placement geometry exists. This reduces teardown churn and avoids building actors before they can be shown.

On systems with a systemd user manager, DING groups the desktop and native widget backends in a dedicated slice for CPU, memory and task accounting. DING selects `app-graphical-com.desktop.ding.slice` when `app-graphical.slice` is active. Otherwise it uses `app-com.desktop.ding.slice` under `app.slice`. See [how to inspect the running scopes](DEBUGGING.md#desktop-widgets-and-processes).

Desktop integration requires a Wayland session. The current checkout lists GNOME Shell 50 and 51; use a release compatible with your Shell version. See [Install.md](Install.md) for extension and standalone application installation instructions.

The internal architecture, integration with other extensions, and debugging are discussed in [DEBUGGING.md](DEBUGGING.md).

## Project history and independence

Desktop Icons NG (DING) by Sergio Costas itself is a fork/rewrite of the official 'Desktop Icons' extension, originally by Carlos Soriano.

This new Gtk4 extension was originally submitted upstream to the DING project as a merge request. It was not merged for quite some time with development continuing on both branches simultaneously. The branches started diverging significantly, and further, the new commits in the original DING branch were not easily adaptable to changes already made in this Gtk4 branch. That made it very difficult to rebase and merge all the new changes to the original branch. A mutual decision was therefore made to continue independent development of both branches.

Since then, adw-ding has been substantially rewritten and restructured, with its own Layout Manager, desktop widgets and other features that go well beyond the original Gtk4 port. The two applications have now diverged to the point that integrating adw-ding back into the original DING project is no longer practical. **adw-ding is an independent project and is no longer developed as a fork intended for eventual upstream reintegration.**

I recently started using Omarchy and have been very impressed by the Hyprland desktop and integrated AI to edit its configuration files. I however missed my desktop icons on the desktop. That inspired me to adapt adw-ding to run independently of GNOME, bringing its desktop icons, widgets and Layout Manager to other Wayland environments. Adding a layer-shell backend made this possible while retaining the companion extension for GNOME Shell integration. The app retains its hyperland clean desktop appearence and can be easily hidden or shown with hotkeys, the widgets can be lowered or raise above apps with bindable hotkeys as well. It can off course also be launched on demand and can be quit any time. Full webwidgets are supported. For hyprland users wanting to scratch the missing icons itch, here you go!

For GNOME users, two independently developed extensions remain available: the original DING and adw-ding, both now using Gtk4 (with adw-ding also using libadwaita). Both can be installed together, but only one can be activated at a time in Extension Manager. They use different install directories and GSettings schemas, so preferences set in one will not carry through to the other. This is to avoid trampling on the other installation and to isolate errors between them.

The original authors and contributors remain acknowledged, and problems with adw-ding should be reported to this project, not to the original DING project.

## Security

- **Backend-enabled widgets run native code.** If a widget declares a `backend` in `widget.json`, the host will spawn that command with the user’s privileges and pipe JSON over stdin/stdout. That process can read local files, access hardware, and reach the network outside the WebKit sandbox or CSP rules. Review widget bundles before installation and only deploy ones you trust as much as other desktop applications.
- **Per-widget isolation is at the UI layer, not the OS layer.** Widgets share the same user account and session; a malicious widget (or backend) can interfere with others.
- **Prefer least privilege.** Keep backend binaries small, audited, and limited to the capabilities they truly need. Forward only sanitized data between WebView and backend.
- **See** [Widget_API.md](Widget_API.md#htmlwidgethostwithbackend-json-protocol) **for protocol details and additional guidance.**

## Features, issues, and documentation

New features and fixes are listed in [FEATURES.md](FEATURES.md) in this folder. The version-by-version development history is in [HISTORY.md](HISTORY.md).

All issues are tracked on the GitLab web site. Please do a search through closed issues as well. All known important issues are listed in [ISSUES.md](ISSUES.md) in this folder.

For more information, see [DEBUGGING.md](DEBUGGING.md), [Desktop_Widgets.md](Desktop_Widgets.md), [Widget_API.md](Widget_API.md), [Widget_CSP_Profiles.md](Widget_CSP_Profiles.md), and [Layout_Manager_Design.md](Layout_Manager_Design.md).

## Installation

See [Install.md](Install.md) for requirements, separate extension and standalone app installation instructions, distribution packages, source builds, and widget setup. It also covers Ubuntu/AppArmor and the community-contributed NixOS notes.

Downloads are available on the [Releases page](https://gitlab.com/smedius/desktop-icons-ng/-/releases), and the GNOME extension is available through [GNOME Extensions](https://extensions.gnome.org/extension/5263/gtk4-desktop-icons-ng-ding/).

## Contributing

Fixes are welcome. Please post fixes and new ideas with an MR at GitLab. Post all issues there as well. Posting issues at org.gnome.extensions, in the reviews of the extension helps no one, those issues are not tracked, and unlikely fixed.

For architecture and debugging guidance, see [DEBUGGING.md](DEBUGGING.md). Contributors using AI agents can optionally use the [development skills](DEBUGGING.md#ai-agent-development-skills) to understand the codebase, plan changes and find relevant tests. These resources supplement the source and documentation.

Adw-DING provides structured skills and technical references for both human developers and AI coding agents. Contributors remain responsible for the correctness, quality, licensing and testing of their submissions, regardless of the tools used to produce them.

There are ESLint rules in the repository, if able, please run ESLint on all contributions so that they follow GJS/Gnome guidelines. The ESLint.json is in the repository. The eslint-gjs.yml and eslint-shell.yml files are in the lint folder of the repository.

**Translations**

It is 2025, Machine Translation(MT) and LLM's are pretty good at translating. I have decided to leverage MT to translate all strings in the program into as many languages as supported by free tools to make the app useful to users in multiple languages.  The project uses gettext/ngetext, there are PO/POT files in the repository.

The project uses [LibreTranslate](https://libretranslate.org) to translate into all supported languages. Libretranslate is installed as a git sub-repository. The script po-autofill.js does the main job. The script generate-po.sh starts a docker container running libretranslate and then calls po-autofill.js, the docker container is killed at the end of the run. The script will not touch manually translated, confirmed strings, it only operates on fuzzy or manual-translation flagged strings.

The upside is most strings should be translated, needing less time and effort from users to complete than manual translation process. Most translation strings should appear, there should be a very few marked fuzzy.

The downside is that a lot of strings may have machine translation errors...

Corrections and new translations are welcome,you can help translate Gtk4 Desktop Icons NG on [Hosted Weblate](https://hosted.weblate.org/projects/gtk4-desktop-icons-ng/gtk4-ding-pot/). Translations are only accepted from that web site, it is crowd sourced. Also direct translations accepted to PO/POT files have broken the app and extension in the past and sometimes do not merge cleanly, the Weblate web sites creates clean PO/POT files that don't break gtk4-ding and merge without problems. If manually translating, remove both the manual translation "MT: Libretranslate" comment, as well as the machine-translated flag, otherwise the script will autogenerate the flag if the comment is present. This is because msmerge removes the manual-translation flag and marks strings fuzzy as it does not recognize the flag, in which case translations may not show up.
<p style="text-align: center;">
<a href="https://hosted.weblate.org/engage/gtk4-desktop-icons-ng/">
<img src="https://hosted.weblate.org/widgets/gtk4-desktop-icons-ng/-/gtk4-ding-pot/horizontal-auto.svg" alt="Translation status" />
</a></p>
<p style="text-align: center;">
<a href="https://hosted.weblate.org/engage/gtk4-desktop-icons-ng/">
<img src="https://hosted.weblate.org/widgets/gtk4-desktop-icons-ng/-/gtk4-ding-pot/287x66-white.png" alt="Translation status" />
</a>
</p>

## Source code and contacting the author

For the Gtk4 Desktop Icons NG (This repository)-

Sundeep Mediratta  
<https://gitlab.com/smedius/desktop-icons-ng>  
smedius@gmail.com

Sergio Costas is the author for the Original Desktop Icons NG. His project and contact information is here, however any errors in Adw-DING are all mine; please do not report problems with this project to him.

Sergio Costas  
<https://gitlab.com/rastersoft/desktop-icons-ng>  
rastersoft@gmail.com

The original GNOME Desktop Icons extension was developed by Carlos Soriano, whose work also forms part of the history of this project.

**WebCoLa** — The Layout Manager uses [WebCoLa](https://github.com/tgdwyer/WebCola) 3.4.0, a JavaScript constraint-based graph layout library by Tim Dwyer and contributors. The upstream unminified bundle is included with its embedded source map removed and formatting for readability, wrapped for GJS ESM, and used through its published API. The library logic is unchanged.

WebCoLa is licensed under the MIT License (Copyright © 2013 Tim Dwyer), which is compatible with Adw-DING's GPL license. The bundled file includes the original copyright and MIT license notice. The upstream package is available at [npm](https://registry.npmjs.org/webcola/-/webcola-3.4.0.tgz).
