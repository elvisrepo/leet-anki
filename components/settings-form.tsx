'use client';

import { useActionState } from 'react';
import { updateSettings, type UpdateSettingsResult } from '@/app/actions';
import { Button } from '@/components/ui';

const inputClass =
  'w-full rounded-lg border border-panel-border bg-[#0b0d12] px-3 py-2 text-sm outline-none focus:border-accent';

const TIMEZONE_GROUPS: { label: string; zones: { value: string; label: string }[] }[] = [
  {
    label: 'UTC−10:00 · Hawaii',
    zones: [{ value: 'Pacific/Honolulu', label: 'Honolulu' }],
  },
  {
    label: 'UTC−08:00 · US Pacific (PT)',
    zones: [{ value: 'America/Los_Angeles', label: 'Los Angeles / Seattle / Vancouver' }],
  },
  {
    label: 'UTC−07:00 · US Mountain (MT)',
    zones: [
      { value: 'America/Denver', label: 'Denver / Salt Lake City' },
      { value: 'America/Phoenix', label: 'Phoenix (no DST)' },
    ],
  },
  {
    label: 'UTC−06:00 · US Central (CT)',
    zones: [
      { value: 'America/Chicago', label: 'Chicago / Dallas' },
      { value: 'America/Mexico_City', label: 'Mexico City' },
    ],
  },
  {
    label: 'UTC−05:00 · US Eastern (ET)',
    zones: [
      { value: 'America/New_York', label: 'New York / Toronto' },
      { value: 'America/Bogota', label: 'Bogotá' },
    ],
  },
  {
    label: 'UTC−03:00 · South America East',
    zones: [
      { value: 'America/Sao_Paulo', label: 'São Paulo' },
      { value: 'America/Argentina/Buenos_Aires', label: 'Buenos Aires' },
    ],
  },
  {
    label: 'UTC+00:00 · UK / Portugal',
    zones: [
      { value: 'Europe/London', label: 'London / Dublin' },
      { value: 'Europe/Lisbon', label: 'Lisbon' },
      { value: 'Africa/Casablanca', label: 'Casablanca' },
    ],
  },
  {
    label: 'UTC+01:00 · Central Europe (CET)',
    zones: [
      { value: 'Europe/Paris', label: 'Paris (CET)' },
      { value: 'Europe/Berlin', label: 'Berlin' },
      { value: 'Europe/Madrid', label: 'Madrid' },
      { value: 'Europe/Rome', label: 'Rome' },
      { value: 'Europe/Amsterdam', label: 'Amsterdam' },
      { value: 'Europe/Brussels', label: 'Brussels' },
      { value: 'Europe/Vienna', label: 'Vienna' },
      { value: 'Europe/Zurich', label: 'Zurich' },
      { value: 'Europe/Prague', label: 'Prague' },
      { value: 'Europe/Warsaw', label: 'Warsaw' },
      { value: 'Europe/Budapest', label: 'Budapest' },
      { value: 'Europe/Stockholm', label: 'Stockholm' },
      { value: 'Europe/Oslo', label: 'Oslo' },
      { value: 'Europe/Copenhagen', label: 'Copenhagen' },
      { value: 'Africa/Lagos', label: 'Lagos' },
    ],
  },
  {
    label: 'UTC+02:00 · Eastern Europe',
    zones: [
      { value: 'Europe/Athens', label: 'Athens' },
      { value: 'Europe/Helsinki', label: 'Helsinki' },
      { value: 'Europe/Bucharest', label: 'Bucharest' },
      { value: 'Europe/Sofia', label: 'Sofia' },
      { value: 'Europe/Kyiv', label: 'Kyiv' },
      { value: 'Europe/Istanbul', label: 'Istanbul' },
      { value: 'Asia/Jerusalem', label: 'Jerusalem' },
      { value: 'Africa/Johannesburg', label: 'Johannesburg' },
    ],
  },
  {
    label: 'UTC+03:00 · Moscow / Riyadh',
    zones: [
      { value: 'Europe/Moscow', label: 'Moscow' },
      { value: 'Asia/Riyadh', label: 'Riyadh' },
    ],
  },
  {
    label: 'UTC+04:00 · Gulf',
    zones: [{ value: 'Asia/Dubai', label: 'Dubai' }],
  },
  {
    label: 'UTC+05:30 · India (IST)',
    zones: [{ value: 'Asia/Kolkata', label: 'Mumbai / New Delhi' }],
  },
  {
    label: 'UTC+07:00 · Southeast Asia',
    zones: [
      { value: 'Asia/Bangkok', label: 'Bangkok' },
      { value: 'Asia/Jakarta', label: 'Jakarta' },
      { value: 'Asia/Ho_Chi_Minh', label: 'Ho Chi Minh City' },
    ],
  },
  {
    label: 'UTC+08:00 · China / Singapore',
    zones: [
      { value: 'Asia/Singapore', label: 'Singapore' },
      { value: 'Asia/Shanghai', label: 'Shanghai' },
      { value: 'Asia/Hong_Kong', label: 'Hong Kong' },
      { value: 'Asia/Taipei', label: 'Taipei' },
      { value: 'Australia/Perth', label: 'Perth' },
    ],
  },
  {
    label: 'UTC+09:00 · Japan / Korea',
    zones: [
      { value: 'Asia/Tokyo', label: 'Tokyo' },
      { value: 'Asia/Seoul', label: 'Seoul' },
    ],
  },
  {
    label: 'UTC+10:00 · Australia East',
    zones: [
      { value: 'Australia/Sydney', label: 'Sydney / Melbourne' },
      { value: 'Australia/Brisbane', label: 'Brisbane (no DST)' },
    ],
  },
  {
    label: 'UTC+12:00 · New Zealand',
    zones: [{ value: 'Pacific/Auckland', label: 'Auckland' }],
  },
];

