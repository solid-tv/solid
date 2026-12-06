import {
  ElementNode,
  insertNode,
  type NodeProps,
  type NodeStyles,
} from '@solidtv/solid';
import { getOwner, runWithOwner, untrack, type Accessor } from 'solid-js';
import { chainFunctions } from '@solidtv/solid/primitives';

export const BorderBoxStyle: NodeStyles = {
  alpha: 0.01,
  borderSpace: 6,
  borderRadius: 20,
  border: { color: 0xffffff, width: 2 },
  transition: { alpha: { duration: 100, easing: 'linear' } },
};

type BorderProps = NodeProps & { borderSpace?: number };
const borderComponent = (props: BorderProps) => {
  const space = untrack(
    () => props.borderSpace ?? (BorderBoxStyle.borderSpace as number),
  );
  return (
    <view
      skipFocus
      onCreate={(el) => {
        const parent = el.parent!;
        el.width = parent.width + space * 2;
        el.height = parent.height + space * 2;
        el.alpha = 1;
      }}
      onDestroy={(el) => {
        const transition = el.transition;
        return el
          .animate(
            { alpha: 0 },
            typeof transition === 'object' ? transition : undefined,
          )
          .start()
          .waitUntilStopped();
      }}
      style={BorderBoxStyle}
      x={-space}
      y={-space}
      {...props}
    />
  );
};

// Solid directives can only be used on native root elements `view` and `text`
export function borderBox(
  el: ElementNode,
  accessor: Accessor<BorderProps | true | undefined>,
) {
  let border: ElementNode | null;
  const owner = getOwner();

  el.onFocusChanged = chainFunctions((f) => {
    if (f) {
      if (border) return;
      runWithOwner(owner, () => {
        const props = accessor();
        border = borderComponent(
          props === true || props === undefined ? {} : props,
        ) as unknown as ElementNode;
        insertNode(el, border);
        border.render();
      });
    } else if (border) {
      border.destroy();
      el.removeChild(border);
      border = null;
    }
  }, el.onFocusChanged);
}
