// The `dashedBorder` prop: a `dashedBorder` shader with the given props. The
// DOM renderer has no shader: it draws one gradient strip per side, with the
// props' dash and gap, in a layer of its own (`divBorder`), so the node keeps
// its size and its children their place.
import * as v from 'vitest';
import * as lng from '@solidtv/solid';
import { dashedBorderStyle } from '../src/core/dom-renderer/dashedBorderStyle.js';
import { renderer } from './setup.js';

const RED = 0xff0000ff;
const RED_CSS = 'rgba(255,0,0,1)';

type DomHandle = {
  div: HTMLElement;
  divBorder?: HTMLElement;
  divBg?: HTMLElement;
  imgEl?: HTMLImageElement;
  shader: { shaderType: string; props: Record<string, unknown> };
};
const dom = (node: lng.ElementNode) => node.lng as unknown as DomHandle;
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

function renderView(props: lng.NodeProps) {
  let node!: lng.ElementNode;
  const dispose = renderer.render(() => (
    <view ref={node} width={100} height={50} {...props} />
  ));
  return { node, dispose };
}

/** A side's colour stops: dash length d, period p. */
const stops = (color: string, d: number, p: number) =>
  `${color} 0, ${color} ${d}px, transparent ${d}px, transparent ${p}px`;

v.describe('dashedBorder', () => {
  v.test('renders with the dashedBorder shader and its props', () => {
    const props = { radius: 8, width: 2, color: RED, dash: 6, gap: 4 };
    const { node, dispose } = renderView({ dashedBorder: props });
    v.expect(dom(node).shader.shaderType).toBe('dashedBorder');
    v.expect(dom(node).shader.props).toEqual(props);
    dispose();
  });

  v.test('the DOM renderer draws it in its own layer', async () => {
    const { node, dispose } = renderView({
      color: 0x000000ff,
      dashedBorder: { radius: 8, width: 3, color: RED, dash: 6, gap: 4 },
    });
    await tick();
    const { div, divBorder } = dom(node);
    v.expect(divBorder).toBeDefined();
    v.expect(divBorder!.parentElement).toBe(div);
    const style = divBorder!.getAttribute('style')!;
    v.expect(style).toContain('repeating-linear-gradient');
    v.expect(style).toContain('border-radius: 8px');
    // The node itself: no border, its fill clipped to the radius
    v.expect(div.getAttribute('style')).not.toContain('gradient');
    v.expect(div.style.borderRadius).toBe('8px');
    dispose();
  });

  v.test('an update after render restyles the border layer', async () => {
    const { node, dispose } = renderView({
      dashedBorder: { width: 2, color: RED },
    });
    await tick();
    node.dashedBorder = { width: 4, color: 0x00ff00ff, dash: 20, gap: 5 };
    await tick();
    const style = dom(node).divBorder!.getAttribute('style')!;
    // 100 wide: 4 dashes and 3 gaps, x 100/95
    v.expect(style).toContain('rgba(0,255,0,1) 21.053px');
    v.expect(style).toContain('100px 4px');
    dispose();
  });

  v.test('a dash of 0 draws nothing', async () => {
    const { node, dispose } = renderView({
      dashedBorder: { color: RED, dash: 0 },
    });
    await tick();
    v.expect(dom(node).divBorder).toBeUndefined();
    dispose();
  });

  v.test('setting it to undefined removes the shader', async () => {
    const { node, dispose } = renderView({
      dashedBorder: { width: 2, color: RED },
    });
    await tick();
    node.dashedBorder = undefined;
    await tick();
    v.expect(dom(node).shader).toBeNull();
    v.expect(dom(node).divBorder).toBeUndefined();
    dispose();
  });

  v.test('undefined leaves a shader it did not make', async () => {
    const { node, dispose } = renderView({ borderRadius: 8 });
    await tick();
    const shader = dom(node).shader;
    node.dashedBorder = undefined;
    v.expect(dom(node).shader).toBe(shader);
    dispose();
  });

  v.test('an image without a radius stays below the border layer', async () => {
    const { node, dispose } = renderView({
      src: 'poster.png',
      dashedBorder: { width: 2, color: RED },
    });
    await tick();
    const { div, divBg, divBorder, imgEl } = dom(node);
    // Both layers sit at z-index -1, so the later one in the tree paints on
    // top: the image must be inside divBg, and divBg before divBorder.
    v.expect(imgEl!.parentElement).toBe(divBg);
    const layers = Array.from(div.children);
    v.expect(layers.indexOf(divBg!)).toBeLessThan(layers.indexOf(divBorder!));
    dispose();
  });
});

