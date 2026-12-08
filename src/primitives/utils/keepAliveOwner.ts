import {
  createRoot,
  getOwner,
  isDisposed,
  onCleanup,
  runWithOwner,
  type Owner,
} from 'solid-js';

// Where what KeepAlive and KeepAliveRoute keep is owned.
//
// In Solid 2.0 a root made inside a component is owned by that component and
// is disposed with it, and a root detached with `runWithOwner(null, ...)`
// has no context. A kept subtree has to outlive the route that made it and
// still find the router and the app's providers. So `createHashRouter` makes
// an owner where the root layout places its routes, beside them and under
// the same providers, and every kept root is made under it. It goes when
// that layout goes, and what it kept goes with it.
//
// With no such owner (KeepAlive used with no `createHashRouter` mounted), a
// kept root is detached: it lives until it is disposed, with no context.
let owner: Owner | null = null;

const live = (): Owner | null =>
  owner !== null && !isDisposed(owner) ? owner : null;

/**
 * Makes the owner, unless one is live. Called where the routes are placed;
 * `gone` runs when that place is disposed.
 */
export function createKeepAliveOwner(gone: () => void): void {
  if (live() !== null) return;
  owner = createRoot(() => {
    onCleanup(() => {
      owner = null;
      gone();
    });
    return getOwner();
  });
}

/** A root that outlives the component that makes it. */
export function createKeptRoot<T>(fn: (dispose: () => void) => T): T {
  return runWithOwner(live(), () => createRoot(fn)) as T;
}
