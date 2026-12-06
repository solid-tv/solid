import * as v from 'vitest';
import { createRoot, flush } from 'solid-js';
import { createInfiniteItems } from '../src/primitives/createInfiniteItems.js';

const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

v.test('pages accumulate in order as each fetch resolves', async () => {
  const fetcher = (page: number) => Promise.resolve([page * 10, page * 10 + 1]);
  let result!: ReturnType<typeof createInfiniteItems<number>>;
  const dispose = createRoot((dispose) => {
    result = createInfiniteItems<number>(fetcher);
    return dispose;
  });
  const [items, { setPage }] = result;
  await nextTask();
  flush();
  v.expect(items()).toEqual([0, 1]);
  setPage(1);
  await nextTask();
  flush();
  v.expect(items()).toEqual([0, 1, 10, 11]);
  dispose();
});

v.test('an empty page sets end', async () => {
  const fetcher = (page: number) => Promise.resolve(page === 0 ? [1] : []);
  let result!: ReturnType<typeof createInfiniteItems<number>>;
  const dispose = createRoot((dispose) => {
    result = createInfiniteItems<number>(fetcher);
    return dispose;
  });
  const [items, { setPage, end }] = result;
  await nextTask();
  flush();
  v.expect(end()).toBe(false);
  setPage(1);
  await nextTask();
  flush();
  v.expect(items()).toEqual([1]);
  v.expect(end()).toBe(true);
  dispose();
});
