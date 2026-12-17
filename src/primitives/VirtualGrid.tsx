import * as s from 'solid-js';
import * as lng from '@solidtv/solid';
import * as lngp from '@solidtv/solid/primitives';
import { RecycledList } from './utils/RecycledList.js';
import * as utils from '../utils.js';
// Imported directly, not via lngp: this call runs at module init, and the
// barrel's withScrolling binding is not yet initialized when the barrel is
// the import entry (circular init — index.ts re-exports withScrolling after
// VirtualGrid).
import { withScrolling } from './utils/withScrolling.js';

const columnScroll = withScrolling(false);

const rowStyles: lng.NodeStyles = {
  display: 'flex',
  flexWrap: 'wrap',
  transition: {
    y: true,
  },
};

export type VirtualGridProps<T> = lng.NewOmit<lngp.RowProps, 'children'> & {
  each: readonly T[] | undefined | null | false;
  columns: number; // items per row
  rows?: number; // number of visible rows (default: 1)
  buffer?: number;
  onEndReached?: () => void;
  onEndReachedThreshold?: number;
  children: (item: s.Accessor<T>, index: s.Accessor<number>) => s.Element;
};

export function VirtualGrid<T>(props: VirtualGridProps<T>): s.Element {
  const bufferSize = () => props.buffer ?? 2;
  // ownedWrite: written from key handlers, which the focus manager runs
  // inside its owner; Solid 2.0 rejects such a write otherwise.
  const [ cursor, setCursor ] = s.createSignal(s.untrack(() => props.selected ?? 0), { ownedWrite: true });
  const items = s.createMemo(() => props.each || []);
  const itemCount = () => items().length;
  const itemsPerRow = () => props.columns;
  const numberOfRows = () => props.rows ?? 1;
  const totalVisibleItems = () => itemsPerRow() * numberOfRows();

  // The window for a cursor. Solid 2.0 holds a signal write until the flush,
  // so right after setCursor() a memo of the cursor still gives the previous
  // window: code that just moved derives the window from the cursor it wrote.
  function windowStart(c: number) {
    const perRow = itemsPerRow();
    const newRowIndex = Math.floor(c / perRow);
    const rawStart = newRowIndex * perRow - bufferSize() * perRow;
    return Math.max(0, rawStart);
  }

  function windowEnd(c: number) {
    const perRow = itemsPerRow();
    const newRowIndex = Math.floor(c / perRow);
    const rawEnd = (newRowIndex + bufferSize()) * perRow + totalVisibleItems();
    return Math.min(items().length, rawEnd);
  }

  // The cursor as last written: cursor() gives it only after the flush.
  let cursorNow = s.untrack(cursor);
  function moveCursor(c: number) {
    cursorNow = c;
    setCursor(c);
  }

  const [slice, setSliceSignal] = s.createSignal(
    s.untrack(() => items().slice(windowStart(cursorNow), windowEnd(cursorNow))),
    { ownedWrite: true },
  );
  // Set when the window's items change, cleared by the grid's next flex pass
  // (onLayout): a window shift lays the grid out only if nothing else has.
  let layoutPending = false;
  function setSlice(window: T[]) {
    layoutPending = true;
    setSliceSignal(window);
  }

  let viewRef!: lngp.NavigableElement;

  function onVerticalNav(dir: -1 | 1): lngp.KeyHandler {
    return function () {
      const perRow = itemsPerRow();
      const count = items().length;
      const currentRowIndex = Math.floor(cursorNow / perRow);
      // B15: the last row's index. floor(length / perRow) was one row late
      // when the length is a multiple of perRow.
      const maxRows = Math.floor((count - 1) / perRow);

      if (
        currentRowIndex === 0 && dir === -1
        || currentRowIndex === maxRows && dir === 1
      ) return;

      const selected = this.selected || 0;
      const offset = dir * perRow;
      const newIndex = utils.clamp(selected + offset, 0, count - 1);
      const active = this.children[newIndex];

      // B15: `selected` changes only when there is a child to move to. It was
      // written first, so a Down with nothing below left it past the mounted
      // children and the next Up was lost.
      if (active instanceof lng.ElementNode) {
        this.selected = newIndex;
        active.setFocus();
        chainedOnSelectedChanged.call(
          this as lngp.NavigableElement,
          newIndex,
          this as lngp.NavigableElement,
          active,
          selected
        );
        return true;
      }
    };
  }

  const onUp = onVerticalNav(-1);
  const onDown = onVerticalNav(1);

  // B15: set by applySelected for the call that applies an initial
  // `selected`. The app gets lastIdx === idx there (as Row and Column report
  // a mount selection); internally there is no previous selection, so the
  // scroll to that row runs.
  let forceRowScroll = false;

  const onSelectedChanged: lngp.OnSelectedChanged = function (_idx, elm, active, _lastIdx,) {
    let idx = _idx;
    let lastIdx = forceRowScroll ? undefined : _lastIdx;
    forceRowScroll = false;
    const perRow = itemsPerRow();
    const newRowIndex = Math.floor(idx / perRow);
    const prevRowIndex = Math.floor((lastIdx || 0) / perRow);
    const prevStart = windowStart(cursorNow);
    const newCursor = prevStart + idx;

    moveCursor(newCursor);
    if (newRowIndex === prevRowIndex) return;

    // Read before the window changes: the post-mutation flex pass can run
    // before applyShift, and active.y read there is already the new layout,
    // so the rows jumped a row instead of animating once the window slid.
    shiftPrevRowY = this.y + active.y;
    const newStart = windowStart(newCursor);
    setSlice(items().slice(newStart, windowEnd(newCursor)));

    // this.selected is relative to the slice
    // and it doesn't get corrected automatically after children change
    const idxCorrection = prevStart - newStart;
    if (lastIdx) lastIdx += idxCorrection;
    idx += idxCorrection;
    this.selected += idxCorrection;

    if (props.onEndReachedThreshold !== undefined && newCursor >= items().length - props.onEndReachedThreshold) {
      props.onEndReached?.();
    }

    // `elm` is the grid (`this`): navigation calls it on itself.
    shiftView = elm;
    shiftActive = active;
    shiftIdx = idx;
    shiftLastIdx = lastIdx;
    queueMicrotask(applyShift);
  };

  // The scroll after a row change, run in a microtask once the new window is
  // mounted. One function for every press (no closure per press): the press
  // stores what it needs here.
  let shiftView!: lngp.NavigableElement;
  let shiftActive!: lng.ElementNode;
  let shiftIdx = 0;
  let shiftLastIdx: number | undefined;
  let shiftPrevRowY = 0;
  function applyShift() {
    const view = shiftView;
    const active = shiftActive;
    // One flex pass per window shift: lay out here only if the post-mutation
    // layout has not already run since the window changed.
    if (layoutPending) view.updateLayout();
    view.lng.y = shiftPrevRowY - active.y;
    columnScroll(shiftIdx, view, active, shiftLastIdx);
  }

  const chainedOnSelectedChanged = s.untrack(() => lngp.chainFunctions(props.onSelectedChanged, onSelectedChanged)!);

  // B15: an initial `selected` has not been applied (scrolled to) yet. It
  // stays pending through runs that find no child (items still loading, or
  // waiting for onEndReached) and is cleared by the run that applies it.
  let initialSelectedPending = s.untrack(() => props.selected != null);

  function applySelected(active: lng.ElementNode, lastSelected: number) {
    const idx = viewRef.selected;
    if (initialSelectedPending) {
      initialSelectedPending = false;
      forceRowScroll = true;
      lastSelected = idx;
    }
    chainedOnSelectedChanged.call(viewRef, idx, viewRef, active, lastSelected);
    // Not consumed when the app's handler returned true and stopped the chain.
    forceRowScroll = false;
  }

  let cachedSelected: number | undefined;
  const updateSelected = ([selected, _items]: [number?, any?]) => {
    if (!viewRef || selected == null) return;

    if (cachedSelected !== undefined) {
      selected = cachedSelected;
      cachedSelected = undefined;
    }

    if (selected >= items().length && props.onEndReached) {
      props.onEndReached?.();
      cachedSelected = selected;
      return;
    }

    const item = items()[selected];
    let active = viewRef.children.find(x => x.item === item);
    const lastSelected = viewRef.selected;

    if (active instanceof lng.ElementNode) {
      viewRef.selected = viewRef.children.indexOf(active);
      if (lng.hasFocus(viewRef)) {
        // force focus as scrollToIndex is manually called
        active.setFocus();
      }
      applySelected(active, lastSelected);
    } else {
      moveCursor(selected);
      setSlice(items().slice(windowStart(selected), windowEnd(selected)));

      queueMicrotask(() => {
        if (layoutPending) viewRef.updateLayout();
        active = viewRef.children.find(x => x.item === item);
        if (active instanceof lng.ElementNode) {
          viewRef.selected = viewRef.children.indexOf(active);
          if (lng.hasFocus(viewRef)) {
            active.setFocus();
          }
          applySelected(active, lastSelected);
        }
      });
    }
  };

  const scrollToIndex = (index: number) => {
    s.untrack(() => updateSelected([index]));
  }

  // The effects below take their dependencies from the compute and do their
  // work untracked: an effect function may not read a signal without saying
  // so (Solid warns in development).
  s.createEffect(
    () => [props.selected, items()] as [number | undefined, unknown],
    (input) => {
      s.untrack(() => updateSelected(input));
    },
  );

  // What it returns is the list's size, handed to its next run: undefined
  // before the first one, and after one with no view yet.
  const itemsChanged = (gridItems: readonly T[], prevSize: number | undefined): number | undefined => {
    if (!viewRef) return;

    if (cachedSelected !== undefined) {
      // This occurs when VG is reloaded and user wants to select a paginated item
      updateSelected([cachedSelected]);
      return gridItems.length;
    }

    // cursorNow, not cursor(): the selected effect above may have moved the
    // cursor in this same flush.
    if (gridItems.length === 0) {
      moveCursor(0);
      cachedSelected = undefined;
      setSlice([]);
    } else if (cursorNow >= itemCount()) {
      updateSelected([Math.max(0, itemCount() - 1)]);
    } else if (prevSize === 0) {
      updateSelected([0]);
    } else {
      setSlice(items().slice(windowStart(cursorNow), windowEnd(cursorNow)));
    }

    return gridItems.length;
  };
  let prevSize: number | undefined;
  s.createEffect(
    items,
    (gridItems) => {
      prevSize = s.untrack(() => itemsChanged(gridItems, prevSize));
    },
    // Not for the first list: the window is seeded where the grid is made.
    { defer: true },
  );


  // Clears layoutPending: the grid's flex pass has run since the window
  // changed. The app's onLayout still runs, read when called.
  function onLayout(this: lng.ElementNode, target: lng.ElementNode) {
    layoutPending = false;
    return props.onLayout?.call(this, target);
  }

  // B15: `selected` on the node is a child index into the window, set once
  // here and then by navigation and the selected effect. Passing the data
  // index (`props.selected`) made the first forwardFocus pick the wrong child,
  // and its reactive rewrite hid the previous child index from updateSelected.
  const initialSelected = s.untrack(() =>
    Math.max(0, (props.selected || 0) - windowStart(cursorNow)),
  );

  // Solid 2.0 has no `/* @once */`: a prop expression with a call or a member
  // read in it is read again every time the spread below runs. What is made
  // once is made here and passed by name.
  const once = s.untrack(() => ({
    onLeft: lngp.chainFunctions(props.onLeft, lngp.navigableHandleNavigation),
    onRight: lngp.chainFunctions(props.onRight, lngp.navigableHandleNavigation),
    onUp: lngp.chainFunctions(props.onUp, onUp),
    onDown: lngp.chainFunctions(props.onDown, onDown),
    onCreate: props.selected ? lngp.chainFunctions(props.onCreate, columnScroll) : props.onCreate,
    style: lng.combineStyles(props.style, rowStyles),
  }));
  const onLeftOnce = once.onLeft;
  const onRightOnce = once.onRight;
  const onUpOnce = once.onUp;
  const onDownOnce = once.onDown;
  const onCreateOnce = once.onCreate;
  const styleOnce = once.style;
  const forwardFocus = lngp.navigableForwardFocus;

  // `ref` here is the grid's own. The app's `props.ref` is applied by the
  // spread, after it: chaining the two would call the app's twice.
  const view = (
    <view
      {...props}
      scroll={props.scroll || 'always'}
      ref={(el: lng.ElementNode) => { viewRef = el as lngp.NavigableElement; }}
      selected={initialSelected}
      onLayout={onLayout}
      onLeft={onLeftOnce}
      onRight={onRightOnce}
      onUp={onUpOnce}
      onDown={onDownOnce}
      forwardFocus={forwardFocus}
      onCreate={onCreateOnce}
      scrollToIndex={scrollToIndex}
      onSelectedChanged={chainedOnSelectedChanged}
      style={styleOnce}
    >
      <RecycledList each={slice()}>{props.children}</RecycledList>
    </view>
  );

  // `cursor` has an effect of its own: in the spread above, a cursor change
  // (every press) re-ran every prop of the spread.
  s.createRenderEffect(cursor, (c) => {
    viewRef.cursor = c;
  });

  return view;
}
