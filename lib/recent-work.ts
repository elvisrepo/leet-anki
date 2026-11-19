import { sql } from 'drizzle-orm';
import { db } from './db/client';

export interface RecentWorkItem {
  kind: 'practice' | 'study' | 'writing';
  label: string;
  title: string;
  detail: string;
  href: string;
}

/** Small saved-metadata queries; never load code, blocks, scenes, or file bytes. */
export async function getRecentWork(): Promise<RecentWorkItem[]> {
  const [practice, study, writing] = await Promise.all([
    db.execute<{ slug: string; title: string; track: string; touched: number }>(sql`
      select p.slug, p.title, p.track, extract(epoch from recent.touched)::float8 as touched from problems p
      join (
        select problem_id, max(touched) as touched from (
          select problem_id, updated_at as touched from problem_code where length(trim(code)) > 0
          union all
          select problem_id, updated_at from design_boards
          where jsonb_typeof(scene->'elements') = 'array' and scene->'elements' <> '[]'::jsonb
          union all
          select problem_id, updated_at from problem_solution_notes where blocks <> '[]'::jsonb
          union all
          select problem_id, attempted_at from attempts
        ) saved group by problem_id
      ) recent on recent.problem_id = p.id
      order by recent.touched desc, p.id limit 1
    `),
    db.execute<{ id: string; title: string; kind: string; unit: string; chapter: string; page: number; seconds: number; video: string | null; touched: number }>(sql`
      select r.id, r.title, r.kind, u.id as unit, u.title as chapter,
        u.last_page as page, u.last_seconds as seconds, u.last_video_id as video,
        extract(epoch from u.updated_at)::float8 as touched
      from study_resources r join study_units u on u.id = r.last_unit_id and u.resource_id = r.id
      where r.deleted_at is null and u.deleted_at is null and r.kind <> 'topic'
        and not exists (select 1 from study_resources parent where parent.id = r.topic_id and parent.deleted_at is not null)
      order by u.updated_at desc, r.id limit 1
    `),
    db.execute<{ id: string; title: string; kind: string; entry_date: string | null; touched: number }>(sql`
      select id, title, kind, entry_date, extract(epoch from updated_at)::float8 as touched from (
        select id, title, 'note' as kind, null::text as entry_date, updated_at from knowledge_notes where deleted_at is null
        union all
        select id::text, coalesce(nullif(trim(title), ''), 'Daily journal'), 'journal', entry_date::text, updated_at
        from journal_entries where deleted_at is null and blocks <> '[]'::jsonb
      ) documents order by updated_at desc, kind, id limit 1
    `),
  ]);
  const items: (RecentWorkItem & { touched: number })[] = [];
  if (practice[0]) {
    const row = practice[0];
    items.push({ kind: 'practice', label: 'Practice', title: row.title, detail: row.track === 'design' ? 'System design' : 'Coding practice', href: `/problems/${encodeURIComponent(row.slug)}/${row.track === 'design' ? 'design' : 'solve'}`, touched: row.touched });
  }
  if (study[0]) {
    const row = study[0], params = new URLSearchParams({ unit: row.unit });
    if (row.kind === 'pdf') params.set('page', String(row.page));
    if (row.kind === 'youtube') { params.set('t', String(row.seconds)); if (row.video) params.set('video', row.video); }
    const position = row.kind === 'pdf' ? `Page ${row.page}` : row.kind === 'youtube' ? `${Math.floor(row.seconds / 60)}:${String(row.seconds % 60).padStart(2, '0')}` : row.chapter;
    items.push({ kind: 'study', label: 'Study', title: row.title, detail: position, href: `/study/${encodeURIComponent(row.id)}?${params}`, touched: row.touched });
  }
  if (writing[0]) {
    const row = writing[0], journal = row.kind === 'journal';
    items.push({ kind: 'writing', label: journal ? 'Journal' : 'Notes', title: row.title.trim() || 'Untitled note', detail: journal ? row.entry_date! : 'Continue writing', href: `/${journal ? 'journal' : 'notes'}/${encodeURIComponent(row.id)}`, touched: row.touched });
  }
  return items.sort((a, b) => b.touched - a.touched).map(({ kind, label, title, detail, href }) => ({ kind, label, title, detail, href }));
}
