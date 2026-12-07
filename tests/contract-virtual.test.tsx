// Contract tests: VirtualRow and VirtualColumn (window of mounted
// items, window shift per press, selected -> data index mapping, final x/y,
// scroll modes, wrap, displaySize, bufferSize, selected, onSelectedChanged,
// onEndReached).
//
// Pins today's behaviour (1.6.4) through the public surface: keys go through
// the focus manager's real keydown listener; assertions read the focused
// element, `selected`, `cursor` (documented as the data index), the data
// items of the mounted children, callback arguments and final x/y.
// Animations are off so positions are final.
import * as v from 'vitest';
import * as s from 'solid-js';
import * as lng from '@solidtv/solid';
import {
  VirtualRow,
  VirtualColumn,
  Row,
  Column,
  useFocusManager,
  type KeyEventTarget,
} from '@solidtv/solid/primitives';
import { renderer } from './setup.js';

// Real KeyboardEvents on the target the focus manager listens to. A private
// target (instead of `document`) keeps listeners other files leave on
// `document` (vitest isolate: false) from handling a press twice.
const keys = new EventTarget();
const flush = () => new Promise<void>((r) => setTimeout(r, 0));

async function press(...names: string[]) {
  for (const key of names) {
    keys.dispatchEvent(new KeyboardEvent('keydown', { key }));
    // Focus and the window shift settle in microtasks.
    await flush();
  }
}

async function mount(ui: () => s.JSX.Element) {
  const dispose = renderer.render(() => {
    useFocusManager(undefined, keys as unknown as KeyEventTarget);
    return ui();
  }) as unknown as () => void;
  await flush();
  return dispose;
}

const focusedId = () => lng.activeElement()?.id;

/** Data items of the mounted children, in order. */
const mounted = (el: lng.ElementNode) =>
  el.children.map((c) => (c as lng.ElementNode).item as number).join(',');

type Step = [
  focused: string | undefined,
  selected: number | undefined,
  cursor: number,
  pos: number,
  mounted: string,
];

const rowStep = (row: lng.ElementNode): Step => [
  focusedId(),
  row.selected,
  row.cursor as number,
  row.x,
  mounted(row),
];

// Each child carries its data item as `item`, as the docs' Thumbnail does;
// VirtualRow finds the selected child by it.
const Item = (props: { item: number }) => (
  <view id={`v${props.item}`} item={props.item} width={200} height={100} />
);

const twelve = Array.from({ length: 12 }, (_, i) => i);

v.describe('Virtual: changing the scroll animation duration', () => {
  for (const [Component, axis, key, target] of [
    [VirtualRow, 'x', 'ArrowRight', -180],
    [VirtualColumn, 'y', 'ArrowDown', -80],
  ] as const) {
    v.it(
      `${axis}: duration 0 finishes an in-flight scroll and navigation still works`,
      async () => {
        let now = 1000;
        let frame: FrameRequestCallback | undefined;
        const clock = v.vi
          .spyOn(performance, 'now')
          .mockImplementation(() => now);
        v.vi.stubGlobal(
          'requestAnimationFrame',
          (callback: FrameRequestCallback) => {
            frame = callback;
            return 1;
          },
        );
        const advanceFrame = (time: number) => {
          now = time;
          const callback = frame;
          frame = undefined;
          callback?.(time);
        };
        lng.Config.animationsEnabled = true;
        let animate: ReturnType<typeof v.vi.spyOn> | undefined;
        try {
          const [duration, setDuration] = s.createSignal(1000);
          let row!: lng.ElementNode;
          dispose = await mount(() => (
            <view width={1920} height={1080}>
              <Component
                ref={row}
                autofocus
                x={50}
                y={50}
                each={twelve}
                displaySize={4}
                transitionLeft={false}
                transitionRight={false}
                transitionUp={false}
                transitionDown={false}
                animationSettings={{ duration: duration() }}
              >
                {(item) => <Item item={item()} />}
              </Component>
            </view>
          ));
          animate = v.vi.spyOn(row, 'animate');
          await press(key);
          advanceFrame(1250);
          v.expect(row[axis]).toBeGreaterThan(target);
          v.expect(row[axis]).toBeLessThan(50);

          // A non-zero settings change must leave the current animation alone.
          setDuration(500);
          await flush();
          v.expect(row[axis]).toBeGreaterThan(target);

          setDuration(0);
          await flush();
          v.expect(row[axis]).toBe(target);
          v.expect(focusedId()).toBe('v1');
          advanceFrame(1500);
          v.expect(row[axis]).toBe(target);

          await press(key);
          advanceFrame(1600);
          v.expect(row[axis]).toBe(target);
          v.expect(focusedId()).toBe('v2');
          v.expect(row.cursor).toBe(2);

          setDuration(1000);
          await flush();
          await press(key);
          advanceFrame(1650);
          // Re-enabling animation restores an intermediate position.
          v.expect(row[axis]).toBeGreaterThan(target);
          advanceFrame(3000);
          v.expect(row[axis]).toBe(target);
          v.expect(focusedId()).toBe('v3');
        } finally {
          // Stop real DOM-renderer animations even when a regression fails early.
          for (const result of animate?.mock.results ?? []) {
            if (result.type === 'return') result.value.stop();
          }
          advanceFrame(now + 10000);
          animate?.mockRestore();
          lng.Config.animationsEnabled = false;
          clock.mockRestore();
          v.vi.unstubAllGlobals();
        }
      },
    );
  }
});

let dispose: (() => void) | undefined;
const animationsEnabled = lng.Config.animationsEnabled;

v.beforeAll(() => {
  lng.Config.animationsEnabled = false;
});
v.afterAll(() => {
  lng.Config.animationsEnabled = animationsEnabled;
});
v.afterEach(() => {
  dispose?.();
  dispose = undefined;
});

