// Loaded by tests/mergeProps.test.ts after it stubs `Proxy` away and resets
// the module registry, so this file and everything it imports are evaluated
// as on an engine without Proxy (Chrome 38).
import { createRoot, createSignal, flush } from 'solid-js';
import { mergeProps, type ElementNode } from '@solidtv/solid';

export function mountSpread() {
  const [value, setValue] = createSignal(2);
  const props = mergeProps(
    { x: 1 },
    {
      get y() {
        return value();
      },
    },
  );
  let node!: ElementNode;
  const dispose = createRoot((dispose) => {
    <view ref={node} {...props} />;
    return dispose;
  });
  return { node, value, setValue, flush, dispose };
}
