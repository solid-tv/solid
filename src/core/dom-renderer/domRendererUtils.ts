// Utilities extracted from domRenderer.ts for clarity
import * as lng from '@solidtv/renderer';
import { Config } from '../config.js';
import { DOMNode } from './domRenderer.js';
import { isFunction } from '../utils.js';

// #region Color & Gradient Utils

export const colorToRgba = (c: number) =>
  `rgba(${(c >> 24) & 0xff},${(c >> 16) & 0xff},${(c >> 8) & 0xff},${(c & 0xff) / 255})`;

export function buildGradientStops(colors: number[], stops?: number[]): string {
  if (!Array.isArray(colors) || colors.length === 0) return '';
  const positions: number[] = [];
  if (Array.isArray(stops) && stops.length === colors.length) {
    for (const v of stops) {
      if (typeof v !== 'number' || !isFinite(v)) {
        positions.push(0);
        continue;
      }
      let pct = v <= 1 ? v * 100 : v;
      if (pct < 0) pct = 0;
      if (pct > 100) pct = 100;
      positions.push(pct);
    }
  } else {
    const lastIndex = colors.length - 1;
    for (let i = 0; i < colors.length; i++) {
      positions.push(lastIndex === 0 ? 0 : (i / lastIndex) * 100);
    }
  }
  if (positions.length !== colors.length) {
    while (positions.length < colors.length)
      positions.push(positions.length === 0 ? 0 : 100);
  }
  return colors
    .map((color, idx) => `${colorToRgba(color)} ${positions[idx]!.toFixed(2)}%`)
    .join(', ');
}

export function getNodeLineHeight(props: {
  lineHeight?: number;
  fontSize: number;
}): number {
  return (
    props.lineHeight || Config.fontSettings.lineHeight || 1.2 * props.fontSize
  );
}

/** Fits the image with pixel sizes, for browsers where object-fit can't be used */
export function computeLegacyObjectFit(
  node: DOMNode,
  img: HTMLImageElement,
  resizeMode: ({ type?: string } & Record<string, any>) | undefined,
  clipX: number,
  clipY: number,
  srcPos: null | { x: number; y: number },
) {
  const containerW = node.props.w || img.naturalWidth;
  const containerH = node.props.h || img.naturalHeight;
  const naturalW = img.naturalWidth || 1;
  const naturalH = img.naturalHeight || 1;
  const fitType = resizeMode?.type || (srcPos ? 'none' : 'fill');
  let drawW = naturalW;
  let drawH = naturalH;
  switch (fitType) {
    case 'cover': {
      const scale = Math.max(containerW / naturalW, containerH / naturalH);
      drawW = naturalW * scale;
      drawH = naturalH * scale;
      break;
    }
    case 'contain': {
      const scale = Math.min(containerW / naturalW, containerH / naturalH);
      drawW = naturalW * scale;
      drawH = naturalH * scale;
      break;
    }
    case 'fill': {
      drawW = containerW;
      drawH = containerH;
      break;
    }
  }
  let offsetX = (containerW - drawW) * clipX;
  let offsetY = (containerH - drawH) * clipY;
  if (srcPos) {
    offsetX = -srcPos.x;
    offsetY = -srcPos.y;
  }
  const left = Math.round(offsetX);
  const top = Math.round(offsetY);
  const width = Math.round(drawW);
  const height = Math.round(drawH);
  // Only the box changes: opacity, transition and radius set by the renderer stay
  const style = img.style;
  style.position = 'absolute';
  style.display = 'block';
  style.pointerEvents = 'none';
  style.width = `${width}px`;
  style.height = `${height}px`;
  style.left = `${left}px`;
  style.top = `${top}px`;
  style.right = 'auto';
  style.bottom = 'auto';
  style.removeProperty('object-fit');
  style.removeProperty('object-position');
  // An image larger than the node (cover) is cut to the node box, as object-fit does
  if (left < 0 || top < 0 || width > containerW || height > containerH) {
    style.setProperty(
      'clip',
      `rect(${-top}px, ${containerW - left}px, ${containerH - top}px, ${-left}px)`,
    );
  } else {
    style.removeProperty('clip');
  }
}

