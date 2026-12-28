import { EXERCISES, MEALS, UPPER_LOWER } from '@mizan/core';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/** Every text core and the server write has its French, and nothing else is in the dictionaries. */

const CORE = fileURLToPath(new URL('../../../packages/core/src', import.meta.url));
const SERVER = fileURLToPath(new URL('../src', import.meta.url));
/** `fr.ts` and its siblings, such as `fr.<area>.ts`. */
const DICTIONARY = /^fr(\.(?!test\.)[\w-]+)?\.ts$/;

type Dictionary = Record<string, string>;

/** Every exported object of every dictionary. `WORDS` are shown by value, so no call writes them. */
async function dictionaries() {
  const all: { name: string; entries: Dictionary }[] = [];
  for (const file of readdirSync(CORE).filter((f) => DICTIONARY.test(f))) {
    const module = (await import(/* @vite-ignore */ join(CORE, file))) as Record<string, Dictionary>;
    all.push(...Object.entries(module).map(([name, entries]) => ({ name, entries })));
  }
  return all;
}

const sources = (dir: string) =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && f !== 'i18n.ts')
    .map((f) => join(dir, f));

/** The texts given to `t` and `tn`, and the calls a dictionary couldn't follow. */
function calls(file: string) {
  const texts: string[] = [];
  const wrong: string[] = [];
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const visit = (node: ts.Node, inFunction: boolean) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && ['t', 'tn'].includes(node.expression.text)) {
      const where = `${file}: ${node.getText()}`;
      // A text built when a module loads would keep one language for ever.
      if (!inFunction) wrong.push(`module level: ${where}`);
      for (const arg of node.expression.text === 't' ? node.arguments.slice(0, 1) : node.arguments.slice(1, 3)) {
        if (ts.isStringLiteralLike(arg)) texts.push(arg.text);
        else wrong.push(`not a literal: ${where}`);
      }
    }
    ts.forEachChild(node, (child) => visit(child, inFunction || ts.isFunctionLike(node)));
  };
  visit(source, false);
  return { texts, wrong };
}

const holes = (text: string) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort();

describe('French dictionaries', async () => {
  const all = await dictionaries();
  const french: Dictionary = Object.assign({}, ...all.map((d) => d.entries));
  const found = [...sources(CORE), ...sources(SERVER)].map(calls);
  const written = new Set(found.flatMap((c) => c.texts));

  it('can follow every call', () => {
    expect(written.size).toBeGreaterThan(50);
    expect(found.flatMap((c) => c.wrong)).toEqual([]);
  });

  it('translates every written text', () => {
    expect([...written].filter((text) => !Object.hasOwn(french, text))).toEqual([]);
  });

  it('keeps no unused entry', () => {
    const texts = all.filter((d) => d.name !== 'WORDS').flatMap((d) => Object.keys(d.entries));
    expect(texts.filter((text) => !written.has(text))).toEqual([]);
  });

  it('keeps the same values in both languages', () => {
    expect(Object.entries(french).filter(([en, fr]) => holes(en).join() !== holes(fr).join())).toEqual([]);
  });

  it('uses typographic apostrophes and unbreakable spaces', () => {
    expect(Object.values(french).filter((fr) => /'| [:;!?%]|\d (g|kg|kcal)\b|\} (g|kg|kcal)\b/.test(fr))).toEqual([]);
  });

  it('has every word shown by its value', () => {
    const figures = readFileSync(new URL('../../../figures/export.py', import.meta.url), 'utf8');
    const labels = [.../^NAMES = \{(.*)\}$/m.exec(figures)![1]!.matchAll(/: '([^']+)'/g)].map((m) => m[1]!);
    expect(labels.length).toBeGreaterThan(10);
    const words = [
      ...EXERCISES.flatMap((e) => [e.equipment, ...e.primary, ...e.secondary]),
      ...labels,
      ...MEALS.map((m) => m[0]!.toUpperCase() + m.slice(1)),
      ...['Excellent', 'Good', 'Poor', 'Bad'],
      ...UPPER_LOWER.map((s) => s.name),
    ];
    expect(words.filter((w) => !Object.hasOwn(french, w))).toEqual([]);
  });
});
