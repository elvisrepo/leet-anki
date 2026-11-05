import { DocsArticle } from '@/components/docs/article';
import { DOC_PAGES, findDocPage } from '@/lib/docs-catalog';
export const dynamicParams = false;
export function generateStaticParams() { return DOC_PAGES.filter(page => page.slug !== 'overview').map(page => ({ slug: page.slug })); }
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const page = findDocPage((await params).slug); return { title: page?.title ?? 'Documentation', description: page?.description };
}
export default async function DocumentationGuidePage({ params }: { params: Promise<{ slug: string }> }) { return <DocsArticle slug={(await params).slug} />; }
