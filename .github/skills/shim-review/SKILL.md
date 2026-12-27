---
name: shim-review
description: Review or change native code for the CMU (LD_PRELOAD shims and other ARM .so files, their C/C++ sources, loader edits and shipped binaries). Use for changes under src/mazda/patches, build/, usb/tweaks/*/assets/*.so, tests/tweaks/*/shim, or a pull request that ships a binary.
---

# Shim review

A faulty shim can stop a factory service from starting, so reading the diff is not enough.

## 1. Know where the binary comes from

- Sources in `src/mazda/patches/<name>/` are built by `build/build.sh` with the pinned `m3-toolchain`. The
  `Build shims` workflow rebuilds them and fails a pull request whose `.so` differs from its source.
- Other binaries are third-party. The tweak's README must name the upstream project and version. A build from another
  toolchain does not match byte for byte, so a different hash alone proves nothing. State which build ships.

## 2. Read the code for

- Pass-through: if a symbol, file or setting is missing, the original function still runs with its original result.
- Correct signature and calling convention of every hooked function, checked against the factory library.
- Threads and signals: hooks can run on several threads. A child process must not inherit a blocked signal mask or
  open descriptors.
- No blocking calls, unbounded waits or unbounded log files in a hooked path.
- Firmware differences: a library that differs in `74.00.331`, `74.00.332` or `74.00.333` needs its own check (skill: `firmware-verify`).
- Install and removal: several shims can share one `LD_PRELOAD` line. Removing one keeps the others, and a failure in
  a tweak's GUI part must not block removal of its native part.

## 3. Run

| Check | How |
| --- | --- |
| Loader edits, shared services, removal | `sh tools/test-in-container.sh run python tests/contract/test_shims.py` |
| Bundles | `sh tools/test-in-container.sh run python tests/contract/test_bundles.py` |
| Shim behavior under qemu-arm | `Build shims` workflow (`tests/tweaks/*/shim/run.sh`) |

`tools/test-in-container.sh` runs the `Validate tweaks` steps only. It does **not** build shims or run their qemu
tests, so check the `Build shims` result separately and name it in the review.

For each new behavior, confirm that a test fails when that behavior is removed (see "Prove that a test catches the
bug" in the `run-checks` skill). If none does, say so: locking errors in particular often pass every test.

## 4. Report

List what ran and where (container, CI, real factory library, vehicle) and what did not run. qemu tests with stub
libraries do not prove that the shim loads or boots on a CMU. Never attach factory libraries; share only conclusions.
