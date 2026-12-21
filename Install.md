# Installing Adw-DING

**Adw-DING is primarily a standalone desktop application for Wayland, with optional GNOME Shell integration.** It runs independently on compositors supporting the layer-shell protocol. On GNOME, a small companion extension is required for desktop integration because GNOME Shell does not support layer shell.

You can install the application separately or bundled with its GNOME Shell extension. Both packages use the same desktop application, preferences, Layout Manager and widgets; the difference is where the application is installed and who starts it.

For GNOME, installing the extension is still the simplest starting point. App mode is useful if you want an `adw-ding` command or run a Wayland compositor with layer-shell support. On GNOME, app mode still uses a small companion extension to integrate the desktop windows with the shell.

- [Requirements](#requirements)
- [Extension installation](#extension-installation)
- [App installation](#app-installation)
- [Installing distribution packages](#installing-distribution-packages)
- [Building packages and extension ZIPs](#building-packages-and-extension-zips)
- [Staged installs and Puppet](#staged-installs-and-puppet)
- [Distribution notes](#distribution-notes)
- [Widgets and personal data](#widgets-and-personal-data)
- [Installed AI agent skills](#installed-ai-agent-skills)

**AI is entirely optional. No AI service, account or model is required to install or use Adw-DING.** Optional agent skills are included as documentation.

If your distribution needs extra steps, please submit an MR to this file or the install scripts. NixOS users were very helpful in documenting their setup, and I will be happy to include changes that help other users on your distribution.

## Requirements

Desktop integration requires a **Wayland session**. Outside GNOME, the compositor must support `zwp_linux_layer_shell_v1`. Use the installed `adw-ding` launcher, which preloads GTK4 Layer Shell before GTK starts. If layer shell is unavailable, desktop startup fails; `adw-ding --windowed` explicitly selects a test window.

### Application package dependencies

The following are the default required dependencies for `PACKAGE_MODE=app` in the current [Arch/AUR template](scripts/PKGBUILD.archlinux.template), [RPM/Fedora script](scripts/make-rpm.sh), and [Debian script](scripts/make-deb.sh). The app packages include GTK4 Layer Shell as a dependency even when installed on GNOME; GNOME Shell itself is not an app package dependency.

| Component | Arch/AUR | RPM/Fedora | Debian/Ubuntu |
| --- | --- | --- | --- |
| GJS | `gjs` | `gjs` | `gjs` |
| GTK4 | `gtk4` | `gtk4` | `gir1.2-gtk-4.0` |
| libadwaita | `libadwaita` | `libadwaita` | `gir1.2-adw-1` |
| GNOME Desktop library | `gnome-desktop-4` | `gnome-desktop4` | `gir1.2-gnomedesktop-4.0` |
| GTK4 Layer Shell | `gtk4-layer-shell` | `gtk4-layer-shell` | `gir1.2-gtk4layershell-1.0`, `libgtk4-layer-shell0` |
| GNOME Autoar | `gnome-autoar` | `gnome-autoar` | `gir1.2-gnomeautoar-0.1` |
| Desktop settings schemas | `gsettings-desktop-schemas` | `gsettings-desktop-schemas` | `gsettings-desktop-schemas` |
| File-manager integration | `nautilus` | `nautilus` | `nautilus` |
| Desktop directory configuration | `xdg-user-dirs` | `xdg-user-dirs` | `xdg-user-dirs` |

GJS needs the corresponding GObject introspection data. Debian lists these packages explicitly; use the names above as declared by the current packaging scripts. GNOME libraries and Nautilus provide application services and do not require running GNOME Shell.

An existing Desktop directory must be configured through `xdg-user-dirs`. If it is missing, use `xdg-user-dirs-update` or your distribution's `xdg-user-dirs-gtk` setup, and check `xdg-user-dir DESKTOP` before starting.

### Optional application dependencies

These are `optdepends` in the Arch app package and `Suggests` in the RPM and Debian app packages:

| Feature | Arch/AUR | RPM/Fedora | Debian/Ubuntu |
| --- | --- | --- | --- |
| Archive manager | `file-roller` | `file-roller` | `file-roller` |
| File previews | `sushi` | `sushi` | `gnome-sushi` |
| HTML desktop widgets | `webkitgtk-6.0` | `webkitgtk6.0` | `gir1.2-webkit-6.0` |
| Widget networking | `libsoup3` | `libsoup3` | `gir1.2-soup-3.0` |
| Fallback PDF thumbnails | `poppler-glib` | `poppler-glib` | `gir1.2-poppler-0.18` |
| ZIP attachments | `zip` | `zip` | `zip` |
| Email integration | `xdg-utils` | `xdg-utils` | `xdg-utils` |
| Terminal integration | `xdg-terminal-exec` | `xdg-terminal-exec` | `xdg-terminal-exec` |

WebKit 6.0 and Soup 3.0 enable HTML widgets; desktop icons work without them. With no active widgets, no WebKit processes are started. File Roller is optional for the app package; GNOME Autoar is required.

### GNOME Shell integration

On GNOME, desktop mode additionally requires the companion extension. The current `metadata.json` supports **GNOME Shell 50 and 51**; choose a release matching your Shell version. This compatibility requirement applies to GNOME integration, not to other Wayland desktops.

The extension-bundled packages have separate dependency declarations:

- **Arch/AUR:** `gnome-shell>=1:50`, `gnome-shell<1:52`, `file-roller` and `nautilus`. The template lists `nodejs` for build-time tooling and `webkit` for widget support as optional dependencies.
- **RPM/Fedora:** `gnome-shell >= 50`, `gnome-shell < 52`, `gjs`, `nautilus >= 3.38` and `gsettings-desktop-schemas`.
- **Debian/Ubuntu:** `gir1.2-gnomeautoar-0.1`, `gir1.2-gnomedesktop-4.0`, `gnome-shell (>= 50~)`, `gnome-shell (<< 52~)`, `gjs` and `nautilus (>= 3.38)`.

These lists describe the current script defaults; the extension packages do not all enumerate the application libraries and optional features in the same way. For manual installations, ensure the application libraries and introspection data needed for your selected features are available.

### Source-build tools

To build from source, install Meson, Ninja, gettext tools (including `xgettext` and `msgfmt`), and GLib build tools (`glib-compile-resources` and `glib-compile-schemas`). App mode also needs Python 3 to build its companion extension ZIP. ZIP export needs `zip`; manual ZIP installation needs `unzip`. Node.js is optional tooling for automatic LibreTranslate translations, not a runtime dependency.

Run the source-build commands below from the repository root. Use separate build directories for the two modes.

## Extension installation

This mode installs the application inside the extension directory. GNOME Shell starts and stops it when you enable or disable the extension. It does not install an `adw-ding` command into your PATH.

### From GNOME Extensions

Install [Gtk4 Desktop Icons NG (DING)](https://extensions.gnome.org/extension/5263/gtk4-desktop-icons-ng-ding/) through GNOME Extensions or Extension Manager, choosing a release compatible with your Shell. Disable any other desktop-icons extension, then enable Adw-DING.

This is a per-user installation. For a system installation, use a distribution package or the source instructions below.

### From a release ZIP

Download the full extension ZIP from the [Releases page](https://gitlab.com/smedius/desktop-icons-ng/-/releases). Its contents belong **inside the UUID directory**, not directly in the `extensions` directory:

```bash
extension_dir="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/gtk4-ding@smedius.gitlab.com"
mkdir -p "$extension_dir"
unzip /path/to/gtk4-ding@smedius.gitlab.com.zip -d "$extension_dir"
glib-compile-schemas "$extension_dir/schemas"
```

Replace the ZIP path with your download. The full ZIP follows extensions.gnome.org publishing rules and omits `schemas/gschemas.compiled`, so the compile step is needed when extracting manually. For an upgrade, disable the extension and move the old UUID directory out of the extensions directory before extracting the new copy, so obsolete program files are not left behind.

Log out and back in so GNOME Shell discovers the installation, then enable it in Extensions or Extension Manager, or run:

```bash
gnome-extensions enable gtk4-ding@smedius.gitlab.com
```

### From source, for your user

```bash
meson setup .build-extension --prefix="$HOME/.local" -Dinstall_mode=extension
meson compile -C .build-extension
meson install -C .build-extension
```

Meson installs and compiles the shared GSettings schema. Log out and back in, then enable the extension as above.

The existing `./scripts/local_install.sh` is also an extension-mode shortcut. Run it from the repository root. It clears the old local extension files and its `.build` directory, builds, installs, and removes `.build` again. It also contains a legacy Ubuntu-specific UUID rename; see the distribution notes below. The explicit Meson commands make the mode and paths easier to control.

### From source, for all users

```bash
meson setup .build-extension-system --prefix=/usr/local -Dinstall_mode=extension
meson compile -C .build-extension-system
sudo meson install -C .build-extension-system
```

Use `--prefix=/usr` instead if that is the intended system location. The extension is installed under `<prefix>/share/gnome-shell/extensions/gtk4-ding@smedius.gitlab.com`. Each user still enables it in their own GNOME session.

The helper is named `./scripts/system_install.sh` (with an underscore). It uses Meson's default prefix, normally `/usr/local`, and the default extension mode. For an explicit prefix and separate build directory, use the commands above.

Both `/usr` and `/usr/local` installs with the standard `share` data directory install `/etc/apparmor.d/adw-desktop-icons` and run the AppArmor reload helper. Local installs do not install that profile.

## App installation

This mode installs `adw-ding` into `<prefix>/bin` and the application into `<prefix>/share/com.desktop.ding`. It also builds `extension.zip`, a small GNOME companion extension linked to that installed application. This ZIP is different from the full extension ZIP published for extensions.gnome.org and depends on the app remaining at its configured install path.

From the repository root, choose one shortcut. Both scripts build in a temporary directory and remove it on exit. They leave existing GNOME extensions in place. For GNOME desktop integration, follow [Starting on GNOME](#starting-on-gnome) after installation.

| Run as your regular user | Launcher | Application directory | AppArmor |
| --- | --- | --- | --- |
| `./scripts/local_app_install.sh` | `~/.local/bin/adw-ding` | `~/.local/share/com.desktop.ding/` | No profile installed |
| `./scripts/system_app_install.sh` | `/usr/local/bin/adw-ding` | `/usr/local/share/com.desktop.ding/` | Installs `/etc/apparmor.d/adw-desktop-icons` and restarts AppArmor if active |

The system shortcut uses `sudo` only for installation. Neither script installs dependencies. To keep the build directory or customize the prefix, use the manual commands below instead.

### From source, for your user

```bash
meson setup .build-app --prefix="$HOME/.local" -Dinstall_mode=app
meson compile -C .build-app
meson install -C .build-app
```

Make sure `~/.local/bin` is in your PATH, or invoke `~/.local/bin/adw-ding` directly.

### From source, for all users

```bash
meson setup .build-app-system --prefix=/usr/local -Dinstall_mode=app
meson compile -C .build-app-system
sudo meson install -C .build-app-system
```

Use `--prefix=/usr` for a `/usr` installation. The same system AppArmor profile rules described for extension mode apply.

### Starting on GNOME

**Distribution app packages already install the companion extension system-wide.** After package installation, log out and back in, disable other desktop-icons extensions, and enable Adw-DING.

A plain Meson app install creates the companion ZIP but does not extract it into GNOME's extensions directory. For a local source install, install it for your user with:

```bash
extension_dir="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/gtk4-ding@smedius.gitlab.com"
mkdir -p "$extension_dir"
unzip "$HOME/.local/share/com.desktop.ding/extension.zip" -d "$extension_dir"
```

For a system source install, use `/usr/local/share/com.desktop.ding/extension.zip` (or `/usr/share/com.desktop.ding/extension.zip`) as the source instead. The companion ZIP includes its compiled schema and an `app` symlink; use an extractor that preserves that symlink, such as `unzip`. Move an existing full extension install out of the way first rather than extracting over it.

Log out and back in, then enable `gtk4-ding@smedius.gitlab.com`. The extension owns application startup on GNOME. Running `adw-ding` will try to enable an installed, disabled companion; if it is already enabled, the command exits and leaves startup to the extension. If GNOME cannot find the companion, the app prints installation guidance and opens a test window. Globally disabled GNOME extensions also cause a windowed fallback.

### Starting on another Wayland compositor

With layer-shell support and its library installed, run:

```bash
adw-ding
```

The application selects the layer-shell desktop backend automatically. No GNOME extension is needed there. Once you have checked that it works, add the installed launcher to your compositor's startup configuration if you want it to run at login; the Meson app install does not configure autostart for you.

For a resizable test window or command-line help:

```bash
adw-ding --windowed
adw-ding --help
```

### Hyprland

Launch `adw-ding` inside your Hyprland session so it inherits `HYPRLAND_INSTANCE_SIGNATURE`. The app uses Hyprland’s sockets directly. Runtime rules require Hyprland Lua support. Omarchy and Hyprbars are optional.

No manual window or layer rules are needed. Adw-DING reapplies its rules after a configuration reload and disables them on normal shutdown. If you previously added a global title-bar rule, review its effect on other apps before removing it.

#### Omarchy desktop gestures

Adw-DING detects Omarchy when the desktop is Hyprland and `OMARCHY_PATH` is set. Launch in desktop mode with `omarchy-shell` on the application’s `PATH`. Adw-DING looks up the executable at startup. No extra keybindings or shell plugins are required. The pickers are optional and unavailable in `--windowed` mode.

## Installing distribution packages

Look on the [Releases page](https://gitlab.com/smedius/desktop-icons-ng/-/releases) for packages matching your distribution and GNOME version. The current packaging scripts produce these alternatives:

| Format | Bundled extension | Standalone app with GNOME companion |
| --- | --- | --- |
| DEB / RPM | `gnome-shell-extension-adw-desktop-icons` | `app-adw-ding` |
| Arch | `gnome-shell-extension-gtk4-desktop-icons-ng` | `app-adw-ding` |

Choose one mode. The packages conflict with each other because they install shared files and the same GNOME extension UUID. A manually installed user extension can also shadow a system extension: when switching modes, disable it and move its UUID directory out of `~/.local/share/gnome-shell/extensions` before enabling the packaged version.

Install the downloaded file with your native package manager so dependencies are resolved. Replace these example paths with the exact file you downloaded:

```bash
# Debian / Ubuntu
sudo apt install ./package.deb

# Fedora
sudo dnf install ./package.rpm

# Arch / Manjaro
sudo pacman -U ./package.pkg.tar.zst
```

Packages install system-wide under `/usr`. App packages include both the launcher and the companion extension linked to the shared application. On GNOME, log out and back in and enable the extension; on a layer-shell compositor, start `adw-ding`.

## Building packages and extension ZIPs

Run these scripts from the repository root. Set `VERSION` explicitly to the release you are building; the scripts' fallback version can lag behind `metadata.json`.

To build one package format and mode, for example:

```bash
VERSION=100.33 PACKAGE_MODE=extension ./scripts/make-deb.sh
VERSION=100.33 PACKAGE_MODE=app ./scripts/make-rpm.sh
VERSION=100.33 PACKAGE_MODE=app ./scripts/make-arch.sh
```

Each script supports both `extension` and `app` through `PACKAGE_MODE`; the default is `extension`. In addition to the source-build dependencies, use the native packaging tools: `dpkg-deb` for DEB, `rpmbuild`/`rpmdb` for RPM, or `makepkg` and the Arch build toolchain for Arch. The Arch script also uses Git and Perl; run `makepkg` as a normal user with build dependencies installed.

To build both modes in all three formats and the full extension ZIP:

```bash
VERSION=100.33 ./scripts/package.sh
```

This needs all three packaging toolchains. It clears files in `dist/` before building; set `DIST_DIR` to a dedicated output directory if necessary. The individual scripts also place their outputs in `dist/` by default.

RPM builds use `meson dist`, and Arch builds use a Git commit (`COMMIT_SHA`, defaulting to HEAD). Commit the intended release content before those builds: uncommitted edits and untracked files are not a reliable package source. DEB builds and full ZIP exports build from the working tree.

The Arch script also generates `PKGBUILD` and `.SRCINFO` metadata. After a successful build it copies publishing files into writable sibling AUR checkouts if present. `package.sh` accepts separate `AUR_EXTENSION_REPO_DIR` and `AUR_APP_REPO_DIR` paths; committing and pushing those files remains manual.

To export only the full extension ZIP:

```bash
./scripts/export-zip.sh
```

The output is `dist/gtk4-ding@smedius.gitlab.com.zip` (or under `DIST_DIR`). The script recreates its `builddir` and UUID-named staging directory and removes them afterwards. This full ZIP contains the app and bundled skill documentation, but intentionally excludes the compiled GSettings schema. Follow the manual ZIP installation steps above. It is not the app-mode `extension.zip`.

## Staged installs and Puppet

For deployment to several machines, stage the installation with the final prefix and `DESTDIR`, rather than making the staging directory the runtime prefix. This matters especially for app mode, whose launcher and companion link contain installed paths.

```bash
meson setup .build-stage --prefix=/usr -Dinstall_mode=extension
meson compile -C .build-stage
meson install -C .build-stage --destdir "$PWD/install_folder"
```

For app mode, use a separate build directory with `-Dinstall_mode=app`, then stage the companion extension as the package scripts do:

```bash
python3 scripts/stage-app-extension.py "$PWD/install_folder" /usr
```

Deploy the contents of `install_folder/` to the target filesystem root, preserving symlinks. Do not copy a staged `gschemas.compiled` over the target's shared cache. On each target, compile the merged schemas with:

```bash
sudo glib-compile-schemas /usr/share/glib-2.0/schemas
```

Refresh icon and desktop-file caches as appropriate for your deployment, and reload AppArmor if active. Staging skips the live AppArmor reload. Users must log out and back in and enable the GNOME extension themselves.

## Distribution notes

### Debian, Fedora, SUSE, Arch, Manjaro and Slackware

The extension install is intended to work with the normal GNOME dependencies on these distributions. Native packages are useful for installing dependencies and the system AppArmor profile together. Always match the release to the GNOME version supplied by your distribution.

The original installation notes linked the [Arch AUR package](https://aur.archlinux.org/packages/gnome-shell-extension-gtk4-desktop-icons-ng), the [Manjaro package](https://software.manjaro.org/package/gnome-shell-extension-gtk4-desktop-icons-ng), and [Slackware GFS](https://reddoglinux.ddns.net/linux/gnome/). Check those maintainers' package versions and availability; a distribution package can follow a different release schedule from this repository. Manjaro has also shipped Adw-DING as its default desktop-icons extension.

### Ubuntu and AppArmor

I prefer a system install on Ubuntu when thumbnailing is affected by user-namespace restrictions. GNOME Desktop uses Bubblewrap to run external thumbnailers. If the session's AppArmor policy blocks that, some thumbnailers will fail even though desktop icons otherwise work.

The included profile allows user namespaces for the installed `app/adw-ding.js` in both extension and app layouts under `/usr/share` and `/usr/local/share`. Use a native package or a system Meson install to install it. The profile does not cover an application installed in your home directory. Cairo/Poppler fallback thumbnailing can still handle common images and PDFs, and Adw-DING can display thumbnails already generated by GNOME Files. See [ISSUES.md](ISSUES.md) for background.

Older instructions referred to a Bubblewrap profile in Ubuntu's `noble-proposed` pocket. That was release-specific advice; check the policy supplied by your Ubuntu release instead of enabling a proposed-updates repository as a general installation step.

Ubuntu may already have another Desktop Icons extension enabled. Disable that before enabling Adw-DING. The local helper script contains a historical workaround for Ubuntu releases greater than 22: it reads `/etc/lsb-release`, uses `bc` for the version check, and renames the extension UUID to `gtk4-dingubuntu@smedius.gitlab.com`. It is specific to that helper and is not part of app-mode installation. Prefer the explicit Meson or package flow above for the standard UUID used by the current app launcher.

The previous README also described using a standard GNOME session when Ubuntu session policy prevented enabling a user extension. If needed, install your distribution's `gnome-session` package and select that session at login. Dash to Dock and AppIndicator/KStatusNotifierItem Support can recreate the familiar Ubuntu desktop alongside Adw-DING. This is an alternative session setup, not a requirement for every Ubuntu installation.

### NixOS

GJS may need to be installed explicitly, and Nautilus schemas need to be visible to the application. Here are the original contributed notes, including the office-document thumbnailer examples.

The following community-contributed examples were tested with NixOS 23.05, GNOME 44.2 and extension version 38. I am keeping them here because they explain the extra schema and thumbnailer setup that helped NixOS users. They are historical examples, not a tested configuration for the current release; adapt package names and options to your NixOS version.

Install gjs-

```
environment.systemPackages = with pkgs; [
  gjs
  gdk-pixbuf
  imagemagick # For converting jpg to png
];
```
Expose schema of nautilus-


```
services.xserver.desktopManager.gnome.extraGSettingsOverridePackages = with pkgs; [
  gnome.nautilus
  #gnome.mutter # should not be needed
  #gtk4 # should not be needed
];
```

To create a thumbnailer for odt, unpack it using unzip. These files are just zip files with a special structure. The thumbnail should always be in the same directory and  have the same filename.

```
  (
  pkgs.writeTextFile {
    # For the Thumbnailer use unzip!
    # The name can be anything, it's just the name of the derivation in the nix store
      name = "odt-thumbnailer";
    # This is the important part, the path under which this will be installed
      destination = "/share/thumbnailers/odt.thumbnailer";
    # The contents of your thumbnailer, don't forget to specify the full path to executables
      text = ''
          [Thumbnailer Entry]
          Exec=sh -c "${pkgs.unzip}/bin/unzip -p %i Thumbnails/thumbnail.png > %o"
          MimeType=application/vnd.oasis.opendocument.text;
      '';
    }
  )

```
The same goes for docx files, only they only provide a jpg so you must convert to png8. In this solution, imagemagick does the trick.

```
  (
  pkgs.writeTextFile {
    # For the Thumbnailer use unzip!
    # The name can be anything, it's just the name of the derivation in the nix store
      name = "docx-thumb";
    # This is the important part, the path under which this will be installed
      destination = "/share/thumbnailers/doc.thumbnailer";
    # The contents of your thumbnailer, don't forget to specify the full path to executables
      text = ''
          [Thumbnailer Entry]
          Exec=sh -c "${pkgs.unzip}/bin/unzip -p %i word/media/image1.jpeg | magick - -thumbnail x%s png8:- > %o "
          MimeType=application/vnd.openxmlformats-officedocument.wordprocessingml.document;
      '';
    }
  )
  ```

If old failed thumbnails persist, clearing `~/.cache/thumbnails/` forces applications to regenerate them.

Log out and back in. Enable the extension manually. The original contributor could not enable the extension through Home Manager `dconf.settings`; enable it manually if you encounter the same issue.


## Widgets and personal data

Widgets are installed separately from the application. Use **Add Widget → Download Latest** to install the current widget set, or copy individual widget folders from this repository's `widgets/` directory into:

```text
$XDG_DATA_HOME/com.desktop.ding/widgets/
```

With the default XDG paths, that is `~/.local/share/com.desktop.ding/widgets/`. Each widget has its own directory containing `widget.json` and `index.html`. System widgets can live under the `com.desktop.ding/widgets/` subdirectory of an XDG data directory, such as `/usr/share/com.desktop.ding/widgets/`; user widgets override matching system widgets. Widgets are discovered at startup. See [Desktop_Widgets.md](Desktop_Widgets.md#installing-widgets) for details.

Only install backend-enabled widgets from sources you trust: their helpers run as your user, like other local applications.

When upgrading or switching install modes, keep your personal application data and GSettings preferences. Replacing an extension's program directory does not require deleting your Desktop files, widget configuration, or remembered layouts. Back up your Adw-DING data and settings before a migration; do not use a blanket removal of `com.desktop.ding` in your user data directory as an uninstall step, because it can contain your widgets and personal state as well as an app-mode installation.

Both modes use the `org.gnome.shell.extensions.gtk4-ding` settings schema. The original DING project uses its own installation and settings; its preferences do not automatically carry over to Adw-DING.

## Installed AI agent skills

The installation includes the operational, application-development and WebWidget skills with their supporting references, helpers and examples. You can point an agent directly to these files without cloning the repository. Loading or registering them with an agent is optional.

Meson installs the skill directory under `<prefix>/<datadir>/adw-ding/skills` in both app and extension modes. With the default `share` data directory, the locations are:

| Installation | Skill directory |
| --- | --- |
| Distribution package (`/usr` prefix) | `/usr/share/adw-ding/skills/` |
| System source install (`/usr/local` prefix) | `/usr/local/share/adw-ding/skills/` |
| User source install (`~/.local` prefix) | `~/.local/share/adw-ding/skills/` |
| Per-user extension bundle | `~/.local/share/gnome-shell/extensions/gtk4-ding@smedius.gitlab.com/skills/` |

Extension-mode installs also include a copy inside the extension directory. The generated app-mode companion `extension.zip` and full release extension ZIP include it too. For a custom prefix, data directory or extension installation location, use the corresponding `skills/` directory there.

Within that directory, open the skill for the task:

| Skill name | Relative file path | Purpose |
| --- | --- | --- |
| `adw-ding` | `adw-ding/SKILL.md` | Desktop control, settings and appearance |
| `adw-ding-developer` | `adw-ding-developer/SKILL.md` | Understanding and contributing to the application |
| `adw-ding-webwidgets` | `adw-ding-developer/adw-ding-webwidgets/SKILL.md` | Creating and adapting HTML/CSS/JavaScript widgets |

For example, with a distribution package, ask your agent to read `/usr/share/adw-ding/skills/adw-ding/SKILL.md` for desktop customization, or `/usr/share/adw-ding/skills/adw-ding-developer/adw-ding-webwidgets/SKILL.md` to create a widget. If your agent requires skills to be copied into its own directory, preserve each skill's supporting files and relative directory structure.

### Optional Omarchy registration

With the standalone application on Omarchy, run these commands as your regular user.
No graphical session is needed.

```sh
adw-ding skill install
adw-ding skill status
```

Installation links all three skills individually, including `adw-ding-webwidgets`, in existing
skill directories for Agents (`~/.agents/skills`), Claude, Codex, Pi, Gemini, Hermes and
its profiles. It creates no agent directories. Run it again after adding an agent or profile.
Existing files, directories and unrelated links are preserved. A conflict makes installation
return a nonzero exit code. Status lists installed, missing, broken and conflicting entries.

**Before removing the application package or changing its prefix**, run
`adw-ding skill uninstall` with the current launcher. This removes only links pointing
directly to this installation's packaged skills, including broken links. Package removal
leaves your home directory untouched.
