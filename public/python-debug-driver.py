"""Replay-based Python debugger driver used by public/python-debug-worker.js.

Python cannot be suspended in the middle of `exec` without OS threads, so every
resume replays the program from the start and skips the stops already visited.
For the small deterministic scripts solved in this app that behaves like a
normal debugger: breakpoints, stepping, stack frames, and locals all come from
the live interpreter. Output produced while replaying is discarded.

The worker exposes api_run / api_start / api_command, each returning JSON.
"""

import contextlib
import io
import json
import sys

FILE = 'solution.py'
FRAME_LIMIT = 50
LOCAL_LIMIT = 200
REPR_LIMIT = 300

_SESSION = None


class _Pause(BaseException):
    def __init__(self, payload):
        super().__init__('paused')
        self.payload = payload


class _Writer:
    def __init__(self, session):
        self._session = session

    def write(self, text):
        if self._session.capturing:
            self._session.buffer.write(text)
        return len(text)

    def flush(self):
        pass


def _repr(value):
    try:
        text = repr(value)
    except BaseException:
        return '<unrepresentable>'
    if len(text) > REPR_LIMIT:
        return text[: REPR_LIMIT - 3] + '...'
    return text


def _depth(frame):
    depth = 0
    while frame is not None and frame.f_code.co_filename == FILE:
        depth += 1
        frame = frame.f_back
    return depth


def _stack(frame):
    frames = []
    while frame is not None and frame.f_code.co_filename == FILE and len(frames) < FRAME_LIMIT:
        locals_ = []
        try:
            items = list(frame.f_locals.items())
        except BaseException:
            items = []
        for name, value in items[:LOCAL_LIMIT]:
            locals_.append(
                {'name': str(name), 'value': _repr(value), 'type': type(value).__name__}
            )
        frames.append(
            {'function': frame.f_code.co_name, 'line': frame.f_lineno, 'locals': locals_}
        )
        frame = frame.f_back
    return frames


def _user_tracebacks(exc):
    frames = []
    tb = exc.__traceback__
    while tb is not None:
        if tb.tb_frame.f_code.co_filename == FILE:
            frames.append(tb)
        tb = tb.tb_next
    return frames


def _format_exception(exc, code):
    frames = _user_tracebacks(exc)
    source = code.splitlines()
    lines = ['Traceback (most recent call last):']
    for tb in frames:
        lineno = tb.tb_lineno
        lines.append('  File "%s", line %s, in %s' % (FILE, lineno, tb.tb_frame.f_code.co_name))
        if 0 < lineno <= len(source):
            lines.append('    ' + source[lineno - 1].strip())
    lines.append('%s: %s' % (type(exc).__name__, exc))
    line = frames[-1].tb_lineno if frames else None
    return line, '%s: %s' % (type(exc).__name__, exc), '\n'.join(lines)


class Session:
    def __init__(self, code, breakpoints):
        self.code = code
        self.breakpoints = set()
        for value in breakpoints:
            try:
                line = int(value)
            except (TypeError, ValueError):
                continue
            if line > 0:
                self.breakpoints.add(line)
        self.buffer = io.StringIO()
        self.capturing = True
        self.writer = _Writer(self)
        self.trail = []
        self.trail_index = 0
        self.reached = True
        self.policy = {'kind': 'breakpoint'}
        self.pause_depth = 0

    def take_output(self):
        text = self.buffer.getvalue()
        self.buffer.seek(0)
        self.buffer.truncate(0)
        return text

    def candidate(self, policy, frame, lineno):
        kind = policy['kind']
        if kind == 'breakpoint':
            return lineno in self.breakpoints
        if kind == 'over':
            return _depth(frame) <= policy['depth']
        if kind == 'out':
            return _depth(frame) < policy['depth']
        return True

    def trace(self, frame, event, arg):
        if frame.f_code.co_filename != FILE:
            return None
        if event == 'line':
            lineno = frame.f_lineno
            if not self.reached:
                if self.candidate(self.trail[self.trail_index], frame, lineno):
                    self.trail_index += 1
                    if self.trail_index >= len(self.trail):
                        self.reached = True
                        self.take_output()
                        self.capturing = True
                return self.trace
            if self.candidate(self.policy, frame, lineno):
                policy = dict(self.policy)
                self.trail.append(policy)
                self.reached = False
                self.pause_depth = _depth(frame)
                self.capturing = False
                raise _Pause(
                    {
                        'kind': 'paused',
                        'reason': 'breakpoint' if policy['kind'] == 'breakpoint' else 'step',
                        'line': lineno,
                        'frames': _stack(frame),
                        'output': self.take_output(),
                    }
                )
        return self.trace


