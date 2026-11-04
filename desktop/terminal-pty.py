"""A POSIX PTY worker. JSON lines carry input/resize; terminal bytes never become HTML."""
import base64
import codecs
import errno
import fcntl
import json
import os
import pty
import select
import signal
import struct
import sys
import termios

config = json.loads(sys.argv[1])
pid, master = pty.fork()
if pid == 0:
    os.chdir(config['cwd'])
    os.execvpe(config['command'], config['args'], os.environ)

fcntl.ioctl(master, termios.TIOCSWINSZ, struct.pack('HHHH', config['rows'], config['cols'], 0, 0))

def terminate(signum=signal.SIGHUP):
    groups = {pid}
    try:
        groups.add(os.tcgetpgrp(master))
    except OSError:
        pass
    # Shell jobs may own separate process groups; stop all jobs in this PTY session.
    if os.path.isdir('/proc'):
        for name in os.listdir('/proc'):
            if name.isdigit():
                try:
                    if os.getsid(int(name)) == pid:
                        groups.add(os.getpgid(int(name)))
                except ProcessLookupError:
                    pass
                except PermissionError:
                    pass
    for group in groups:
        if group > 1:
            try:
                os.killpg(group, signum)
            except ProcessLookupError:
                pass
            except PermissionError:
                pass


def shutdown(_sig, _frame):
    terminate(signal.SIGKILL)
    os._exit(0)


signal.signal(signal.SIGTERM, shutdown)
signal.signal(signal.SIGINT, shutdown)
os.set_blocking(master, False)
os.set_blocking(0, False)
control = b''
pending = b''
decoder = codecs.getincrementaldecoder('utf-8')('replace')


def emit(value):
    sys.stdout.write(json.dumps(value, ensure_ascii=True) + '\n')
    sys.stdout.flush()


try:
    while True:
        readable, writable, _ = select.select([master] + ([0] if len(pending) < 1024 * 1024 else []), [master] if pending else [], [])
        if 0 in readable:
            chunk = os.read(0, 65536)
            if not chunk:
                terminate(signal.SIGKILL)
                break
            control += chunk
            while b'\n' in control:
                line, control = control.split(b'\n', 1)
                command = json.loads(line)
                if command['type'] == 'input':
                    pending += base64.b64decode(command['data'])
                elif command['type'] == 'resize':
                    fcntl.ioctl(master, termios.TIOCSWINSZ, struct.pack('HHHH', command['rows'], command['cols'], 0, 0))
                    try:
                        foreground = os.tcgetpgrp(master)
                        if foreground > 1:
                            os.killpg(foreground, signal.SIGWINCH)
                    except ProcessLookupError:
                        pass
        if master in writable and pending:
            pending = pending[os.write(master, pending):]
        if master in readable:
            try:
                chunk = os.read(master, 65536)
            except OSError as error:
                if error.errno == errno.EIO:
                    break
                raise
            if not chunk:
                break
            text = decoder.decode(chunk)
            if text:
                emit({'type': 'data', 'data': text})
    rest = decoder.decode(b'', final=True)
    if rest:
        emit({'type': 'data', 'data': rest})
    _, status = os.waitpid(pid, 0)
    emit({'type': 'exit', 'code': os.waitstatus_to_exitcode(status)})
finally:
    terminate(signal.SIGKILL)
    os.close(master)
