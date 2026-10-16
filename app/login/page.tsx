import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/login-form';
import { Card } from '@/components/ui';

// Reads process.env.APP_PASSCODE at request time — must not be statically baked.
export const dynamic = 'force-dynamic';

export const metadata = { title: 'Log in' };

export default function LoginPage() {
  if (!process.env.APP_PASSCODE) redirect('/');

  return (
    <div className="mx-auto mt-16 max-w-sm">
      <Card>
        <h1 className="mb-1 text-lg font-semibold text-white">
          leet<span className="text-accent">anki</span>
        </h1>
        <p className="mb-5 text-sm text-muted">Enter the passcode to continue.</p>
        <LoginForm />
      </Card>
    </div>
  );
}