v.describe('VirtualRow: window and scroll modes', () => {
  v.it(
    'mounts displaySize + bufferSize (default 2) items, laid out by flex with gap 30',
    async () => {
      let row!: lng.ElementNode;
      dispose = await mount(() => (
        <view width={1920} height={1080}>
          <VirtualRow ref={row} autofocus x={50} each={twelve} displaySize={4}>
            {(item) => <Item item={item()} />}
          </VirtualRow>
        </view>
      ));
      v.expect(rowStep(row)).toEqual(['v0', 0, 0, 50, '0,1,2,3,4,5']);
      v.expect(row.children.map((c) => c.x)).toEqual([
        0, 230, 460, 690, 920, 1150,
      ]);
    },
  );

  // 12 items, displaySize 4, x=50, 200-wide children + gap 30. Thirteen Right
  // presses then four Left presses; after each press:
  // [focused, selected, cursor, x, data items mounted].
  const cases: Record<string, { initial: Step; right: Step[]; left: Step[] }> =
    {
      auto: {
        initial: ['v0', 0, 0, 50, '0,1,2,3,4,5'],
        right: [
          ['v1', 1, 1, -180, '0,1,2,3,4,5'],
          ['v2', 1, 2, -180, '1,2,3,4,5,6'],
          ['v3', 1, 3, -180, '2,3,4,5,6,7'],
          ['v4', 1, 4, -180, '3,4,5,6,7,8'],
          ['v5', 1, 5, -180, '4,5,6,7,8,9'],
          ['v6', 1, 6, -180, '5,6,7,8,9,10'],
          ['v7', 1, 7, -180, '6,7,8,9,10,11'],
          // The window runs off the end of the data and shrinks.
          ['v8', 1, 8, -180, '7,8,9,10,11'],
          ['v9', 1, 9, -180, '8,9,10,11'],
          ['v10', 2, 10, -180, '8,9,10,11'],
          ['v11', 3, 11, -180, '8,9,10,11'],
          ['v11', 3, 11, -180, '8,9,10,11'],
          ['v11', 3, 11, -180, '8,9,10,11'],
        ],
        left: [
          ['v10', 3, 10, -180, '7,8,9,10,11'],
          ['v9', 3, 9, -180, '6,7,8,9,10,11'],
          ['v8', 3, 8, -180, '5,6,7,8,9,10'],
          ['v7', 3, 7, -180, '4,5,6,7,8,9'],
        ],
      },
      'auto + wrap': {
        // Wrap keeps one item before the selection: the window starts at the
        // last item and x is shifted left by one slot.
        initial: ['v0', 1, 0, -180, '11,0,1,2,3,4'],
        right: [
          ['v1', 1, 1, -180, '0,1,2,3,4,5'],
          ['v2', 1, 2, -180, '1,2,3,4,5,6'],
          ['v3', 1, 3, -180, '2,3,4,5,6,7'],
          ['v4', 1, 4, -180, '3,4,5,6,7,8'],
          ['v5', 1, 5, -180, '4,5,6,7,8,9'],
          ['v6', 1, 6, -180, '5,6,7,8,9,10'],
          ['v7', 1, 7, -180, '6,7,8,9,10,11'],
          ['v8', 1, 8, -180, '7,8,9,10,11,0'],
          ['v9', 1, 9, -180, '8,9,10,11,0,1'],
          ['v10', 1, 10, -180, '9,10,11,0,1,2'],
          ['v11', 1, 11, -180, '10,11,0,1,2,3'],
          ['v0', 1, 0, -180, '11,0,1,2,3,4'],
          ['v1', 1, 1, -180, '0,1,2,3,4,5'],
        ],
        left: [
          ['v0', 1, 0, -180, '11,0,1,2,3,4'],
          ['v11', 1, 11, -180, '10,11,0,1,2,3'],
          ['v10', 1, 10, -180, '9,10,11,0,1,2'],
          ['v9', 1, 9, -180, '8,9,10,11,0,1'],
        ],
      },
      edge: {
        initial: ['v0', 0, 0, 50, '0,1,2,3,4,5'],
        right: [
          ['v1', 1, 1, 50, '0,1,2,3,4,5'],
          ['v2', 2, 2, 50, '0,1,2,3,4,5'],
          ['v3', 3, 3, 50, '0,1,2,3,4,5'],
          ['v4', 4, 4, -180, '0,1,2,3,4,5'],
          ['v5', 4, 5, -180, '1,2,3,4,5,6'],
          ['v6', 4, 6, -180, '2,3,4,5,6,7'],
          ['v7', 4, 7, -180, '3,4,5,6,7,8'],
          ['v8', 4, 8, -180, '4,5,6,7,8,9'],
          ['v9', 4, 9, -180, '5,6,7,8,9,10'],
          ['v10', 4, 10, -180, '6,7,8,9,10,11'],
          ['v11', 4, 11, -180, '7,8,9,10,11'],
          ['v11', 4, 11, -180, '7,8,9,10,11'],
          ['v11', 4, 11, -180, '7,8,9,10,11'],
        ],
        left: [
          ['v10', 3, 10, -180, '7,8,9,10,11'],
          ['v9', 2, 9, -180, '7,8,9,10,11'],
          ['v8', 1, 8, -180, '7,8,9,10,11'],
          ['v7', 1, 7, -180, '6,7,8,9,10,11'],
        ],
      },
      'edge + wrap': {
        initial: ['v0', 1, 0, -180, '11,0,1,2,3,4'],
        right: [
          ['v1', 2, 1, -180, '11,0,1,2,3,4'],
          ['v2', 3, 2, -180, '11,0,1,2,3,4'],
          ['v3', 4, 3, -180, '11,0,1,2,3,4'],
          ['v4', 4, 4, -180, '0,1,2,3,4,5'],
          ['v5', 4, 5, -180, '1,2,3,4,5,6'],
          ['v6', 4, 6, -180, '2,3,4,5,6,7'],
          ['v7', 4, 7, -180, '3,4,5,6,7,8'],
          ['v8', 4, 8, -180, '4,5,6,7,8,9'],
          ['v9', 4, 9, -180, '5,6,7,8,9,10'],
          ['v10', 4, 10, -180, '6,7,8,9,10,11'],
          ['v11', 4, 11, -180, '7,8,9,10,11,0'],
          ['v0', 4, 0, -180, '8,9,10,11,0,1'],
          ['v1', 4, 1, -180, '9,10,11,0,1,2'],
        ],
        left: [
          ['v0', 3, 0, -180, '9,10,11,0,1,2'],
          ['v11', 2, 11, -180, '9,10,11,0,1,2'],
          ['v10', 1, 10, -180, '9,10,11,0,1,2'],
          ['v9', 1, 9, -180, '8,9,10,11,0,1'],
        ],
      },
      always: {
        initial: ['v0', 0, 0, 50, '0,1,2,3,4,5'],
        right: [
          ['v1', 1, 1, -180, '0,1,2,3,4,5'],
          ['v2', 2, 2, -410, '0,1,2,3,4,5'],
          ['v3', 2, 3, -410, '1,2,3,4,5,6'],
          ['v4', 2, 4, -410, '2,3,4,5,6,7'],
          ['v5', 2, 5, -410, '3,4,5,6,7,8'],
          ['v6', 2, 6, -410, '4,5,6,7,8,9'],
          ['v7', 2, 7, -410, '5,6,7,8,9,10'],
          ['v8', 2, 8, -410, '6,7,8,9,10,11'],
          ['v9', 3, 9, -640, '6,7,8,9,10,11'],
          ['v10', 4, 10, -870, '6,7,8,9,10,11'],
          ['v11', 5, 11, -1100, '6,7,8,9,10,11'],
          ['v11', 5, 11, -1100, '6,7,8,9,10,11'],
          ['v11', 5, 11, -1100, '6,7,8,9,10,11'],
        ],
        left: [
          ['v10', 4, 10, -870, '6,7,8,9,10,11'],
          ['v9', 3, 9, -640, '6,7,8,9,10,11'],
          ['v8', 2, 8, -410, '6,7,8,9,10,11'],
          ['v7', 2, 7, -410, '5,6,7,8,9,10'],
        ],
      },
    };
  // 'always + wrap' produces exactly the 'auto + wrap' sequence today.
  cases['always + wrap'] = cases['auto + wrap']!;

  for (const [name, expected] of Object.entries(cases)) {
    v.it(
      `scroll="${name}": mounted items, selected, cursor and x after each press`,
      async () => {
        const [mode, wrap] = name.split(' + ') as [
          'auto' | 'edge' | 'always',
          string | undefined,
        ];
        let row!: lng.ElementNode;
        dispose = await mount(() => (
          <view width={1920} height={1080}>
            <VirtualRow
              ref={row}
              autofocus
              x={50}
              each={twelve}
              displaySize={4}
              scroll={mode}
              wrap={wrap === 'wrap'}
            >
              {(item) => <Item item={item()} />}
            </VirtualRow>
          </view>
        ));
        v.expect(rowStep(row)).toEqual(expected.initial);
        const right: Step[] = [];
        for (let i = 0; i < 13; i++) {
          await press('ArrowRight');
          right.push(rowStep(row));
        }
        v.expect(right).toEqual(expected.right);
        const left: Step[] = [];
        for (let i = 0; i < 4; i++) {
          await press('ArrowLeft');
          left.push(rowStep(row));
        }
        v.expect(left).toEqual(expected.left);
      },
    );
  }

  // B13 (fixed in 1.7): scroll="none" (and "center", which VirtualRow does
  // not implement and treats like "none") never moved the window: only items
  // 0-5 were ever mounted, Right stopped at v5 and the press bubbled. Now the
  // window follows the cursor, keeping one item mounted on each side of it;
  // the row itself still never scrolls (x stays 50), like a Row with
  // scroll="none".
  v.it(
    'B13: scroll="none"/"center" on VirtualRow: the window follows the cursor, so every item is reachable; x never changes',
    async () => {
      for (const mode of ['none', 'center'] as const) {
        let row!: lng.ElementNode;
        const parentRight = v.vi.fn(() => true);
        dispose = await mount(() => (
          <view width={1920} height={1080} onRight={parentRight}>
            <VirtualRow
              ref={row}
              autofocus
              x={50}
              each={twelve}
              displaySize={4}
              scroll={mode}
            >
              {(item) => <Item item={item()} />}
            </VirtualRow>
          </view>
        ));
        const seen: Step[] = [rowStep(row)];
        for (let i = 0; i < 13; i++) {
          await press('ArrowRight');
          seen.push(rowStep(row));
        }
        for (let i = 0; i < 7; i++) {
          await press('ArrowLeft');
          seen.push(rowStep(row));
        }
        v.expect(seen).toEqual([
          ['v0', 0, 0, 50, '0,1,2,3,4,5'],
          ['v1', 1, 1, 50, '0,1,2,3,4,5'],
          ['v2', 2, 2, 50, '0,1,2,3,4,5'],
          ['v3', 3, 3, 50, '0,1,2,3,4,5'],
          ['v4', 4, 4, 50, '0,1,2,3,4,5'],
          // The next item must stay mounted: the window moves.
          ['v5', 4, 5, 50, '1,2,3,4,5,6'],
          ['v6', 4, 6, 50, '2,3,4,5,6,7'],
          ['v7', 4, 7, 50, '3,4,5,6,7,8'],
          ['v8', 4, 8, 50, '4,5,6,7,8,9'],
          ['v9', 4, 9, 50, '5,6,7,8,9,10'],
          ['v10', 4, 10, 50, '6,7,8,9,10,11'],
          ['v11', 5, 11, 50, '6,7,8,9,10,11'],
          // At the end the press bubbles.
          ['v11', 5, 11, 50, '6,7,8,9,10,11'],
          ['v11', 5, 11, 50, '6,7,8,9,10,11'],
          ['v10', 4, 10, 50, '6,7,8,9,10,11'],
          ['v9', 3, 9, 50, '6,7,8,9,10,11'],
          ['v8', 2, 8, 50, '6,7,8,9,10,11'],
          ['v7', 1, 7, 50, '6,7,8,9,10,11'],
          ['v6', 1, 6, 50, '5,6,7,8,9,10'],
          ['v5', 1, 5, 50, '4,5,6,7,8,9'],
          ['v4', 1, 4, 50, '3,4,5,6,7,8'],
        ]);
        v.expect(parentRight).toHaveBeenCalledTimes(2);
        dispose();
        dispose = undefined;
      }
    },
  );

  // B13 with wrap: the window follows the cursor around the end of the data
  // (it is a modular window, as in the other wrap modes), so Right past the
  // last item wraps to the first and Left past the first to the last.
  v.it(
    'B13: scroll="none" + wrap on VirtualRow: Right past the last item wraps to the first; x never changes after mount',
    async () => {
      let row!: lng.ElementNode;
      const parentRight = v.vi.fn(() => true);
      const parentLeft = v.vi.fn(() => true);
      dispose = await mount(() => (
        <view
          width={1920}
          height={1080}
          onRight={parentRight}
          onLeft={parentLeft}
        >
          <VirtualRow
            ref={row}
            autofocus
            x={50}
            each={twelve}
            displaySize={4}
            scroll="none"
            wrap
          >
            {(item) => <Item item={item()} />}
          </VirtualRow>
        </view>
      ));
      const seen: Step[] = [rowStep(row)];
      for (let i = 0; i < 13; i++) {
        await press('ArrowRight');
        seen.push(rowStep(row));
      }
      for (let i = 0; i < 3; i++) {
        await press('ArrowLeft');
        seen.push(rowStep(row));
      }
      v.expect(seen).toEqual([
        // As in the other wrap modes, one item before the cursor and the row
        // one slot left (wrap's mount offset): v0 is at screen x 50.
        ['v0', 1, 0, -180, '11,0,1,2,3,4'],
        ['v1', 2, 1, -180, '11,0,1,2,3,4'],
        ['v2', 3, 2, -180, '11,0,1,2,3,4'],
        ['v3', 4, 3, -180, '11,0,1,2,3,4'],
        ['v4', 4, 4, -180, '0,1,2,3,4,5'],
        ['v5', 4, 5, -180, '1,2,3,4,5,6'],
        ['v6', 4, 6, -180, '2,3,4,5,6,7'],
        ['v7', 4, 7, -180, '3,4,5,6,7,8'],
        ['v8', 4, 8, -180, '4,5,6,7,8,9'],
        ['v9', 4, 9, -180, '5,6,7,8,9,10'],
        ['v10', 4, 10, -180, '6,7,8,9,10,11'],
        ['v11', 4, 11, -180, '7,8,9,10,11,0'],
        // Past the last item: the first, then the second.
        ['v0', 4, 0, -180, '8,9,10,11,0,1'],
        ['v1', 4, 1, -180, '9,10,11,0,1,2'],
        ['v0', 3, 0, -180, '9,10,11,0,1,2'],
        ['v11', 2, 11, -180, '9,10,11,0,1,2'],
        ['v10', 1, 10, -180, '9,10,11,0,1,2'],
      ]);
      v.expect(parentRight).not.toHaveBeenCalled();
      v.expect(parentLeft).not.toHaveBeenCalled();
    },
  );

  v.it(
    'B13: scroll="none" + wrap with fewer items than the window (displaySize < count < displaySize + bufferSize): each item mounted once, every press moves',
    async () => {
      let row!: lng.ElementNode;
      const parentRight = v.vi.fn(() => true);
      dispose = await mount(() => (
        <view width={1920} height={1080} onRight={parentRight}>
          <VirtualRow
            ref={row}
            autofocus
            x={50}
            each={[0, 1, 2, 3, 4]}
            displaySize={4}
            scroll="none"
            wrap
          >
            {(item) => <Item item={item()} />}
          </VirtualRow>
        </view>
      ));
      const step = (): [...Step, number] => [
        ...rowStep(row),
        row.x + lng.activeElement()!.x,
      ];
      const seen = [step()];
      for (let i = 0; i < 7; i++) {
        await press('ArrowRight');
        seen.push(step());
      }
      for (let i = 0; i < 3; i++) {
        await press('ArrowLeft');
        seen.push(step());
      }
      // [focused, selected, cursor, x, mounted, focused screen x]: five
      // items in a window of five, the focus kept in slots 1-3.
      v.expect(seen).toEqual([
        ['v0', 1, 0, -180, '4,0,1,2,3', 50],
        ['v1', 2, 1, -180, '4,0,1,2,3', 280],
        ['v2', 3, 2, -180, '4,0,1,2,3', 510],
        ['v3', 3, 3, -180, '0,1,2,3,4', 510],
        ['v4', 3, 4, -180, '1,2,3,4,0', 510],
        ['v0', 3, 0, -180, '2,3,4,0,1', 510],
        ['v1', 3, 1, -180, '3,4,0,1,2', 510],
        ['v2', 3, 2, -180, '4,0,1,2,3', 510],
        ['v1', 2, 1, -180, '4,0,1,2,3', 280],
        ['v0', 1, 0, -180, '4,0,1,2,3', 50],
        ['v4', 1, 4, -180, '3,4,0,1,2', 50],
      ]);
      v.expect(parentRight).not.toHaveBeenCalled();
    },
  );

  // B14 (fixed in 1.7): a window shift moves the row by one slot, the
  // item's unscaled size plus the gap, which is how far flex moves the items.
  // With factorScale and a `$focus` scale of 1.2 it moved by 200 * 1.2 + 30 =
  // 270 instead of 230 whenever it saw the scale, so the focused item drifted
  // 40 left per shift (screen x 50, 10, -30, ... on the plain path, before and
  // after the first B14 attempt that read `$focus`, which spread the drift to
  // the wrap and initial-selected paths). factorScale has no effect now: the
  // positions are the same with and without it.
  //
  // Animations are on, as in an app. The DOM renderer's animations run on
  // requestAnimationFrame, and jsdom's frame time is on another clock than
  // the performance.now() the animations start from, so frames are driven
  // here with a time far ahead: each shift animation ends on its first frame.
  v.it(
    'B14: with factorScale and a $focus scale, the focused item keeps its screen x across window shifts (animations on)',
    async () => {
      const settle = async () => {
        for (let i = 0; i < 4; i++) await flush();
      };
      const jsdomFrame = globalThis.requestAnimationFrame;
      v.vi.stubGlobal(
        'requestAnimationFrame',
        (cb: (time: number) => void) =>
          setTimeout(() => cb(performance.now() + 1e6), 0),
      );
      // Animations of earlier tests (on by default) can leave the DOM
      // renderer's loop waiting on a jsdom frame, up to ~16 ms away, and the
      // loop requests no other frame meanwhile. Let that frame run: its
      // next request goes to the stub.
      await new Promise<void>((resolve) => jsdomFrame(() => resolve()));
      lng.Config.animationsEnabled = true;
      try {
        // Focused item's screen x (row x + its x) at mount, then after Right
        // x5 and Left x3.
        const expected: Record<string, number[]> = {
          plain: [50, 50, 50, 50, 50, 50, 50, 50, 50],
          wrap: [50, 50, 50, 50, 50, 50, 50, 50, 50],
          // The same with or without factorScale. The fifth press is the end
          // of the list: the window stops and the focus moves right. (Before
          // 1.7.2 the first press after an initial `selected` also moved the
          // focused item one slot right.)
          selected: [50, 50, 50, 50, 50, 280, 280, 280, 280],
        };
        for (const factorScale of [true, false]) {
          for (const variant of ['plain', 'wrap', 'selected']) {
            let row!: lng.ElementNode;
            dispose = await mount(() => (
              <view width={1920} height={1080}>
                <VirtualRow
                  ref={row}
                  autofocus
                  x={50}
                  each={twelve}
                  displaySize={4}
                  factorScale={factorScale}
                  wrap={variant === 'wrap'}
                  selected={variant === 'selected' ? 5 : undefined}
                >
                  {(item) => (
                    <view
                      id={`v${item()}`}
                      item={item()}
                      width={200}
                      height={100}
                      style={{ $focus: { scale: 1.2 } }}
                    />
                  )}
                </VirtualRow>
              </view>
            ));
            await settle();
            const screenX = () => row.x + lng.activeElement()!.x;
            const seen = [screenX()];
            for (const key of [
              'ArrowRight',
              'ArrowRight',
              'ArrowRight',
              'ArrowRight',
              'ArrowRight',
              'ArrowLeft',
              'ArrowLeft',
              'ArrowLeft',
            ]) {
              await press(key);
              await settle();
              seen.push(screenX());
            }
            v.expect([factorScale, variant, seen]).toEqual([
              factorScale,
              variant,
              expected[variant],
            ]);
            dispose();
            dispose = undefined;
          }
        }
      } finally {
        lng.Config.animationsEnabled = false;
        v.vi.unstubAllGlobals();
      }
    },
  );

  v.it(
    'displaySize >= item count: everything is mounted, nothing shifts, wrap wraps the children',
    async () => {
      let row!: lng.ElementNode;
      dispose = await mount(() => (
        <view width={1920} height={1080}>
          <VirtualRow
            ref={row}
            autofocus
            x={50}
            each={[0, 1, 2]}
            displaySize={4}
            wrap
          >
            {(item) => <Item item={item()} />}
          </VirtualRow>
        </view>
      ));
      const seen: Step[] = [rowStep(row)];
      for (const key of [
        'ArrowRight',
        'ArrowRight',
        'ArrowRight',
        'ArrowLeft',
      ]) {
        await press(key);
        seen.push(rowStep(row));
      }
      v.expect(seen).toEqual([
        ['v0', 0, 0, 50, '0,1,2'],
        ['v1', 1, 1, 50, '0,1,2'],
        ['v2', 2, 2, 50, '0,1,2'],
        ['v0', 0, 0, 50, '0,1,2'],
        ['v2', 2, 2, 50, '0,1,2'],
      ]);
    },
  );

  v.it(
    'scroll="auto", item count === displaySize: the row scrolls one slot, the last item ends where it does for a longer list',
    async () => {
      let row!: lng.ElementNode;
      dispose = await mount(() => (
        <view width={1920} height={1080}>
          <VirtualRow
            ref={row}
            autofocus
            x={50}
            each={[0, 1, 2, 3]}
            displaySize={4}
          >
            {(item) => <Item item={item()} />}
          </VirtualRow>
        </view>
      ));
      const focusedX = () => row.x + (lng.activeElement() as lng.ElementNode).x;
      const seen = [[focusedId(), focusedX()]];
      for (const key of [
        'ArrowRight',
        'ArrowRight',
        'ArrowRight',
        'ArrowRight',
        'ArrowLeft',
        'ArrowLeft',
        'ArrowLeft',
      ]) {
        await press(key);
        seen.push([focusedId(), focusedX()]);
      }
      // As with 5 or 12 items, the last item ends at 510, one slot short of
      // 740: with no scroll it ended at 740, out of view. Left retraces the
      // longer lists' path back to 50.
      v.expect(seen).toEqual([
        ['v0', 50],
        ['v1', 50],
        ['v2', 280],
        ['v3', 510],
        ['v3', 510],
        ['v2', 510],
        ['v1', 280],
        ['v0', 50],
      ]);
    },
  );
});

