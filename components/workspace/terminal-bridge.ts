'use client';
import { useSyncExternalStore } from 'react';
export type TerminalSession = { id: string; kind: 'terminal' | 'herdr'; name: string; cwd: string; herdrSession: string; status: 'running' | 'stopped'; exitCode: number | null };
export type TerminalList = { sessions: TerminalSession[]; python: boolean; herdr: boolean; supported: boolean; defaultCwd: string };
export type TerminalSnapshot = TerminalSession & { buffer: string; seq: number };
export type TerminalEvent = { type: 'data'; id: string; token: string; seq: number; data: string } | { type: 'state'; token: string; session: TerminalSession };
declare global { interface Window { workspaceTerminal?: { request(request: Record<string, unknown>): Promise<{ ok: boolean; value?: unknown; error?: string }>; onEvent(callback: (event: TerminalEvent) => void): () => void } } }
const subscribe = () => () => {};
export function useDesktopTerminal() { return useSyncExternalStore(subscribe, () => !!window.workspaceTerminal, () => false); }
export async function terminalRequest<T>(request: Record<string, unknown>): Promise<T> {
  const bridge = window.workspaceTerminal; if (!bridge) throw new Error('Open LeetAnki Desktop to use terminal panes.');
  const result = await bridge.request(request); if (!result.ok) throw new Error(result.error || 'Terminal request failed.');
  return result.value as T;
}
