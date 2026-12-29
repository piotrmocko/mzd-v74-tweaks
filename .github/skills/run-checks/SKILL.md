---
name: run-checks
description: Run this repository's tests, contract checks, ShellCheck, Lua or Node checks, or the worker suite on the CMU-like BusyBox. Use whenever you want to test, validate or verify a change. All checks run in Docker containers through tools/test-in-container.sh, never on the host.
---

# Run checks in containers

The runtime is BusyBox `sh` on the CMU and CI runs on Linux. On a developer
machine (macOS especially) `/bin/sh`, `sed`, `grep`, `patch` and `mv` are
different programs, so a host run gives wrong results, and some checks start
real entrypoints. Run every check inside the containers.

## Commands (from the repository root)

| Goal | Command |
| --- | --- |
| Everything CI runs | `sh tools/test-in-container.sh` |
| Worker suite on the CMU-like BusyBox | `sh tools/test-in-container.sh workers` |
| Worker suite, one tweak | `CMU_TEST_ONLY=<tweak-id> sh tools/test-in-container.sh workers` |
| Worker suite, fewer cases at a time | `MZD_WORKER_JOBS=2 sh tools/test-in-container.sh workers` |
| Worker suite on the ARM build, as CI (slow on x86) | `CMU_BUSYBOX_ARCH=arm sh tools/test-in-container.sh workers` |
| One check | `sh tools/test-in-container.sh run python tests/contract/test_packages.py` |
| One Node check | `sh tools/test-in-container.sh run node tests/installer/test-ui.cjs` |
| All installer UI checks | `sh tools/test-in-container.sh run node --test "tests/installer/*.cjs"` |
| A command under BusyBox | `sh tools/test-in-container.sh busybox <command>` |
| List the CI steps | `sh tools/test-in-container.sh run python tools/container/run-ci-steps.py --list` |

The steps come from `.github/workflows/validate-tweaks.yml`; nothing to keep in
sync. The first run builds the images and the CMU-like BusyBox (needs network,
some minutes; longer under qemu); later runs reuse them. The full run starts the
CI jobs `contract-*` and `launcher` in their own containers, together with the worker
suite, so their output appears when each finishes. The slowest steps are listed at
the end of each job. The containers have no
network and mount the repository read-only.

On an x86 machine the worker suite uses a 32-bit x86 build of the CMU-like BusyBox, so it needs no emulation; CI
tests the ARM build. Name the build in your report (the `=== workers` line shows it). Use the ARM build locally when
CI's `workers` fails and the local run passes, or when a change depends on the processor.

## Rules

- Never run `python tests/...`, `node tests/...`, `shellcheck`, `luac` or any
  `usb/` script directly on the host, even when it looks faster.
- Never run `usb/` scripts at all outside the test fixtures; they target a CMU.
- If Docker is missing or not running, stop and tell the user (start Docker
  Desktop, OrbStack or `colima start`). Do not fall back to a host run and do
  not install BusyBox or GNU tools on the host instead.
- On Windows with Git Bash, `workers` and the full run can stop while building the BusyBox
  (`curl: (23) client returned ERROR on write`). The `run ...` commands still work. Use
  them, and take the worker result from the `workers` job in CI. Say so in the report.
- `tests/transport/test-in-vm.py` needs private CMU files outside the
  repository. Run it only when the user asks.
- Pick checks as listed in `development/CONTRIBUTING.md` step 7; before a pull
  request run the full set.
- Report the summary lines (`=== Summary`, `FAILED ...`, `*_PASSED`) and keep
  container results separate from vehicle results.

## Prove that a test catches the bug

A test that also passes on the broken code proves nothing. For a bug fix or a new check:

1. Write the test and run it on the code without the fix. It must fail on the expected
   assertion, not on a usage, import or setup error.
2. Apply the fix and run it again: it must pass.
3. For a test added after the fix, take the fix out, run, then put it back. Edit on the host:
   the containers mount the repository read-only. Check `git diff` afterwards.

If the test stays green without the fix, the test misses the bug or the code is not needed.
Find out which before you continue.
