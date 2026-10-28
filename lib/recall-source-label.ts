import type { RecallSourceInput } from './recall';
export function recallTimestamp(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600), minutes = Math.floor(total / 60) % 60, rest = total % 60;
  return `${hours ? `${hours}:` : ''}${String(hours ? minutes : Math.floor(total / 60)).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}
export function recallSourcePosition(source: RecallSourceInput) {
  if (source.seconds !== undefined && source.seconds !== null) return `Video · ${recallTimestamp(source.seconds)}`;
  if (source.page !== undefined && source.page !== null) return `PDF · Page ${source.page}`;
  return null;
}
export function recallSourceLinkLabel(source: RecallSourceInput) {
  if (source.seconds !== undefined && source.seconds !== null) return `Watch from ${recallTimestamp(source.seconds)} ↗`;
  if (source.page !== undefined && source.page !== null) return `Open PDF page ${source.page} ↗`;
  return 'Open source ↗';
}
