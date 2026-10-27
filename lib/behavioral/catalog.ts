import { newTextBlock, type JournalBlock } from '../journal';

export const BEHAVIORAL_SOURCES = {
  guide: 'https://www.techinterviewhandbook.org/behavioral-interview/',
  questions: 'https://www.techinterviewhandbook.org/behavioral-interview-questions/',
  rubric: 'https://www.techinterviewhandbook.org/behavioral-interview-rubrics/',
};
export const LEVELS = ['junior', 'senior', 'staff'] as const;
export type BehavioralLevel = typeof LEVELS[number];
export const FOCUS = [
  { id: 'motivation', name: 'Motivation', prompt: 'Explain why the work mattered to you and who benefited.' },
  { id: 'initiative', name: 'Initiative', prompt: 'Make your own decisions and actions clear, including what you drove without being asked.' },
  { id: 'ambiguity', name: 'Ambiguity', prompt: 'Explain what was unknown, how you gathered information, and how you chose a direction.' },
  { id: 'perseverance', name: 'Perseverance', prompt: 'Describe the obstacles, your adjustments, and what finally helped you move forward.' },
  { id: 'conflict', name: 'Conflict resolution', prompt: 'Explain the disagreement fairly and how you worked toward a useful outcome.' },
  { id: 'empathy', name: 'Empathy', prompt: 'Show how you understood others’ constraints, perspectives, and motivations.' },
  { id: 'growth', name: 'Growth', prompt: 'Name your mistakes or feedback, what you learned, and what changed afterward.' },
  { id: 'communication', name: 'Communication', prompt: 'Keep the story understandable, specific, and focused on the question.' },
] as const;
export type FocusId = typeof FOCUS[number]['id'];
export type BehavioralQuestion = { id: string; title: string; focus: FocusId[]; kind: 'experience' | 'introduction' | 'motivation'; company: string; sourceUrl: string | null; custom?: boolean };
const question = (id: string, title: string, focus: FocusId[], kind: BehavioralQuestion['kind'] = 'experience'): BehavioralQuestion => ({ id, title, focus, kind, company: '', sourceUrl: BEHAVIORAL_SOURCES.questions });
/** Original practice prompts inspired by the handbook's themes, not a scraped question bank. */
export const QUESTIONS: BehavioralQuestion[] = [
  question('introduction', 'Introduce yourself through the experiences most relevant to your next role.', ['communication', 'motivation'], 'introduction'),
  question('why-company', 'What connects this company’s work to what you want to do next?', ['motivation'], 'motivation'),
  question('next-role', 'What are you looking for in your next role, and why now?', ['motivation', 'growth'], 'motivation'),
  question('proud-project', 'Walk through a project you are proud of and the difference it made.', ['motivation', 'initiative']),
  question('difficult-project', 'Describe a demanding project and the decisions that made it succeed.', ['perseverance', 'ambiguity']),
  question('peer-disagreement', 'Describe a disagreement with a teammate and how you moved forward together.', ['conflict', 'empathy']),
  question('manager-disagreement', 'Recall a time your manager wanted a different approach. How did you handle it?', ['conflict', 'communication']),
  question('influence', 'Describe a change you achieved when you had no authority over the people involved.', ['initiative', 'empathy', 'communication']),
  question('ambiguous-project', 'Describe a project that began with unclear expectations. How did you find a direction?', ['ambiguity', 'initiative']),
  question('priorities', 'Explain how you chose between competing priorities with incomplete information.', ['ambiguity', 'communication']),
  question('own-initiative', 'Describe something important you noticed and took responsibility for without being asked.', ['initiative', 'motivation']),
  question('outside-scope', 'When did you improve something beyond your assigned responsibilities?', ['initiative', 'communication']),
  question('blocker', 'Describe a major obstacle and how you adapted when your first approach failed.', ['perseverance', 'growth']),
  question('long-effort', 'Tell a story about sustaining progress through a long, difficult effort.', ['perseverance', 'motivation']),
  question('mistake', 'Describe a mistake you owned, how you repaired it, and what you changed afterward.', ['growth', 'initiative']),
  question('feedback', 'Describe feedback that was hard to hear and how you put it to use.', ['growth', 'empathy']),
  question('deadline', 'Describe a deadline at risk and the trade-offs you made to protect the outcome.', ['perseverance', 'communication']),
  question('different-perspective', 'When did understanding someone else’s constraints change your approach?', ['empathy', 'conflict']),
  question('cross-team', 'Describe a result that required several teams to agree and work together.', ['conflict', 'ambiguity', 'communication']),
  question('mentoring', 'Describe how you helped someone develop without doing their work for them.', ['empathy', 'communication', 'growth']),
  question('technical-decision', 'Describe a technical trade-off you explained to people with different priorities.', ['communication', 'ambiguity']),
  question('failed-outcome', 'Walk through an effort that did not achieve its goal. What did you learn?', ['growth', 'perseverance']),
  question('customer-impact', 'Describe a decision you changed after learning more about the people using your work.', ['empathy', 'initiative']),
  question('growth-plan', 'Which capability are you developing, and what evidence shows your progress?', ['growth', 'motivation'], 'motivation'),
];
export function storyTemplate(kind: 'star' | 'introduction' | 'motivation'): JournalBlock[] {
  const sections = kind === 'star' ? [
    ['Situation', 'Set the context. What was at stake?'], ['Task', 'What were you personally responsible for?'],
    ['Action', 'What did you do, why, and what alternatives did you consider?'], ['Result', 'What changed? Include honest evidence of impact.'],
    ['Reflection', 'What did you learn, and what would you do differently?'],
  ] : kind === 'introduction' ? [['Present', 'What do you do, and what is your current focus?'], ['Relevant experience', 'Which experiences explain how you got here?'], ['Next step', 'What are you looking for and how does this role connect?']]
    : [['What matters to me', 'Which kinds of work and impact motivate you?'], ['Why this opportunity', 'Connect specific aspects of the role or company to your experience.'], ['What I can contribute', 'Ground your answer in real examples.']];
  return sections.map(([heading, prompt]) => ({ ...newTextBlock(`## ${heading}\n\n${prompt}`), title: heading }));
}
export type StorySnapshot = { id: string; title: string; tags: string[]; blocks: JournalBlock[]; version: string | null };
export type SelfReview = { ratings: Partial<Record<FocusId, 'positive' | 'mixed' | 'needs_work' | 'not_observed'>>; strengths: string; improve: string; followUp: string };
export const MAX_BEHAVIORAL_AUDIO_BYTES = 20_000_000;
export const MAX_BEHAVIORAL_SECONDS = 600;
export const EMPTY_REVIEW: SelfReview = { ratings: {}, strengths: '', improve: '', followUp: '' };
export function validFocus(values: unknown): values is FocusId[] { return Array.isArray(values) && values.length <= 8 && values.every((id) => FOCUS.some((item) => item.id === id)); }
export function validReview(value: unknown): value is SelfReview {
  if (!value || typeof value !== 'object') return false;
  const r = value as SelfReview;
  return ['strengths', 'improve', 'followUp'].every((key) => typeof r[key as keyof SelfReview] === 'string' && (r[key as 'strengths'] as string).length <= 10000)
    && !!r.ratings && typeof r.ratings === 'object' && !Array.isArray(r.ratings)
    && Object.entries(r.ratings).every(([key, rating]) => FOCUS.some((f) => f.id === key) && ['positive', 'mixed', 'needs_work', 'not_observed'].includes(rating));
}
