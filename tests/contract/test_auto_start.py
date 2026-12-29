"""Real start of autorun.sh: when plugging in or selecting the USB opens the installer."""
from pathlib import Path
import os
import shutil
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[2]
SHELL = 'C:/Program Files/Git/bin/bash.exe' if os.name == 'nt' else '/bin/sh'
BOOTSTRAP = '. "$HERE/lib/defines.sh"'
HUB = 'devices/platform/fsl-ehci.1/usb2/2-1/'
CARPLAY_HUB = 'devices/platform/fsl-ehci.0/usb1/1-1/'


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding='utf-8', newline='\n')


class Car:
    """A car with MZD Tweaks installed and a USB with auto_start=off."""
    def __init__(self, base):
        self.usb = base / 'mnt/sda1'
        self.root = base / 'persist'
        self.sys = base / 'sys'
        self.session = base / 'session'
        self.opened = base / 'opened'
        self.state = self.root / 'installed/mzd-tweaks/state.conf'
        self.resident = self.root / 'gui/modules/mzd-tweaks/assets/resident.js'
        launcher = (ROOT / 'usb/autorun.sh').read_text(encoding='utf-8')
        write(self.usb / 'autorun.sh', launcher[:launcher.index(BOOTSTRAP)] + ': > "$TEST_OPENED"\n')
        for name in ['auto-start.sh', 'logging.sh']:
            write(self.usb / 'lib' / name, (ROOT / 'usb/lib' / name).read_text(encoding='utf-8'))
        shipped = (ROOT / 'usb/installer.conf').read_text(encoding='utf-8')
        assert '\nauto_start=on\n' in shipped
        self.config(shipped.replace('\nauto_start=on\n', '\nauto_start=off\n'))
        write(self.state, 'format=1\nstate=installed\n')
        write(self.resident, (ROOT / 'usb/tweaks/mzd-tweaks/assets/resident.js').read_text(encoding='utf-8'))

    def config(self, text):
        write(self.usb / 'installer.conf', text)

    def plug(self, port, hub_product=None):
        partition = self.sys / port / (port.split('/')[-1] + ':1.0/host0/target0:0:0/0:0:0:0/block/sda/sda1')
        partition.mkdir(parents=True)
        if hub_product:
            write(partition.parents[7] / 'idProduct', hub_product + '\n')
        (self.sys / 'class/block').mkdir(parents=True)
        (self.sys / 'class/block/sda1').symlink_to(partition)

    def opens(self, *arguments):
        self.opened.unlink(missing_ok=True)
        env = dict(os.environ, MZD_AUTO_START_ROOT=str(self.root), MZD_SESSION_DIR=str(self.session),
                   MZD_SYS_BLOCK=str(self.sys / 'class/block'), TEST_OPENED=str(self.opened))
        result = subprocess.run([SHELL, str(self.usb / 'autorun.sh'), *arguments], env=env,
                                capture_output=True, text=True, timeout=10)
        assert (result.stdout, result.stderr) == ('', ''), result
        deadline = time.monotonic() + 1
        while time.monotonic() < deadline and not self.opened.exists():
            time.sleep(.05)
        if arguments:
            assert (result.returncode == 0) is self.opened.exists(), 'MZD Tweaks plays music unless this exits 0'
        return self.opened.exists()


def check(name, expected, prepare=lambda car: None, *arguments):
    with tempfile.TemporaryDirectory(prefix='cmu-auto-start-') as directory:
        car = Car(Path(directory).resolve())
        prepare(car)
        assert car.opens(*arguments) is expected, name


check('auto_start=off stays closed on plug-in', False)
check('auto_start=on opens', True, lambda car: car.config('auto_start=on\n'))
check('an installer.conf without the option opens', True, lambda car: car.config('logging=debug\n'))
check('a missing installer.conf opens', True, lambda car: (car.usb / 'installer.conf').unlink())
check('an invalid installer.conf opens, so the error is logged', True, lambda car: car.config('auto_start=no\n'))
check('Windows line ends work', False, lambda car: car.config('logging=debug\r\nauto_start=off\r\n'))
check('a car without MZD Tweaks opens', True, lambda car: shutil.rmtree(car.root))
for state in ['prepared', 'installing', 'uninstalling', 'restoring', 'failed']:
    check('unfinished package opens: ' + state, True, lambda car: write(car.state, 'format=1\nstate=' + state + '\n'))
check('MZD Tweaks too old to open the installer', True, lambda car: write(car.resident, 'SelectUSBA\n'))
check('a missing resident opens', True, lambda car: car.resident.unlink())
check('a running installer hears about a replug', True, lambda car: car.session.mkdir())

PORTS = [
    ('one hub, first socket', HUB + '2-1.2', None, 'USB_A'),
    ('one hub, second socket', HUB + '2-1.3', None, 'USB_B'),
    ('CarPlay hub 0424:4501', CARPLAY_HUB + '1-1.1', '4501', 'USB_B'),
    ('CarPlay hub 0424:4504', CARPLAY_HUB + '1-1.1', '4504', 'USB_A'),
    ('CarPlay hub 0508:b000', CARPLAY_HUB + '1-1.1', 'b000', 'USB_A'),
]
for name, port, product, source in PORTS:
    for selected in ['USB_A', 'USB_B']:
        check(name + ', selected ' + selected, selected == source, lambda car: car.plug(port, product), '--selected', selected)
check('an unknown port opens', True, lambda car: car.plug(HUB + '2-1.4'), '--selected', 'USB_A')


def with_auto_start(car):
    car.plug(HUB + '2-1.2')
    car.config('auto_start=on\n')


check('with auto-start on, selecting the USB plays music', False, with_auto_start, '--selected', 'USB_A')
print('AUTO_START_PASSED: installer.conf option, missing, unfinished or older MZD Tweaks, replug and both USB rows on all three hub layouts.')
