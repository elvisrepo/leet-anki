import { ProblemCatalog } from '@/components/problem-catalog';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'System Design' };

export default function SystemDesignPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <ProblemCatalog searchParams={searchParams} track="design" />;
}
