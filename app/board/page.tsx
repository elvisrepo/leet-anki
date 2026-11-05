import { Suspense } from 'react';
import type { Metadata } from 'next';
import { PlanningPage } from '@/components/planning/page';
export const metadata: Metadata = { title: 'Board' };
export default function Page() { return <Suspense fallback={<p className="text-sm text-muted">Loading Board…</p>}><PlanningPage /></Suspense>; }
