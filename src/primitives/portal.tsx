import { rootNode, type ElementNode, insert } from '@solidtv/solid';
import {
  children,
  createEffect,
  createRoot,
  getOwner,
  runWithOwner,
  type Element as JSXElement,
} from 'solid-js';
import nodeOpts from '../solidOpts.js';
import type { SolidNode } from '../types.js';

export function Portal(props: { mount?: string; children: JSXElement }) {
  const owner = getOwner();
  // The children, created once, under this component's owner.
  const content = children(() => props.children);

  function getMount(mount?: string): ElementNode {
    if (!mount) return rootNode;
    return rootNode.searchChildrenById(mount) || rootNode;
  }

  createEffect(
    () => props.mount,
    (id) => {
      // Looked up here, not in the compute: the compute first runs with the
      // component, before the tree it searches is in place.
      const mount = getMount(id);
      // An effect callback has no owner: the root is parented by hand.
      const dispose = runWithOwner(owner, () =>
        createRoot((dispose) => {
          insert(mount, content, null);
          return dispose;
        }),
      )!;
      return () => {
        dispose();
        // Disposing the root leaves what it inserted in the mount.
        const nodes = content.toArray() as unknown as SolidNode[];
        for (let i = 0; i < nodes.length; i++) {
          const node = nodes[i]!;
          if (node.parent === mount) {
            nodeOpts.removeNode(mount, node);
          }
        }
      };
    },
  );

  return null;
}
