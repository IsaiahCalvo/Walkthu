"""Exact-attempt NEW duplicate-only retirement; requires separately reviewed GO.

Historical v2 helpers/guards remain unchanged. This entrypoint accepts only the
specific qualified resource root/attempt. It has no broad discovery or cleanup.
"""
import argparse
import ast
import hashlib
import json
import os
from pathlib import Path
import resource
import signal
import stat
import subprocess
import time

M = 1024 ** 2
G = 1024 ** 3
FIXED = {
    'qualification': '9e269b54edf32838419b0bdd9f4a3a77b03ce9f8a93acf4cb2b7ed1778aa2ab9',
    'ownerReceipt': 'c66df547ca22aa7a8dc52d5a7b76d81806fd08fe500f8d1205ab7e1b85211f9c',
    'wholeTerminal': '60431406e1d66aeb905c88e7b87f72e094600880ba4f2317bd5e03789d332ee3',
    'decisions': '43a7fc9348902a543c0d50ba7fc84d0a207eed351d3c46c29a32b876e6e73b53',
    'readonlyHelper': '4711c9e15728eb6806e2c82b43fc46a33de629022886c44e182874775c4e6a3a',
}
STAT_NAMES = ('st_dev', 'st_ino', 'st_mode', 'st_size', 'st_mtime_ns', 'st_ctime_ns', 'st_nlink')


def fixed_evidence_ok(plan, qualification, owner, terminal):
    return (all(plan[name]['sha256'] == expected for name, expected in FIXED.items())
            and plan['candidateRoot'] == '/tmp/walkthu-streaming-resource-policy'
            and plan['originalRoot'] == '/workspace/scratch/indoor-runtime'
            and plan['originalHead'] == 'c3aa3244398df8fb8324d4b038a2f4b1ca1ab319'
            and plan['candidateHead'] == 'c877869c624dbf3f52198cc1fe5be5a8c9ec9bbd'
            and qualification.get('status') == 'passed' and qualification.get('qualifiedRows') == 4247
            and qualification.get('candidateRows') == 4841 and qualification.get('protectedRows') == 589
            and qualification.get('skippedRows') == 5
            and qualification.get('qualifiedAllocatedBytes') == 212291584
            and qualification.get('mutationAdmission') is False
            and owner.get('status') == 'passed' and owner.get('actual_exit') == 0
            and owner.get('source_pre_post_held') is True and owner.get('failure') is None
            and not owner.get('remaining_owned', {'unknown': True})
            and terminal.get('tool_exit') == 0 and terminal.get('receipt_status') == 'passed'
            and terminal.get('pins_held') is True
            and bool(terminal.get('known_pid_absence')) and all(terminal['known_pid_absence'].values())
            and bool(terminal.get('known_group_absence')) and all(terminal['known_group_absence'].values()))


def exact_rows(decisions, context, expected=4247):
    rows = [row for row in decisions if row['decision'] == 'qualified-duplicate']
    assert len(rows) == expected
    seen = set()
    for row in rows:
        relative = row['relative']
        assert relative not in seen
        seen.add(relative)
        assert protection_reason(relative, context['prefixes'], context['exact']) is None
        assert Path(row['target']) == context['root'] / relative
        assert Path(row['source']) == context['original'] / relative
        assert row['targetStat']['st_nlink'] == 1
    return rows


def validate_row(row, context):
    assert row['relative'] in context['selected']
    assert Path(row['target']) == context['root'] / row['relative']
    assert Path(row['source']) == context['original'] / row['relative']
    assert protection_reason(row['relative'], context['prefixes'], context['exact']) is None
    source = copied = None
    try:
        source = open_hashed(row['source'])
        copied = open_hashed(row['target'], require_single_link=True)
        for value, expected in ((source, row['sourceStat']), (copied, row['targetStat'])):
            assert stable_stat(value['stat']) == tuple(expected[name] for name in STAT_NAMES)
            assert value['sha256'] == row['sha256'] and value['gitBlob'] == row['gitBlob']
        assert (source['stat'].st_dev, source['stat'].st_ino) != (copied['stat'].st_dev, copied['stat'].st_ino)
        assert copied['stat'].st_blocks * 512 == row['allocatedBytes']
        return source, copied
    except BaseException:
        if copied:
            close_hashed(copied)
        if source:
            close_hashed(source)
        raise


def event(row, phase):
    return {'target': row['target'], 'phase': phase, 'sha256': row['sha256'],
            'targetIdentity': [row['targetStat']['st_dev'], row['targetStat']['st_ino']]}


def append_synced(journal, value):
    journal.write(json.dumps(value, separators=(',', ':')) + '\n')
    journal.flush()
    os.fsync(journal.fileno())


