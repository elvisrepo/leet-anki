try {
  process.loadEnvFile('.env');
} catch {
  // env vars provided by the environment
}

async function main() {
  const { runReminder } = await import('../lib/reminders');
  const { closeDb } = await import('../lib/db/client');
  const force = process.argv.includes('--force');
  try {
    const result = await runReminder({ force });
    if (result.sent) {
      console.log(`Sent "${result.subject}" (${result.dueCount} due, ${result.newCount} new) — id ${result.emailId}`);
    } else {
      console.log(`Not sent: ${result.reason}`);
    }
  } finally {
    await closeDb();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
