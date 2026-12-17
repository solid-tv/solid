import * as v from 'vitest';
import * as s from 'solid-js';
import * as lng from '@solidtv/solid';
import { useParams } from '@solidjs/router';
import {
  createHashRouter,
  hashParser,
  SUPPORTS_PROXY,
  createMemoWithoutProxy,
  collectDynamicParams,
} from '../src/primitives/router.ts';
import {
  KeepAliveRoute,
  clearKeepAliveRoute,
  clearKeepAliveRouteCache,
} from '../src/primitives/KeepAlive.jsx';
import { renderer } from './setup.js';

const textOf = (n: lng.ElementNode): string =>
  (n.children as lng.ElementNode[])
    .map((c) => (typeof c.text === 'string' ? c.text : textOf(c)))
    .join('');

/** Goes to a hash route and waits for the router to render it. */
async function go(path: string) {
  window.location.hash = '#' + path;
  // jsdom fires hashchange in a task; the router then renders in a flush.
  await new Promise((resolve) => setTimeout(resolve, 10));
  s.flush();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

// The router mounted through SolidTV's renderer, as an app mounts it.
v.describe.each([
  ['with Proxy', false],
  ['Proxy-free params (forceProxy)', true],
])('createHashRouter mounted, %s', (_name, forceProxy) => {
  v.afterEach(() => {
    clearKeepAliveRoute();
    clearKeepAliveRouteCache();
    window.location.hash = '';
  });

  v.test('renders the matched route, follows the hash, and reads a param', async () => {
    window.location.hash = '#/';
    const Show = () => {
      const params = useParams();
      return <text>show {params.id}</text>;
    };
    const Router = createHashRouter({
      forceProxy,
      routes: [
        { path: '/', component: () => <text>home</text> },
        { path: '/show/:id', component: Show },
      ],
    });
    let root!: lng.ElementNode;
    const dispose = renderer.render(() => (
      <view ref={root}>
        <Router>{(props) => <view>{props.children}</view>}</Router>
      </view>
    ));
    await go('/');
    v.expect(textOf(root)).toBe('home');

    await go('/show/42');
    v.expect(textOf(root)).toBe('show 42');

    await go('/show/7');
    v.expect(textOf(root)).toBe('show 7');

    await go('/');
    v.expect(textOf(root)).toBe('home');
    dispose();
  });

  v.test('a KeepAliveRoute keeps its node and its state while another route shows', async () => {
    window.location.hash = '#/';
    let created = 0;
    let browse!: lng.ElementNode;
    let setCount!: (n: number) => void;
    const alive: boolean[] = [];
    // A provider in the root layout, above the routes: what is kept is owned
    // outside its route, and must still find it, and the router.
    const Theme = s.createContext('none');
    const Browse = (props: { isAlive: s.Accessor<boolean> }) => {
      created++;
      const theme = s.useContext(Theme);
      const params = useParams();
      const [count, set] = s.createSignal(0);
      setCount = set;
      s.createEffect(props.isAlive, (isAlive) => {
        alive.push(isAlive);
      });
      return (
        <text ref={browse}>
          browse {theme} {String(params.id)} {count()}
        </text>
      );
    };
    const Router = createHashRouter({
      forceProxy,
      routes: [
        KeepAliveRoute({ path: '/', component: Browse }),
        { path: '/other', component: () => <text>other</text> },
      ],
    });
    let root!: lng.ElementNode;
    const dispose = renderer.render(() => (
      <view ref={root}>
        <Router>
          {(props) => (
            <Theme value="dark">
              <view>{props.children}</view>
            </Theme>
          )}
        </Router>
      </view>
    ));
    await go('/');
    v.expect(textOf(root)).toBe('browse dark undefined 0');
    const first = browse;

    await go('/other');
    v.expect(textOf(root)).toBe('other');
    // Kept alive: its signals still drive it while it is off screen.
    setCount(5);
    s.flush();
    v.expect(first.text).toBe('browse dark undefined 5');

    await go('/');
    v.expect(textOf(root)).toBe('browse dark undefined 5');
    v.expect(browse).toBe(first);
    v.expect(created).toBe(1);
    v.expect(alive).toEqual([true, false, true]);
    dispose();
  });
});

// Exercises the real @solidjs/router (no stub), which is the point of
// un-gating this entry point.
v.describe('router', () => {
  v.test('createHashRouter builds a usable router instance', () => {
    const Router = createHashRouter({
      routes: [
        { path: '/', component: () => null },
        { path: '/show/:id', component: () => null },
      ],
    });

    v.assert.equal(typeof Router, 'function', 'instance is a component');
    v.assert.equal(typeof Router.match, 'function', 'exposes match()');
    v.assert.equal(Router.routes.length, 2);

    const matched = Router.match('/show/42');
    v.assert.ok(matched.length > 0, 'matches a dynamic route');
  });

  v.test('hashParser resolves in-page anchors against the current hash', () => {
    v.assert.equal(hashParser('/#/browse'), '/browse');
    v.assert.equal(hashParser('http://x/#/browse'), '/browse');
  });

  v.test('collectDynamicParams pulls :params out of route patterns', () => {
    const branches = [
      {
        routes: [
          { pattern: '/show/:id' },
          { pattern: '/show/:id/season/:season' },
        ],
        score: 0,
        matcher: () => null,
      },
    ] as unknown as Parameters<typeof collectDynamicParams>[0];

    v.assert.deepEqual(collectDynamicParams(branches), ['id', 'season']);
  });

  // The Chrome 38 path: without Proxy the router's params/query objects are
  // built from an explicit key list instead of a trapping proxy.
  v.test('createMemoWithoutProxy exposes keys as reactive getters', async () => {
    const s = await import('solid-js');
    s.createRoot(() => {
      // ownedWrite: this test writes from inside createRoot, which Solid 2.0
      // otherwise rejects.
      const [id, setId] = s.createSignal('1', { ownedWrite: true });
      const params = createMemoWithoutProxy(() => ({ id: id() }), ['id']);

      v.assert.equal(params.id, '1');
      v.assert.deepEqual(Object.keys(params), ['id']);

      setId('2');
      s.flush();
      v.assert.equal(params.id, '2', 'getter stays reactive');
    });
  });

  v.test('SUPPORTS_PROXY reflects the engine', () => {
    v.assert.equal(SUPPORTS_PROXY, typeof Proxy === 'function');
  });
});
