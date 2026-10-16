'use client';

import { useActionState } from 'react';
import { updateSettings, type UpdateSettingsResult } from '@/app/actions';
import { Button } from '@/components/ui';

const inputClass =
  'w-full rounded-lg border border-panel-border bg-[#0b0d12] px-3 py-2 text-sm outline-none focus:border-accent';

export function SettingsForm({
  initial,
}: {
  initial: { timezone: string; dailyNewTarget: number; dailyReviewCap: number };
}) {
  const [state, formAction, pending] = useActionState<
    UpdateSettingsResult | undefined,
    FormData
  >(async (_prev, formData) => updateSettings(formData), undefined);

  return (
    <form action={formAction} className="space-y-5">
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-slate-200">Timezone</span>
        <input name="timezone" defaultValue={initial.timezone} className={inputClass} />
        <span className="mt-1 block text-xs text-muted">
          IANA name (e.g. America/Los_Angeles). Controls when your study day rolls over.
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