v.describe('VirtualRow: bufferSize and onEndReached', () => {
  v.it(
    'bufferSize sets how many extra items are mounted; onEndReached fires on every press within onEndReachedThreshold; appended items extend the window',
    async () => {
      let row!: lng.ElementNode;
      const [items, setItems] = s.createSignal(twelve);
      const onEndReached = v.vi.fn();
      dispose = await mount(() => (
        <view width={1920} height={1080}>
          <VirtualRow
            ref={row}
            autofocus
            x={50}
            each={items()}
            displaySize={3}
            bufferSize={1}
            onEndReached={onEndReached}
            onEndReachedThreshold={3}
          >
            {(item) => <Item item={item()} />}
          </VirtualRow>
        </view>
      ));
      const seen: [...Step, number][] = [[...rowStep(row), 0]];
      for (let i = 0; i < 11; i++) {
        await press('ArrowRight');
        seen.push([...rowStep(row), onEndReached.mock.calls.length]);
      }
      // displaySize 3 + bufferSize 1 = 4 mounted. Threshold 3 of 12: fires once
      // the cursor reaches 9, and again on each later press.
      v.expect(seen).toEqual([
        ['v0', 0, 0, 50, '0,1,2,3', 0],
        ['v1', 1, 1, -180, '0,1,2,3', 0],
        ['v2', 1, 2, -180, '1,2,3,4', 0],
        ['v3', 1, 3, -180, '2,3,4,5', 0],
        ['v4', 1, 4, -180, '3,4,5,6', 0],
        ['v5', 1, 5, -180, '4,5,6,7', 0],
        ['v6', 1, 6, -180, '5,6,7,8', 0],
        ['v7', 1, 7, -180, '6,7,8,9', 0],
        ['v8', 1, 8, -180, '7,8,9,10', 0],
        ['v9', 1, 9, -180, '8,9,10,11', 1],
        ['v10', 1, 10, -180, '9,10,11', 2],
        ['v11', 2, 11, -180, '9,10,11', 3],
      ]);

      // The app appends a page in response.
      setItems(Array.from({ length: 16 }, (_, i) => i));
      await flush();
      v.expect(rowStep(row)).toEqual(['v11', 1, 11, -180, '10,11,12,13']);
      await press('ArrowRight', 'ArrowRight');
      v.expect(rowStep(row)).toEqual(['v13', 1, 13, -180, '12,13,14,15']);
      // 16 - 3 = 13: fires for cursor 13 but not 12.
      v.expect(onEndReached).toHaveBeenCalledTimes(4);
    },
  );

  v.it(
    'onEndReached is never called without onEndReachedThreshold',
    async () => {
      let row!: lng.ElementNode;
      const onEndReached = v.vi.fn();
      dispose = await mount(() => (
        <view width={1920} height={1080}>
          <VirtualRow
            ref={row}
            autofocus
            x={50}
            each={twelve}
            displaySize={3}
            onEndReached={onEndReached}
          >
            {(item) => <Item item={item()} />}
          </VirtualRow>
        </view>
      ));
      await press(...Array.from({ length: 12 }, () => 'ArrowRight'));
      v.expect(row.cursor).toBe(11);
      v.expect(onEndReached).not.toHaveBeenCalled();
    },
  );
});

