import {
  DEV,
  children,
  createMemo,
  ChildrenReturn,
  type Element as JSXElement,
  untrack,
  onCleanup,
  createRoot,
  getOwner,
  runWithOwner,
} from 'solid-js';
import { ElementNode } from '@solidtv/solid';

export function Visible<T>(props: {
  when: T | undefined | null | false;
  keyed?: boolean;
  children: JSXElement;
}): JSXElement {
  let child: ChildrenReturn | undefined;
  let disposer: VoidFunction | undefined;
  const keyed = untrack(() => props.keyed);
  const condition = createMemo<T | undefined | null | boolean>(
    () => props.when,
    DEV
      ? {
          equals: (a, b) => (keyed ? a === b : !a === !b),
          name: "condition"
        }
      : { equals: (a, b) => (keyed ? a === b : !a === !b) }
  );

  onCleanup(() => disposer?.());

  // In Solid 2.0 a root made inside the memo below would be owned by it and
  // disposed when it runs again, which is the first hide. The children's
  // root is made under this owner, which lives as long as the component.
  const holder = createRoot(() => getOwner());


  return createMemo(() => {
    const c = condition();
    const isKeyed = untrack(() => !!keyed);
    if (isKeyed){
      disposer?.();
      child = undefined;
    }

    if (c && !child) {
      disposer = runWithOwner(holder, () =>
        createRoot((dispose) => {
          child = children(() => props.children);
          return dispose;
        }),
      );
    }

    const isHidden = !c;
    child?.toArray().forEach((childNode) => {
      if (childNode instanceof ElementNode) {
        childNode.hidden = isHidden;
      }
    });

    return c || child ? child : null;
  }) as unknown as JSXElement;
};
