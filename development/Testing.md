# Testing and styling preview

Run commands from the repository root. See [Contributing](CONTRIBUTING.md) for
required coverage. Checks use synthetic fixtures unless explicitly stated.

## Running checks in containers

On macOS, Windows or any machine whose shell and tools differ from the CI
runner, run the checks in Docker. Only Docker is needed on the host
(Docker Desktop, OrbStack or Colima).

```sh
sh tools/test-in-container.sh                 # every Validate tweaks step
sh tools/test-in-container.sh online          # network-dependent release check (skips if offline)
sh tools/test-in-container.sh workers         # worker suite on the CMU-like BusyBox
sh tools/test-in-container.sh run python tests/contract/test_packages.py
sh tools/test-in-container.sh busybox sh -c 'busybox | head -n 1'
```

The full run (no argument) starts the `contract-*` and `launcher` jobs in separate
containers, at the same time as the worker suite, so their output is printed when each
one finishes. Each job's slowest steps are listed at the end. The worker image is
reused while the BusyBox, `make-image.sh` and `links.txt` are unchanged.

[tools/container/Dockerfile](../tools/container/Dockerfile) builds the `ubuntu`
image for the runner steps. `workers` and `busybox` use the same scripts as the
CI jobs `workers-arm` and `busybox` (see [Worker tests on the CMU-like BusyBox](#worker-tests-on-the-cmu-like-busybox)):
the first run builds and checks the BusyBox in `.cache/cmu-busybox` (`.cache/cmu-busybox-x86` on an x86 machine), later runs
reuse it until its build or check files change.
[run-ci-steps.py](../tools/container/run-ci-steps.py) reads the steps from the
workflow, so new CI steps run locally without editing these tools. Containers
have no network and mount the repository read-only, except `online` (and the
`tplink-rtl8811au-release` step when outbound network access to `github.com` is
available; set `MZD_ALLOW_NETWORK=0` to skip it). AI agents are directed here
by [AGENTS.md](../AGENTS.md) and the `run-checks` skill (`.github/skills/` for
Copilot, `.agent/skills/` for Antigravity; keep the two copies identical).

These checks need no private files. `tests/transport/test-in-vm.py` stays a
separate, manual check for those who have their own CMU files (see
[Original runtime](testing/Original-runtime.md)); it is not part of CI.

```sh
python tools/validate.py
python tests/contract/test_manifest.py
python tests/contract/test_workers.py
python tests/contract/test_packages.py
python tests/contract/test_report_messages.py
node tests/installer/test-ui.cjs
node tests/installer/test-transport.cjs
node tests/tweaks/android-auto/test-view.cjs
```

The tests in `tests/installer/` use the built-in Node test runner (`node:test`): each
reports its named tests and steps, and a failing step does not hide the others. CI runs
every file of the folder in one step with `node --test "tests/installer/*.cjs"`, so a new
test file there needs no workflow change; one file also runs with plain `node`. Give a
pattern, not the folder (`node --test tests/installer/` fails with "Cannot find module"):

```sh
node --test "tests/installer/*.cjs"                                # run all of them
node --test --experimental-test-coverage "tests/installer/*.cjs"   # and show the coverage
```

The coverage table at the end lists, per file, the lines, branches and functions the
tests ran, and the numbers of the lines they never ran. It lists the test files too;
add `--test-coverage-exclude='tests/**'` to see only the project's browser code. In a
container: `sh tools/test-in-container.sh run node --test --experimental-test-coverage "tests/installer/*.cjs"`.

The [validation workflow](../.github/workflows/validate-tweaks.yml) lists the full
set, including BusyBox workers, SSH supervision, exports,
Restore, restart, metrics, logging, Lua syntax and disclaimer behavior. Run checks
appropriate to the change; a green check does not replace review or vehicle tests.

## Tests in CI

The [validation workflow](../.github/workflows/validate-tweaks.yml) runs these jobs at the same time (except
where `needs` says otherwise):

| Job | Runner | What it checks |
| --- | --- | --- |
| `contract-restore` | Ubuntu | Restore with real saved workers and owned locks |
| `contract-components` | Ubuntu | component bundles, Android Auto, the TP-Link loader |
| `contract-gui` | Ubuntu | automatic GUI support and the saved consumer lifecycle |
| `contract-rest` | Ubuntu | manifests, `shellcheck`, Lua syntax and the other contract tests, on the runner's own tools (dash, GNU) |
| `contract` | Ubuntu | runs nothing itself: succeeds only if the four `contract-*` jobs above succeeded, so it is the one check name for all of them |
| `busybox` | ARM | builds the CMU-like BusyBox 1.19.2 and checks it against the CMU's BusyBox; only when its files change, otherwise it comes from the cache |
| `workers-arm` (6 parts) | ARM | `tests/contract/test_workers.py` and the package tests in an image that holds only that BusyBox, as user 0 (`cmu`) with the CMU's 128 kB stack; each unit in its own container, three at a time. The suite is split over six runners, because a runner that cannot start the 32-bit ARM BusyBox directly runs it many times slower, under `qemu-arm`: see [Where the jobs run](../tools/busybox/README.md#in-ci-build-and-check-once-then-use) |
| `workers` | Ubuntu | runs nothing itself: succeeds only if every part of `workers-arm` passed, so it is the one check name for them |
| `launcher` | Ubuntu | the launcher UI tests (Node) |
| `website` | Ubuntu | builds the website and checks its pages, languages and links (Node), see [Website](Website.md) |

The `contract-*` jobs share one setup, the composite action
[contract-setup](../.github/actions/contract-setup/action.yml). To add a contract test, add its step to the job
whose runtime is shortest: the run takes as long as the longest job. `run-ci-steps.py` runs every job of the
workflow by its id, so a new step or job runs locally without editing the tools.

If `workers` fails on a command that works on your PC, the CMU most likely lacks it or answers differently; see
[CMU BusyBox](CMU-BusyBox.md). The BusyBox, its checks and the image are described in
[tools/busybox/README.md](../tools/busybox/README.md).

## Worker tests on the CMU-like BusyBox

`python tests/contract/test_workers.py` above runs the worker scripts with your PC's shell and tools: quick, but
not what the CMU runs. In CI the same test runs in a Docker image that holds only the CMU-like BusyBox: it is
`/bin/sh` and every command, linked at the paths the CMU has, so a tweak meets the CMU's shell and options. The
image also has the CMU's users (user 0 is called `cmu`) and a Python for the test driver outside the scripts'
`PATH`. To run it the same way:

```sh
sh tools/test-in-container.sh workers
CMU_TEST_ONLY=<tweak-id> sh tools/test-in-container.sh workers    # one tweak
MZD_WORKER_JOBS=2 sh tools/test-in-container.sh workers           # fewer cases at a time
sh tools/test-in-container.sh busybox sh -c 'grep -x a /dev/null; echo $?'
sh tools/test-in-container.sh busybox /usr/local/bin/python3 tests/contract/test_workers.py   # one container
```

`workers` runs each case of `tests/contract/cases.py` in its own container, `MZD_WORKER_JOBS` at a
time (default: half the CPUs Docker has, at most 8, which leaves headroom for real-time limits such as the
15-second SSH readiness check; more jobs made it fail). The slowest cases (`android-auto`,
`restore-system`, `ssh`) are split into several runs with `MZD_TEST_SHARD=K/n` ([shard.py](../tests/contract/shard.py));
each check still runs once. `test_packages.py` and `test_package_inventory.py` run along with the cases. The slowest units start first,
by the times of the last run kept in `.cache/worker-times` (`.cache/worker-times-x86` for the x86 build; without that file, by the list `WEIGHTS` in the script).
At the end it prints the five slowest units: the slowest one bounds the run, however many run at a time. The
CI jobs `workers-arm` run the same script, [run-workers.sh](../tools/busybox/image/run-workers.sh).
`sh tools/test-in-container.sh busybox /usr/local/bin/python3 tests/contract/test_workers.py` runs the whole suite in
one container, the way CI used to.

These run the same scripts as CI: [prepare.sh](../tools/busybox/prepare.sh) builds and checks the BusyBox (skipped
when `.cache/cmu-busybox` or `.cache/cmu-busybox-x86` already holds one checked with the current files),
[make-image.sh](../tools/busybox/image/make-image.sh) makes the image and [run.sh](../tools/busybox/image/run.sh)
runs the command in it as on the CMU: user 0, 128 kB stack, read-only repository, no network.

The CMU's BusyBox is a 32-bit ARM program, and neither an x86 PC nor an Apple Silicon Mac can run 32-bit ARM code
directly.

On an x86 machine the local run therefore uses a 32-bit x86 build of the same BusyBox: same source, configuration,
compiler versions and checks, without emulation. On an 8-core laptop the whole `sh tools/test-in-container.sh` takes
about 5 minutes with it, against 37 with the ARM build. It cannot show a fault that only an ARM program has, so the
`workers` job in CI, which tests the ARM build, stays the deciding result. To test the ARM build locally (slow):

```sh
CMU_BUSYBOX_ARCH=arm sh tools/test-in-container.sh workers
```

On an Apple Silicon Mac the ARM build runs through qemu (`qemu-user-static`, included in Docker Desktop). The first
run builds and checks the BusyBox (some minutes, once). Measured on an Apple Silicon
Mac (Docker with 12 CPUs): the worker suite took about 48 minutes as one run and about 12 minutes split over
6 containers with the slowest first (the whole `sh tools/test-in-container.sh` also takes about 12 minutes,
because the other jobs run at the same time); the ARM runner in CI needs about two. A test on the PC's own shell and tools is faster but
misses what breaks on the car, for example:

- `printf '%s' ... >/dev/null` as the first output of a process returns 1 on the CMU (the Touch bug, #48);
- `$((65536*65536))` is 0 on the CMU (32-bit arithmetic), and `sed -E` fails there with "invalid option".

If Docker on your machine cannot start ARM programs in containers, see
`QEMU_STATIC` in [tools/busybox/README.md](../tools/busybox/README.md).

Rules for worker fixtures:

- With `CMU_TEST_BUSYBOX=1` every dedicated worker fixture links the BusyBox found on `PATH` into its private command
  directory; the cluster-language fixture follows the same setup as the shared patch workers.
- Keep mock mount, watchdog and service commands separate; never replace those guards.
- A fake command that hands over to the real one must call it at the path the CMU has: `/bin/mv`, `/bin/rm`,
  `/bin/cp`, `/bin/grep`, `/bin/cat` (not `/usr/bin/...`, which exists only on a PC). The image has nothing else.
- Commands the CMU has outside BusyBox (`dbus-send`, `lua`, `zip`, `unzip`, `ip`, the JCI programs) are not in the
  image: a test that needs one fakes it.

## Adding a test without slowing the pipeline

A pull request waits for its slowest job. Put a new test where it adds the least, and split it when it is slow.

### Where it runs

| You add | On Ubuntu | On the CMU-like BusyBox |
| --- | --- | --- |
| A tweak with worker actions | Add its test as a step of a `contract-*` job | Add the tweak to [cases.py](../tests/contract/cases.py): it becomes its own unit. Its runner in [test_workers.py](../tests/contract/test_workers.py) decides what the unit runs; `component-bundle` runs `tests/contract/test_<id>.py` (`-` as `_`) |
| A test that is not a tweak case | Add its step to a `contract-*` job | Only if it depends on the CMU's shell or tools: add the file name to `EXTRA` in [run-workers.sh](../tools/busybox/image/run-workers.sh) |

No job finds test files by itself: a file that no step, case or `EXTRA` lists never runs. See
[Tests in CI](#tests-in-ci) for how to choose the `contract-*` job.

The runners `export-command`, `restore-command`, `scripts-runner-command`, `terminal-command` and `update-command` run nothing in
their unit, so their tests run only where a `contract-*` step calls them. The one exception is `restore-system`,
whose unit also runs `test_restore_locks.py`.

### Time limits

A limit that only stops a hung test goes through [limits.py](../tests/contract/limits.py):

```python
from limits import limit, tries

subprocess.run(command, timeout=limit(30))
for _ in range(tries(20, 0.5)):    # a polling loop that sleeps 0.5 s between checks
    ...
```

With the CMU-like BusyBox each limit is then at least 3 minutes, because `qemu-arm` starts programs many times
slower. A check of how fast something answers keeps its own number.

### Weight

Give a new unit its time in the list `WEIGHTS` of `run-workers.sh`: seconds under `qemu-arm` on a GitHub runner. A
unit without one counts as `NEW_WEIGHT`. A wrong number only makes the parts uneven; no test is left out. To get
the number, [run the workflow with `emulate`](../tools/busybox/README.md#in-ci-build-and-check-once-then-use) and
read the unit times that each `workers-arm` job prints.

### Splitting a slow case

Split a case when its unit takes longer than about 7 minutes under `qemu-arm`, which is about what a whole part
takes. The split helps the `workers-arm` jobs and the local worker suite; on Ubuntu the test still runs as a whole.

1. Make the test run only its share, with [shard.py](../tests/contract/shard.py). For a list of independent
   scenarios, as in [test_restore_locks.py](../tests/contract/test_restore_locks.py):

   ```python
   from shard import shard

   for scenario in shard(['fresh-install', 'update', 'uninstall']):
       run(scenario)
   ```

   For one long test, cut it into named sections as
   [test_android_auto.py](../tests/contract/test_android_auto.py) does with `section()`, which also fails on a
   mistyped or unused name.
2. Make each scenario or section set up what it needs and leave nothing behind: it must pass alone and in any
   combination.
3. Add `<tweak-id>:<n>` to `SHARDED` in `run-workers.sh`, and set its `WEIGHTS` number to the time of one part.
   Without step 1, every one of the `n` units runs the whole test. A case with two test files (`widescreen`,
   `boot-animation`) needs step 1 in both. Files in `EXTRA` cannot be split this way.
4. Check that no check was lost: the check counts of the parts add up to the count of the whole run (setup or
   cleanup that every part repeats may be counted more than once). Then compare the unit times; if one part is
   much slower, regroup the sections. `shard()` gives part `k` every `n`-th entry, starting at entry `k`.

To see which units each CI part gets, without running them:

```sh
MZD_WORKER_LIST=1 MZD_WORKER_PART=1/6 sh tools/busybox/image/run-workers.sh
```

It needs the test image from an earlier `workers` run; on an x86 machine add `IMAGE=cmu-tweak-test:local-x86`.

## Upgrade tests

An installed tweak keeps its own copy of `usb/lib` in the car and is uninstalled with that copy, also after the USB drive
has a newer release. A saved GUI tweak also reads the manifest of every other installed tweak with it. That code cannot be
fixed afterwards, so a new release has to work next to it. Tests that use only the current code do not show this: an
installed tweak without a `target` blocked the uninstall of every GUI tweak from 2.1.2 and older (#228).

`python tests/contract/test_upgrade.py` reads the manifest of every tweak that can be installed with the `manifest.sh` of
each release in `tests/fixtures/release-<version>/lib/`. If it fails, change the manifest, not the fixture.

- **Add a release** when it changed `usb/lib/manifest.sh`:
  `git show <tag>:usb/lib/manifest.sh > tests/fixtures/release-<tag>/lib/manifest.sh`. The copy of 2.1.2 also covers 2.1.0 and
  2.1.1, where the file is the same.
- **2.0.0 cannot be covered.** It accepts a single firmware version and rejects every manifest with a list, which all
  installable tweaks have. A GUI tweak from 2.0.0 cannot be uninstalled while a newer tweak is installed.
- **Write a test of your own** for a change that saved code can meet in another way, such as the saved package format, the
  GUI registry or a file that several tweaks share. Install with the old release's code, install or update with the
  current one, then uninstall in both orders. Take the old code from the release, not from the current code with a patch.

## Offline styling preview on Windows

Open `tools/preview.cmd` to rebuild and open a disposable local HTML preview.
It embeds current UI files and simulated tweak states. Actions are simulated;
it never executes a vehicle worker or restarts the computer. Rebuild after editing
CSS or JavaScript. Python, Node.js and a web server are not needed for this preview.
The PowerShell entrypoint also supports `tools/preview.ps1 -NoOpen`.
Use `tools/preview.ps1 -Settings` to open the real generic settings controls
with the non-destructive Settings Example manifest. The desktop bridge simulates
execution; use the runnable example on the CMU to test the actual shell handoff.
Use `tools/preview.ps1 -Restore` for an eligible Restore, or `-RestoreDenied`
for a simulated MD5 refusal. Use `-Widescreen` (or `--widescreen` with
`tools/preview.py`) to preview with the Tipperary ExtraCondensed font and
widescreen horizontal scaling. Use `--system-check [MODE]` with `tools/preview.py` (or `-SystemCheck MODE` with
`tools/preview.ps1`, where MODE is required) to
open the startup System check dialog after the Welcome screen; MODE is `legacy_mzd`
(default), `update_unfinished`, `update_failed`, `update_waiting`, `post_reflash`, `gui_update`, `aio_installed` or
`upstream_or_modified`. The
blocking modes also disable Install in the detail views. These shortcuts execute no real worker or restore.

Settings checks: `python tests/contract/test_settings.py` exercises schema
agreement, literal arguments, defaults/limits, background configuration lifetime,
saved snapshots and matching uninstall. The UI suite includes the real controls,
read-only installed values, draft cancellation and multicontroller access.
Use `python tests/transport/test-in-vm.py --settings` for focused native checks,
or `--packages` for a saved-settings install/uninstall roundtrip.
`python tests/transport/test-in-vm.py --transport` additionally runs the shared
settings reader with the original ARM CMU BusyBox shell/awk and existing Lua
transport. Keep emulation and physical-vehicle evidence separate.

## Evidence

Keep isolated, emulated and physical CMU results distinct. Use the
[vehicle test guide](Vehicle-testing.md) and store sanitized records in
[test-runs/](test-runs/README.md). Raw logs, firmware and keys do not belong in Git.

## Shared shim checks

`python tests/contract/test_shims.py` uses synthetic loader files and header-only
library fixtures. It exercises two shims sharing a service, selective removal,
saved assets, failed-second-write rollback, ownership, reset hooks and metadata
catalogs. It never loads or executes a fixture `.so`.

`python tests/transport/test-in-vm.py --shims` additionally checks the literal
manifest, ELF header guard and preload transformations with the original ARM
BusyBox shell/awk/dd/od. Neither test proves that a functional shim can load,
intercept symbols or boot on a physical CMU. The source-only inert example has
its own developer build step; runtime packages ship a prepared `.so` asset.

## Mixed component bundles

Run `python tests/contract/test_components.py` for matching developer/runtime
component grammar and configuration mappings, and
`python tests/contract/test_bundles.py` for the real controller with synthetic
payloads/targets. The latter includes distinct services, generated configuration,
a JS patch, later-write rollback, critical rollback payload retention, saved
uninstall and reset ownership checks. Header fixtures are never loaded.
The UI suite covers detail-only compatibility queries, blocks, warnings, info
messages and stale replies. The focused `--shims` emulation test additionally exercises the
component/config-map parsers and vehicle helper with original CMU shell/awk.

## Opera startup compatibility

`node tests/installer/test-es5.cjs` checks every script that CMU Opera runs (every
`.js` file and every non-empty inline `<script>` of an `.html` page in `usb/` and
`development/examples/`, in all subfolders) as ES5 and rejects function declarations
in statement blocks. It checks the grammar only, not whether the browser has a
built-in function such as `Array.prototype.includes`. Modern Node/Acorn accept some
block-function extensions which the CMU Opera strict parser can reject before the
first readiness event. Node 22's bundled Acorn parser supplies grammar parsing; no
runtime npm dependency ships.
`node tests/installer/test-startup-errors.cjs` checks independent early parse/error
reporting through the transport iframe. Those diagnostics use event ui-error,
never ready, and are retained in normal USB ui.log on launcher cleanup.

Installer replug focus checks: `python tests/contract/test_session.py` exercises
the real RAM session helper and event adapter with private fixtures.
`node tests/installer/test-ui.cjs` verifies the browser handshake, no focus
requests while idle, and deferral during modifying actions. A CMU test must also
verify actual display/input restoration on replug and a fresh start after Exit.
The replug case must include a changed USB mount (for example sda1 to sdb1).
The firmware USB invocation must return while the detached installer stays alive.
Original-CMU Lua transport checks cover resolving the current installer path and
serving the cached transport page after its USB source disappears.

Mutable config checks: `python tests/contract/test_config_data.py`,
`python tests/contract/test_packages.py`, and
`python tests/contract/test_bundles.py` cover defaults, preservation, exclusive
ownership, path/link refusal, native bundle coexistence and original-file reset.
The symlink checks need Linux or Windows symlink privileges; the isolated Linux
appliance provides that without modifying the CMU.

Run `python tests/contract/test_gui_extensions.py --tetris-config-only` and
`python tests/contract/test_gui_extensions.py --config-example-only` for actual
consumer lifecycle tests.
`node tests/tweaks/tetris/highscore.cjs` covers the authenticated resident/view
bridge. With the private original CMU runtime available,
`python tests/transport/test-in-vm.py --tetris` tests real Lua/filesystem highscore
I/O under QEMU. A physical CMU visual/gameplay test remains separate evidence.

## GUI extension preview and emulation

For visual and interaction validation of GUI extensions before hardware deployment:
- `sh tools/preview-menu.sh`: Generates a standalone interactive HTML preview of the tweak's menu entry and settings view in a local desktop browser.
- `sh tools/preview-menu.sh --emu [path]`: Stages the tweak into the [mzd-emu](https://github.com/ScorpAL/mzd-emu) browser emulator using genuine `/jci` files from the CMU. See [Gui-extension-testing.md](Gui-extension-testing.md) for setup, `/jci` prerequisites, and emulator options.

Wallpaper Manager requires its module service, so use the emulator for a
functional preview:

```sh
sh tools/preview-menu.sh --tweak wallpaper-manager --emu <path>
```

The emulator hook provides browser-generated 800 x 480 PNG gallery and USB
fixtures; the generic desktop preview does not load that service. See the
[Wallpaper Manager preview notes](wallpaper-manager/README.md#browser-preview).
