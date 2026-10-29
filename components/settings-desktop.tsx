'use client';

import { useSyncExternalStore } from 'react';
import { SettingsHealth } from './settings-health';
const subscribe = () => () => {};
const browserAgent = () => navigator.userAgent;

export function SettingsDesktop({ version, build }: { version: string; build: string | null }) {
  const agent = useSyncExternalStore(subscribe, browserAgent, () => '');
  const electron = /Electron\/([\d.]+)/.exec(agent)?.[1];
  const chromium = /Chrome\/([\d.]+)/.exec(agent)?.[1];
  return <div className="space-y-6" data-testid="settings-desktop">
    <div><h2 className="text-xl font-semibold text-white">Desktop app</h2><p className="mt-1.5 text-sm text-muted">Versions, local updates, and recovery.</p></div>
    <SettingsHealth desktop={Boolean(electron)} />
    <div className="rounded-xl border border-panel-border bg-panel p-5 sm:p-6">
      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[140px_minmax(0,1fr)]">
        <dt className="text-muted">App version</dt><dd>{version}</dd>
        <dt className="text-muted">Running build</dt><dd className="break-all">{build || 'Development'}</dd>
        {electron && <><dt className="text-muted">Electron</dt><dd>{electron}</dd><dt className="text-muted">Chromium</dt><dd>{chromium}</dd></>}
      </dl>
    </div>
    <div className="rounded-xl border border-panel-border bg-panel p-5 sm:p-6">
      <h3 className="font-medium text-white">Updates & recovery</h3>
      <p className="mt-2 text-sm leading-relaxed text-muted">Build the code in your project folder for daily use. A successful update retains the previous web app build, so you can select it again if needed. Your current workspace stays open while the update builds.</p>
      {electron ? <a href="leetanki-desktop://updates" target="_blank" rel="noopener" className="mt-5 inline-flex rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white outline-none hover:bg-accent/90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background">Open desktop updates</a>
        : <p className="mt-4 text-sm text-accent">Open LeetAnki Desktop to manage local releases.</p>}
      <p className="mt-4 text-xs leading-relaxed text-muted">This source-based installation does not download repository changes or upgrade Electron/Chromium automatically. Rollback switches the built web app, and keeps your database, media, native desktop files, workers and dependencies in place. Reopen the app to load a selected release.</p>
    </div>
  </div>;
}