v.describe('VirtualRow: onSelectedChanged and selected', () => {
  v.it(
    'onSelectedChanged is called as (idx, container, active, lastIdx), this = container; idx is the child index before the window shift; this.cursor is still the previous data index',
    async () => {
      let row!: lng.ElementNode;
      const calls: unknown[][] = [];
      dispose = await mount(() => (
        <view width={1920} height={1080}>
          <VirtualRow
            ref={row}
            autofocus
            x={50}
            each={twelve}
            displaySize={4}
            onSelectedChanged={function (
              this: lng.ElementNode,
              idx,
              container,
              active,
              lastIdx,
            ) {
              calls.push([
                this === row,
                container === row,
                idx,
                active.item,
                lastIdx,
                this.cursor,
              ]);
            }}
          >
            {(item) => <Item item={item()} />}
          </VirtualRow>
        </view>
      ));
      await press('ArrowRight', 'ArrowRight', 'ArrowRight');
      // [this, container, idx, active.item, lastIdx, this.cursor]
      v.expect(calls).toEqual([
        // Once on mount (autofocus).
        [true, true, 0, 0, 0, 0],
        [true, true, 1, 1, 0, 0],
        // The window then shifts and selected is corrected back to 1.
        [true, true, 2, 2, 1, 1],
        [true, true, 2, 3, 1, 2],
      ]);
      // After the press cursor is the data index of the focused item.
      v.expect([row.cursor, row.selected, focusedId()]).toEqual([3, 1, 'v3']);
    },
  );

  v.it(
    'selected: initial value is a data index; a reactive change moves focus and the window without onSelectedChanged',
    async () => {
      let row!: lng.ElementNode;
      const [sel, setSel] = s.createSignal(5);
      const calls: unknown[][] = [];
      dispose = await mount(() => (
        <view width={1920} height={1080}>
          <VirtualRow
            ref={row}
            autofocus
            x={50}
            each={twelve}
            displaySize={4}
            selected={sel()}
            onSelectedChanged={(idx, _c, active, lastIdx) =>
              calls.push([idx, active.id, lastIdx])
            }
          >
            {(item) => <Item item={item()} />}
          </VirtualRow>
        </view>
      ));
      v.expect(rowStep(row)).toEqual(['v5', 1, 5, -180, '4,5,6,7,8,9']);
      v.expect(calls).toEqual([[1, 'v5', 1]]);

      // The presses after an initial selected keep x where it is, as when
      // the row starts at 0 (see the auto case). Before 1.7.2 the first press
      // put x back to 50, one slot too far.
      await press('ArrowRight');
      v.expect(rowStep(row)).toEqual(['v6', 1, 6, -180, '5,6,7,8,9,10']);
      await press('ArrowLeft', 'ArrowLeft');
      v.expect(rowStep(row)).toEqual(['v4', 1, 4, -180, '3,4,5,6,7,8']);
      calls.length = 0;

      // A reactive change on a scrolled row places it as the initial value
      // does (one slot, not one more on top of the current scroll). Near the
      // end, the window is the one navigation reaches there.
      setSel(9);
      await flush();
      v.expect(rowStep(row)).toEqual(['v9', 1, 9, -180, '8,9,10,11']);
      v.expect(calls).toEqual([]);

      await press('ArrowRight');
      v.expect(rowStep(row)).toEqual(['v10', 2, 10, -180, '8,9,10,11']);
      v.expect(calls).toEqual([[2, 'v10', 1]]);
    },
  );

  v.it(
    'selected + wrap: the selected data item is placed in slot 1',
    async () => {
      let row!: lng.ElementNode;
      dispose = await mount(() => (
        <view width={1920} height={1080}>
          <VirtualRow
            ref={row}
            autofocus
            x={50}
            each={twelve}
            displaySize={4}
            wrap
            selected={5}
          >
            {(item) => <Item item={item()} />}
          </VirtualRow>
        </view>
      ));
      const seen: Step[] = [rowStep(row)];
      for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowLeft']) {
        await press(key);
        seen.push(rowStep(row));
      }
      v.expect(seen).toEqual([
        ['v5', 1, 5, -180, '4,5,6,7,8,9'],
        ['v6', 1, 6, -180, '5,6,7,8,9,10'],
        ['v5', 1, 5, -180, '4,5,6,7,8,9'],
        ['v4', 1, 4, -180, '3,4,5,6,7,8'],
      ]);
    },
  );
});

