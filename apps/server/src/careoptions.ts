import { betterCare, careCandidate, careScore, careSheet, labelFor, type CareAlternatives, type CareCandidate, type CareIndex } from '@mizan/core';
import { setImmediate as nextTurn } from 'node:timers/promises';

import type { BeautyDb } from './beauty';

/** Products scored before letting other requests through. */
const SLICE = 40;

/**
 * Better cosmetics of the same kind. Scoring a whole kind takes up to a second, so the scores are
 * kept in memory until the database or an official list changes. They hold no text in any language,
 * and nothing about me.
 */
export class CareOptions {
  private kept: { version: string | null; index: CareIndex; kinds: Map<string, Promise<CareCandidate[]>> } | null = null;

  constructor(
    private readonly beauty: BeautyDb,
    private readonly lists: { readonly index: CareIndex },
  ) {}

  private candidates(kind: string): Promise<CareCandidate[]> {
    const { version } = this.beauty;
    const { index } = this.lists;
    if (this.kept?.version !== version || this.kept.index !== index) this.kept = { version, index, kinds: new Map() };
    const { kinds } = this.kept;
    let scored = kinds.get(kind);
    if (!scored) {
      scored = this.score(kind, index);
      kinds.set(kind, scored);
      scored.catch(() => kinds.delete(kind));
    }
    return scored;
  }

  private async score(kind: string, index: CareIndex): Promise<CareCandidate[]> {
    const found: CareCandidate[] = [];
    for (const [i, row] of this.beauty.ofKind(kind).entries()) {
      if (i % SLICE === SLICE - 1) await nextTurn();
      const candidate = careCandidate(row, careSheet(row.ingredients, index));
      if (candidate) found.push(candidate);
    }
    return found;
  }

  /** Score every kind ahead of the first request. Returns how many products have a score. */
  async warm(): Promise<number> {
    let count = 0;
    for (const kind of this.beauty.kinds()) count += (await this.candidates(kind)).length;
    return count;
  }

  /** `ingredients`: the list of my own copy, which counts more than the database's. */
  async better(code: string, ingredients: string | null): Promise<CareAlternatives> {
    const nothing = (none: CareAlternatives['none'], compared = 0): CareAlternatives => ({ alternatives: [], compared, none });
    const product = this.beauty.product(code);
    const sheet = careSheet(ingredients ?? product?.ingredients ?? null, this.lists.index);
    const { label } = careScore(sheet);
    if (label === null) return nothing('no_score');
    if (label === 'excellent') return nothing('already_good');
    if (!product?.kind) return nothing('no_kind');
    const candidates = await this.candidates(product.kind);
    const better = betterCare({ code: product.code, name: product.name, brand: product.brand, kind: product.kind, sheet }, candidates);
    if (better.length === 0) return nothing('nothing_better', candidates.length);
    return {
      compared: candidates.length,
      none: null,
      alternatives: better.map(({ candidate, reason }) => ({
        code: candidate.code,
        name: candidate.name,
        brand: candidate.brand,
        score: candidate.score,
        label: labelFor(candidate.score),
        local: candidate.local,
        image: this.beauty.product(candidate.code)?.image ?? null,
        reason,
      })),
    };
  }
}
