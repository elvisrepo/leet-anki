export interface ReminderEmail {
  subject: string;
  text: string;
  html: string;
}

export interface ReminderInput {
  dueCount: number;
  overdueCount: number;
  newCount: number;
  currentStreak: number;
  appUrl: string;
}

export function buildReminderEmail(input: ReminderInput): ReminderEmail {
  const { dueCount, overdueCount, newCount, currentStreak, appUrl } = input;
  const reviewUrl = `${appUrl}/review`;
  const totalToday = dueCount + newCount;

  let subject: string;
  if (totalToday === 0) {
    subject = 'Nothing due today — rest day';
  } else {
    const parts = [`${dueCount} due today`];
    if (newCount > 0) parts.push(`+${newCount} new`);
    if (currentStreak > 0) parts.push(`${currentStreak}-day streak`);
    subject = parts.join(' · ');
  }

  const textLines = [
    totalToday === 0
      ? 'Nothing is due today. Enjoy the rest day, or log a random review to stay sharp.'
      : `You have ${dueCount} review${dueCount === 1 ? '' : 's'} due today` +
        (newCount > 0 ? ` and ${newCount} new problem${newCount === 1 ? '' : 's'} suggested` : '') +
        '.',
  ];
  if (overdueCount > 0) {
    textLines.push(`${overdueCount} of them ${overdueCount === 1 ? 'is' : 'are'} overdue.`);
  }
  if (currentStreak > 0 && dueCount > 0) {
    textLines.push(`Keep your ${currentStreak}-day streak alive.`);
  }
  textLines.push('', `Open the queue: ${reviewUrl}`);

  const dueLine =
    totalToday === 0
      ? 'Nothing is due today. Enjoy the rest day.'
      : `<strong>${dueCount}</strong> review${dueCount === 1 ? '' : 's'} due today` +
        (newCount > 0 ? `, plus <strong>${newCount}</strong> new` : '') +
        '.';
  const streakLine =
    currentStreak > 0 && dueCount > 0
      ? `<p style="margin:8px 0;color:#f59e0b">Keep your ${currentStreak}-day streak alive.</p>`
      : '';
  const overdueLine =
    overdueCount > 0
      ? `<p style="margin:8px 0;color:#f43f5e">${overdueCount} overdue — clear the backlog first.</p>`
      : '';

  const html = `<!doctype html>
<html>
  <body style="margin:0;background:#0f172a;font-family:system-ui,-apple-system,'Segoe UI',sans-serif">
    <div style="max-width:520px;margin:0 auto;padding:32px 24px">
      <p style="margin:0 0 4px;color:#94a3b8;font-size:13px;letter-spacing:.08em;text-transform:uppercase">LeetAnki daily digest</p>
      <h1 style="margin:0 0 16px;color:#f8fafc;font-size:22px">${subject}</h1>
      <div style="background:#1e293b;border-radius:12px;padding:20px;color:#e2e8f0;font-size:15px;line-height:1.5">
        <p style="margin:0">${dueLine}</p>
        ${overdueLine}
        ${streakLine}
      </div>
      <a href="${reviewUrl}" style="display:inline-block;margin-top:20px;background:#34d399;color:#052e16;font-weight:600;text-decoration:none;padding:12px 20px;border-radius:10px">Open today's queue</a>
    </div>
  </body>
</html>`;

  return { subject, text: textLines.join('\n'), html };
}