v.describe('VirtualColumn', () => {
  v.it(
    'Down/Up shift the window and y; Left/Right are not handled',
    async () => {
      let col!: lng.ElementNode;
      const parentRight = v.vi.fn(() => true);
      dispose = await mount(() => (
        <view width={1920} height={1080} onRight={parentRight}>
          <VirtualColumn
            ref={col}
            autofocus
            y={50}
            each={twelve}
            displaySize={3}
          >
            {(item) => <Item item={item()} />}
          </VirtualColumn>
        </view>
      ));
      const colStep = (): Step => [
        focusedId(),
        col.selected,
        col.cursor as number,
        col.y,
        mounted(col),
      ];
      v.expect(col.children.map((c) => c.y)).toEqual([0, 130, 260, 390, 520]);
      const seen: Step[] = [colStep()];
      for (const key of [
        'ArrowDown',
        'ArrowDown',
        'ArrowDown',
        'ArrowUp',
        'ArrowRight',
      ]) {
        await press(key);
        seen.push(colStep());
      }
      // 100-high children + gap 30: one slot is 130.
      v.expect(seen).toEqual([
        ['v0', 0, 0, 50, '0,1,2,3,4'],
        ['v1', 1, 1, -80, '0,1,2,3,4'],
        ['v2', 1, 2, -80, '1,2,3,4,5'],
        ['v3', 1, 3, -80, '2,3,4,5,6'],
        ['v2', 1, 2, -80, '1,2,3,4,5'],
        ['v2', 1, 2, -80, '1,2,3,4,5'],
      ]);
      v.expect(parentRight).toHaveBeenCalledTimes(1);
      v.expect(col.x).toBe(0);
    },
  );
});

