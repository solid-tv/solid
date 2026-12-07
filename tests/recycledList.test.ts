// RecycledList: the list under Virtual and VirtualGrid. A row follows its
// item when the item moves (keyed by identity), and a row whose item left is
// given an item that came in, instead of being disposed and made again.
//
// Each row below is [the order it was made in, its item, its index].
import { describe, it, expect } from 'vitest';
import {
  createRoot,
  createSignal,
  flush,
  onCleanup,
  untrack,
  type Accessor,
  type Element as JSXElement,
} from 'solid-js';
import { RecycledList } from '../src/primitives/utils/RecycledList.js';

interface Row {
  made: number;
  item: Accessor<string>;
  index: Accessor<number> | undefined;
}

function mount(initial: string[], withIndex = true) {
  const [items, setItems] = createSignal(initial);
  const disposed: number[] = [];
  let made = 0;
  let list!: Accessor<Row[]>;

  const row = (item: Accessor<string>, index?: Accessor<number>) => {
    const n = ++made;
    onCleanup(() => disposed.push(n));
    return { made: n, item, index } as unknown as JSXElement;
  };

  const dispose = createRoot((d) => {
    list = RecycledList({
      get each() {
        return items();
      },
      // A children function of one parameter is given no index.
      children: withIndex
        ? (item, index) => row(item, index)
        : (((item: Accessor<string>) => row(item)) as never),
    }) as unknown as Accessor<Row[]>;
    return d;
  });

  return {
    dispose,
    disposed,
    made: () => made,
    rows: () =>
      untrack(() => list().map((r) => [r.made, r.item(), r.index?.()])),
    set(next: string[]) {
      setItems(next);
      flush();
    },
  };
}

describe('RecycledList', () => {
  it('makes a row per item, in order, each with its index', () => {
    const l = mount(['a', 'b', 'c']);
    expect(l.rows()).toEqual([
      [1, 'a', 0],
      [2, 'b', 1],
      [3, 'c', 2],
    ]);
    l.dispose();
  });

  it('a window moved forward: rows follow their items, and the row left behind takes the new item at the end', () => {
    const l = mount(['a', 'b', 'c']);
    l.set(['b', 'c', 'd']);
    expect(l.rows()).toEqual([
      [2, 'b', 0],
      [3, 'c', 1],
      [1, 'd', 2],
    ]);
    expect(l.made()).toBe(3);
    expect(l.disposed).toEqual([]);
    l.dispose();
  });

  it('a window moved back: the row left behind takes the new item at the start', () => {
    const l = mount(['b', 'c', 'd']);
    l.set(['a', 'b', 'c']);
    expect(l.rows()).toEqual([
      [3, 'a', 0],
      [1, 'b', 1],
      [2, 'c', 2],
    ]);
    expect(l.made()).toBe(3);
    expect(l.disposed).toEqual([]);
    l.dispose();
  });

  it('no item in common: every row stays where it is and takes the item there', () => {
    const l = mount(['a', 'b', 'c']);
    l.set(['x', 'y', 'z']);
    expect(l.rows()).toEqual([
      [1, 'x', 0],
      [2, 'y', 1],
      [3, 'z', 2],
    ]);
    expect(l.made()).toBe(3);
    l.dispose();
  });

  it('one item replaced in the middle: its row stays and takes the new item', () => {
    const l = mount(['a', 'b', 'c']);
    l.set(['a', 'x', 'c']);
    expect(l.rows()).toEqual([
      [1, 'a', 0],
      [2, 'x', 1],
      [3, 'c', 2],
    ]);
    expect(l.made()).toBe(3);
    l.dispose();
  });

  it('an item that appears twice keeps a row for each', () => {
    const l = mount(['a', 'b', 'a']);
    l.set(['b', 'a', 'a']);
    expect(l.rows()).toEqual([
      [2, 'b', 0],
      [1, 'a', 1],
      [3, 'a', 2],
    ]);
    expect(l.made()).toBe(3);
    l.dispose();
  });

  it('a longer list makes only the rows it lacks', () => {
    const l = mount(['a', 'b']);
    l.set(['a', 'b', 'c']);
    expect(l.rows()).toEqual([
      [1, 'a', 0],
      [2, 'b', 1],
      [3, 'c', 2],
    ]);
    expect(l.disposed).toEqual([]);
    l.dispose();
  });

  it('a shorter list disposes the rows it has no item for', () => {
    const l = mount(['a', 'b', 'c']);
    l.set(['a']);
    expect(l.rows()).toEqual([[1, 'a', 0]]);
    expect(l.disposed.slice().sort()).toEqual([2, 3]);
    l.dispose();
  });

  it('an empty list disposes every row, and a list after it makes new ones', () => {
    const l = mount(['a', 'b']);
    l.set([]);
    expect(l.rows()).toEqual([]);
    expect(l.disposed.slice().sort()).toEqual([1, 2]);

    l.set(['c']);
    expect(l.rows()).toEqual([[3, 'c', 0]]);
    l.dispose();
  });

  it('a children function of one parameter is given no index', () => {
    const l = mount(['a', 'b'], false);
    l.set(['b', 'c']);
    expect(l.rows()).toEqual([
      [2, 'b', undefined],
      [1, 'c', undefined],
    ]);
    l.dispose();
  });

  it('disposing its owner disposes every row', () => {
    const l = mount(['a', 'b', 'c']);
    l.dispose();
    expect(l.disposed.slice().sort()).toEqual([1, 2, 3]);
  });
});
