import * as v from 'vitest';
import * as lng from '@solidtv/solid';
import { renderer, waitForUpdate } from './setup.js';
import { createStates } from '../src/core/states.ts';

v.describe('State Specificity', () => {
  v.test('Applies states in the order defined by Config.stateOrder', async () => {
    // Save original mapper
    const originalOrder = lng.Config.stateOrder;

    // Define mapper: $active has lower specificity than $focus
    lng.Config.stateOrder = ['$active', '$focus'];

    let node!: lng.ElementNode;

    const dispose = renderer.render(() => (
      <view
        ref={node}
        color={0xff0000ff} // default red
        states={['$focus', '$active']} // passed in reverse order to ensure sorting works
        $active={{
          color: 0x00ff00ff, // green
          scale: 1.5,
          alpha: 0.5,
        }}
        $focus={{
          color: 0x0000ffff, // blue
          scale: 2.0,
        }}
      />
    ));

    await waitForUpdate();

    // Since $focus is after $active in stateOrder, $focus should win where properties collide
    v.assert.equal(node.color, 0x0000ffff);
    v.assert.equal(node.scale, 2.0);
    // alpha is only in $active, so it should still apply
    v.assert.equal(node.alpha, 0.5);

    dispose();

    // Restore original mapper
    lng.Config.stateOrder = originalOrder;
  });

  v.test('Unmapped states have lower specificity than mapped ones', async () => {
    const originalOrder = lng.Config.stateOrder;

    // Only map $focus
    lng.Config.stateOrder = ['$focus'];

    let node!: lng.ElementNode;

    const dispose = renderer.render(() => (
      <view
        ref={node}
        color={0xff0000ff} // default red
        states={['$focus', '$hover']} // hover is unmapped
        $hover={{
          color: 0x00ff00ff, // green
          scale: 1.5,
          alpha: 0.5,
        }}
        $focus={{
          color: 0x0000ffff, // blue
          scale: 2.0,
        }}
      />
    ));

    await waitForUpdate();

    // even though $hover comes after $focus in the states array, it is unmapped,
    // so it has lower specificity than $focus
    v.assert.equal(node.color, 0x0000ffff);
    v.assert.equal(node.scale, 2.0);
    v.assert.equal(node.alpha, 0.5);

    dispose();
    lng.Config.stateOrder = originalOrder;
  });

  v.test('Element-level stateOrder overrides global Config.stateOrder', async () => {
    const originalOrder = lng.Config.stateOrder;

    // Global order: $focus > $active
    lng.Config.stateOrder = ['$active', '$focus'];

    let node!: lng.ElementNode;

    const dispose = renderer.render(() => (
      <view
        ref={node}
        color={0xff0000ff}
        states={['$focus', '$active']}
        stateOrder={['$focus', '$active']} // Override: $active > $focus
        $active={{
          color: 0x00ff00ff, // green
        }}
        $focus={{
          color: 0x0000ffff, // blue
        }}
      />
    ));

    await waitForUpdate();

    // Local override says $active is higher specificity, so color should be green
    v.assert.equal(node.color, 0x00ff00ff);

    dispose();
    lng.Config.stateOrder = originalOrder;
  });
});

v.describe('States copies a list by index', () => {
  /** A list whose iterator throws: a spread of it fails. */
  function noIterator<T extends lng.DollarString[]>(list: T): T {
    Object.defineProperty(list, Symbol.iterator, {
      value() {
        throw new Error('iterated');
      },
    });
    return list;
  }

  v.test(
    'merge replaces the list in place, from an array or another States',
    () => {
      let changes = 0;
      const states = createStates(() => changes++, ['$a', '$b', '$c']);

      v.expect(states.merge(createStates(() => {}, ['$x']))).toBe(states);
      v.expect([...states]).toEqual(['$x']);

      states.merge(['$p', '$q', '$r', '$s']);
      v.expect([...states]).toEqual(['$p', '$q', '$r', '$s']);

      states.merge([]);
      v.expect(states.length).toBe(0);

      v.expect(changes).toBe(0);
    },
  );

  v.test('a self-merge clears the list', () => {
    const states = createStates(() => {}, ['$p', '$q']);
    v.expect(states.merge(states)).toBe(states);
    v.expect(states.length).toBe(0);
  });

  v.test('merge and the constructor read the list without iterating it', () => {
    const states = createStates(
      () => {},
      noIterator(['$a', '$b'] as lng.DollarString[]),
    );
    v.expect([...states]).toEqual(['$a', '$b']);

    states.merge(noIterator(createStates(() => {}, ['$x'])));
    v.expect([...states]).toEqual(['$x']);
  });
});

v.describe('States is a plain Array', () => {
  // V8's fast push and pop take only an Array of the initial prototype; on an
  // Array subclass the generic path drops the backing store when the list
  // empties, and the next add allocates a new one (76 bytes per focus change).
  v.test('of the initial prototype, its methods own and non-enumerable', () => {
    const states = createStates(() => {}, ['$a']);
    v.expect(Object.getPrototypeOf(states)).toBe(Array.prototype);
    v.expect(Array.isArray(states)).toBe(true);
    v.expect(Object.keys(states)).toEqual(['0']);
    const keys: string[] = [];
    for (const k in states) keys.push(k);
    v.expect(keys).toEqual(['0']);
  });

  v.test(
    'emptied and refilled, it keeps its methods and calls onChange',
    () => {
      const onChange = v.vi.fn();
      const states = createStates(onChange);
      states.add('$focus');
      states.remove('$focus');
      v.expect(states.length).toBe(0);
      states.add('$focus');
      v.expect([...states]).toEqual(['$focus']);
      v.expect(onChange).toHaveBeenCalledTimes(3);
      states.merge(['$a', '$b']);
      states.merge([]);
      v.expect(states.length).toBe(0);
      v.expect(states.has('$a')).toBe(false);
    },
  );

  v.test('a node gives one: `node.states` reads as an array of its names', () => {
    const node = new lng.ElementNode('view');
    node.states = ['$a', '$b'];
    v.expect(Object.getPrototypeOf(node.states)).toBe(Array.prototype);
    v.expect(node.states.slice()).toEqual(['$a', '$b']);
    v.expect(node.states.has('a')).toBe(true);
  });
});
