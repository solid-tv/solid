// `computeLegacyObjectFit` sizes and places an image in pixels, as `object-fit`
// and `object-position` would: used where they are missing, or when
// `rendererOptions.legacyObjectFit` is set.
import * as v from 'vitest';
import { computeLegacyObjectFit } from '../src/core/dom-renderer/domRendererUtils.js';

type FitNode = Parameters<typeof computeLegacyObjectFit>[0];

function fit(
  type: string,
  clipX: number,
  clipY: number,
  box = { w: 1406, h: 882 },
  natural = { w: 768, h: 431 },
) {
  const img = document.createElement('img');
  Object.defineProperty(img, 'naturalWidth', { value: natural.w });
  Object.defineProperty(img, 'naturalHeight', { value: natural.h });
  const node = { props: { w: box.w, h: box.h } } as unknown as FitNode;
  computeLegacyObjectFit(node, img, { type }, clipX, clipY, null);
  return {
    w: parseFloat(img.style.width),
    h: parseFloat(img.style.height),
    left: parseFloat(img.style.left),
    top: parseFloat(img.style.top),
    clip: img.style.clip || undefined,
  };
}

v.describe('computeLegacyObjectFit', () => {
  v.it('contain fits the image inside the box, placed by clipX/clipY', () => {
    v.expect(fit('contain', 1, 0)).toEqual({
      w: 1406,
      h: 789,
      left: 0,
      top: 0,
    });
    v.expect(fit('contain', 0.5, 1)).toEqual({
      w: 1406,
      h: 789,
      left: 0,
      top: 93,
    });
    v.expect(
      fit('contain', 1, 0.5, { w: 400, h: 400 }, { w: 200, h: 400 }),
    ).toEqual({ w: 200, h: 400, left: 200, top: 0 });
  });

  v.it('cover fills the box, cropped by clipX/clipY', () => {
    v.expect(fit('cover', 0, 0)).toEqual({
      w: 1572,
      h: 882,
      left: 0,
      top: 0,
      clip: 'rect(0px, 1406px, 882px, 0px)',
    });
    v.expect(fit('cover', 1, 0)).toEqual({
      w: 1572,
      h: 882,
      left: -166,
      top: 0,
      clip: 'rect(0px, 1572px, 882px, 166px)',
    });
  });

  v.it('keeps the styles the renderer set on the image', () => {
    const img = document.createElement('img');
    Object.defineProperty(img, 'naturalWidth', { value: 768 });
    Object.defineProperty(img, 'naturalHeight', { value: 431 });
    img.setAttribute(
      'style',
      'opacity: 0; border-radius: 8px; width: 100%; height: 100%; object-fit: contain;',
    );
    const node = { props: { w: 1406, h: 882 } } as unknown as FitNode;
    computeLegacyObjectFit(node, img, { type: 'contain' }, 1, 0, null);
    v.expect(img.style.opacity).toBe('0');
    v.expect(img.style.borderRadius).toBe('8px');
    v.expect(img.style.objectFit).toBe('');
    v.expect(img.style.width).toBe('1406px');
  });
});
