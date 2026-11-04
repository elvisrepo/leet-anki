export type TerminalKind = 'terminal' | 'herdr';
const pattern = /^(terminal|herdr):([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/;
export function terminalPaneKind(id: string): TerminalKind | null { return pattern.exec(id)?.[1] as TerminalKind ?? null; }
export function terminalPaneTitle(id: string) { return `${terminalPaneKind(id) === 'herdr' ? 'Herdr' : 'Terminal'} · ${id.slice(-4)}`; }
