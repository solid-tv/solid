// Solid 2.0 has no `/* @once */`: a prop expression with a call or a member
// read in it is read again every time the element's spread runs, which is on
// any reactive prop change. The primitives build their handlers and their
// style once, so each is made before the JSX and passed by name. This pins
// that: after an unrelated prop changes, the node still holds the same
// handler functions and the same style object, and the app's ref ran once.
import * as v from 'vitest';
import * as s from 'solid-js';
import * as lng from '@solidtv/solid';
import {
  Column,
  Grid,
  LazyRow,
  Row,
  VirtualColumn,
  VirtualGrid,
  VirtualRow,
} from '@solidtv/solid/primitives';
import { renderer } from './setup.js';

const six = [0, 1, 2, 3, 4, 5];
const Item = (props: { item: number }) => (
  <view item={props.item} width={100} height={50} />
);

interface Shared {
  ref: (el: lng.ElementNode) => void;
  alpha: number;
}

// The app's own handlers and style, so that each primitive has something to
// chain its own with: with nothing to chain, a chain is the primitive's own
// function and never changes.
const user = {
  onLeft: () => false,
  onRight: () => false,
  onUp: () => false,
  onDown: () => false,
  onLayout: () => {},
  onSelectedChanged: () => {},
  style: { color: 0xff0000ff },
};

const cases: [name: string, ui: (shared: Shared) => s.JSX.Element][] = [
  [
    'Row',
    (p) => (
      <Row {...user} ref={p.ref} alpha={p.alpha}>
        {six.map((item) => (
          <Item item={item} />
        ))}
      </Row>
    ),
  ],
  [
    'Column',
    (p) => (
      <Column {...user} ref={p.ref} alpha={p.alpha}>
        {six.map((item) => (
          <Item item={item} />
        ))}
      </Column>
    ),
  ],
  [
    'Grid',
    (p) => (
      <Grid {...user} ref={p.ref} alpha={p.alpha} items={six} columns={3}>
        {(props) => <Item item={props.item} />}
      </Grid>
    ),
  ],
  [
    'LazyRow',
    (p) => (
      <LazyRow {...user} ref={p.ref} alpha={p.alpha} each={six} upCount={3}>
        {(item) => <Item item={item()} />}
      </LazyRow>
    ),
  ],
  [
    'VirtualRow',
    (p) => (
      <VirtualRow
        {...user}
        ref={p.ref}
        alpha={p.alpha}
        each={six}
        displaySize={4}
      >
        {(item) => <Item item={item()} />}
      </VirtualRow>
    ),
  ],
  [
    'VirtualColumn',
    (p) => (
      <VirtualColumn
        {...user}
        ref={p.ref}
        alpha={p.alpha}
        each={six}
        displaySize={4}
      >
        {(item) => <Item item={item()} />}
      </VirtualColumn>
    ),
  ],
  [
    'VirtualGrid',
    (p) => (
      <VirtualGrid {...user} ref={p.ref} alpha={p.alpha} columns={3} each={six}>
        {(item) => <Item item={item()} />}
      </VirtualGrid>
    ),
  ],
];

const once = [
  'onLeft',
  'onRight',
  'onUp',
  'onDown',
  'onFocus',
  'onLayout',
  'onCreate',
  'onSelectedChanged',
  'scrollToIndex',
  'forwardFocus',
  'style',
] as const;

v.test.each(cases)(
  '%s: a reactive prop change leaves its handlers and style as they were made',
  (_name, ui) => {
    const [alpha, setAlpha] = s.createSignal(1);
    let node!: lng.ElementNode;
    const ref = v.vi.fn((el: lng.ElementNode) => {
      node = el;
    });
    const dispose = renderer.render(() =>
      ui({
        ref,
        get alpha() {
          return alpha();
        },
      }),
    );
    s.flush();
    const before = once.map((name) => node[name]);

    setAlpha(0.5);
    s.flush();

    v.expect(node.alpha).toBe(0.5);
    once.forEach((name, i) => {
      v.expect(node[name], name).toBe(before[i]);
    });
    v.expect(ref).toHaveBeenCalledTimes(1);
    dispose();
  },
);
