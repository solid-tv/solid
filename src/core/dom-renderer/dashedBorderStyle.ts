import type { DashedBorderProps } from '@solidtv/renderer';

/**
 * The DOM renderer's `dashedBorder`, in CSS only, so that `dash`, `gap`,
 * `width`, `color` and `radius` draw as the WebGL shader draws them:
 *
 * - each straight side is a repeating linear gradient strip, `width` thick;
 * - with a radius, each corner is a quarter ring (a radial gradient), drawn
 *   as one dash, and the straight sides run gap, dash, ..., dash, gap
 *   between them; without one, each side starts and ends with a dash, and
 *   the corners' dashes meet.
 *
 * On each side the dash and gap are stretched so that a whole number of
 * them fits. A `gap` of 0 or less draws a solid border. Returns '' when
 * nothing is drawn: a `dash`, `width` or colour alpha of 0 or less, or a
 * node without size.
 *
 * Each gradient is written twice, the `-webkit-` syntax first, for older
 * WebKit (e.g. PS4); a browser keeps the last declaration it can read.
 */
export function dashedBorderStyle(
  w: number,
  h: number,
  props: Partial<DashedBorderProps>,
): string {
  const width = props.width ?? 2;
  const color = props.color ?? 0xffffffff;
  const dash = props.dash ?? 10;
  const gap = props.gap ?? 10;
  if (w <= 0 || h <= 0 || width <= 0 || dash <= 0 || (color & 0xff) === 0) {
    return '';
  }
  const rgba = `rgba(${(color >>> 24) & 0xff},${(color >>> 16) & 0xff},${(color >>> 8) & 0xff},${round((color & 0xff) / 255)})`;
  const r = round(Math.max(0, Math.min(props.radius ?? 0, w / 2, h / 2)));
  const px = `${width}px`;

  // [-webkit- image, image, size, position]
  const layers: [string, string, string, string][] = [];
  const side = (
    length: number,
    dirs: [string, string],
    size: string,
    position: string,
  ) => {
    const stops = strip(length, dash, gap, rgba, r > 0);
    if (stops !== '') {
      layers.push([
        `-webkit-repeating-linear-gradient(${dirs[0]}, ${stops})`,
        `repeating-linear-gradient(${dirs[1]}, ${stops})`,
        size,
        position,
      ]);
    }
  };
  const straightX = round(w - 2 * r);
  const straightY = round(h - 2 * r);
  side(straightX, ['left', 'to right'], `${straightX}px ${px}`, `${r}px 0`);
  side(straightX, ['left', 'to right'], `${straightX}px ${px}`, `${r}px 100%`);
  side(straightY, ['top', 'to bottom'], `${px} ${straightY}px`, `0 ${r}px`);
  side(straightY, ['top', 'to bottom'], `${px} ${straightY}px`, `100% ${r}px`);

  if (r > 0) {
    // A quarter ring around the corner's centre; the layer's border-radius
    // clips (and smooths) its outer edge.
    const inner = round(r - width);
    const ring =
      inner > 0
        ? `transparent ${round(inner - 0.5)}px, ${rgba} ${round(inner + 0.5)}px, ${rgba} ${r}px, transparent ${r}px`
        : `${rgba} 0, ${rgba} ${r}px, transparent ${r}px`;
    // The corner box's position, and the ring's centre in that box
    const corners: [string, string][] = [
      ['0 0', '100% 100%'],
      ['100% 0', '0 100%'],
      ['0 100%', '100% 0'],
      ['100% 100%', '0 0'],
    ];
    for (const [position, centre] of corners) {
      layers.push([
        `-webkit-radial-gradient(${centre}, circle, ${ring})`,
        `radial-gradient(circle at ${centre}, ${ring})`,
        `${r}px ${r}px`,
        position,
      ]);
    }
  }

  const list = (i: number) => layers.map((layer) => layer[i]).join(', ');
  return (
    `background-image: ${list(0)};` +
    `background-image: ${list(1)};` +
    `background-size: ${list(2)};` +
    `background-position: ${list(3)};` +
    'background-repeat: no-repeat;'
  );
}

/**
 * The colour stops of a straight side `length` long. Between rounded
 * corners (which are dashes) it starts and ends with a gap: count dashes,
 * count + 1 gaps. Without corners it starts and ends with a dash: count
 * dashes, count - 1 gaps. '' when the side holds no dash.
 */
function strip(
  length: number,
  dash: number,
  gap: number,
  rgba: string,
  betweenCorners: boolean,
): string {
  if (length <= 0) return '';
  if (gap <= 0) return `${rgba} 0, ${rgba} ${length}px`;
  const pair = dash + gap;
  const gaps = betweenCorners ? 1 : -1;
  const count = Math.max(
    betweenCorners ? 0 : 1,
    Math.round((length - gaps * gap) / pair),
  );
  if (count === 0) return '';
  const scale = length / (count * dash + (count + gaps) * gap);
  const d = round(dash * scale);
  const g = round(gap * scale);
  const p = round(d + g);
  return betweenCorners
    ? `transparent 0, transparent ${g}px, ${rgba} ${g}px, ${rgba} ${p}px`
    : `${rgba} 0, ${rgba} ${d}px, transparent ${d}px, transparent ${p}px`;
}

const round = (n: number) => Math.round(n * 1000) / 1000;
