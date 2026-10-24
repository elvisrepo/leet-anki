import { redirect } from 'next/navigation';
import { ProblemCatalog } from '@/components/problem-catalog';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Coding practice' };

export default async function ProblemsPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  // Preserve bookmarks to the former mixed catalog's system-design topic.
  const topic = Array.isArray(sp.topic) ? sp.topic[0] : sp.topic;
  if (topic === 'system-design') {
    const query = new URLSearchParams();
    for (const [key, raw] of Object.entries(sp)) {
      const value = Array.isArray(raw) ? raw[0] : raw;
      if (key !== 'list' && value) query.set(key, value);
    }
    redirect(`/system-design?${query}`);
  }
  return <ProblemCatalog searchParams={Promise.resolve(sp)} track="dsa" />;
}
