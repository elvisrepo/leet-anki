import { QuickCapture } from '@/components/quick-capture';
import { captureTopics } from '@/lib/quick-capture';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Quick capture' };
export default async function CapturePage() {
  return <QuickCapture topics={await captureTopics()} />;
}
