// The focus manager runs key handlers inside the owner it was created in, and
// Solid 2.0 rejects a signal write there (REACTIVE_WRITE_IN_OWNED_SCOPE)
// unless the signal opted in with `ownedWrite`. The error is thrown inside
// the key listener, so the press silently does nothing. Every primitive that
// keeps its position in a signal has to survive two presses.
import * as v from 'vitest';
import type { JSX } from 'solid-js';
import * as lng from '@solidtv/solid';
import {
  Column,
  FocusStackProvider,
  Grid,
  Row,
  VirtualColumn,
  VirtualGrid,
  VirtualRow,
  createInfiniteItems,
  useFocusStack,
} from '@solidtv/solid/primitives';
import { flush, mount } from './contract-focus-helpers.js';

const six = [0, 1, 2, 3, 4, 5];
const Item = (props: { item: number }) => (
  <view id={`o${props.item}`} item={props.item} width={100} height={50} />
);

const cases: [name: string, key: string, ui: () => JSX.Element][] = [
  [
    'Row',
    'ArrowRight',
    () => (
      <Row autofocus>
        {six.map((item) => (
          <Item item={item} />
        ))}
      </Row>
    ),
  ],
  [
    'Column',
    'ArrowDown',
    () => (
      <Column autofocus>
        {six.map((item) => (
          <Item item={item} />
        ))}
      </Column>
    ),
  ],
  [
    'Grid',
    'ArrowRight',
    () => (
      <Grid autofocus items={six} columns={6} itemWidth={100} itemHeight={50}>
        {(props) => <Item item={props.item} />}
      </Grid>
    ),
  ],
  [
    'VirtualRow',
    'ArrowRight',
    () => (
      <VirtualRow autofocus each={six} displaySize={4}>
        {(item) => <Item item={item()} />}
      </VirtualRow>
    ),
  ],
  [
    'VirtualColumn',
    'ArrowDown',
    () => (
      <VirtualColumn autofocus each={six} displaySize={4}>
        {(item) => <Item item={item()} />}
      </VirtualColumn>
    ),
  ],
  [
    'VirtualGrid',
    'ArrowRight',
    () => (
      <VirtualGrid autofocus width={700} columns={6} rows={1} each={six}>
        {(item) => <Item item={item()} />}
      </VirtualGrid>
    ),
  ],
];

const animationsEnabled = lng.Config.animationsEnabled;
v.beforeAll(() => {
  lng.Config.animationsEnabled = false;
});
v.afterAll(() => {
  lng.Config.animationsEnabled = animationsEnabled;
});

v.test.each(cases)(
  '%s: two presses of its forward key move focus two items on',
  async (_name, key, ui) => {
    const errors: unknown[] = [];
    const onError = (e: ErrorEvent) => errors.push(e.error);
    window.addEventListener('error', onError);
    const { target, dispose } = await mount(() => (
      <view width={1920} height={1080}>
        {ui()}
      </view>
    ));
    v.expect(lng.activeElement()?.id).toBe('o0');

    target.down(key);
    await flush();
    target.down(key);
    await flush();

    v.expect(errors).toEqual([]);
    v.expect(lng.activeElement()?.id).toBe('o2');
    window.removeEventListener('error', onError);
    dispose();
  },
);

// The setters the framework hands to an app are called from its key handlers
// too: the focus stack on Enter and Back, the next page from onEndReached.
v.test('the focus stack and createInfiniteItems can be written from a key handler', async () => {
  let stack!: ReturnType<typeof useFocusStack>;
  let node!: lng.ElementNode;
  let page!: () => number;
  let setPage!: (page: number) => void;
  const Capture = () => {
    stack = useFocusStack(false);
    const [, options] = createInfiniteItems<number>(() => Promise.resolve([]));
    page = options.page;
    setPage = options.setPage;
    return null;
  };
  const { target, dispose } = await mount(() => (
    <FocusStackProvider>
      <Capture />
      <view
        ref={node}
        autofocus
        onEnter={() => {
          stack.storeFocus(node);
          setPage(1);
          return true;
        }}
        onBack={() => {
          stack.restoreFocus();
          stack.clearFocusStack();
          return true;
        }}
      />
    </FocusStackProvider>
  ));

  target.down('Enter');
  await flush();
  v.expect(page()).toBe(1);
  target.down('Escape');
  await flush();
  dispose();
});
