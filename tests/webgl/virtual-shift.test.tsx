/**
 * Issue #53: VirtualRow's window shift on the real renderer, with animations
 * on. A started animation is `scheduled` until its first frame, `running`
 * after. A press (or scrollToIndex) that arrives before that frame, as keys
 * queued behind a busy main thread do, must still stop the shift animation
 * of the press before it: left alive, it outlasts the newer, shorter one and
 * leaves the row at its own, stale target.
 *
 * 13 items, displaySize 4, x=50, 200-wide children + gap 30 (a slot is 230),
 * scroll="always": the focused item stays where the row's first item began.
 */
import * as v from 'vitest';
import * as lng from '@solidtv/solid';
import {
  VirtualRow,
  useFocusManager,
  type KeyEventTarget,
} from '@solidtv/solid/primitives';
import { render, settle } from './setup.js';

const thirteen = Array.from({ length: 13 }, (_, i) => i);

/** Longer than the row's shift animation (250 by default). */
const animationsDone = () => new Promise<void>((r) => setTimeout(r, 400));

/**
 * Lets the microtasks a press queued (the window shift) run, with no frame
 * in between: the task never ends.
 */
async function microtasks() {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

async function mountRow() {
  // A private target: listeners other files leave on `document` do not
  // handle a press twice.
  const keys = new EventTarget();
  let row!: lng.ElementNode;
  const dispose = render(() => {
    useFocusManager(undefined, keys as unknown as KeyEventTarget);
    return (
      <view width={1920} height={1080}>
        <VirtualRow
          ref={row}
          autofocus
          x={50}
          each={thirteen}
          displaySize={4}
          scroll="always"
        >
          {(item) => (
            <view
              id={`v${item()}`}
              item={item()}
              width={200}
              height={100}
              color="#336699ff"
            />
          )}
        </VirtualRow>
      </view>
    );
  });
  await settle();
  /** n presses of `key` in one task: no frame runs between them. */
  const press = async (key: string, n: number) => {
    for (let i = 0; i < n; i++) {
      keys.dispatchEvent(new KeyboardEvent('keydown', { key }));
      await microtasks();
    }
  };
  /** [focused id, the row's x, the focused item's x in the row's parent]. */
  const state = () => {
    const active = lng.activeElement() as lng.ElementNode;
    const x = row.lng.x as number;
    return [active.id, x, x + active.x];
  };
  return { row, dispose, press, state };
}

v.test(
  'presses within one frame: the row ends where the last press put it, and returns',
  async () => {
    v.expect(lng.Config.animationsEnabled).toBe(true);
    const { dispose, press, state } = await mountRow();
    v.expect(state()).toEqual(['v0', 50, 50]);

    await press('ArrowRight', 6);
    await animationsDone();
    v.expect(state()).toEqual(['v6', -410, 50]);

    await press('ArrowLeft', 6);
    await animationsDone();
    v.expect(state()).toEqual(['v0', 50, 50]);
    dispose();
  },
);

v.test(
  'scrollToIndex within the frame of a press: the row stays where scrollToIndex put it',
  async () => {
    const { row, dispose, press, state } = await mountRow();

    await press('ArrowRight', 1);
    (row as unknown as { scrollToIndex(i: number): void }).scrollToIndex(0);
    await animationsDone();
    v.expect(state()).toEqual(['v0', 50, 50]);
    dispose();
  },
);
