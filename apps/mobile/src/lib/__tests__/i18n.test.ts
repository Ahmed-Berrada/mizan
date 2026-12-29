import * as ts from 'typescript';

import { FR as CORE, WORDS as CORE_WORDS } from '../../../../../packages/core/src/fr';
import { FR as MAIN } from '../fr';
import { WORDS } from '../words';

declare const __dirname: string;

/** Read the app's own sources: a text without French, or not passed to `t`, fails here. */
const fs = jest.requireActual<{
  readdirSync: (path: string, options: { recursive: true }) => string[];
  readFileSync: (path: string, encoding: 'utf8') => string;
}>('node:fs');

type Texts = Record<string, string>;
/** Each part of the app has its dictionary beside the main one: `fr.session.ts` for the live session. */
const parts = (dir: string): Texts[] =>
  fs
    .readdirSync(dir, { recursive: true })
    .filter((f) => /^fr\.\w+\.ts$/.test(f))
    .flatMap((f) => Object.values(jest.requireActual<Record<string, Texts>>(`${dir}/${f}`)));
const FR: Texts = Object.assign({}, MAIN, ...parts(`${__dirname}/..`));

/** What the app can show in French: its own texts and those of the shared package. */
const shared: Readonly<Record<string, string>> = Object.assign({}, CORE_WORDS, CORE, ...parts(`${__dirname}/../../../../../packages/core/src`));
const all = { ...shared, ...FR };

const SRC = `${__dirname}/../..`;
/** Not sources of texts: the tests, the dictionary and the generated figures. */
const SKIP = /__tests__|lib\/fr(\.\w+)?\.ts$|lib\/figures\.data\.ts$/;
const FILES = fs
  .readdirSync(SRC, { recursive: true })
  .filter((f) => /\.tsx?$/.test(f) && !SKIP.test(f))
  .map((f) => ts.createSourceFile(f, fs.readFileSync(`${SRC}/${f}`, 'utf8'), ts.ScriptTarget.Latest, true));

/** Brand, units and notations that read the same in both languages. */
const SAME = /^(Milon|kg|kcal|g|ml|cm|h|s|bpm|RIR|RPE|e|RM|A|B)$/;
const URL = /^\S+\.\S+[/:]\S*$/;
const PROPS = new Set(['label', 'title', 'placeholder', 'accessibilityLabel', 'accessibilityHint']);

function visit(file: ts.SourceFile, each: (node: ts.Node) => void): void {
  const walk = (node: ts.Node): void => {
    each(node);
    ts.forEachChild(node, walk);
  };
  walk(file);
}

/** The texts an expression can give, looking through choices but not into calls. */
function literals(node: ts.Expression): string[] {
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isTemplateExpression(node)) return [node.head.text, ...node.templateSpans.flatMap((s) => [...literals(s.expression), s.literal.text])];
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)) return literals(node.expression);
  if (ts.isConditionalExpression(node)) return [...literals(node.whenTrue), ...literals(node.whenFalse)];
  if (ts.isBinaryExpression(node)) {
    const op = node.operatorToken.kind;
    if (op === ts.SyntaxKind.AmpersandAmpersandToken) return literals(node.right);
    if ([ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.PlusToken].includes(op)) return [...literals(node.left), ...literals(node.right)];
  }
  return [];
}

const hasWords = (text: string) => !URL.test(text) && (text.match(/\p{L}+/gu) ?? []).some((word) => !SAME.test(word));

/** The callee's name when it is one of the translation functions. */
const translator = (node: ts.CallExpression) => (ts.isIdentifier(node.expression) && ['t', 'tn', 'msg'].includes(node.expression.text) ? node.expression.text : null);

function usedTexts(): { texts: Set<string>; unreadable: string[] } {
  const texts = new Set<string>();
  const unreadable: string[] = [];
  for (const file of FILES) {
    visit(file, (node) => {
      if (!ts.isCallExpression(node)) return;
      const name = translator(node);
      if (!name) return;
      for (const arg of name === 'tn' ? node.arguments.slice(1, 3) : node.arguments.slice(0, 1)) {
        // A built text can't have a French entry: values go in {braces}.
        if (ts.isTemplateExpression(arg)) unreadable.push(`${file.fileName}: ${arg.getText()}`);
        else literals(arg).filter(Boolean).forEach((text) => texts.add(text));
      }
    });
  }
  return { texts, unreadable };
}

const values = (text: string) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort();

describe('French', () => {
  const { texts, unreadable } = usedTexts();

  it('has every text of the app, and nothing else', () => {
    expect(unreadable).toEqual([]);
    expect([...texts].filter((en) => !(en in all))).toEqual([]);
    expect(Object.keys(FR).filter((en) => !texts.has(en))).toEqual([]);
  });

  it('has the words that come as data', () => {
    expect(WORDS.filter((word) => !(word in all))).toEqual([]);
  });

  it('does not translate again what the shared package already does', () => {
    expect(Object.keys(FR).filter((en) => en in shared)).toEqual([]);
  });

  it('keeps the same {values} in both languages', () => {
    expect(Object.entries(FR).filter(([en, fr]) => values(en).join() !== values(fr).join())).toEqual([]);
  });

  it('leaves no text on screen or read aloud outside of t', () => {
    const bare: string[] = [];
    for (const file of FILES) {
      // The local database has its own `notify`, which says nothing to anyone.
      const messages = /from '(@\/lib|\.)\/notify'/.test(file.text) ? ['notify', 'confirm', 'setError', 'setStatus', 'setProblem'] : ['confirm', 'setError', 'setStatus', 'setProblem'];
      const report = (found: string[]) => bare.push(...found.filter(hasWords).map((text) => `${file.fileName}: ${text.trim()}`));
      visit(file, (node) => {
        if (ts.isJsxText(node)) report([node.text.replace(/&\w+;/g, '')]);
        else if (ts.isJsxExpression(node) && node.expression && !ts.isJsxAttribute(node.parent)) report(literals(node.expression));
        else if (ts.isJsxAttribute(node) && PROPS.has(node.name.getText()) && node.initializer) {
          if (ts.isStringLiteral(node.initializer)) report([node.initializer.text]);
          else if (ts.isJsxExpression(node.initializer) && node.initializer.expression) report(literals(node.initializer.expression));
        } else if (ts.isPropertyAssignment(node) && PROPS.has(node.name.getText())) report(literals(node.initializer));
        else if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && messages.includes(node.expression.text)) {
          const texts = node.expression.text === 'confirm' ? node.arguments : node.arguments.slice(0, 1);
          report(texts.flatMap((a) => literals(a)));
        }
      });
    }
    expect(bare).toEqual([]);
  });

  it('never translates while a module loads', () => {
    const early: string[] = [];
    for (const file of FILES) {
      visit(file, (node) => {
        if (!ts.isCallExpression(node) || !['t', 'tn'].includes(translator(node) ?? '')) return;
        let parent: ts.Node | undefined = node.parent;
        while (parent && !ts.isFunctionLike(parent)) parent = parent.parent;
        if (!parent) early.push(`${file.fileName}: ${node.getText()}`);
      });
    }
    expect(early).toEqual([]);
  });
});
