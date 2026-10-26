/** Safe diagnostics: never expose raw provider responses, credentials, or source text. */
export class ReviewFeedbackError extends Error {
  constructor(public readonly publicMessage: string, public readonly usage: Record<string, number> = {}) {
    super(publicMessage);
    this.name = 'ReviewFeedbackError';
  }
}

export function schemaFailurePath(issues: { path: PropertyKey[]; code: string }[]): string {
  return issues.slice(0, 3).map((issue) => {
    const path = issue.path.map((part) => typeof part === 'number' ? `[${part}]` : String(part).replace(/[^a-zA-Z0-9_]/g, '').slice(0, 60)).join('.').replace(/\.\[/g, '[');
    return `${(path || 'response').slice(0, 200)} (${issue.code.replace(/[^a-z_]/g, '').slice(0, 40)})`;
  }).join('; ');
}