v.describe('VirtualRow: work per press (1.7)', () => {
  // Counts the row's flex passes: updateLayout calls, from the post-mutation
  // layout phase and from VirtualRow itself.
  const countLayouts = (row: lng.ElementNode) => {
    const counter = { n: 0 };
    const updateLayout = row.updateLayout;
    row.updateLayout = function (this: lng.ElementNode) {
      counter.n++;
      return updateLayout.call(this);
    };
    return counter;
  };

  v.it(
    'a press re-runs only the props that depend on the cursor: an unrelated prop getter is not read again (1.7)',
    async () => {
      let row!: lng.ElementNode;
      let reads = 0;
      const probe = () => {
        reads++;
        return 1;
      };
      dispose = await mount(() => (
        <view width={1920} height={1080}>
          <VirtualRow
            ref={row}
            autofocus
            x={50}
            each={twelve}
            displaySize={4}
            probe={probe()}
          >
            {(item) => <Item item={item()} />}
          </VirtualRow>
        </view>
      ));
      const before = reads;
      await press('ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft');
      v.expect(row.cursor).toBe(2);
      // It was read again on every press: the cursor was in the spread.
      v.expect(reads).toBe(before);
    },
  );

  v.it(
    'with animations on, each window shift animates the row to the same x the non-animated shift sets',
    async () => {
      let now = 0;
      // Presses far apart: the adaptive duration is the full duration.
      const spy = v.vi
        .spyOn(performance, 'now')
        .mockImplementation(() => (now += 1000));
      lng.Config.animationsEnabled = true;
      try {
        let row!: lng.ElementNode;
        dispose = await mount(() => (
          <view width={1920} height={1080}>
            <VirtualRow
              ref={row}
              autofocus
              x={50}
              each={twelve}
              displaySize={4}
            >
              {(item) => <Item item={item()} />}
            </VirtualRow>
          </view>
        ));
        const targets: unknown[] = [];
        row.animate = (props, settings) => {
          // Copied at the call, as the renderers do.
          targets.push([props.x, settings?.duration]);
          return {
            state: 'stopped',
            start() {
              return this;
            },
            stop() {},
          } as unknown as lng.IAnimationController;
        };
        await press('ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft');
        const duration = row.animationSettings?.duration;
        // The auto case's x after each press (-180), the left press included.
        v.expect(targets).toEqual([
          [-180, duration],
          [-180, duration],
          [-180, duration],
          [-180, duration],
        ]);
        v.expect(row.cursor).toBe(2);
      } finally {
        lng.Config.animationsEnabled = false;
        spy.mockRestore();
      }
    },
  );

  // Eight Right presses then four Left presses.
  const expected = {
    auto: [0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    always: [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    edge: [0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 1],
  };
  for (const mode of ['auto', 'always', 'edge'] as const) {
    v.it(`scroll="${mode}": a press lays the row out at most once`, async () => {
      let row!: lng.ElementNode;
      dispose = await mount(() => (
        <view width={1920} height={1080}>
          <VirtualRow
            ref={row}
            autofocus
            x={50}
            each={twelve}
            displaySize={4}
            scroll={mode}
          >
            {(item) => <Item item={item()} />}
          </VirtualRow>
        </view>
      ));
      const counter = countLayouts(row);
      const passes: number[] = [];
      for (const key of [
        ...Array.from({ length: 8 }, () => 'ArrowRight'),
        ...Array.from({ length: 4 }, () => 'ArrowLeft'),
      ]) {
        counter.n = 0;
        await press(key);
        passes.push(counter.n);
      }
      // One pass for a press that changes the window, none for a press that
      // only moves the row or the focus (it was two and one).
      v.expect(passes).toEqual(expected[mode]);
    });
  }
});

v.describe('VirtualRow: each replaced with new items', () => {
  type Tile = { id: number };
  const toTiles = (ids: number[]): Tile[] => ids.map((id) => ({ id }));
  const TileItem = (props: { item: Tile }) => (
    <view id={`t${props.item.id}`} item={props.item} width={200} height={100} />
  );
  const changes: Record<string, (ids: number[]) => number[]> = {
    'moves the focused item to the front': (ids) => [
      ids[3]!,
      ...ids.filter((_, i) => i !== 3),
    ],
    'removes the focused item': (ids) => ids.filter((_, i) => i !== 3),
  };

  for (const [scroll, wrap] of [
    ['always', true],
    ['auto', false],
  ] as const) {
    for (const [name, change] of Object.entries(changes)) {
      v.it(
        `scroll="${scroll}"${wrap ? ' + wrap' : ''}, ${name}: focus stays on the selected child`,
        async () => {
          const ids = Array.from({ length: 20 }, (_, i) => i);
          const [each, setEach] = s.createSignal(toTiles(ids));
          let row!: lng.ElementNode;
          dispose = await mount(() => (
            <view width={1920} height={1080}>
              <VirtualRow
                ref={row}
                autofocus
                x={50}
                each={each()}
                displaySize={4}
                scroll={scroll}
                wrap={wrap}
              >
                {(item) => <TileItem item={item()} />}
              </VirtualRow>
            </view>
          ));
          await press('ArrowRight', 'ArrowRight', 'ArrowRight');
          const changed = change(ids);
          setEach(toTiles(changed));
          await flush();

          const steps: [boolean, string | undefined][] = [];
          for (let i = 0; i < 2; i++) {
            await press('ArrowRight');
            steps.push([
              row.children[row.selected] === lng.activeElement(),
              focusedId(),
            ]);
          }
          v.expect(steps).toEqual([
            [true, `t${changed[4]}`],
            [true, `t${changed[5]}`],
          ]);
        },
      );
    }
  }
});

v.describe('VirtualRow: initial selected (scroll="auto")', () => {
  // 12 items, displaySize 4, 200-wide children + gap 30: the visible slots
  // are at screen x = row x + 0, 230, 460, 690. An initial `selected` places
  // the window as navigation would, and the presses after it keep the row
  // where it is.
  const screenX = (row: lng.ElementNode) => row.x + lng.activeElement()!.x;
  const cases: [x: number, selected: number, screen: number, window: string][] =
    [
      [50, 11, 510, '8,9,10,11'],
      [50, 10, 280, '8,9,10,11'],
      [50, 9, 50, '8,9,10,11'],
      [50, 5, 50, '4,5,6,7,8,9'],
      [0, 11, 460, '8,9,10,11'],
      [0, 5, 0, '4,5,6,7,8,9'],
    ];
  for (const [x, selected, screen, window] of cases) {
    v.it(
      `x=${x}, selected=${selected}: the focused item is visible and keeps its screen x`,
      async () => {
        let row!: lng.ElementNode;
        dispose = await mount(() => (
          <view width={1920} height={1080}>
            <VirtualRow
              ref={row}
              autofocus
              x={x}
              each={twelve}
              displaySize={4}
              selected={selected}
            >
              {(item) => <Item item={item()} />}
            </VirtualRow>
          </view>
        ));
        await flush();
        v.expect([focusedId(), screenX(row), mounted(row)]).toEqual([
          `v${selected}`,
          screen,
          window,
        ]);
        const seen: [string | undefined, number][] = [];
        for (const key of [
          'ArrowLeft',
          'ArrowLeft',
          'ArrowLeft',
          'ArrowRight',
        ]) {
          await press(key);
          seen.push([focusedId(), screenX(row)]);
        }
        v.expect(seen).toEqual([
          [`v${selected - 1}`, screen],
          [`v${selected - 2}`, screen],
          [`v${selected - 3}`, screen],
          [`v${selected - 2}`, screen],
        ]);
      },
    );
  }
});

v.describe('VirtualRow: selected on a scrolled row', () => {
  for (const scroll of ['auto', 'edge', 'always'] as const) {
    v.it(
      `scroll="${scroll}": a reactive selected places the row as the initial value does`,
      async () => {
        const place = async (initial: number | undefined, keys: string[]) => {
          let row!: lng.ElementNode;
          const [sel, setSel] = s.createSignal(initial);
          const d = await mount(() => (
            <view width={1920} height={1080}>
              <VirtualRow
                ref={row}
                autofocus
                x={50}
                each={twelve}
                displaySize={4}
                scroll={scroll}
                selected={sel()}
              >
                {(item) => <Item item={item()} />}
              </VirtualRow>
            </view>
          ));
          await press(...keys);
          if (initial === undefined) {
            setSel(7);
            await flush();
          }
          await flush();
          const placed = [focusedId(), row.x + lng.activeElement()!.x];
          await press('ArrowRight');
          const next = [focusedId(), row.x + lng.activeElement()!.x];
          d();
          return [placed, next];
        };
        // selected={7} from the start vs. set to 7 after scrolling right.
        const fromStart = await place(7, []);
        const afterScroll = await place(undefined, [
          'ArrowRight',
          'ArrowRight',
          'ArrowRight',
          'ArrowRight',
          'ArrowRight',
        ]);
        v.expect(fromStart[0]![0]).toBe('v7');
        v.expect(afterScroll).toEqual(fromStart);
      },
    );
  }
});

v.describe('VirtualRow: initial selected (scroll="edge")', () => {
  for (const selected of [1, 3, 7, 11]) {
    v.it(`selected=${selected} focuses that item`, async () => {
      dispose = await mount(() => (
        <view width={1920} height={1080}>
          <VirtualRow
            autofocus
            x={50}
            each={twelve}
            displaySize={4}
            scroll="edge"
            selected={selected}
          >
            {(item) => <Item item={item()} />}
          </VirtualRow>
        </view>
      ));
      await flush();
      v.expect(focusedId()).toBe(`v${selected}`);
    });
  }
});

// Issue #53: with scroll="always", Row puts the focused item at `offset` on
// every press (from the first press: at mount the row stays where it is).
// VirtualRow and VirtualColumn ignored `offset` and kept the focused item at
// the row's own start. Row and Column are the reference here: 13 items, Right
// (Down) 14 times, past the end, then Left (Up) 14 times, past the start.
v.describe('VirtualRow/VirtualColumn: offset with scroll="always"', () => {
  const thirteen = Array.from({ length: 13 }, (_, i) => i);
  const keys = (forward: string, back: string) => [
    ...Array<string>(14).fill(forward),
    ...Array<string>(14).fill(back),
  ];

  async function focusedPositions(
    ui: () => s.JSX.Element,
    list: () => lng.ElementNode,
    axis: 'x' | 'y',
    presses: string[],
    settle = flush,
  ) {
    dispose = await mount(ui);
    await settle();
    const pos = () => list()[axis] + lng.activeElement()![axis];
    const seen = [`${focusedId()}@${pos()}`];
    for (const key of presses) {
      await press(key);
      await settle();
      seen.push(`${focusedId()}@${pos()}`);
    }
    dispose();
    dispose = undefined;
    return seen;
  }

  const rowPresses = keys('ArrowRight', 'ArrowLeft');
  const rowReference = () => {
    let row!: lng.ElementNode;
    return focusedPositions(
      () => (
        <view width={1920} height={1080}>
          <Row ref={row} autofocus x={50} scroll="always" offset={100}>
            <s.For each={thirteen}>{(i) => <Item item={i} />}</s.For>
          </Row>
        </view>
      ),
      () => row,
      'x',
      rowPresses,
    );
  };
  const virtualRow = (wrap: boolean, settle?: () => Promise<void>) => {
    let row!: lng.ElementNode;
    return focusedPositions(
      () => (
        <view width={1920} height={1080}>
          <VirtualRow
            ref={row}
            autofocus
            x={50}
            each={thirteen}
            displaySize={4}
            bufferSize={2}
            scroll="always"
            offset={100}
            wrap={wrap}
          >
            {(item) => <Item item={item()} />}
          </VirtualRow>
        </view>
      ),
      () => row,
      'x',
      rowPresses,
      settle,
    );
  };

  v.it('VirtualRow keeps the focused item at offset, as Row does', async () => {
    const expected = await rowReference();
    // The reference itself: at offset from the first press on.
    v.expect(expected.slice(1).every((p) => p.endsWith('@100'))).toBe(true);
    v.expect(await virtualRow(false)).toEqual(expected);
  });

  v.it(
    'VirtualRow keeps the focused item at offset with animations on',
    async () => {
      const expected = await rowReference();
      const settle = async () => {
        for (let i = 0; i < 4; i++) await flush();
      };
      v.vi.stubGlobal('requestAnimationFrame', (cb: (time: number) => void) =>
        setTimeout(() => cb(performance.now() + 1e6), 0),
      );
      lng.Config.animationsEnabled = true;
      try {
        v.expect(await virtualRow(false, settle)).toEqual(expected);
      } finally {
        lng.Config.animationsEnabled = false;
        v.vi.unstubAllGlobals();
      }
    },
  );

  v.it(
    'VirtualRow with wrap keeps the focused item at offset on every press',
    async () => {
      const seen = await virtualRow(true);
      v.expect(seen.slice(1).every((p) => p.endsWith('@100'))).toBe(true);
    },
  );

  v.it(
    'VirtualColumn keeps the focused item at offset, as Column does',
    async () => {
      const presses = keys('ArrowDown', 'ArrowUp');
      const CellV = (props: { item: number }) => (
        <view
          id={`v${props.item}`}
          item={props.item}
          width={200}
          height={100}
        />
      );
      let col!: lng.ElementNode;
      const expected = await focusedPositions(
        () => (
          <view width={1920} height={1080}>
            <Column ref={col} autofocus y={50} scroll="always" offset={100}>
              <s.For each={thirteen}>{(i) => <CellV item={i} />}</s.For>
            </Column>
          </view>
        ),
        () => col,
        'y',
        presses,
      );
      let vcol!: lng.ElementNode;
      const seen = await focusedPositions(
        () => (
          <view width={1920} height={1080}>
            <VirtualColumn
              ref={vcol}
              autofocus
              y={50}
              each={thirteen}
              displaySize={4}
              scroll="always"
              offset={100}
            >
              {(item) => <CellV item={item()} />}
            </VirtualColumn>
          </view>
        ),
        () => vcol,
        'y',
        presses,
      );
      v.expect(seen).toEqual(expected);
    },
  );
});
