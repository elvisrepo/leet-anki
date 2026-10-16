import { describe, expect, it } from 'vitest';
import { classifyTopic, TOPIC_STATE_LABELS } from '../lib/roadmap';

describe('classifyTopic', () => {
  it('is not_started when nothing has been attempted', () => {
    expect(classifyTopic({ total: 9, solved: 0, started: 0 })).toBe('not_started');
  });

  it('is in_progress when attempts exist but nothing is solved', () => {
    expect(classifyTopic({ total: 9, solved: 0, started: 3 })).toBe('in_progress');
  });

  it('is in_progress when some problems are solved', () => {
    expect(classifyTopic({ total: 9, solved: 4, started: 7 })).toBe('in_progress');
  });

  it('is complete only when every problem is solved', () => {
    expect(classifyTopic({ total: 9, solved: 9, started: 9 })).toBe('complete');
    expect(classifyTopic({ total: 9, solved: 8, started: 9 })).toBe('in_progress');
  });

  it('treats an empty topic as not_started, never complete', () => {
    expect(classifyTopic({ total: 0, solved: 0, started: 0 })).toBe('not_started');
  });

  it('has a label for every state', () => {
    expect(Object.keys(TOPIC_STATE_LABELS).sort()).toEqual([
      'complete',
      'in_progress',
      'not_started',
    ]);
  });
});
