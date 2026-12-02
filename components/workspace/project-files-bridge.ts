'use client';
import { useSyncExternalStore } from 'react';
import type { ProjectDiffMode } from '@/lib/study-dock-layout';

export type ProjectFolder = { id: string; path: string };
export type ProjectEntry = { name: string; kind: 'directory' | 'file' };
export type ProjectListing = { entries: ProjectEntry[]; limited: boolean };
export type ProjectChange = { relativePath: string; status: string; mode: ProjectDiffMode };
export type ProjectChanges = { entries: ProjectChange[]; limited: boolean };
export type ProjectSearchMode = 'open' | 'search';
export type ProjectPaths = { paths: string[]; limited: boolean };
export type ProjectSearchResult = { relativePath: string; line: number; text: string };
export type ProjectSearch = { results: ProjectSearchResult[]; limited: boolean };
export type ProjectCommit = { hash: string; author: string; date: string; refs: string; subject: string };
export type ProjectGraphRow = { graph: string; commit?: ProjectCommit };
type ProjectRequest =
  | { action: 'current' }
  | { action: 'choose'; terminalId?: string }
  | { action: 'list' | 'read'; folderId: string; relativePath: string }
  | { action: 'changes'; folderId: string }
  | { action: 'diff'; folderId: string; relativePath: string; mode: ProjectDiffMode }
  | { action: 'paths' | 'history'; folderId: string }
  | { action: 'search'; folderId: string; query: string }
  | { action: 'commit-files'; folderId: string; hash: string };

declare global {
  interface Window {
    workspaceProjectFiles?: {
      request(value: ProjectRequest): Promise<{ ok: true; value: unknown } | { ok: false; error: string }>;
      onShortcut(callback: (mode: ProjectSearchMode) => void): () => void;
    };
  }
}

const subscribe = () => () => {};
export const useDesktopProjectFiles = () => useSyncExternalStore(subscribe, () => Boolean(window.workspaceProjectFiles), () => false);

export async function projectFileRequest<T>(request: ProjectRequest): Promise<T> {
  const bridge = window.workspaceProjectFiles;
  if (!bridge) throw new Error('Open LeetAnki Desktop to browse project files.');
  const result = await bridge.request(request);
  if (!result.ok) throw new Error(result.error);
  return result.value as T;
}
