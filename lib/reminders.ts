import { eq } from 'drizzle-orm';
import { db } from './db/client';
import { reminderLog } from './db/schema';
import { todayInTz } from './dates';
import { getDashboardSummary, getSettings, getTodayQueue } from './queries';
import { buildReminderEmail, type ReminderEmail } from './reminder-email';

export async function sendReminderEmail(params: {
  apiKey: string;
  from: string;
  to: string;
  email: ReminderEmail;
}): Promise<{ id: string }> {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: params.from,
      to: params.to,
      subject: params.email.subject,
      text: params.email.text,
      html: params.email.html,
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Resend API error ${res.status}: ${body.slice(0, 500)}`);
  }
  return (await res.json()) as { id: string };
}

export type ReminderResult =
  | { sent: true; emailId: string; subject: string; dueCount: number; newCount: number }
  | { sent: false; reason: 'already-sent' | 'missing-api-key' | 'missing-recipient' };

export async function runReminder(options?: { force?: boolean }): Promise<ReminderResult> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { sent: false, reason: 'missing-api-key' };
  const to = process.env.REMINDER_TO_EMAIL;
  if (!to) return { sent: false, reason: 'missing-recipient' };
  const from = process.env.REMINDER_FROM ?? 'LeetAnki <onboarding@resend.dev>';
  const appUrl = process.env.REMINDER_APP_URL ?? 'http://localhost:3000';

  const appSettings = await getSettings();
  const today = todayInTz(appSettings.timezone);

  if (!options?.force) {
    const [existing] = await db
      .select({ id: reminderLog.id })
      .from(reminderLog)
      .where(eq(reminderLog.studyDate, today));
    if (existing) return { sent: false, reason: 'already-sent' };
  }

  const [queue, summary] = await Promise.all([
    getTodayQueue(today, appSettings.dailyReviewCap, appSettings.dailyNewTarget),
    getDashboardSummary(today),
  ]);

  const email = buildReminderEmail({
    dueCount: queue.dueCount,
    overdueCount: summary.overdue,
    newCount: queue.newProblems.length,
    currentStreak: summary.currentStreak,
    appUrl,
  });

  const { id } = await sendReminderEmail({ apiKey, from, to, email });

  await db
    .insert(reminderLog)
    .values({ studyDate: today, dueCount: queue.dueCount })
    .onConflictDoNothing({ target: reminderLog.studyDate });

  return {
    sent: true,
    emailId: id,
    subject: email.subject,
    dueCount: queue.dueCount,
    newCount: queue.newProblems.length,
  };
}
