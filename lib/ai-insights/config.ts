export function insightsConfig() {
  const dailyLimit = Math.max(1, Math.min(100, Number.parseInt(process.env.GEMINI_INSIGHTS_DAILY_LIMIT ?? '10', 10) || 10));
  return {
    enabled: Boolean(process.env.GEMINI_API_KEY?.trim()),
    model: process.env.GEMINI_INSIGHTS_MODEL || 'gemini-3.5-flash-lite',
    dailyLimit,
    timeoutMs: 90_000,
  };
}