v.describe('dashedBorderStyle', () => {
  v.test('each side starts and ends with a dash, the pair stretched', () => {
    // 100 wide: 10 dashes and 9 gaps, x 100/96; 50 high: 5 and 4, x 50/46
    const css = dashedBorderStyle(100, 50, {
      width: 2,
      color: RED,
      dash: 6,
      gap: 4,
    });
    const top = stops(RED_CSS, 6.25, 10.417);
    const left = stops(RED_CSS, 6.522, 10.87);
    v.expect(css).toContain(
      `background-image: repeating-linear-gradient(to right, ${top}), ` +
        `repeating-linear-gradient(to right, ${top}), ` +
        `repeating-linear-gradient(to bottom, ${left}), ` +
        `repeating-linear-gradient(to bottom, ${left});`,
    );
    v.expect(css).toContain(
      'background-size: 100px 2px, 100px 2px, 2px 50px, 2px 50px;',
    );
    v.expect(css).toContain(
      'background-position: 0px 0, 0px 100%, 0 0px, 100% 0px;',
    );
  });

  v.test(
    'with a radius, the corners are rings and the sides start with a gap',
    () => {
      // 100 x 50, radius 8: straight sides 84 and 34 between the corners
      // 84: 8 dashes and 9 gaps; 34: 3 dashes and 4 gaps, x 34/34
      const css = dashedBorderStyle(100, 50, {
        radius: 8,
        width: 2,
        color: RED,
        dash: 6,
        gap: 4,
      });
      v.expect(css).toContain(
        `repeating-linear-gradient(to right, transparent 0, transparent 4px, ${RED_CSS} 4px, ${RED_CSS} 10px)`,
      );
      v.expect(css).toContain(
        `repeating-linear-gradient(to bottom, transparent 0, transparent 4px, ${RED_CSS} 4px, ${RED_CSS} 10px)`,
      );
      v.expect(css).toContain(
        `radial-gradient(circle at 100% 100%, transparent 5.5px, ${RED_CSS} 6.5px, ${RED_CSS} 8px, transparent 8px)`,
      );
      v.expect(css).toContain(
        'background-size: 84px 2px, 84px 2px, 2px 34px, 2px 34px, 8px 8px, 8px 8px, 8px 8px, 8px 8px;',
      );
      v.expect(css).toContain(
        'background-position: 8px 0, 8px 100%, 0 8px, 100% 8px, 0 0, 100% 0, 0 100%, 100% 100%;',
      );
    },
  );

  v.test('writes the -webkit- syntax first, for older WebKit', () => {
    const css = dashedBorderStyle(100, 50, { color: RED });
    v.expect(css.indexOf('-webkit-repeating-linear-gradient(left,')).toBe(
      'background-image: '.length,
    );
    v.expect(css.indexOf('-webkit-')).toBeLessThan(css.indexOf('(to right,'));
  });

  v.test('a gap of 0 draws a solid border', () => {
    const css = dashedBorderStyle(100, 50, { color: RED, dash: 10, gap: 0 });
    v.expect(css).toContain(
      `repeating-linear-gradient(to right, ${RED_CSS} 0, ${RED_CSS} 100px)`,
    );
    v.expect(css).not.toContain('transparent');
  });

  v.test('draws nothing without a dash, width, alpha or size', () => {
    v.expect(dashedBorderStyle(100, 50, { dash: 0 })).toBe('');
    v.expect(dashedBorderStyle(100, 50, { width: 0 })).toBe('');
    v.expect(dashedBorderStyle(100, 50, { color: 0xff000000 })).toBe('');
    v.expect(dashedBorderStyle(0, 50, {})).toBe('');
  });
});
