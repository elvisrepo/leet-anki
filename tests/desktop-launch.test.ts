import { describe, expect, it } from 'vitest';
import { desktopEntry, execArgument, entryValue, matchesHost, validBuild } from '../desktop/launch-config.mjs';

describe('daily desktop launcher', () => {
  it('reuses only the selected production release, never a development server', () => {
    const host = { app: 'leetanki-desktop-host', mode: 'production', build: 'release-100-abcdef12' };
    expect(matchesHost(host, host.build)).toBe(true);
    expect(matchesHost({ ...host, mode: 'development' }, host.build)).toBe(false);
    expect(matchesHost({ ...host, build: 'other' }, host.build)).toBe(false);
    expect(matchesHost({ app: 'another-app' })).toBe(false);
    expect(matchesHost(host)).toBe(true);
  });
  it('rejects release paths that escape the build directory', () => {
    expect(validBuild('release-100-abcdef12')).toBe(true);
    for (const value of ['../.next', '/tmp/release', 'release-100-abcdef12/../other', null]) expect(validBuild(value)).toBe(false);
  });
  it('generates a terminal-free entry with absolute executables and escaped desktop fields', () => {
    const entry = desktopEntry('/home/study folder', '/opt/node/bin/node', '/home/icons/app.png');
    expect(entry).toContain('Exec="/opt/node/bin/node" "/home/study folder/scripts/launch-desktop.mjs"');
    expect(entry).toContain('Path=/home/study\\sfolder');
    expect(entry).toContain('Terminal=false');
    expect(entry).toContain('StartupWMClass=LeetAnki Desktop');
    expect(() => desktopEntry('relative', '/node', '/icon')).toThrow();
    expect(() => execArgument('/tmp/a\nTerminal=true')).toThrow();
    expect(() => entryValue('/tmp/a\0b')).toThrow();
    expect(execArgument('/tmp/%f')).toBe('"/tmp/%%f"');
    expect(execArgument('/tmp/$`"\\')).toBe('"/tmp/\\\\$\\\\`\\\\"\\\\\\\\"');
  });
});
