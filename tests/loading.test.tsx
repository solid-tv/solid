import * as v from 'vitest';
import * as s from 'solid-js';
import * as lng from '@solidtv/solid';
import {
  Loading,
  createBlurredImage,
  createInfiniteItems,
  lazy,
} from '@solidtv/solid/primitives';
import { renderer, waitForUpdate } from './setup.js';

const textOf = (n: lng.ElementNode): string =>
  (n.children as lng.ElementNode[])
    .map((c) => (typeof c.text === 'string' ? c.text : textOf(c)))
    .join('');

// The 1.x Suspense wrapper called Solid's `Suspense` as a plain function and
// invoked its return value as a memo accessor. Solid 2.0's `Loading` returns
// an Element, so the component was rebuilt. The failure mode (children never
// mounting, or mounting twice) is silent.
v.describe('Loading', () => {
  v.test('shows fallback while pending, then the children', async () => {
    let resolveIt!: (value: string) => void;
    const p = new Promise<string>((r) => {
      resolveIt = r;
    });
    const data = s.createMemo(() => p);

    let root!: lng.ElementNode;
    const dispose = renderer.render(() => (
      <view ref={root}>
        <Loading fallback={<text>loading</text>}>
          <text>{data()}</text>
        </Loading>
      </view>
    )) as unknown as () => void;

    await waitForUpdate();
    v.expect(textOf(root)).toBe('loading');

    resolveIt('done');
    await waitForUpdate();
    s.flush();
    await waitForUpdate();

    v.expect(textOf(root)).toBe('done');

    dispose();
  });

  v.test('renders children directly when nothing is pending', async () => {
    let root!: lng.ElementNode;
    const dispose = renderer.render(() => (
      <view ref={root}>
        <Loading fallback={<text>loading</text>}>
          <text>ready</text>
        </Loading>
      </view>
    )) as unknown as () => void;

    await waitForUpdate();
    v.expect(textOf(root)).toBe('ready');

    dispose();
  });

  // createInfiniteItems read its pages from a resource in 1.x, which never
  // suspended. A page being fetched must not put the boundary above the list
  // back on its fallback.
  v.test('createInfiniteItems fetching a page does not show the fallback', async () => {
    const resolvers: ((items: string[]) => void)[] = [];
    const fetcher = () =>
      new Promise<string[]>((resolve) => {
        resolvers.push(resolve);
      });
    let setPage!: (page: number) => void;
    let root!: lng.ElementNode;

    const List = () => {
      const [items, options] = createInfiniteItems<string>(fetcher);
      setPage = options.setPage;
      return <text>{items().join(',') || 'empty'}</text>;
    };

    const dispose = renderer.render(() => (
      <view ref={root}>
        <Loading fallback={<text>loading</text>}>
          <List />
        </Loading>
      </view>
    )) as unknown as () => void;

    await waitForUpdate();
    v.expect(textOf(root)).toBe('empty');

    resolvers[0]!(['a', 'b']);
    await waitForUpdate();
    s.flush();
    v.expect(textOf(root)).toBe('a,b');

    setPage(1);
    s.flush();
    await waitForUpdate();
    v.expect(textOf(root)).toBe('a,b');

    resolvers[1]!(['c']);
    await waitForUpdate();
    s.flush();
    v.expect(textOf(root)).toBe('a,b,c');

    dispose();
  });

  v.test('a lazy component shows the fallback until its chunk is in', async () => {
    let resolveChunk!: (mod: { default: () => s.JSX.Element }) => void;
    const Page = lazy(
      () =>
        new Promise<{ default: () => s.JSX.Element }>((resolve) => {
          resolveChunk = resolve;
        }),
    );
    let root!: lng.ElementNode;
    const dispose = renderer.render(() => (
      <view ref={root}>
        <Loading fallback={<text>loading</text>}>
          <Page />
        </Loading>
      </view>
    )) as unknown as () => void;

    await waitForUpdate();
    v.expect(textOf(root)).toBe('loading');

    resolveChunk({ default: () => <text>page</text> });
    await waitForUpdate();
    s.flush();
    await waitForUpdate();
    v.expect(textOf(root)).toBe('page');

    dispose();
  });

  // A route is left and entered again: the second mount must not depend on
  // anything the first one owned.
  v.test('a lazy component mounts again after its first mount was disposed', async () => {
    const Page = lazy(() =>
      Promise.resolve({ default: () => <text>page</text> }),
    );
    const mount = () => {
      let root!: lng.ElementNode;
      const dispose = renderer.render(() => (
        <view ref={root}>
          <Loading fallback={<text>loading</text>}>
            <Page />
          </Loading>
        </view>
      )) as unknown as () => void;
      return { root, dispose };
    };

    const first = mount();
    await waitForUpdate();
    s.flush();
    await waitForUpdate();
    v.expect(textOf(first.root)).toBe('page');
    first.dispose();

    const second = mount();
    await waitForUpdate();
    s.flush();
    v.expect(textOf(second.root)).toBe('page');
    second.dispose();
  });

  // The user backs out of a route before its chunk is in, then enters it
  // again: the load belongs to the lazy component, not to its first mount.
  v.test('a lazy component left while its chunk loads still mounts the next time', async () => {
    let resolveChunk!: (mod: { default: () => s.JSX.Element }) => void;
    const Page = lazy(
      () =>
        new Promise<{ default: () => s.JSX.Element }>((resolve) => {
          resolveChunk = resolve;
        }),
    );
    const mount = () => {
      let root!: lng.ElementNode;
      const dispose = renderer.render(() => (
        <view ref={root}>
          <Loading fallback={<text>loading</text>}>
            <Page />
          </Loading>
        </view>
      )) as unknown as () => void;
      return { root, dispose };
    };

    const first = mount();
    await waitForUpdate();
    v.expect(textOf(first.root)).toBe('loading');
    first.dispose();

    const second = mount();
    await waitForUpdate();
    v.expect(textOf(second.root)).toBe('loading');

    resolveChunk({ default: () => <text>page</text> });
    await waitForUpdate();
    s.flush();
    await waitForUpdate();
    v.expect(textOf(second.root)).toBe('page');
    second.dispose();
  });

  v.test('the fallback is not built when nothing is pending', async () => {
    let built = 0;
    const Fallback = () => {
      built++;
      return <text>loading</text>;
    };
    let root!: lng.ElementNode;
    const dispose = renderer.render(() => (
      <view ref={root}>
        <Loading fallback={<Fallback />}>
          <text>ready</text>
        </Loading>
      </view>
    )) as unknown as () => void;

    await waitForUpdate();
    v.expect(textOf(root)).toBe('ready');
    v.expect(built).toBe(0);
    dispose();
  });

  v.test('a preloaded lazy component renders at once', async () => {
    const Page = lazy(() =>
      Promise.resolve({ default: () => <text>page</text> }),
    );
    await Page.preload();
    let root!: lng.ElementNode;
    const dispose = renderer.render(() => (
      <view ref={root}>
        <Loading fallback={<text>loading</text>}>
          <Page />
        </Loading>
      </view>
    )) as unknown as () => void;
    v.expect(textOf(root)).toBe('page');
    dispose();
  });

  // createBlurredImage returned a resource in 1.x: a read was undefined until
  // the blur was done and never suspended.
  v.test('createBlurredImage reads undefined while the blur is pending, and null for no source', async () => {
    // An image that never loads: the blur stays pending.
    v.vi.stubGlobal('Image', class {});
    let root!: lng.ElementNode;
    const Blurred = () => {
      const blurred = createBlurredImage(() => 'poster.png');
      const none = createBlurredImage(() => null);
      return (
        <text>
          {String(blurred())},{String(none())}
        </text>
      );
    };
    const dispose = renderer.render(() => (
      <view ref={root}>
        <Loading fallback={<text>loading</text>}>
          <Blurred />
        </Loading>
      </view>
    )) as unknown as () => void;

    await waitForUpdate();
    v.expect(textOf(root)).toBe('undefined,null');

    dispose();
    v.vi.unstubAllGlobals();
  });
});
