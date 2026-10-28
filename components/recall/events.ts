export const RECALL_EVENT = 'leetanki:recall';
export const recallChanged = () => window.dispatchEvent(new Event(RECALL_EVENT));
