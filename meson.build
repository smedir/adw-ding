project('gtk4-ding',
  version: '1',
  license: 'GPL3'
)

app_id = 'com.desktop.ding'
extension_id = 'gtk4-ding@smedius.gitlab.com'
app_dir = 'app'
install_extension = get_option('install_mode') == 'extension'

gnome = import ('gnome')
i18n = import('i18n')

prefix = get_option('prefix')
datadir = join_paths (prefix, get_option('datadir'))

extensions_dir = join_paths(prefix, datadir, 'gnome-shell', 'extensions', extension_id)

package_dir = install_extension ? extensions_dir : join_paths(datadir, app_id)

extension_files = files(
  'dingManager.js',
  'windowTypeManager.js',
  'extension.js',
  'metadata.json',
  'prefs.js',
  'visibleArea.js',
  'gnomeShellOverride.js',
)

if install_extension
  install_data(extension_files, install_dir: extensions_dir)
else
  install_data('metadata.json', install_dir: package_dir)
  install_data('scripts/omarchy-skills.sh', install_dir: datadir / 'adw-ding')
  configure_file(
    input: 'scripts/adw-ding.in',
    output: 'adw-ding',
    configuration: {
      'APP_SCRIPT': join_paths(package_dir, app_dir, 'adw-ding.js'),
      'DING_DATA': datadir / 'adw-ding',
    },
    install: true,
    install_dir: get_option('bindir'),
    install_mode: 'rwxr-xr-x',
  )
endif

install_subdir(
  'app',
  install_dir: join_paths(package_dir, app_dir),
  strip_directory: true,
  exclude_files: install_extension ? [] : ['adw-ding']
)

install_subdir(
  'utils',  install_dir: package_dir
)

install_subdir(
  'dependencies',  install_dir: package_dir
)

install_subdir(
  'skills',
  install_dir: get_option('datadir') / 'adw-ding',
)

if install_extension
  install_subdir('skills', install_dir: extensions_dir)
endif

subdir(
  'data'
)

subdir(
  'po'
)

subdir(
  'schemas'
)

# Only grant user namespace access to system-installed executables.
if prefix in ['/usr', '/usr/local'] and datadir == prefix / 'share'
    install_data('apparmor/adw-desktop-icons', install_dir: '/etc/apparmor.d')

    meson.add_install_script(
        'scripts/reload-apparmor.sh',
        skip_if_destdir: true
    )
endif

if not install_extension
  custom_target(
    'extension-zip',
    input: [
      extension_files,
      files(
        'utils/fileUtils.js',
        'dependencies/gi.js',
        'dependencies/localFiles.js',
        'dependencies/gettext.js',
        'dependencies/webcola.js',
        'schemas/org.gnome.shell.extensions.gtk4-ding.gschema.xml',
      ),
      compiled_schemas,
      translations[0],
      files(
        'skills/adw-ding/SKILL.md',
        'skills/adw-ding/reference.md',
        'skills/adw-ding/appearance.md',
        'skills/adw-ding-developer/SKILL.md',
        'skills/adw-ding-developer/adw-ding-webwidgets/SKILL.md',
        'skills/adw-ding-developer/adw-ding-webwidgets/references/Widget_API.md',
        'skills/adw-ding-developer/adw-ding-webwidgets/references/Widget_CSP_Profiles.md',
        'skills/adw-ding-developer/adw-ding-webwidgets/helpers/ding-widget.css',
        'skills/adw-ding-developer/adw-ding-webwidgets/helpers/backEndApp.js',
        'skills/adw-ding-developer/adw-ding-webwidgets/helpers/widgetHelper.js',
        'skills/adw-ding-developer/adw-ding-webwidgets/examples/metricsBackend.js',
        'skills/adw-ding-developer/adw-ding-webwidgets/examples/calendarBackend.js',
        'skills/adw-ding-developer/adw-ding-webwidgets/examples/backEndApp.js',
        'skills/adw-ding-developer/adw-ding-webwidgets/examples/frontend.md',
      ),
    ],
    output: 'extension.zip',
    command: [
      find_program('python3'), files('scripts/bundle-extension.py'),
      meson.project_source_root(), meson.project_build_root(),
      join_paths(package_dir, app_dir), '@OUTPUT@', '@INPUT@',
    ],
    install: true,
    install_dir: package_dir,
  )
endif
