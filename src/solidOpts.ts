import {
  isElementText,
  ElementNode,
  TextNode,
  log,
  isDev,
  type ElementText,
  enqueueDelete,
} from './core/index.js';
import type { SolidNode, SolidRendererOptions } from './types.js';

export default {
  createElement(
    name: string,
    staticProps?: Record<string, unknown>,
  ): ElementNode {
    const node = new ElementNode(name);
    if (staticProps !== undefined) {
      // Solid 2.0 hands every compile-time-constant prop here as one object
      // instead of a setProp call each. Each goes through the node's own
      // setter, as setProperty does, in the order the JSX wrote them.
      for (const key in staticProps) {
        node[key] = staticProps[key];
      }
    }
    return node;
  },
  createTextNode(text: string): TextNode {
    // A text node is just a string - not the <text> node
    return new TextNode(text);
  },
  replaceText(node: TextNode, value: string): void {
    if (isDev) {
      log('Replace Text: ', node, value);
    }
    node.text = value;
    const parent = node.parent;
    // A text node never inserted has no parent.
    if (parent !== undefined) {
      parent.text = parent.getText();
    }
  },
  setProperty(node: ElementNode, name: string, value: any): void {
    node[name] = value;
  },
  insertNode(parent: ElementNode, node: SolidNode, anchor?: SolidNode): void {
    if (isDev) {
      log('INSERT: ', parent, node, anchor);
      if (node instanceof ElementNode && node.rendered && node.destroyed) {
        console.warn(
          '[solid] A node that was removed, and so destroyed, has been inserted again: it will not show. Give it `preserve` to take it out and put it back. For a <Loading> boundary, use Loading from @solidtv/solid, not from solid-js.',
          node,
        );
      }
    }

    const prevParent = node.parent;
    parent.insertChild(node, anchor);

    if (node instanceof ElementNode) {
      if (node.parent!.rendered) {
        const wasRendered = node.rendered;
        node.render(true);
        // render() appended the new renderer node: place it (B19).
        if (!wasRendered && anchor && node.rendered) {
          parent._drawInOrder(node);
        }
      }
      if (prevParent !== undefined) {
        enqueueDelete(node, 1);
      }
    } else if (isElementText(parent)) {
      // TextNodes can be placed outside of <text> nodes when <Show> is used as placeholder
      parent.text = parent.getText();
    }
  },
  isTextNode(node: SolidNode): boolean {
    return isElementText(node);
  },
  removeNode(parent: ElementNode, node: SolidNode): void {
    if (isDev) {
      log('REMOVE: ', parent, node);
    }

    parent.removeChild(node);

    if (node instanceof ElementNode) {
      enqueueDelete(node, -1);
    } else if (isElementText(parent)) {
      // TextNodes can be placed outside of <text> nodes when <Show> is used as placeholder
      parent.text = parent.getText();
    }
  },
  getParentNode(node: SolidNode): ElementNode | ElementText | undefined {
    return node.parent;
  },
  getFirstChild(node: ElementNode): SolidNode | undefined {
    return node.children[0];
  },
  getNextSibling(node: SolidNode): SolidNode | undefined {
    const parent = node.parent;
    // A removed node keeps its parent link, but has no sibling there.
    if (
      parent === undefined ||
      (node instanceof ElementNode && node._detached)
    ) {
      return undefined;
    }
    // From the end: Solid asks for the sibling after a list's last item.
    const children = parent.children as SolidNode[];
    let i = children.length - 1;
    while (i >= 0 && children[i] !== node) {
      i--;
    }
    return i >= 0 ? children[i + 1] : undefined;
  },
} satisfies SolidRendererOptions;
