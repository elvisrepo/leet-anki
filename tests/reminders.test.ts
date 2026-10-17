import { describe, expect, it } from 'vitest';
import { buildReminderEmail } from '../lib/reminder-email';

const base = {
  dueCount: 3,
  overdueCount: 0,
  newCount: 2,
  currentStreak: 5,
  appUrl: 'http://localhost:3000',
};

describe('buildReminderEmail', () => {
  it('includes due count, new count and streak in the subject', () => {
    const email = buildReminderEmail(base);
    expect(email.subject).toBe('3 due today · +2 new · 5-day streak');
  });

  it('links to the review queue', () => {
    const email = buildReminderEmail(base);
    expect(email.text).toContain('http://localhost:3000/review');
    expect(email.html).toContain('href="http://localhost:3000/review"');
  });

  it('warns about overdue reviews', () => {
    const email = buildReminderEmail({ ...base, overdueCount: 2 });
    expect(email.text).toContain('2 of them are overdue');
    expect(email.html).toContain('2 overdue');
  });

  it('drops the streak warning when there is no streak', () => {
    const email = buildReminderEmail({ ...base, currentStreak: 0 });
    expect(email.text).not.toContain('streak');
    expect(email.html).not.toContain('streak');
  });

  it('sends a rest-day digest when nothing is due', () => {
    const email = buildReminderEmail({ ...base, dueCount: 0, newCount: 0, currentStreak: 3 });
    expect(email.subject).toBe('Nothing due today — rest day');
    expect(email.text).toContain('rest day');
  });

  it('uses singular wording for one review', () => {
    const email = buildReminderEmail({ ...base, dueCount: 1, newCount: 0, currentStreak: 0 });
    expect(email.text).toContain('1 review due today');
    expect(email.text).not.toContain('1 reviews');
  });
});
