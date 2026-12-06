import { createSignal, createMemo, createEffect, createRenderEffect, untrack, For, type Element as JSXElement } from "solid-js";
import { type NodeProps, type INode, ElementNode, NewOmit, hasFocus } from "@solidtv/solid";

export interface GridItemProps<T> {
  item:   T
  index:  number
  width:  number
  height: number
  x:      number
  y:      number
}

export interface GridProps<T> extends NewOmit<NodeProps, 'children'> {
  items: readonly T[];
  children: (props: GridItemProps<T>) => JSXElement,
  itemHeight?: number;
  itemWidth?: number;
  itemOffset?: number;
  columns?: number;
  looping?: boolean;
  /** How the grid follows focus vertically:
   * auto - the focused row moves to the top (default)
   * edge - the grid moves only when focus goes past the last row that fits
   *   (above the screen's bottom, or a clipping parent's) or above the first
   *   row shown; it then moves just enough to show that row
   * none - the grid does not move */
  scroll?: "auto" | "edge" | "none";
  selected?: number;
  onSelectedChanged?: (index: number, grid: ElementNode, elm?: ElementNode) => void;
}

export function Grid<T>(props: GridProps<T>): JSXElement {

  // ownedWrite: written from key handlers, which the focus manager runs
  // inside its owner; Solid 2.0 rejects such a write otherwise.
  const [focusedIndex, setFocusedIndex] = createSignal(0, { ownedWrite: true });
  const baseColumns = 4;

  createEffect(
    () => [props.selected, props.items?.length] as const,
    ([selected, length]) => {
      // untrack: moveFocus reads the index, the columns and the items.
      untrack(() => {
        const currentIndex = focusedIndex();
        if (selected === currentIndex) return;
        if (selected !== undefined && length! > selected) {
          moveFocus(selected - currentIndex);
        }
      });
    },
  );

  const itemWidth = () => props.itemWidth ?? 300
  const itemHeight = () => props.itemHeight ?? 300

  const columns = createMemo(() => props.columns || baseColumns);
  const totalWidth = createMemo(() => itemWidth() + (props.itemOffset ?? 0));
  const totalHeight = createMemo(() => itemHeight() + (props.itemOffset ?? 0));
  const rows = createMemo(() => Math.ceil(props.items.length / columns()));

  // Solid 2.0 holds a signal write until the flush, so focusedIndex() still
  // returns the old index right after setFocusedIndex(). A caller that just
  // moved passes the new index instead of reading it back.
  function focus(index: number = focusedIndex()) {
    const focusedElm = gridRef.children[index];
    if (focusedElm instanceof ElementNode && !hasFocus(focusedElm)) {
      focusedElm.setFocus();
      props.onSelectedChanged?.call(gridRef, index, gridRef, focusedElm);
      return true;
    }
    return false;
  }

  function moveFocus(delta: number) {
    if (!props.items || props.items.length === 0) return false;
    const current = focusedIndex();
    const newIndex = current + delta;
    let target: number;

    if (newIndex >= 0 && newIndex < props.items.length) {
      target = newIndex;
    } else if (props.looping) {
      const totalItems = props.items.length;
      if (delta < 0) {
        const lastRowStart = totalItems - (totalItems % columns()) || totalItems - columns();
        const wrapped = lastRowStart + (current % columns());
        target = wrapped < totalItems ? wrapped : wrapped - columns();
      } else {
        target = current % columns();
      }
    } else {
      return false;
    }
    setFocusedIndex(target);
    return focus(target);
  };

  function handleHorizontalFocus(delta: number) {
    if (!props.items || props.items.length === 0) return false;
    const current = focusedIndex();
    const newIndex = current + delta;
    const isWithinRow = Math.floor(newIndex / columns()) === Math.floor(current / columns());
    let target: number;

    if (newIndex >= 0 && newIndex < props.items.length && isWithinRow) {
      target = newIndex;
    } else if (props.looping) {
      const rowStart = Math.floor(current / columns()) * columns();
      const rowEnd = Math.min(rowStart + columns() - 1, props.items.length - 1);
      target = delta > 0 ? (newIndex > rowEnd ? rowStart : newIndex) : newIndex < rowStart ? rowEnd : newIndex;
    } else {
      return false;
    }
    setFocusedIndex(target);
    return focus(target);
  };

  // Handle focus when items change - important for autofocus
  createEffect(
    () => (props.items ? props.items.length : 0),
    (length) => {
      if (length > 0 && gridRef && untrack(() => hasFocus(gridRef))) {
        queueMicrotask(() => focus())
      }
    },
  )

  function scrollToIndex(this: ElementNode, index: number) {
    untrack(() => {
      if (!props.items || props.items.length === 0) return;

      if (!hasFocus(gridRef)) {
        gridRef.setFocus();
      }

      const clampedIndex = Math.max(0, Math.min(index, props.items.length - 1));
      setFocusedIndex(clampedIndex);
      queueMicrotask(() => focus(clampedIndex));
    });
  }

  // edge: the rows that fit between the grid's unscrolled top and the bottom
  // of its clipping parent, or of the screen. At least one.
  function visibleRows() {
    const parent = gridRef.parent;
    const parentTop = parent?.absY ?? 0;
    const top = parentTop + (props.y ?? 0);
    const bottom = parent?.clipping
      ? parentTop + (parent.height ?? 0)
      : (gridRef.lng as INode).stage.root.h;
    return Math.max(1, Math.floor((bottom - top + (props.itemOffset ?? 0)) / totalHeight()));
  }

  // edge: the first row shown.
  let topRow = 0;
  const scrollY = createMemo(() => {
    const y = props.y ?? 0;
    if (props.scroll === "none") return y;
    const row = Math.floor(focusedIndex() / columns());
    if (props.scroll !== "edge") return -row * totalHeight() + y;
    if (row < topRow) topRow = row;
    else if (row > topRow) topRow = Math.max(topRow, row - visibleRows() + 1);
    return -topRow * totalHeight() + y;
  });

  // Created once: Solid 2.0 has no `/* @once */`, so a handler built inline
  // in the spread below would be a new function each time it runs. Each runs
  // the app's handler of the same name first (read when called, so a reactive
  // one still applies) and stops if it returns true.
  type HandlerName = "onUp" | "onDown" | "onLeft" | "onRight" | "onFocus";
  function chainProp(name: HandlerName, own: () => boolean) {
    return function (this: ElementNode, a: unknown, b: unknown, c: unknown, d?: unknown) {
      const user = props[name] as ((...args: unknown[]) => unknown) | undefined;
      if (typeof user === "function" && user.call(this, a, b, c, d) === true) return true;
      return own();
    };
  }
  const onUp = chainProp("onUp", () => moveFocus(-columns()));
  const onDown = chainProp("onDown", () => moveFocus(columns()));
  const onLeft = chainProp("onLeft", () => handleHorizontalFocus(-1));
  const onRight = chainProp("onRight", () => handleHorizontalFocus(1));
  const onFocus = chainProp("onFocus", () => handleHorizontalFocus(0));

  let gridRef!: ElementNode;
  // The y the grid starts at; the render effect below moves it from then on.
  const initialY = untrack(scrollY);
  // `ref` here is the grid's own. The app's `props.ref` is applied by the
  // spread, after it: chaining the two would call the app's twice.
  const view = (
    <view
      {...props}
      ref={(el: ElementNode) => (gridRef = el)}
      transition={{ y: true }}
      height={totalHeight() * rows()}
      scrollToIndex={scrollToIndex}
      onUp={onUp}
      onDown={onDown}
      onLeft={onLeft}
      onRight={onRight}
      onFocus={onFocus}
      strictBounds={false}
      y={initialY}
    >
      <For each={props.items} keyed={false}>
        {(item, index) => (
          <props.children
            item={item()}
            index={index}
            width={itemWidth()}
            height={itemHeight()}
            x={(index % columns()) * totalWidth()}
            y={Math.floor(index / columns()) * totalHeight()}
          />
        )}
      </For>
    </view>
  );

  // `y` has an effect of its own: in the spread above, every vertical move
  // (a focusedIndex change) re-ran every prop of the spread.
  createRenderEffect(scrollY, (y) => {
    gridRef.y = y;
  });

  return view;
};
