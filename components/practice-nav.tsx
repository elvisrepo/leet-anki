import Link from 'next/link';
import { SectionTabs } from './section-tabs';

export function PracticeNav({ active }: { active: 'coding' | 'design' | 'behavioral' | 'review' }) {
  return <SectionTabs label="Practice sections" activeKey={active} wrap>
    {[
      { id: 'coding', href: '/problems', label: 'Coding' },
      { id: 'design', href: '/system-design', label: 'System Design' },
      { id: 'behavioral', href: '/behavioral', label: 'Behavioral' },
      { id: 'review', href: '/review', label: 'Problem reviews' },
    ].map((item) => <Link key={item.id} href={item.href} aria-current={active === item.id ? 'page' : undefined}>{item.label}</Link>)}
  </SectionTabs>;
}
