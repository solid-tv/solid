import { getOwner, runWithOwner, createMemo, untrack } from 'solid-js';
import {
  createRouter,
  hashHistory,
  type Params,
  type RouteDefinition,
  type RouteDescription,
  type RouteMatch,
  type RouterConfig,
  type RouterInstance,
  type RouterProps,
  type RouteSectionProps,
  type SearchParams,
} from '@solidjs/router';
import { clearKeepAlive, clearKeepAliveRoute } from './KeepAlive.jsx';
import { createKeepAliveOwner } from './utils/keepAliveOwner.js';

export function hashParser(str: string) {
  const to = str.replace(/^.*?#/, '');
  // Hash-only hrefs like `#foo` from plain anchors will come in as `/#foo` whereas a link to
  // `/foo` will be `/#/foo`. Check if the to starts with a `/` and if not append it as a hash
  // to the current path so we can handle these in-page anchors correctly.
  if (!to.startsWith('/')) {
    const [, path = '/'] = window.location.hash.split('#', 2);
    return `${path}#${to}`;
  }
  return to;
}

export function bindEvent(
  target: EventTarget,
  type: string,
  handler: EventListener,
) {
  target.addEventListener(type, handler);
  return () => target.removeEventListener(type, handler);
}

export type HashRouterConfig<
  R extends readonly RouteDefinition[] = RouteDefinition[],
> = Omit<RouterConfig<R>, 'history'> & {
  /**
   * Use the Proxy-free params and query objects even where `Proxy` exists.
   * Off by default; they are used automatically on engines without `Proxy`.
   */
  forceProxy?: boolean;
  /**
   * Query keys to expose when running without `Proxy`. Without `Proxy` the
   * key set cannot be discovered lazily, so unlisted query params are not
   * reactive. Ignored when `Proxy` is available.
   */
  queryParams?: string[];
};

/**
 * A hash-based router, for TV devices that serve the app from a path where
 * history routing is not possible.
 *
 * Solid Router 2.0 builds a router from a route tree and a history adapter,
 * and ships `hashHistory()` itself, so this is a thin factory over
 * `createRouter`. What it adds is the Proxy-free params and query objects
 * for Chrome 38, through the adapter's `queryWrapper` and `paramsWrapper`.
 *
 * ```tsx
 * const Router = createHashRouter({
 *   routes: [{ path: '/', component: Home }],
 * });
 *
 * render(() => <Router>{(props) => <App>{props.children}</App>}</Router>);
 * ```
 */
export function createHashRouter<
  const R extends readonly RouteDefinition[] = RouteDefinition[],
>(config: HashRouterConfig<R>) {
  const history = hashHistory();

  if (config.forceProxy === true || !SUPPORTS_PROXY) {
    const queryParams = config.queryParams;
    // Key by key: object spread is not available on Chrome 38.
    const utils: NonNullable<typeof history.utils> = {};
    const own = history.utils as Record<string, unknown> | undefined;
    for (const key in own) {
      (utils as Record<string, unknown>)[key] = own[key];
    }
    utils.queryWrapper = (getQuery: () => SearchParams) =>
      createMemoWithoutProxy(
        getQuery as () => Record<string, unknown>,
        queryParams,
      ) as SearchParams;
    utils.paramsWrapper = (getParams: () => Params, branches: () => Branch[]) =>
      createMemoWithoutProxy(
        getParams as () => Record<string, unknown>,
        // The key set is read once: without Proxy it cannot be found later.
        collectDynamicParams(untrack(branches)),
      ) as Params;
    history.utils = utils;
  }

  // The router's own config: everything but the two keys above.
  const routerConfig: Record<string, unknown> = { history };
  const given = config as Record<string, unknown>;
  for (const key in given) {
    if (key !== 'forceProxy' && key !== 'queryParams') {
      routerConfig[key] = given[key];
    }
  }

  const router = createRouter(routerConfig as unknown as RouterConfig<R>);

  // What KeepAlive and KeepAliveRoute keep is owned where the root layout
  // places its routes (utils/keepAliveOwner.ts): the layout's `children` is
  // read there, so that is where the owner is made.
  const Router = function (props: RouterProps) {
    // Read once, as the router reads its own `children`.
    const root = untrack(() => props.children);
    return router({
      get url() {
        return props.url;
      },
      children(section: RouteSectionProps) {
        const placed = Object.create(section, {
          children: {
            get() {
              createKeepAliveOwner(clearKept);
              return section.children;
            },
            enumerable: true,
            configurable: true,
          },
        }) as RouteSectionProps;
        return root ? root(placed) : placed.children;
      },
    });
  } as RouterInstance<R>;

  // The instance's own members. `paths` stays a getter: the router builds it
  // on first access, with a Proxy.
  const members = Router as unknown as Record<string, unknown>;
  members.routes = router.routes;
  members.config = router.config;
  members.match = router.match;
  members.keysFor = router.keysFor;
  Object.defineProperty(Router, 'paths', {
    get: () => router.paths,
  });

  return Router;
}

const clearKept = () => {
  clearKeepAlive();
  clearKeepAliveRoute();
};

export const SUPPORTS_PROXY = typeof Proxy === 'function';
export function createMemoWithoutProxy<
  T extends Record<string | symbol, unknown>,
>(fn: () => T, allKeys?: string[]): T {
  const map = new Map();
  const owner = getOwner()!;
  const target = {} as T;

  const handler = (property: keyof T) => {
    if (!map.has(property)) {
      runWithOwner(owner, () =>
        map.set(
          property,
          createMemo(() => fn()[property]),
        ),
      );
    }
    return map.get(property)!();
  };

  const keys = allKeys ? allKeys : (Object.keys(untrack(fn)) as (keyof T)[]);

  keys.forEach((key) => {
    Object.defineProperty(target, key, {
      get: () => handler(key),
      enumerable: true,
      configurable: true,
    });
  });

  return target;
}

// The shape of the router's own `Branch`, which it does not export.
export interface Branch {
  routes: RouteDescription[];
  score: number;
  matcher: (location: string) => RouteMatch[] | null;
}

export const collectDynamicParams = (branches: Branch[]) => {
  const dynamicParams: string[] = [];

  branches.forEach((branch) => {
    branch.routes.forEach((route) => {
      if (route.pattern) {
        const matches = route.pattern.match(/:(\w+)/g);
        if (matches) {
          matches.forEach((param) => {
            const p = param.slice(1); // Remove the `:`
            if (!dynamicParams.includes(p)) dynamicParams.push(p);
          });
        }
      }
    });
  });

  return dynamicParams;
};
