# Adw-DING — A programmable desktop for Wayland

**A clean workspace, with a traditional desktop one shortcut away.**

Arrange files across monitors, pin interactive widgets above your apps, and add your own actions to the desktop’s right-click menu.

Prefer a clean workspace? Use a global shortcut through the GlobalShortcuts portal or a compositor keybinding to bring back your desktop icons and widgets exactly where you left them. Press it again to hide them. Your application windows stay where they are, and you can keep your favorite floating widgets in sight either way.

Works with tiling, floating, scrolling window managers.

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
      <a href="media/cosmic-desktop.png">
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
| **Show or hide desktop icons on demand** | Switch between a clean workspace and a desktop full of files with one hotkey. Adw-DING requests **Super+Shift+D** for this [global shortcut](skills/adw-ding/SKILL.md#global-shortcuts-and-desktop-visibility). Use the GlobalShortcuts portal or bind the application action in your compositor. Check **Show Shortcuts** for portal-assigned keys. |
| **Keep your layout when you undock** | Place icons freely or snap them to a grid. The [Layout Manager](#layout-manager) remembers where your icons and widgets belong when you reconnect a monitor. |
| **Keep a sticky note handy** | Pin a **Sticky Note** checklist above your apps. With the desktop hidden, use a second shortcut to hide all floating widgets and bring them back when you need them. |
| **See what’s happening at a glance** | Check today’s events in **Calendar**, local conditions in **Weather**, and the current track in **Media Player**. |
| **Collect files and ideas** | Drag files between windows and the desktop. Drop browser links, text or images, paste symbolic links, and organize files into stacks. |
| **Make the right-click menu your own** | Right-click empty space to create meeting notes from a [template](skills/adw-ding/templates.md). Right-click selected files to run a [script](skills/adw-ding/scripts.md) on them together. |
| **Send files to your phone** | Choose a paired GSConnect device on GNOME, or add a [LocalSend script](skills/adw-ding/sharing.md) to the menu. |
| **Change the look** | [Style labels, highlights and menus](skills/adw-ding/customization.md) with live GTK CSS overrides. The standalone package includes an optional [Omarchy theme helper](skills/adw-ding/omarchy-theming.md). |
| **Build your own widgets** | Use [HTML, CSS and JavaScript](Desktop_Widgets.md) to create a widget with its own preferences and an optional native backend. |
| **Control your desktop in plain language** | The standalone package includes [optional agent skills](#ai-agent-integration) for desktop controls, customization and widget creation. |

If the GlobalShortcuts portal is unavailable, configure keyboard shortcuts in your compositor to invoke these gapplications actions directly on the running Adw-DING application. These commands use the session bus directly and do not require the portal.

## Live Appearance Changes, Theming and Customization

- Live theme updates without restarting Adw-DING.
- Automatic integration with supported desktop themes, including Omarchy.
- Custom CSS overrides for personalizing desktop icons, widgets and application appearance.
- Desktop-specific styling while preserving user customizations.

Change label, highlight and menu styling live with [GTK CSS overrides](skills/adw-ding/customization.md). Keep the stock GNOME appearance or use the optional [Omarchy theme helper](skills/adw-ding/omarchy-theming.md) to follow your current theme automatically.

<div align="center">

<table>
  <tr>
    <th align="center">Stock GNOME</th>
    <th align="center">Omarchy</th>
  </tr>
  <tr>
    <td align="center">
      <strong>Settings</strong><br>
      <a href="media/appearance-gnome-settings.png">
        <img src="media/appearance-gnome-settings.png" alt="Settings — stock GNOME appearance" height="220">
      </a>
    </td>
    <td align="center">
      <strong>Settings</strong><br>
      <a href="media/appearance-omarchy-settings.png">
        <img src="media/appearance-omarchy-settings.png" alt="Settings — Omarchy appearance" height="220">
      </a>
    </td>
  </tr>
  <tr>
    <td align="center">
      <strong>Menus</strong><br>
      <a href="media/appearance-gnome-menus.png">
        <img src="media/appearance-gnome-menus.png" alt="Menus — stock GNOME appearance" height="220">
      </a>
    </td>
    <td align="center">
      <strong>Menus</strong><br>
      <a href="media/appearance-omarchy-menus.png">
        <img src="media/appearance-omarchy-menus.png" alt="Menus — Omarchy appearance" height="220">
      </a>
    </td>
  </tr>
</table>

</div>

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
- "On omarchy, for example, say- 'Match my current theme and apply it', or 'Automatically update adw-ding to match theme when I change themes'"
- "Revert to stock Adwaita theme"

The [desktop control guide](skills/adw-ding/SKILL.md) covers shortcuts, file operations and preferences. The [appearance guide](skills/adw-ding/appearance.md) explains live GTK styling and [how to undo changes](skills/adw-ding/recovery.md). For custom widgets, start with the [WebWidget development skill](skills/adw-ding-developer/adw-ding-webwidgets/SKILL.md) and [example workflow](Desktop_Widgets.md#ai-assisted-widget-creation).

## Layout Manager

I've been thinking about what happens to desktop icons when monitors are disconnected, resolutions change, or the usable area changes. A desktop is more than a collection of coordinates: I remember where groups of files are, which icons sit near an edge, and the space I've left between them. I want Adw-DING to preserve that familiar arrangement rather than make me reorganize it every time my desktop changes.

My starting principle is simple: **the positions the user chose matter more than positions calculated to accommodate a temporary change**. When a familiar monitor configuration returns, the Layout Manager can restore its remembered arrangement. When the configuration is new, it tries to adapt the positions without losing the recognizable layout or unnecessarily moving icons that are already in the right place. I don't want a separate interface for defining groups and anchors; the positions themselves should provide that information.

The Layout Manager remembers icon and widget positions for each monitor configuration. Not every arrangement can fit unchanged when the available space shrinks, but the aim is to disturb the familiar desktop as little as possible.

See [Layout_Manager_Design.md](Layout_Manager_Design.md) for profile storage, layout algorithms and implementation details.

## Desktop Widgets

Widgets are built entirely with HTML, CSS and JavaScript. Their interface is pure web, independent of a particular desktop implementation: the same widget frontend runs across Adw-DING’s supported desktops without GNOME-, Hyprland- or other desktop-specific UI code. Adw-DING supplies the WebKit renderer and handles desktop integration, placement and window behavior. Widgets can also use optional native helpers for local data and services.

- Available widgets include Sticky Note, Media Player, Calendar (Today), Weather, World Clock and Metrics.
- Each widget instance has its own preferences and saved configuration.
- Pin widgets in floating windows above your apps, or keep them below applications directly over the desktop icons. A configurable shortcut switches pinned widgets between these layers, and their monitor-relative placement is preserved.
- Media widgets provide playback and volume controls, track multiple players, and automatically display the last player you interacted with.
- Sticky Note supports saved notes, rich-text editing, checklists, links and color themes.
- Weather animations are off by default, and the widget runtime starts only when widgets are used.

Optional helper backends let widgets display local system information or data from custom services. These helpers run as local applications, so install backend-enabled widgets only from sources you trust.

Install widgets by copying folders into the directories described in the [widget guide](Desktop_Widgets.md), or use **Download Latest** in the Add Widget dialog.

Documentation: [Desktop_Widgets.md](Desktop_Widgets.md), [Widget_API.md](Widget_API.md), [Widget_CSP_Profiles.md](Widget_CSP_Profiles.md). An optional shared stylesheet is available in [Widget Helpers/ding-widget.css](Widget%20Helpers/ding-widget.css) and covered in [Widget_API.md](Widget_API.md#optional-helper-stylesheet-ding-widgetcss).

Have an idea for a widget? Use the [AI-assisted widget creation guide](Desktop_Widgets.md#ai-assisted-widget-creation) to turn it into a working HTML/CSS/JavaScript widget with the bundled development skill, helpers and examples. For application internals and diagnostic procedures, see [DEBUGGING.md](DEBUGGING.md).

## Architecture and GNOME integration

adw-ding is a Gtk4/libadwaita application with separate backends for standalone Wayland operation and GNOME Shell integration. Both use the same desktop icons, widgets, preferences and Layout Manager.

On Wayland compositors supporting the layer-shell protocol (`zwlr_layer_shell_v1`), adw-ding runs independently without an extension. It automatically selects the layer-shell backend, creates a desktop surface for each monitor, and tracks monitor connections and geometry changes through GDK. Pinned widgets use separate layer-shell windows above applications, with on-demand keyboard interaction and draggable placement.

Start standalone desktop mode with the installed `adw-ding` launcher, which preloads gtk4-layer-shell before GTK starts. This mode requires gtk4-layer-shell and its introspection data. Add the launcher to your compositor's startup configuration to run it at login. If layer-shell support is unavailable, desktop startup fails; `adw-ding --windowed` provides an explicit windowed mode for testing.

On Hyprland, Adw-DING places the desktop above background wallpapers and accounts for panels when you drag or select icons across monitors. Preferences and shortcuts open as floating windows with their own title bars. Adw-DING applies these rules at runtime and leaves your Hyprland configuration files unchanged. See [Hyprland setup](Install.md#hyprland).

On Omarchy hyprland, Adw-DING forwards left and right double-clicks on empty desktop space to the actions assigned to those gestures in the current Omarchy release.

On GNOME Shell, which lacks layer-shell support, a small companion extension launches adw-ding, integrates its desktop windows with the shell, and passes monitor geometry and usable-area margins to the application. This extension is used both when the application is bundled with the extension and when it is installed separately. The current checkout lists GNOME Shell 50 and 51; use a release compatible with your Shell version. 

See [Internal architecture](DEBUGGING.md#internal-architecture) for update sequencing, GTK initialization and process accounting.

Desktop integration requires a Wayland session. See [Install.md](Install.md) for extension and standalone application installation instructions.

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

Adw-DING uses gettext for translations, with [LibreTranslate](https://libretranslate.org) providing machine-translated starting points. These translations can contain mistakes; human review and corrections help make the app clearer in every language.

Contribute corrections and new translations through [Hosted Weblate](https://hosted.weblate.org/projects/gtk4-desktop-icons-ng/gtk4-ding-pot/). Please submit translations there rather than editing PO/POT files directly, so they stay consistent and merge cleanly.

When reviewing a machine translation, remove both the `MT: Libretranslate` comment and the `machine-translated` flag so the automation preserves your correction.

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
