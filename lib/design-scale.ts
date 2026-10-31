/** Decimal suffixes and bytes; estimates are conversation aids, not capacity guarantees. */
export function parseScaleNumber(raw: string): number {
  const match = /^\s*(\d+(?:\.\d+)?)\s*([kmb])?\s*$/i.exec(raw);
  if (!match) return NaN;
  return Number(match[1]) * ({ k: 1e3, m: 1e6, b: 1e9 }[match[2]?.toLowerCase() ?? ''] ?? 1);
}
export interface ScaleInputs { dau: string; reads: string; ratio: string; peak: string; bytes: string; years: string; hot: string; hit: string; per: string }
export const SCALE_DEFAULTS: ScaleInputs = { dau: '100M', reads: '1', ratio: '1000', peak: '10', bytes: '500', years: '5', hot: '10', hit: '90', per: '5000' };
export function calculateDesignScale(input: ScaleInputs) {
  const values = Object.fromEntries(Object.entries(input).map(([key, raw]) => [key, parseScaleNumber(raw)])) as Record<keyof ScaleInputs, number>;
  const invalid = (Object.keys(values) as (keyof ScaleInputs)[]).filter(key => !Number.isFinite(values[key]) || (key === 'hot' || key === 'hit' ? values[key] < 0 || values[key] > 100 : values[key] <= 0) || (key === 'peak' && values[key] < 1));
  if (invalid.length) return { ok: false as const, invalid };
  const avgReads = values.dau * values.reads / 86400;
  const avgWrites = avgReads / values.ratio;
  const reads = avgReads * values.peak, writes = avgWrites * values.peak;
  const records = avgWrites * 86400 * 365 * values.years;
  const storage = records * values.bytes, hotSet = storage * values.hot / 100;
  const dbReads = reads * (1 - values.hit / 100);
  const servers = Math.max(1, Math.ceil((reads + writes) / values.per));
  if (![avgReads, avgWrites, reads, writes, records, storage, hotSet, dbReads, servers].every(Number.isFinite)) return { ok: false as const, invalid: Object.keys(values) as (keyof ScaleInputs)[] };
  return { ok: true as const, avgReads, avgWrites, reads, writes, records, storage, hotSet, dbReads, servers };
}
