// A `$state` block from a Solid store keeps its identity while keys are added
// or removed: its plan is not cached, so each apply sees its current keys.
import * as v from 'vitest';
import { createStore, flush } from 'solid-js';
import * as lng from '@solidtv/solid';
import { renderer } from './setup.js';

const RED = 0xff0000ff;
const GREEN = 0x00ff00ff;
const BLUE = 0x0000ffff;

v.beforeEach(() => {
  v.vi.spyOn(console, 'warn').mockImplementation(() => {});
});
v.afterEach(() => v.vi.restoreAllMocks());

v.test('store block: a changed value is seen (getter path works)', () => {
  const [theme, setTheme] = createStore({
    btn: { color: RED, $focus: { color: GREEN } as Record<string, unknown> },
  });
  let node!: lng.ElementNode;
  const dispose = renderer.render(() => <view ref={node} style={theme.btn as any} />);
  node.states.add('$focus');
  v.expect(node.color).toBe(GREEN);
  node.states.remove('$focus');
  setTheme((t) => {
    t.btn.$focus.color = BLUE;
  });
  flush();
  node.states.add('$focus');
  v.expect(node.color).toBe(BLUE);
  dispose();
});

v.test('store block: a key added to the block after first use is applied', () => {
  const [theme, setTheme] = createStore({
    btn: { color: RED, alpha: 1, $focus: { color: GREEN } as Record<string, unknown> },
  });
  let node!: lng.ElementNode;
  const dispose = renderer.render(() => <view ref={node} style={theme.btn as any} />);
  node.states.add('$focus');
  node.states.remove('$focus');
  setTheme((t) => {
    t.btn.$focus.alpha = 0.5;
  });
  flush();
  node.states.add('$focus');
  // The added key is applied, as when 1.7.3 spread the block.
  v.expect(node.alpha).toBe(0.5);
  dispose();
});

v.test('store block: a key deleted from the block falls back to the base', () => {
  const [theme, setTheme] = createStore({
    btn: { color: RED, $focus: { color: GREEN, alpha: 0.5 } as Record<string, unknown> },
  });
  let node!: lng.ElementNode;
  const dispose = renderer.render(() => (
    <view ref={node} style={theme.btn as any} />
  ));
  node.states.add('$focus');
  node.states.remove('$focus');
  setTheme((t) => {
    delete t.btn.$focus.color;
  });
  flush();
  node.states.add('$focus');
  // color is not in the block any more: it falls back to the base RED.
  v.expect(node.color).toBe(RED);
  dispose();
});
