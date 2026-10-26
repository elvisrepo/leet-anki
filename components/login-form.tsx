'use client';

import { useActionState } from 'react';
import { login, type LoginResult } from '@/app/auth-actions';
import { Button } from '@/components/ui';

export function LoginForm() {
  const [state, formAction, pending] = useActionState<LoginResult, FormData>(login, undefined);

  return (
    <form action={formAction} className="space-y-4">
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-slate-200">Passcode</span>
        <input
          name="passcode"
          type="password"
          autoFocus
          autoComplete="current-password"
          className="w-full rounded-lg border border-panel-border bg-[#0b0d12] px-3 py-2 text-sm outline-none focus:border-accent"
        />
      </label>
      {state && !state.ok && <p className="text-sm text-rose-400">{state.error}</p>}
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? 'Checking…' : 'Enter'}
      </Button>
    </form>
  );
}
