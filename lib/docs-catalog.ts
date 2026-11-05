export const DOC_GROUPS = ['Start here', 'Learn & practice', 'Your workspace', 'Reference'] as const;
export type DocGroup = typeof DOC_GROUPS[number];
export const DOC_PAGES = [
  { slug: 'overview', title: 'What is LeetAnki?', group: 'Start here', description: 'Understand the app and choose where to start.' },
  { slug: 'getting-started', title: 'Your first session', group: 'Start here', description: 'A practical walkthrough from practice to notes and review.' },
  { slug: 'coding-practice', title: 'Coding practice', group: 'Learn & practice', description: 'Problems, Python, drawings, attempts, and learning from mistakes.' },
  { slug: 'system-design', title: 'System design', group: 'Learn & practice', description: 'Work through the runbook, sketch a design, and review decisions.' },
  { slug: 'behavioral', title: 'Behavioral preparation', group: 'Learn & practice', description: 'Build a story bank, rehearse answers, and review recordings.' },
  { slug: 'study', title: 'Study topics & materials', group: 'Learn & practice', description: 'Learn from PDFs, YouTube, Google documents, and web sources.' },
  { slug: 'notes', title: 'Notes, blocks & connections', group: 'Learn & practice', description: 'Write, organize, link, search, and recover your notes.' },
  { slug: 'recall-cards', title: 'Recall cards & reviews', group: 'Learn & practice', description: 'Create useful questions, organize decks, and review with spaced repetition.' },
  { slug: 'journal', title: 'Journal', group: 'Learn & practice', description: 'Keep daily reflections and connect them to your learning.' },
  { slug: 'board', title: 'Board, projects & tasks', group: 'Your workspace', description: 'Plan larger goals, move task cards, and choose work for Focus.' },
  { slug: 'focus', title: 'Focus & workday review', group: 'Your workspace', description: 'Plan tasks, work without a visible timer, take breaks, and review your day.' },
  { slug: 'panes-and-layouts', title: 'Panes & saved layouts', group: 'Your workspace', description: 'Split, move, stack, maximize, close, and restore panes.' },
  { slug: 'desktop-browser', title: 'Desktop browser & capture', group: 'Your workspace', description: 'Browse beside your work and save useful passages with their sources.' },
  { slug: 'terminals-and-herdr', title: 'Terminals & Herdr', group: 'Your workspace', description: 'Run shells and persistent Herdr sessions inside movable panes.' },
  { slug: 'progress', title: 'Progress & analytics', group: 'Your workspace', description: 'Understand the roadmap, calendar, review queue, and your progress.' },
  { slug: 'settings-and-ai', title: 'Settings & AI insights', group: 'Reference', description: 'Set your study rhythm and understand optional AI feedback.' },
  { slug: 'backups-and-recovery', title: 'Backups, data & recovery', group: 'Reference', description: 'Know what is saved, make a backup, and restore carefully.' },
  { slug: 'shortcuts', title: 'Keyboard shortcuts', group: 'Reference', description: 'Find the shortcuts for navigation, blocks, video, browser, and terminal.' },
  { slug: 'troubleshooting', title: 'Troubleshooting & FAQ', group: 'Reference', description: 'Resolve common questions about saving, sources, panes, and sessions.' },
] as const satisfies readonly { slug: string; title: string; group: DocGroup; description: string }[];
export type DocPage = typeof DOC_PAGES[number];
export type DocSearchPage = { slug: string; title: string; group: string; description: string; text: string; sections: { id: string; title: string; text: string }[] };
export const docHref = (slug: string) => slug === 'overview' ? '/docs' : `/docs/${slug}`;
export const findDocPage = (slug: string) => DOC_PAGES.find(page => page.slug === slug);
