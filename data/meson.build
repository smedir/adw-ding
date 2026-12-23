desktop_file_dir = join_paths(datadir, 'applications')

desktop_config = configuration_data()
if install_extension
  desktop_config.set('DESKTOP_EXEC', 'gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell --method org.gnome.Shell.Extensions.EnableExtension ' + extension_id)
  desktop_config.set('DESKTOP_TRY_EXEC', '/usr/bin/gdbus')
  desktop_config.set('DESKTOP_VISIBILITY', 'OnlyShowIn=GNOME;')
else
  desktop_config.set('DESKTOP_EXEC', 'adw-ding')
  desktop_config.set('DESKTOP_TRY_EXEC', 'adw-ding')
  desktop_config.set('DESKTOP_VISIBILITY', '')
endif

desktop_template = configure_file(
  input: 'com.desktop.ding.desktop.in',
  output: 'com.desktop.ding.desktop.in',
  configuration: desktop_config,
)

desktop_merged = i18n.merge_file(
  input: desktop_template,
  output: 'com.desktop.ding.desktop',
  po_dir: join_paths(meson.project_source_root(), 'po'),
  type: 'desktop',
  install: true,
  install_dir: desktop_file_dir,
)

gnome.post_install(update_desktop_database: true)

gnome.compile_resources(
  app_id + '.data',
  app_id + '.data.gresource.xml',
  source_dir: meson.current_source_dir(),
  extra_args: ['--sourcedir=' + meson.current_build_dir()],
  dependencies: [ desktop_merged ],
  gresource_bundle: true,
  install: true,
  install_dir: join_paths(package_dir, app_dir),
)

subdir('icons')
