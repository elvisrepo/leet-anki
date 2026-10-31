import type { JournalBlock } from './journal';
import { recallAssetReferences, remapRecallImages } from './recall-assets';
export function notebookAssetIds(blocks: JournalBlock[]): Set<number> {
  const ids = new Set<number>();
  for (const block of blocks) {
    if (block.type === 'image') ids.add(block.assetId);
    if (block.type === 'text') for (const reference of recallAssetReferences(block.text)) ids.add(reference.id);
  }
  return ids;
}
export function remapNotebookAssets(block: JournalBlock, assets: Map<number, number>): JournalBlock {
  if (block.type === 'image') return { ...block, assetId: assets.get(block.assetId) ?? block.assetId };
  if (block.type === 'text') return { ...block, text: remapRecallImages(block.text, assets) };
  return block;
}
