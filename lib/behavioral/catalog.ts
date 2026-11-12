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
/** Previous prompts retained so saved links and backups remain usable. */
const PREVIOUS_QUESTIONS: BehavioralQuestion[] = [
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
/** User-selected common behavioral questions, in the requested order and wording. */
export const QUESTIONS: BehavioralQuestion[] = [
  question('why-company', 'Why do you want to work for X company?', ['motivation'], 'motivation'),
  question('leaving-company', 'Why do you want to leave your current/last company?', ['motivation', 'growth'], 'motivation'),
  question('next-role', 'What are you looking for in your next role?', ['motivation', 'growth'], 'motivation'),
  question('peer-disagreement', 'Tell me about a time when you had a conflict with a co-worker.', ['conflict', 'empathy']),
  question('influence', 'Tell me about a time in which you had a conflict and needed to influence somebody else.', ['conflict', 'empathy', 'communication']),
  question('current-project', 'What project are you currently working on?', ['communication', 'initiative'], 'introduction'),
  question('difficult-project', 'What is the most challenging aspect of your current project?', ['perseverance', 'ambiguity']),
  question('difficult-bug', 'What was the most difficult bug that you fixed in the past 6 months?', ['perseverance', 'growth']),
  question('blocker', 'How do you tackle challenges? Name a difficult challenge you faced while working on a project, how you overcame it, and what you learned.', ['perseverance', 'ambiguity', 'growth']),
  question('excitement', 'What are you excited about?', ['motivation'], 'motivation'),
  question('frustration', 'What frustrates you?', ['empathy', 'growth'], 'motivation'),
  question('first-day', 'Imagine it is your first day here at the company. What do you want to work on? What features would you improve on?', ['initiative', 'motivation', 'ambiguity'], 'motivation'),
  question('relevant-projects', "What are the most interesting projects you have worked on and how might they be relevant to this company's environment?", ['motivation', 'communication']),
  question('manager-disagreement', 'Tell me about a time you had a disagreement with your manager.', ['conflict', 'communication']),
  question('proud-project', 'Talk about a project you are most passionate about, or one where you did your best work.', ['motivation', 'initiative']),
  question('best-day', 'What does your best day of work look like?', ['motivation'], 'motivation'),
  question('own-initiative', 'What is something that you had to push for in your previous projects?', ['initiative', 'communication']),
  question('feedback', 'What is the most constructive feedback you have received in your career?', ['growth', 'empathy']),
  question('long-effort', 'What is something you had to persevere at for multiple months?', ['perseverance', 'motivation']),
  question('deadline', 'Tell me about a time you met a tight deadline.', ['perseverance', 'communication']),
  question('annual-review', 'If this were your first annual review with our company, what would I be telling you right now?', ['motivation', 'growth'], 'motivation'),
  question('time-management', "Time management has become a necessary factor in productivity. Give an example of a time-management skill you've learned and applied at work.", ['initiative', 'growth']),
  question('work-associate', "Tell me about a problem you've had getting along with a work associate.", ['conflict', 'empathy']),
  question('work-criticism', 'What aspects of your work are most often criticized?', ['growth', 'empathy']),
  question('handling-criticism', 'How have you handled criticism of your work?', ['growth', 'communication']),
  question('strengths', 'What strengths do you think are most important for your job position?', ['motivation', 'communication'], 'motivation'),
  question('colleagues-description', 'What words would your colleagues use to describe you?', ['empathy', 'communication'], 'introduction'),
  question('six-months', 'What would you hope to achieve in the first six months after being hired?', ['initiative', 'motivation'], 'motivation'),
  question('position-fit', 'Tell me why you will be a good fit for the position.', ['motivation', 'communication'], 'motivation'),
];
export const LEGACY_QUESTIONS = PREVIOUS_QUESTIONS.filter(previous => !QUESTIONS.some(current => current.id === previous.id));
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
