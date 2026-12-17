import {
  $TRACK,
  createMemo,
  createRoot,
  createSignal,
  getOwner,
  runWithOwner,
  type Accessor,
  type Element as JSXElement,
  type Setter,
} from 'solid-js';

// The list under Virtual and VirtualGrid: `<List recycle>` of
// @solid-primitives/list 1.0, in the one mode they used, with the same row
// for the same item after every change.
//
// A row follows its item when the item moves (rows are keyed by the item's
// identity), and a row whose item left is not disposed: it is given an item
// that came in. So a window moved by one keeps every node, and the row that
// fell off one end shows the item that arrived at the other.

interface Row<T> {
  dispose: () => void;
  setItem: Setter<T>;
  /** Undefined when `children` takes no index. */
  setIndex: Setter<number> | undefined;
}

// Row signals are written while the list's memo runs.
const OWNED_WRITE = { ownedWrite: true };
const NONE: readonly never[] = [];

export function RecycledList<T, U extends JSXElement>(props: {
  each: readonly T[] | undefined | null | false;
  children: (item: Accessor<T>, index: Accessor<number>) => U;
}): JSXElement {
  const map = props.children;
  const indexes = map.length > 1;
  // Rows outlive a run of the memo: they are owned beside it, not by it.
  const owner = createRoot(() => getOwner());
  // The last list, the row of each of its items, and what each row mapped to.
  let items: readonly T[] = NONE;
  let rows: Row<T>[] = [];
  let mapped: U[] = [];
  // The list being applied: handed to `pass`, which is no closure per run.
  let next: readonly T[] = NONE;

  function makeRow(item: T, j: number): void {
    mapped[j] = createRoot((dispose) => {
      // A function, so that an item that is itself a function is a value.
      const [get, setItem] = createSignal<T>(() => item, OWNED_WRITE);
      let index: Accessor<number> | undefined;
      let setIndex: Setter<number> | undefined;
      if (indexes) {
        [index, setIndex] = createSignal(j, OWNED_WRITE);
      }
      rows[j] = { dispose, setItem, setIndex };
      return map(get, index as Accessor<number>);
    });
  }

  function pass(): void {
    const newItems = next;
    const newLen = newItems.length;
    const len = items.length;

    if (newLen === 0) {
      if (len !== 0) {
        for (let i = 0; i < len; i++) {
          rows[i]!.dispose();
        }
        items = NONE;
        rows = [];
        mapped = [];
      }
      return;
    }

    if (len === 0) {
      mapped = new Array<U>(newLen);
      for (let j = 0; j < newLen; j++) {
        makeRow(newItems[j]!, j);
      }
      items = newItems.slice(0);
      return;
    }

    // The rows at the start whose items did not move stay as they are.
    let start = 0;
    let end = len < newLen ? len : newLen;
    while (start < end && items[start] === newItems[start]) {
      start++;
    }

    // By new index: the row placed there, and what it mapped to.
    const placed = new Array<Row<T> | undefined>(newLen);
    const placedMapped = new Array<U | undefined>(newLen);

    // The rows at the end whose items did not move (their index may have).
    let newEnd = newLen - 1;
    end = len - 1;
    while (end >= start && newEnd >= start && items[end] === newItems[newEnd]) {
      placed[newEnd] = rows[end];
      placedMapped[newEnd] = mapped[end];
      end--;
      newEnd--;
    }

    // Where each item of the middle now is, and from each of those places
    // the next place of an equal item (-1: none).
    const places = new Map<T, number>();
    const nextPlace = new Array<number>(newEnd + 1);
    for (let j = newEnd; j >= start; j--) {
      const item = newItems[j]!;
      const at = places.get(item);
      nextPlace[j] = at === undefined ? -1 : at;
      places.set(item, j);
    }

    // A row whose item is still in the list goes where its item went.
    const free: number[] = [];
    for (let i = start; i <= end; i++) {
      const item = items[i]!;
      const j = places.get(item);
      if (j !== undefined && j !== -1) {
        placed[j] = rows[i];
        placedMapped[j] = mapped[i];
        places.set(item, nextPlace[j]!);
      } else {
        free.push(i);
      }
    }

    // A row whose item left stays at its index when no row was placed there,
    // and otherwise takes the first index still open. One with no index to
    // take (the list got shorter) is disposed.
    const displaced: number[] = [];
    for (let k = 0; k < free.length; k++) {
      const i = free[k]!;
      if (i >= newLen || placed[i] !== undefined) {
        displaced.push(i);
      } else {
        placed[i] = rows[i];
        placedMapped[i] = mapped[i];
      }
    }
    let taken = 0;
    for (let j = start; j < newLen && taken < displaced.length; j++) {
      if (placed[j] === undefined) {
        const i = displaced[taken++]!;
        placed[j] = rows[i];
        placedMapped[j] = mapped[i];
      }
    }
    for (; taken < displaced.length; taken++) {
      rows[displaced[taken]!]!.dispose();
    }

    // Each index takes its row, with the item and index now there; an index
    // no row was placed at gets a new one.
    for (let j = start; j < newLen; j++) {
      const row = placed[j];
      if (row !== undefined) {
        rows[j] = row;
        mapped[j] = placedMapped[j] as U;
        row.setItem(() => newItems[j]!);
        if (row.setIndex !== undefined) {
          row.setIndex(() => j);
        }
      } else {
        makeRow(newItems[j]!, j);
      }
    }
    rows.length = newLen;
    mapped = mapped.slice(0, newLen);
    items = newItems.slice(0);
  }

  return createMemo(() => {
    next = props.each || NONE;
    // A store array's own node (its length and order): read to be tracked.
    void (next as unknown as Record<symbol, unknown>)[$TRACK];
    runWithOwner(owner, pass);
    return mapped;
  }) as unknown as JSXElement;
}
