import { expect, it } from 'vitest';
import { readDesignLayout } from '../lib/design-dock-layout';
const panel = (id: string) => ({ id, contentComponent: 'design', params: { id } });
const valid = { version: 1, problemId: 7, layout: { grid: { root: { type: 'branch', data: [], size: 0 }, width: 1000, height: 700, orientation: 'HORIZONTAL' }, panels: { framework: panel('framework'), board: panel('board'), browser: panel('browser'), 'terminal:12345678-1234-4234-8234-123456789abc': panel('terminal:12345678-1234-4234-8234-123456789abc') } } };
it('restores design panes and terminals only for the matching problem and workspace', () => {
  expect(readDesignLayout(valid, 7)).toEqual(valid);
  expect(readDesignLayout(valid, 8)).toBeNull();
  expect(readDesignLayout({ ...valid, version: 2 }, 7)).toBeNull();
  expect(readDesignLayout({ ...valid, layout: { ...valid.layout, panels: { framework: null } } }, 7)).toBeNull();
  expect(readDesignLayout({ ...valid, layout: { ...valid.layout, panels: { framework: { ...panel('framework'), contentComponent: 'practice' } } } }, 7)).toBeNull();
  expect(readDesignLayout({ ...valid, layout: { ...valid.layout, panels: { code: panel('code') } } }, 7)).toBeNull();
  expect(readDesignLayout({ ...valid, layout: { ...valid.layout, panels: { review: panel('board') } } }, 7)).toBeNull();
  expect(readDesignLayout({ ...valid, layout: { ...valid.layout, popoutGroups: [{}] } }, 7)).toBeNull();
});