def output_forecast(reconstruction_bytes, rows, cap):
    journal_bytes = sum(len((json.dumps(event(row, phase), separators=(',', ':')) + '\n').encode())
                        for row in rows for phase in ('intent', 'unlinked-original-held'))
    total = reconstruction_bytes + journal_bytes + 8192 + 4 * M + 4096
    assert total < cap
    return {'reconstructionBytes': reconstruction_bytes, 'journalBytes': journal_bytes,
            'sealReceiptMarkerReserveBytes': 8192 + 4 * M + 4096, 'totalBytes': total}


def unlink_exact(row, journal, context):
    assert context['sealed'] is True
    context['assert_identity']()
    source, copied = validate_row(row, context)
    try:
        append_synced(journal, event(row, 'intent'))
        context['assert_identity']()
        for value in (source, copied):
            assert stable_stat(value['stat']) == stable_stat(os.fstat(value['fd']))
            assert stable_stat(value['stat']) == stable_stat(os.stat(value['name'], dir_fd=value['parent'], follow_symlinks=False))
        # Only this exact sealed target leaf is unlinked; never its original.
        os.unlink(copied['name'], dir_fd=copied['parent'])
        os.lseek(source['fd'], 0, os.SEEK_SET)
        with os.fdopen(os.dup(source['fd']), 'rb') as stream:
            assert hashlib.file_digest(stream, 'sha256').hexdigest() == row['sha256']
        assert stable_stat(source['stat']) == stable_stat(os.fstat(source['fd']))
        assert stable_stat(source['stat']) == stable_stat(os.stat(source['name'], dir_fd=source['parent'], follow_symlinks=False))
        append_synced(journal, event(row, 'unlinked-original-held'))
    finally:
        close_hashed(copied)
        close_hashed(source)


