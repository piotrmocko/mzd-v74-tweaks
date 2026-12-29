"""Time limits that only stop a hung test.

qemu-arm starts each BusyBox program many times slower than a native run, so with the CMU-like BusyBox every such
limit is at least 3 minutes (the slowest single command measured under qemu-arm took 2). A check of how fast
something answers is not a hang guard: keep its own number.
"""
import os

SLOW_LIMIT = 180


def limit(seconds):
    """The limit for one command or wait, in seconds."""
    return max(seconds, SLOW_LIMIT) if os.environ.get('CMU_TEST_BUSYBOX') else seconds


def tries(count, pause):
    """The number of rounds for a polling loop that sleeps `pause` seconds between checks."""
    return round(limit(count * pause) / pause)
