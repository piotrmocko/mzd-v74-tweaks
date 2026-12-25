"""Real USB start wrapper: when plugging in opens the installer, and when MZD Tweaks turned that off."""
from pathlib import Path
import os
import shutil
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[2]
SHELL = 'C:/Program Files/Git/bin/bash.exe' if os.name == 'nt' else '/bin/sh'
BOOTSTRAP = '. "$HERE/lib/defines.sh"'
OFF = '    "installer_auto_open": false,\n'
ON = '    "installer_auto_open": true,\n'


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding='utf-8', newline='\n')


class Car:
    def __init__(self, base):
        self.usb = base / 'usb'
        self.root = base / 'persist'
        self.session = base / 'session'
        self.opened = base / 'opened'
        self.state = self.root / 'installed/mzd-tweaks/state.conf'
        self.view = self.root / 'gui/modules/mzd-tweaks/assets/view.js'
        self.settings = self.root / 'data/mzd-tweaks/settings.js'
        launcher = (ROOT / 'usb/autorun.sh').read_text(encoding='utf-8')
        wrapper = launcher[:launcher.index(BOOTSTRAP)]
        write(self.usb / 'autorun.sh', wrapper + ': > "$TEST_OPENED"\n')
        (self.usb / 'lib').mkdir()
        shutil.copy(ROOT / 'usb/lib/auto-open.sh', self.usb / 'lib')
        self.config((ROOT / 'usb/installer.conf').read_text(encoding='utf-8'))

    def config(self, text):
        write(self.usb / 'installer.conf', text)

    def turned_off(self):
        write(self.state, 'format=1\nstate=installed\n')
        shutil.copytree(ROOT / 'usb/tweaks/mzd-tweaks/assets', self.view.parent, dirs_exist_ok=True)
        write(self.settings, 'window.mzdTweaks = {\n' + OFF + '};\n')

    def opens(self, *arguments):
        self.opened.unlink(missing_ok=True)
        env = dict(os.environ, MZD_AUTO_OPEN_ROOT=str(self.root), MZD_SESSION_DIR=str(self.session),
                   TEST_OPENED=str(self.opened))
        result = subprocess.run([SHELL, str(self.usb / 'autorun.sh'), *arguments], env=env,
                                capture_output=True, text=True, timeout=10)
        assert (result.returncode, result.stdout, result.stderr) == (0, '', ''), result
        deadline = time.monotonic() + 1
        while time.monotonic() < deadline and not self.opened.exists():
            time.sleep(.05)
        return self.opened.exists()


def check(name, prepare, expected, *arguments):
    with tempfile.TemporaryDirectory(prefix='cmu-auto-open-') as directory:
        car = Car(Path(directory))
        prepare(car)
        assert car.opens(*arguments) is expected, name


def off_and(change):
    def prepare(car):
        car.turned_off()
        change(car)
    return prepare


check('a car without MZD Tweaks opens', lambda car: None, True)
check('turned off stays closed', Car.turned_off, False)
check('Open installer now ignores the setting', Car.turned_off, True, '--open')
check('turned on opens', off_and(lambda car: write(car.settings, ON)), True)
check('settings without the key open', off_and(lambda car: write(car.settings, 'window.mzdTweaks = {\n};\n')), True)
check('missing settings open', off_and(lambda car: car.settings.unlink()), True)
check('settings kept after an uninstall open', off_and(lambda car: shutil.rmtree(car.root / 'installed')), True)
for state in ['prepared', 'installing', 'uninstalling', 'restoring', 'failed']:
    check('unfinished package opens: ' + state,
          off_and(lambda car: write(car.state, 'format=1\nstate=' + state + '\n')), True)
check('an installed version without the row opens', off_and(lambda car: write(car.view, "'sharper_text'\n")), True)
check('a missing view opens', off_and(lambda car: car.view.unlink()), True)
check('a running installer hears about a replug', off_and(lambda car: car.session.mkdir()), True)
check('auto_open=always opens', off_and(lambda car: car.config('logging=debug\nauto_open=always\n')), True)
check('auto_open=always with Windows line ends opens',
      off_and(lambda car: car.config('logging=debug\r\nauto_open=always\r\n')), True)
check('a commented line changes nothing', off_and(lambda car: car.config('#auto_open=always\n')), False)
check('a missing installer.conf follows the setting', off_and(lambda car: (car.usb / 'installer.conf').unlink()), False)
check('a USB without the helper opens', off_and(lambda car: (car.usb / 'lib/auto-open.sh').unlink()), True)
print('AUTO_OPEN_PASSED: default, off, Open installer now, kept settings, older version, unfinished package, replug and installer.conf override.')