def main():
    start = time.monotonic()
    def interrupted(number, _frame):
        raise InterruptedError('owner signal ' + str(number))
    signal.signal(signal.SIGTERM, interrupted)
    signal.signal(signal.SIGINT, interrupted)
    parser = argparse.ArgumentParser()
    parser.add_argument('--plan', required=True, type=Path)
    parser.add_argument('--sha256', required=True)
    args = parser.parse_args()
    raw = args.plan.read_bytes()
    assert hashlib.sha256(raw).hexdigest() == args.sha256
    plan = json.loads(raw)
    assert plan['schema'] == 'walkthu-exact-resource-duplicate-retirement/v1'
    assert plan['release'] is True and plan['mutationAdmission'] is True
    assert plan['bounds'] == {'ownBytes': 268435456, 'otherBytes': 1073741824, 'insideBytes': 1073741824,
                              'wholeSeconds': 90, 'workSeconds': 80, 'outputBytes': 33554432, 'cpu': [0]}
    os.sched_setaffinity(0, {0})
    root = Path(plan['candidateRoot'])
    original = Path(plan['originalRoot'])
    out = Path(plan['output'])
    assert out.is_relative_to('/dev/shm') and not out.exists()
    marker = root / 'WALKTHU-UNRELATED-INPUTS-RETIRED.json'
    assert not marker.exists() and not marker.is_symlink()

    def digest(path):
        with Path(path).open('rb') as stream:
            return hashlib.file_digest(stream, 'sha256').hexdigest()

    def pin(name):
        row = plan[name]
        data = Path(row['path']).read_bytes()
        assert hashlib.sha256(data).hexdigest() == row['sha256'], name
        return json.loads(data)

    qualification, owner, terminal = pin('qualification'), pin('ownerReceipt'), pin('wholeTerminal')
    assert fixed_evidence_ok(plan, qualification, owner, terminal)
    assert digest(plan['decisions']['path']) == FIXED['decisions']
    helper = Path(plan['readonlyHelper']['path'])
    helper_bytes = helper.read_bytes()
    assert hashlib.sha256(helper_bytes).hexdigest() == FIXED['readonlyHelper']
    parsed = ast.parse(helper_bytes)
    names = {'stable_stat', 'parent_fd', 'protection_reason', 'open_hashed', 'close_hashed', 'terminal_ok'}
    selected = ast.Module(body=[node for node in parsed.body if isinstance(node, ast.FunctionDef)
                               and node.name in names], type_ignores=[])
    exec(compile(selected, str(helper), 'exec'), globals())
    protected_plan = pin('protectedPlan')
    endurance = pin('enduranceReceipt')
    assert terminal_ok(endurance, plan['protectedPlan']['sha256'])
    assert len(protected_plan['pins']) == 112
    controls, controls_plan = pin('guardControls'), pin('guardControlsPlan')
    assert controls['status'] == 'passed' and controls['actual_exit'] == 0
    assert controls['source_pre_post_held'] is True and controls['controls_expected'] == plan['guardControlCount'] == 15
    assert controls['plan_sha256'] == plan['guardControlsPlan']['sha256']
    own_path = str(Path(__file__).resolve())
    assert digest(own_path) == next(row['sha256'] for row in controls_plan['pins'] if row['path'] == own_path)
    inventory = pin('inventory')
    exact = set(inventory['protectedExact'])
    for row in protected_plan['pins']:
        path = Path(row['path'])
        if path.is_relative_to(root):
            exact.add(str(path.relative_to(root)))
    assert inventory['rootIdentity'] == [34, 363905, 16832] == plan['rootIdentity']
    assert inventory['root'] == str(root) and len(inventory['candidates']) == 4841
    assert len(inventory['protectedExact']) == 118
    assert len(exact) >= 118

    def assert_identity():
        value = root.lstat()
        assert [value.st_dev, value.st_ino, value.st_mode] == plan['rootIdentity']
        original_stat = original.lstat()
        assert [original_stat.st_dev, original_stat.st_ino, original_stat.st_mode] == plan['originalIdentity']

    def held():
        assert_identity()
        for directory, expected in ((original, plan['originalHead']), (root, plan['candidateHead'])):
            actual = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=directory, timeout=5, text=True).strip()
            assert actual == expected
        assert args.plan.read_bytes() == raw

    def epochs_absent():
        table = {}
        for directory in Path('/proc').glob('[0-9]*'):
            try:
                fields = (directory / 'stat').read_text().rsplit(') ', 1)[1].split()
                table[int(directory.name)] = {'start_ticks': fields[19], 'group': int(fields[2])}
            except (FileNotFoundError, ProcessLookupError):
                pass
        for pid, epoch in terminal['known_epochs'].items():
            assert int(pid) not in table or table[int(pid)]['start_ticks'] != str(epoch['start_ticks'])
        for group in terminal['known_group_absence']:
            assert not any(value['group'] == int(group) for value in table.values())
        for epoch in endurance['knownEpochs']:
            assert int(epoch['pid']) not in table or table[int(epoch['pid'])]['start_ticks'] != str(epoch['startTicks'])
        pid = int(endurance['outerPythonPid'])
        assert pid not in table or table[pid]['start_ticks'] != str(endurance['outerPythonStartTicks'])

    def pins_held():
        for row in protected_plan['pins']:
            assert str(Path(row['path']).resolve(strict=True)) == row['realpath']
            value = open_hashed(row['realpath'], row['identity'])
            try:
                assert value['sha256'] == row['sha256']
            finally:
                close_hashed(value)

    out.mkdir(mode=0o700)
    samples = []
    removed = 0
    failure = None
    sealed = False
    pre_pins = post_pins = False
    initial = final = None
    seal_sha = None

    def observe(stage):
        mem = {k: int(v) for k, v in (x.split() for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())}
        events = {k: int(v) for k, v in (x.split() for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())}
        conservative = sum(mem[key] for key in ('anon', 'shmem', 'kernel', 'file_dirty', 'file_writeback', 'unevictable'))
        peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024
        value = {'stage': stage, 'elapsed_s': time.monotonic() - start,
                 'memory_current': int(Path('/sys/fs/cgroup/memory.current').read_text()),
                 'memory_stat': mem, 'events': events, 'python_peak_rss': peak,
                 'free': {name: os.statvfs(name).f_bavail * os.statvfs(name).f_frsize
                          for name in ('/tmp', '/workspace', '/dev/shm')}}
        samples.append(value)
        assert peak < 256 * M and conservative + G + G < 15 * G
        assert not any(events[key] for key in ('oom', 'oom_kill', 'oom_group_kill'))
        assert value['free']['/tmp'] >= 512 * M and value['free']['/workspace'] >= 128 * M
        assert value['free']['/dev/shm'] >= 512 * M
        assert sum(path.stat().st_size for path in out.iterdir() if path.is_file()) < 32 * M
        assert time.monotonic() - start < 80 and len(samples) < 2000
        return value

    decision_bytes = Path(plan['decisions']['path']).read_bytes()
    assert hashlib.sha256(decision_bytes).hexdigest() == FIXED['decisions']
    decisions = [json.loads(line) for line in decision_bytes.splitlines()]
    assert len(decisions) == 4841
    context = {'root': root, 'original': original, 'prefixes': inventory['protectedPrefixes'],
               'exact': exact, 'sealed': False, 'assert_identity': assert_identity}
    rows = exact_rows(decisions, context)
    context['selected'] = {row['relative'] for row in rows}
    assert sum(row['allocatedBytes'] for row in rows) == 212291584
    capacity = output_forecast(Path(plan['decisions']['path']).stat().st_size, rows, 32 * M)
    try:
        held()
        epochs_absent()
        initial = observe('preflight-admission')
        conservative = sum(initial['memory_stat'][key] for key in
                           ('anon', 'shmem', 'kernel', 'file_dirty', 'file_writeback', 'unevictable'))
        assert conservative + 256 * M + G + G + 32 * M + 4096 < 15 * G
        assert initial['free']['/dev/shm'] >= 512 * M + capacity['totalBytes']
        pins_held()
        pre_pins = True
        for index, row in enumerate(rows):
            if index % 64 == 0:
                held()
                observe('all-row-revalidation')
            handles = validate_row(row, context)
            for value in handles:
                close_hashed(value)
        # Full exact decision/reconstruction bytes are durable before any unlink.
        with (out / 'reconstruction.jsonl').open('xb') as destination:
            destination.write(decision_bytes)
            destination.flush()
            os.fsync(destination.fileno())
        assert digest(out / 'reconstruction.jsonl') == FIXED['decisions']
        assert digest(plan['decisions']['path']) == FIXED['decisions']
        seal = {'schema': 'walkthu-exact-resource-retirement-seal/v1', 'planSha256': args.sha256,
                'qualificationSha256': FIXED['qualification'], 'decisionsSha256': FIXED['decisions'],
                'selectedRows': 4247, 'selectedAllocatedBytes': 212291584, 'capacityForecast': capacity}
        with (out / 'decision-seal.json').open('x') as stream:
            json.dump(seal, stream, indent=2)
            stream.write('\n')
            stream.flush()
            os.fsync(stream.fileno())
        directory_fd = os.open(out, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(directory_fd)
        finally:
            os.close(directory_fd)
        seal_sha = digest(out / 'decision-seal.json')
        sealed = context['sealed'] = True
        with (out / 'unlinks.jsonl').open('x') as journal:
            for index, row in enumerate(rows):
                if index % 64 == 0:
                    held()
                    epochs_absent()
                    observe('exact-new-duplicate-retirement')
                unlink_exact(row, journal, context)
                removed += 1
        pins_held()
        post_pins = True
        held()
        epochs_absent()
        marker_body = {'schema': 'walkthu-unrelated-partial-inputs-retired/v1',
                       'retiredUnrelatedRows': removed, 'unitGraph112PinsHeld': True,
                       'fullApplicationCheckoutRunnable': False, 'protectedUnitGraphRunnable': True,
                       'reconstruction': str(out / 'reconstruction.jsonl'), 'sha256': FIXED['decisions'],
                       'limits': 'Only exact unrelated NEW duplicate targets retired;112-pin unit graph and all protected originals/outputs retained.'}
        with marker.open('x') as stream:
            json.dump(marker_body, stream, indent=2)
            stream.write('\n')
            stream.flush()
            os.fsync(stream.fileno())
        final = observe('post-original-and-unit-graph-held')
    except BaseException as error:
        failure = repr(error)
        # Keep partial fsynced journal and every original; never extend cleanup.
        try:
            final = observe('failure-partial-evidence-preserved')
        except BaseException:
            pass
    observed_absent = 0
    for row in rows:
        try:
            Path(row['target']).lstat()
        except FileNotFoundError:
            observed_absent += 1
    passed = failure is None and sealed and removed == observed_absent == 4247 and pre_pins and post_pins
    result = {'schema': 'walkthu-exact-resource-retirement-result/v1', 'status': 'passed' if passed else 'failed',
              'failure': failure, 'planSha256': args.sha256, 'selectedRows': 4247,
              'completedOriginalHeldRows': removed, 'observedSelectedAbsentRows': observed_absent,
              'uncertainMutationRows': max(0, observed_absent - removed),
              'decisionSealSha256': seal_sha, 'preProtected112PinsHeld': pre_pins,
              'postProtected112PinsHeld': post_pins, 'initial': initial, 'final': final,
              'actualTmpFreeDeltaBytes': final['free']['/tmp'] - initial['free']['/tmp'] if initial and final else None,
              'samples': samples, 'elapsed_s': time.monotonic() - start,
              'evidenceLimits': ['Exact NEW qualified duplicate targets only; originals/old/raw/unique/cache/build/license/protected112 graph retained.',
                                 'Sampled ownership/resource evidence; no global process or allocation guarantee.',
                                 'Final name check and unlink are not an atomic inode-compare operation; exclusive owner quiescence is required.',
                                 'Host loss/SIGKILL may leave partial intent journal; reconstruct from preserved original paths and sealed hashes.',
                                 'No final source/Next build/application/physical estimator qualification implied.']}
    with (out / 'receipt.json').open('x') as stream:
        json.dump(result, stream, indent=2)
        stream.write('\n')
        stream.flush()
        os.fsync(stream.fileno())
    assert time.monotonic() - start < 85
    print(json.dumps({key: value for key, value in result.items() if key not in ('samples', 'initial', 'final')}), flush=True)
    raise SystemExit(0 if passed else 1)


if __name__ == '__main__':
    main()
