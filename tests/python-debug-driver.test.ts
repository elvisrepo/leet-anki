import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

function hasPython(): boolean {
  try {
    execFileSync('python3', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

describe.skipIf(!hasPython())('python debug driver', () => {
  it('passes the breakpoint / step / traceback self-test', () => {
    const output = execFileSync('python3', ['public/python-debug-driver.py', '--selftest'], {
      encoding: 'utf8',
    });
    expect(output).toContain('python-debug-driver: all checks passed');
  });
});
