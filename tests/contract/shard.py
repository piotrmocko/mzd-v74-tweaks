"""Run a slow test in parts: MZD_TEST_SHARD=k/n keeps every n-th entry of a list, starting at k (0 <= k < n).

The n runs with k = 0..n-1 together run every entry exactly once. Unset or empty: every entry.
tools/busybox/image/run-workers.sh sets it for the cases it splits.
"""
import os


def shard(entries):
    spec = os.environ.get('MZD_TEST_SHARD', '')
    if not spec:
        return list(entries)
    k, n = (int(v) for v in spec.split('/'))
    assert 0 <= k < n, 'MZD_TEST_SHARD must be k/n with 0 <= k < n: ' + spec
    return list(entries)[k::n]
