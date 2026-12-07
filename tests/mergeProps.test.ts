import * as v from 'vitest';

// Reactive spreads (`<Comp {...fn()} />`) reach mergeProps as a function. On
// engines without Proxy (Chrome 38 / webOS 3) solid-js's fallback enumerates
// that function instead of the object it returns, dropping every spread prop.
// The wrapper resolves function sources first. See src/mergeProps.ts.
v.describe('mergeProps (Proxy-free safe)', () => {
  v.afterEach(() => {
    v.vi.unstubAllGlobals();
    v.vi.resetModules();
  });

  v.test(
    'delegates to solid-js mergeProps when Proxy is available',
    async () => {
      const { mergeProps, SUPPORTS_PROXY } =
        await import('../src/mergeProps.js');
      v.expect(SUPPORTS_PROXY).toBe(true);
      const merged = mergeProps({ a: 1 }, { b: 2 }) as Record<string, unknown>;
      v.expect(merged.a).toBe(1);
      v.expect(merged.b).toBe(2);
    },
  );

  // Every component spread calls it: with Proxy there is no wrapper around
  // solid-js's merge, so no argument array is made per call.
  v.test('is solid-js merge itself when Proxy is available', async () => {
    const { mergeProps } = await import('../src/mergeProps.js');
    const { merge } = await import('solid-js');
    v.expect(mergeProps).toBe(merge);
  });

  v.test(
    'preserves function-source (reactive spread) props without Proxy',
    async () => {
      v.vi.stubGlobal('Proxy', undefined);
      v.vi.resetModules();
      const { mergeProps, SUPPORTS_PROXY } =
        await import('../src/mergeProps.js');
      v.expect(SUPPORTS_PROXY).toBe(false);

      const spread = () => ({
        upCount: 4,
        get buffer() {
          return 5;
        },
      });
      const merged = mergeProps(spread, { scroll: 'always' }) as Record<
        string,
        unknown
      >;

      v.expect(merged.scroll).toBe('always'); // direct prop survives
      v.expect(merged.upCount).toBe(4); // spread prop (was dropped before)
      v.expect(merged.buffer).toBe(5); // spread getter preserved
    },
  );

  // The compiled form of `<view {...props} />`: the spread must go through
  // SolidTV's mergeProps and keep each prop's getter, so a reactive prop
  // still follows its signal on an engine without Proxy.
  v.test('a reactive spread reaches the node without Proxy', async () => {
    v.vi.stubGlobal('Proxy', undefined);
    v.vi.resetModules();
    const { mountSpread } = await import('./fixtures/spreadView.js');
    const { node, value, setValue, flush, dispose } = mountSpread();

    v.expect(node.x).toBe(1);
    v.expect(node.y).toBe(value());

    setValue(7);
    flush();
    v.expect(node.y).toBe(7);
    dispose();
  });
});
