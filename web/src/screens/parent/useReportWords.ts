import { useEffect, useState } from 'react';
import type { PackSource } from '../../data/source';

export interface WordChip {
  readonly id: string;
  readonly word: string;
  readonly emoji: string | null;
  readonly meaningKo: string;
}

/** Looks the given word ids up in the packs (the last played pack first, then the rest, stopping when all are found). Never throws. */
export async function lookupWords(source: PackSource, ids: readonly string[], firstPackId: string | undefined): Promise<WordChip[]> {
  const found = new Map<string, WordChip>();
  const order = source.listPacks().map((p) => p.id);
  if (firstPackId !== undefined && order.includes(firstPackId)) order.unshift(firstPackId);
  for (const packId of order) {
    if (ids.every((id) => found.has(id))) break;
    const result = await source.loadPack(packId);
    if (!result.ok) continue;
    for (const w of result.pack.words) {
      if (ids.includes(w.id) && !found.has(w.id)) found.set(w.id, { id: w.id, word: w.word, emoji: w.emoji ?? null, meaningKo: w.meaningKo });
    }
  }
  return ids.flatMap((id) => {
    const chip = found.get(id);
    return chip ? [chip] : [];
  });
}

/** The chips of the new words, once loaded (empty until then, and for ids no pack knows). */
export function useReportWords(source: PackSource, ids: readonly string[], firstPackId: string | undefined): readonly WordChip[] {
  const key = ids.join(',');
  const [state, setState] = useState<{ key: string; chips: readonly WordChip[] }>({ key: '', chips: [] });
  useEffect(() => {
    if (key === '') return undefined;
    let cancelled = false;
    void lookupWords(source, key.split(','), firstPackId).then((chips) => {
      if (!cancelled) setState({ key, chips });
    });
    return () => {
      cancelled = true;
    };
  }, [source, key, firstPackId]);
  return state.key === key ? state.chips : [];
}
