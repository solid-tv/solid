// Solid 2.0: createEffect and createRenderEffect take a compute and an effect
// function. A call with one argument still type-checks in places and throws
// only when it runs, so a call in a code path no test reaches would ship.
// This reads the source instead.
import * as v from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = join(__dirname, '..');

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      sourceFiles(path, out);
    } else if (/\.tsx?$/.test(name) && !name.endsWith('.d.ts')) {
      out.push(path);
    }
  }
  return out;
}

/** The source with comments and string contents blanked, positions kept. */
function blank(code: string): string {
  const out = code.split('');
  const fill = (from: number, to: number) => {
    for (let k = from; k < to; k++) {
      if (out[k] !== '\n') out[k] = ' ';
    }
  };
  let i = 0;
  while (i < code.length) {
    const two = code.slice(i, i + 2);
    const ch = code[i]!;
    if (two === '//') {
      let end = code.indexOf('\n', i);
      if (end === -1) end = code.length;
      fill(i, end);
      i = end;
    } else if (two === '/*') {
      let end = code.indexOf('*/', i + 2);
      end = end === -1 ? code.length : end + 2;
      fill(i, end);
      i = end;
    } else if (ch === "'" || ch === '"' || ch === '`') {
      let end = i + 1;
      while (end < code.length && code[end] !== ch) {
        end += code[end] === '\\' ? 2 : 1;
      }
      fill(i + 1, end);
      i = end + 1;
    } else {
      i++;
    }
  }
  return out.join('');
}

/** How many arguments the call whose `(` is at `open` has. */
function argumentCount(code: string, open: number): number {
  let depth = 0;
  let count = 0;
  let sawToken = false;
  for (let i = open; i < code.length; i++) {
    const ch = code[i]!;
    if (ch === '(' || ch === '[' || ch === '{') {
      if (depth > 0) sawToken = true;
      depth++;
    } else if (ch === ')' || ch === ']' || ch === '}') {
      depth--;
      if (depth === 0) {
        return sawToken ? count + 1 : count;
      }
    } else if (ch === ',' && depth === 1) {
      if (sawToken) count++;
      sawToken = false;
    } else if (!/\s/.test(ch)) {
      sawToken = true;
    }
  }
  return count;
}

v.test('argumentCount counts top-level arguments', () => {
  const count = (code: string) => argumentCount(code, code.indexOf('('));
  v.expect(count('f()')).toBe(0);
  v.expect(count('f(() => a(b, c))')).toBe(1);
  v.expect(count('f(() => [a, b], (x) => { g(x, 1); })')).toBe(2);
  v.expect(count('f(\n  a,\n  b,\n)')).toBe(2);
});

v.test('every effect in src has a compute and an effect function', () => {
  const offenders: string[] = [];
  const call = /\b(?:createEffect|createRenderEffect)\s*(?:<[^(]*>)?\s*\(/g;
  for (const file of sourceFiles(join(root, 'src'))) {
    const code = blank(readFileSync(file, 'utf8'));
    for (const match of code.matchAll(call)) {
      const open = match.index + match[0].length - 1;
      if (argumentCount(code, open) < 2) {
        const line = code.slice(0, match.index).split('\n').length;
        offenders.push(`${relative(root, file)}:${line}`);
      }
    }
  }
  v.expect(offenders, 'effects with one argument').toEqual([]);
});
