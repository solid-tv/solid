# Hash Router

`createHashRouter` builds a hash-based router on [Solid Router](https://github.com/solidjs/solid-router) 2.0, for TV devices that serve the app from a path where history routing is not possible. Solid Router 2.0 takes its routes as data, so the router is made from a route tree and there are no `<Route>` components. What SolidTV adds is params and query objects for older browsers that do not support `Proxy`: set `queryParams` to an array of the search params that you use.

### Usage

```jsx
import { createHashRouter } from '@solidtv/solid/primitives/router';

const Router = createHashRouter({
  routes: [
    { path: '/', component: HelloWorld },
    { path: '/text', component: TextPage },
    { path: '/*all', component: NotFound },
  ],
  queryParams: ['id', 'search', 'otherParam'],
});

render(() => <Router>{(props) => <App>{props.children}</App>}</Router>);
```

Coming from the 1.x `<HashRouter>` component, see the [migration guide](/articles/migration-1x-to-2.0.md).
