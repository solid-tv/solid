import * as v from 'vitest';
import { createRoot, createSignal, flush } from 'solid-js';
import { createEffectOn } from '../src/primitives/utils/createEffectOn.js';

v.test('passes the input, the previous input and the previous return', () => {
  const calls: unknown[][] = [];
  const [n, setN] = createSignal(1);
  createRoot(() => {
    createEffectOn(n, (input, prevInput, prevValue: number | undefined) => {
      calls.push([input, prevInput, prevValue]);
      return input * 10;
    });
  });
  flush();
  setN(2);
  flush();
  v.expect(calls).toEqual([
    [1, undefined, undefined],
    [2, 1, 10],
  ]);
});

v.test('defer skips the first run and seeds nothing', () => {
  const calls: unknown[][] = [];
  const [n, setN] = createSignal(1);
  createRoot(() => {
    createEffectOn(
      n,
      (input, prevInput) => {
        calls.push([input, prevInput]);
      },
      { defer: true },
    );
  });
  flush();
  v.expect(calls).toEqual([]);
  setN(2);
  flush();
  v.expect(calls).toEqual([[2, undefined]]);
});

v.test('an array of accessors passes an array of values', () => {
  const calls: unknown[] = [];
  const [a] = createSignal('a');
  const [b] = createSignal(2);
  createRoot(() => {
    createEffectOn([a, b], (input) => {
      calls.push(input);
    });
  });
  flush();
  v.expect(calls).toEqual([['a', 2]]);
});
