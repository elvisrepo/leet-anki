import type { Metadata } from 'next';
import { FocusPage } from '@/components/focus/page';
export const metadata: Metadata = { title: 'Focus' };
export default function Page() { return <FocusPage />; }
