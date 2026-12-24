import { describe, expect, it } from 'vitest';
import { browserVisibility } from '../desktop/browser-visibility.mjs';

describe('browser pane visibility', () => {
  it('keeps a workspace Browser pane out of other pages', () => {
    const pane = browserVisibility(false);
    expect(pane.dock('notes')).toBe(false);
    pane.docked(true); expect(pane.visible).toBe(true); expect(pane.remembered).toBe(false);
    pane.undock(); expect(pane.visible).toBe(false);
  });
  it('follows between workspaces in either mount order, without showing on pages in between', () => {
    const pane = browserVisibility(false);
    pane.dock('notes'); pane.docked(true);
    expect(pane.dock('study')).toBe(true); // claimed before Notes released
    pane.docked(true); pane.undock(); expect(pane.visible).toBe(false);
    expect(pane.dock('practice')).toBe(true);
    pane.docked(false); pane.undock();
    expect(pane.dock('notes')).toBe(false);
  });
  it('carries a pane opened by hand into a workspace and back, unless it is closed there', () => {
    const pane = browserVisibility(false);
    pane.set(true); expect(pane.dock('notes')).toBe(true);
    pane.docked(true); pane.undock(); expect(pane.visible).toBe(true);
    pane.dock('notes'); pane.docked(true); pane.docked(false); pane.undock(); expect(pane.visible).toBe(false);
  });
  it.each([true, false])('starts Cards without the pane and restores %s afterwards', (open) => {
    const pane = browserVisibility(open);
    expect(pane.page('/cards')).toBe(true); expect(pane.visible).toBe(false);
    pane.set(true); expect(pane.page('/cards')).toBe(false); expect(pane.visible).toBe(true);
    expect(pane.page('/journal')).toBe(true); expect(pane.visible).toBe(open);
  });
  it('handles Cards next to a workspace whichever event arrives first', () => {
    const pane = browserVisibility(false);
    pane.dock('notes'); pane.docked(true); pane.page('/cards'); expect(pane.visible).toBe(false);
    pane.dock('study'); pane.page('/study/1'); pane.docked(true); expect(pane.visible).toBe(true);
    pane.undock(); expect(pane.visible).toBe(false);
  });
  it('hides everywhere once the last website tab closes', () => {
    const pane = browserVisibility(true);
    pane.dock('notes'); pane.docked(true); pane.empty(); expect(pane.visible).toBe(true);
    pane.undock(); expect(pane.visible).toBe(false);
  });
});