export function SettingsForm({
  initial,
}: {
  initial: {
    timezone: string;
    dailyNewTarget: number;
    dailyReviewCap: number;
    scheduler: 'ladder' | 'sm2';
  };
}) {
  const [state, formAction, pending] = useActionState<
    UpdateSettingsResult | undefined,
    FormData
  >(async (_prev, formData) => updateSettings(formData), undefined);

  const knownZones = TIMEZONE_GROUPS.flatMap((g) => g.zones);
  const currentIsKnown = knownZones.some((z) => z.value === initial.timezone);

  return (
    <form action={formAction} className="space-y-5">
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-slate-200">Timezone</span>
        <select name="timezone" defaultValue={initial.timezone} className={inputClass}>
          {!currentIsKnown && (
            <option value={initial.timezone}>{initial.timezone} (current)</option>
          )}
          {TIMEZONE_GROUPS.map((group) => (
            <optgroup key={group.label} label={group.label}>
              {group.zones.map((zone) => (
                <option key={zone.value} value={zone.value}>
                  {zone.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <span className="mt-1 block text-xs text-muted">
          Your study day rolls over at midnight in this timezone.
        </span>
      </label>

      <label className="block">
        <span className="mb-1 block text-sm font-medium text-slate-200">Scheduler</span>
        <select name="scheduler" defaultValue={initial.scheduler} className={inputClass}>
          <option value="ladder">Ladder (v1 default)</option>
          <option value="sm2">SM-2 (ease factor)</option>
        </select>
        <span className="mt-1 block text-xs text-muted">
          Ladder: interval ladders per outcome, indexed by success streak. SM-2: classic ease
          factor that adapts per problem (verified fails reset to 1 day). Switching is safe —
          existing review dates stay, and SM-2 state is backfilled from your streak history.
        </span>
      </label>

      <div className="grid gap-5 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-slate-200">New problems per day</span>
          <input
            name="dailyNewTarget"
            type="number"
            min={0}
            max={50}
            defaultValue={initial.dailyNewTarget}
            className={inputClass}
          />
          <span className="mt-1 block text-xs text-muted">
            How many unsolved problems to suggest each day.
          </span>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-slate-200">Daily review cap</span>
          <input
            name="dailyReviewCap"
            type="number"
            min={1}
            max={200}
            defaultValue={initial.dailyReviewCap}
            className={inputClass}
          />
          <span className="mt-1 block text-xs text-muted">
            Maximum reviews shown in one session.
          </span>
        </label>
      </div>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Save settings'}
        </Button>
        {state?.ok && <span className="text-sm text-emerald-400">Saved.</span>}
        {state && !state.ok && <span className="text-sm text-rose-400">{state.error}</span>}
      </div>
    </form>
  );
}