def _exec(session, action, trace=True):
    if action is None:
        session.reached = True
        session.trail = []
        session.trail_index = 0
        session.policy = {'kind': 'breakpoint'}
        session.capturing = True
        session.take_output()
    else:
        depth = session.pause_depth
        if action == 'continue':
            session.policy = {'kind': 'breakpoint'}
        elif action == 'over':
            session.policy = {'kind': 'over', 'depth': depth}
        elif action == 'into':
            session.policy = {'kind': 'into'}
        elif action == 'out':
            session.policy = {'kind': 'out', 'depth': depth}
        else:
            return {'kind': 'stopped'}
        session.reached = False
        session.trail_index = 0
        session.capturing = False
        session.take_output()

    try:
        code_obj = compile(session.code, FILE, 'exec')
    except SyntaxError as exc:
        message = 'SyntaxError: %s (line %s)' % (exc.msg, exc.lineno or '?')
        return {
            'kind': 'finished',
            'ok': False,
            'output': session.take_output(),
            'error': message,
            'traceback': message,
            'line': exc.lineno or 0,
        }

    globals_ = {'__name__': '__main__'}
    try:
        if trace:
            sys.settrace(session.trace)
        with contextlib.redirect_stdout(session.writer), contextlib.redirect_stderr(session.writer):
            exec(code_obj, globals_)
    except _Pause as pause:
        return pause.payload
    except BaseException as exc:
        line, error, traceback_text = _format_exception(exc, session.code)
        return {
            'kind': 'finished',
            'ok': False,
            'output': session.take_output(),
            'error': error,
            'traceback': traceback_text,
            'line': line,
        }
    finally:
        sys.settrace(None)
    return {'kind': 'finished', 'ok': True, 'output': session.take_output()}


def _dump(payload):
    return json.dumps(payload, ensure_ascii=False)


def api_run(code):
    return _dump(_exec(Session(code, []), None, trace=False))


def api_start(code, breakpoints_json):
    global _SESSION
    try:
        breakpoints = json.loads(breakpoints_json)
        if not isinstance(breakpoints, list):
            breakpoints = []
    except ValueError:
        breakpoints = []
    _SESSION = Session(code, breakpoints)
    return _dump(_exec(_SESSION, None))


def api_command(action):
    global _SESSION
    if _SESSION is None:
        return _dump({'kind': 'stopped'})
    if action == 'stop':
        _SESSION = None
        return _dump({'kind': 'stopped'})
    return _dump(_exec(_SESSION, action))


def _selftest():
    code = (
        'def add(a, b):\n'
        '    total = a + b\n'
        '    return total\n'
        '\n'
        'print(add(2, 3))\n'
        "print('done')\n"
    )
    session = Session(code, [2])
    paused = _exec(session, None)
    assert paused['kind'] == 'paused', paused
    assert paused['line'] == 2, paused
    assert paused['frames'][0]['function'] == 'add', paused
    assert {'name': 'a', 'value': '2', 'type': 'int'} in paused['frames'][0]['locals'], paused
    assert paused['output'] == '', paused

    paused = _exec(session, 'over')
    assert paused['line'] == 3, paused
    assert paused['reason'] == 'step', paused
    assert paused['output'] == '', paused
    assert any(local['name'] == 'total' and local['value'] == '5' for local in paused['frames'][0]['locals']), paused

    paused = _exec(session, 'over')
    assert paused['line'] == 6, paused
    assert paused['output'] == '5\n', paused
    finished = _exec(session, 'over')
    assert finished['kind'] == 'finished' and finished['ok'], finished
    assert finished['output'] == 'done\n', finished

    session = Session(code, [5])
    assert _exec(session, None)['line'] == 5
    into = _exec(session, 'into')
    assert into['line'] == 2 and into['frames'][0]['function'] == 'add', into

    out = _exec(session, 'out')
    assert out['line'] == 6 and out['frames'][0]['function'] == '<module>', out

    helper = (
        'def double(x):\n'
        '    y = x * 2\n'
        '    return y\n'
        '\n'
        'value = 3\n'
        'print(double(value))\n'
        "print('end')\n"
    )
    session = Session(helper, [6])
    assert _exec(session, None)['line'] == 6
    assert _exec(session, 'into')['line'] == 2
    out = _exec(session, 'out')
    assert out['line'] == 7, out
    assert out['output'] == '6\n', out
    tail = _exec(session, 'continue')
    assert tail['kind'] == 'finished' and tail['output'] == 'end\n', tail

    loop = (
        'total = 0\n'
        'for n in range(3):\n'
        '    total += n\n'
        'print(total)\n'
    )
    session = Session(loop, [3])
    first = _exec(session, None)
    assert first['line'] == 3, first
    second = _exec(session, 'continue')
    assert second['line'] == 3, second
    third = _exec(session, 'continue')
    assert third['line'] == 3, third
    done = _exec(session, 'continue')
    assert done['kind'] == 'finished' and done['output'] == '3\n', done

    broken = "print('before')\n1 / 0\n"
    failed = _exec(Session(broken, []), None)
    assert failed['kind'] == 'finished' and not failed['ok'], failed
    assert failed['line'] == 2, failed
    assert 'ZeroDivisionError' in failed['error'], failed
    assert failed['output'] == 'before\n', failed

    syntax = _exec(Session('def broken(:\n    pass\n', []), None)
    assert syntax['kind'] == 'finished' and not syntax['ok'], syntax

    no_breakpoints = _exec(Session("print('plain')\n", []), None)
    assert no_breakpoints == {'kind': 'finished', 'ok': True, 'output': 'plain\n'}, no_breakpoints
    assert _exec(Session("print('plain')\n", []), None, trace=False) == no_breakpoints

    print('python-debug-driver: all checks passed')


if __name__ == '__main__' and '--selftest' in sys.argv:
    _selftest()
