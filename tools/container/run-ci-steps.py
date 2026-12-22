"""Run the "Validate tweaks" workflow steps inside the ubuntu test container.

The steps are read from .github/workflows/validate-tweaks.yml, so this list
never drifts from CI. Package installs are skipped (the image has them). The
jobs busybox and workers-try-* are skipped (as is any job with "needs", such as
the gate jobs contract and workers): they start Docker and ARM programs or only
collect results, so tools/test-in-container.sh runs them on the host through the
same scripts the jobs call (tools/busybox/prepare.sh, image/make-image.sh,
image/run.sh). Every step runs; a summary lists the failures.
Use --list to print the step names without running them.
"""
from pathlib import Path
import os
import subprocess
import sys
import time
import yaml

REPO = Path(__file__).resolve().parents[2]
WORKFLOW = REPO / '.github/workflows/validate-tweaks.yml'

NETWORK_JOBS = ('tplink-rtl8811au-release',)

def steps():
    jobs = yaml.safe_load(WORKFLOW.read_text(encoding='utf-8'))['jobs']
    for job_id, job in jobs.items():
        # busybox and workers-try-* start Docker and ARM programs (see the top); a job with "needs" (those tries,
        # and the gate jobs contract and workers that only collect the results of others) is not a set of steps
        # of its own.
        if job_id == 'busybox' or job.get('needs'):
            continue
        for number, step in enumerate(job.get('steps', []), 1):
            script = step.get('run')
            if not script:
                continue
            name = step.get('name') or script.strip().splitlines()[0]
            if 'docker run' in script:
                continue
            # The image already contains every apt package; keep the checks.
            script = '\n'.join(l for l in script.splitlines() if 'apt-get' not in l)
            if script.strip():
                yield job_id, '%s #%d: %s' % (job_id, number, name), script

def main():
    args = sys.argv[1:]
    only_job = None
    list_only = False
    list_jobs = False
    while args:
        arg = args.pop(0)
        if arg == '--list':
            list_only = True
        elif arg == '--list-jobs':
            list_jobs = True
        elif arg == '--only' and args:
            only_job = args.pop(0)
        else:
            sys.exit('Usage: run-ci-steps.py [--list] [--list-jobs] [--only <job-id>]')
    if list_jobs:
        # The ubuntu-container jobs that run without network (the workflow's own job list, so no drift).
        for job_id in dict.fromkeys(job for job, _, _ in steps()):
            if job_id not in NETWORK_JOBS:
                print(job_id)
        return
    selected = [(job_id, label, script) for job_id, label, script in steps()
                if only_job is None or job_id == only_job]
    if only_job is not None and not selected:
        sys.exit('Unknown or empty workflow job: ' + only_job)
    if list_only:
        for _, label, _ in selected:
            print(label)
        return
    if not os.path.exists('/.dockerenv') and os.environ.get('MZD_TEST_CONTAINER') != '1':
        sys.exit('Run this through tools/test-in-container.sh, not on the host.')
    allow_network = os.environ.get('MZD_TEST_NETWORK') == '1'
    failed = []
    skipped = []
    timings = []
    for job_id, label, script in selected:
        print('\n=== ' + label, flush=True)
        if job_id in NETWORK_JOBS and not allow_network:
            skipped.append(label)
            print('--- SKIPPED (requires network; use "sh tools/test-in-container.sh online"): ' + label, flush=True)
            continue
        started = time.monotonic()
        returncode = subprocess.run(['bash', '-e', '-c', script], cwd=REPO).returncode
        timings.append((time.monotonic() - started, label))
        if returncode:
            failed.append(label)
            print('--- FAILED: ' + label, flush=True)
    summary = 'all workflow steps passed' if not failed else '%d failed' % len(failed)
    if skipped:
        summary += ' (%d skipped)' % len(skipped)
    print('\n=== Summary: ' + summary)
    for label in failed:
        print('FAILED ' + label)
    # The slowest steps first, so the next speed-up targets the real cost.
    print('=== Slowest steps:')
    for seconds, label in sorted(timings, reverse=True)[:10]:
        print('%7.1f s  %s' % (seconds, label))
    sys.exit(1 if failed else 0)

if __name__ == '__main__':
    main()