export function applySubTextureScaling(
  node: DOMNode,
  img: HTMLImageElement,
  srcPos: InstanceType<lng.TextureMap['SubTexture']>['props'] | null,
) {
  if (!srcPos) return;
  const regionW = node.props.srcWidth ?? srcPos.w;
  const regionH = node.props.srcHeight ?? srcPos.h;
  if (!regionW || !regionH) return;
  const targetW = node.props.w || regionW;
  const targetH = node.props.h || regionH;
  const naturalW = img.naturalWidth || regionW;
  const naturalH = img.naturalHeight || regionH;
  const scaleX = targetW / regionW;
  const scaleY = targetH / regionH;
  img.style.width = naturalW + 'px';
  img.style.height = naturalH + 'px';
  img.style.objectFit = 'none';
  img.style.objectPosition = '0 0';
  img.style.transformOrigin = '0 0';
  const translateX = Math.round(-srcPos.x * scaleX);
  const translateY = Math.round(-srcPos.y * scaleY);
  img.style.transform = `translate(${translateX}px, ${translateY}px) scale(${scaleX}, ${scaleY})`;
  img.style.setProperty('-webkit-transform', img.style.transform);
  if (node.divBg) {
    const styleEl = node.divBg.style;
    if (
      styleEl.maskImage ||
      styleEl.webkitMaskImage ||
      /mask-image:/.test(node.divBg.getAttribute('style') || '')
    ) {
      img.style.display = 'none';
      const maskW = Math.round(naturalW * scaleX);
      const maskH = Math.round(naturalH * scaleY);
      const maskPosX = translateX;
      const maskPosY = translateY;
      styleEl.setProperty?.('mask-size', `${maskW}px ${maskH}px`);
      styleEl.setProperty?.('mask-position', `${maskPosX}px ${maskPosY}px`);
      styleEl.setProperty?.('-webkit-mask-size', `${maskW}px ${maskH}px`);
      styleEl.setProperty?.(
        '-webkit-mask-position',
        `${maskPosX}px ${maskPosY}px`,
      );
    }
  }
}
export function applyEasing(
  easing: string | lng.TimingFunction,
  progress: number,
): number {
  if (isFunction(easing)) {
    return easing(progress);
  }

  switch (easing) {
    case 'linear':
    default:
      return progress;
    case 'ease-in':
      return progress * progress;
    case 'ease-out':
      return progress * (2 - progress);
    case 'ease-in-out':
      return progress < 0.5
        ? 2 * progress * progress
        : -1 + (4 - 2 * progress) * progress;
  }
}
function interpolate(start: number, end: number, t: number): number {
  return start + (end - start) * t;
}

function interpolateColor(start: number, end: number, t: number): number {
  return (
    ((interpolate((start >> 24) & 0xff, (end >> 24) & 0xff, t) << 24) |
      (interpolate((start >> 16) & 0xff, (end >> 16) & 0xff, t) << 16) |
      (interpolate((start >> 8) & 0xff, (end >> 8) & 0xff, t) << 8) |
      interpolate(start & 0xff, end & 0xff, t)) >>>
    0
  );
}

export function interpolateProp(
  name: string,
  start: number,
  end: number,
  t: number,
): number {
  return name.startsWith('color')
    ? interpolateColor(start, end, t)
    : interpolate(start, end, t);
}

export function compactString(input: string): string {
  return input.replace(/\s*\n\s*/g, ' ');
}

// #region Renderer State Utils

export function isRenderStateInBounds(state: lng.CoreNodeRenderState): boolean {
  return state === 4 || state === 8;
}

export function nodeHasTextureSource(node: DOMNode): boolean {
  const textureType = node.props.texture?.type;
  return (
    !!node.props.src ||
    textureType === lng.TextureType.image ||
    textureType === lng.TextureType.subTexture
  );
}

/**
 * Normalize a `boundsMargin` value (scalar or per-side tuple) into a
 * `[top, right, bottom, left]` tuple.
 */
export function normalizeBoundsMargin(
  margin: number | number[] | null | undefined,
): [number, number, number, number] {
  if (margin == null) return [0, 0, 0, 0];
  if (Array.isArray(margin) === false) {
    const m = (margin as number) || 0;
    return [m, m, m, m];
  }
  const arr = margin as number[];
  return [arr[0] || 0, arr[1] || 0, arr[2] || 0, arr[3] || 0];
}

export function computeRenderStateForNode(
  node: DOMNode,
): lng.CoreNodeRenderState | null {
  const stageRoot = node.stage.root as DOMNode | undefined;
  if (!stageRoot || stageRoot === node) return null;

  const rootWidth = stageRoot.props.w ?? 0;
  const rootHeight = stageRoot.props.h ?? 0;
  if (rootWidth <= 0 || rootHeight <= 0) return 4;

  const rootLeft = stageRoot.absX;
  const rootTop = stageRoot.absY;
  const rootRight = rootLeft + rootWidth;
  const rootBottom = rootTop + rootHeight;

  const margin = normalizeBoundsMargin(node.stage.renderer.boundsMargin);

  const width = node.props.w ?? 0;
  const height = node.props.h ?? 0;

  const left = node.absX;
  const top = node.absY;
  const right = left + width;
  const bottom = top + height;

  const expandedLeft = rootLeft - margin[3];
  const expandedTop = rootTop - margin[0];
  const expandedRight = rootRight + margin[1];
  const expandedBottom = rootBottom + margin[2];

  const intersectsBounds =
    right >= expandedLeft &&
    left <= expandedRight &&
    bottom >= expandedTop &&
    top <= expandedBottom;

  if (!intersectsBounds) {
    return 2;
  }

  const intersectsViewport =
    right >= rootLeft &&
    left <= rootRight &&
    bottom >= rootTop &&
    top <= rootBottom;

  if (intersectsViewport) {
    return 8;
  }

  return 4;
}
