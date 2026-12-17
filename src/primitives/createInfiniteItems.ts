import {
  type Accessor,
  type Setter,
  createEffect,
  createMemo,
  createSignal,
} from 'solid-js';

// Adopted from https://github.com/solidjs-community/solid-primitives/blob/main/packages/pagination/src/index.ts
// As we don't have intersection observer in Lightning, we can't use the original implementation

/**
 * Provides an easy way to implement infinite items.
 *
 * ```ts
 * const [items, loader, { item, setItem, setItems, end, setEnd }] = createInfiniteScroll(fetcher);
 * ```
 * @param fetcher `(item: number) => Promise<T[]>`
 * @return `items()` is an accessor contains array of contents
 * @property `items.loading` is a boolean indicator for the loading state
 * @property `items.error` contains any error encountered
 * @method `page` is an accessor that contains page number
 * @method `setPage` allows to manually change the page number
 * @method `setItems` allows to manually change the contents of the item
 * @method `end` is a boolean indicator for end of the item
 * @method `setEnd` allows to manually change the end
 */
export function createInfiniteItems<T>(
  fetcher: (item: number) => Promise<T[]>,
): [
  items: Accessor<T[]>,
  options: {
    page: Accessor<number>;
    setPage: Setter<number>;
    setItems: Setter<T[]>;
    end: Accessor<boolean>;
    setEnd: Setter<boolean>;
  },
] {
  // ownedWrite: an app calls these setters from its key handlers (the next
  // page from onEndReached), which the focus manager runs inside its owner;
  // Solid 2.0 rejects such a write otherwise.
  const owned = { ownedWrite: true };
  const [items, setItems] = createSignal<T[]>([], owned);
  const [page, setPage] = createSignal(0, owned);
  const [end, setEnd] = createSignal(false, owned);

  // An async memo in place of createResource. The effect below waits for
  // each page and runs once with it; a page being fetched does not put a
  // <Loading> boundary above on its fallback, as a 1.x resource did not.
  const contents = createMemo(() => fetcher(page()));

  createEffect(contents, (content) => {
    if (!content) return;
    if (content.length === 0) setEnd(true);
    setItems((p) => [...p, ...content]);
  });

  return [
    items,
    {
      page,
      setPage,
      setItems,
      end,
      setEnd,
    },
  ];
}
