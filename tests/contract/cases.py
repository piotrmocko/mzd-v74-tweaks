"""Every discovered tweak needs explicit executable contract/fixture coverage.

These tests cover the shared patch-worker implementation. New implementation
types must add their own real-entrypoint runner instead of claiming coverage.
"""
CASES = {
    'disclaimer': 'shared-patch',
    'reverse-camera': 'camera-images',
    'snake': 'traffic-jam',
    'minesweeper': 'traffic-jam',
    'solitaire': 'traffic-jam',
    'tetris': 'gui-extension',
    'drivedash': 'gui-extension',
    'audio-source': 'gui-extension',
    'wallpaper-manager': 'gui-extension',
    'android-auto': 'component-bundle',
    'carplay-display': 'component-bundle',
    'carplay-hud': 'component-bundle',
    'carplay-wireless': 'component-bundle',
    'cluster-language': 'component-bundle',
    'fuel-consumption-ending': 'component-bundle',
    'mzd-tweaks': 'component-bundle',
    'curl-ssl': 'component-bundle',
    'hud-street-name': 'shared-patch',
    'fuel-consumption-values': 'shared-patch',
    'tplink-rtl8811au': 'component-bundle',
    'touch-while-driving': 'touch-transaction',
    'backup-cmu': 'export-command',
    'logs-collector': 'export-command',
    'restore-system': 'restore-command',
    'scripts-runner': 'scripts-runner-command',
    'terminal': 'terminal-command',
    'update-all': 'update-all-command',
    'update-installer': 'update-command',
    'ssh': 'shared-patch',
    'widescreen': 'widescreen',
    'lvds-handshake-fix': 'component-bundle',
    'boot-animation': 'boot-animation',
}
