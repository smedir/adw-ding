profile = 'gtk4-ding'
filename = 'gtk4-desktop-icons'

if not install_extension
  profile = 'adw-ding'
  filename = profile
endif

configure_file(
  input: 'gtk4-desktop-icons.in',
  output: filename,
  configuration: {
    'PROFILE': profile,
    'EXECUTABLE': package_dir / app_dir / 'adw-ding.js'
  },
  install: true,
  install_dir: '/etc/apparmor.d'
)
