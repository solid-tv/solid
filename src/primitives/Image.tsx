import {
  type Component,
  createEffect,
  createMemo,
  createSignal,
  untrack,
} from 'solid-js';
import { ImageTexture, renderer, type NodeProps } from '@solidtv/solid';
import { Config } from '../core/config.js';

export interface ImageProps extends NodeProps {
  src: string;
  /* image to load while src is being loaded */
  placeholder?: string;
  fallback?: string;
}

export const Image: Component<ImageProps> = (props) => {
  const [src, setSrc] = createSignal<string | null>(
    untrack(() => props.placeholder || null),
  );

  const useFallback = () => {
    if (props.fallback === props.placeholder) {
      return;
    }
    setSrc(props.fallback!);
  };

  // WebGL: a texture built from the props, and built again when one of the
  // props the renderer reads for it changes. A memo, not a signal written
  // from a render effect: Solid 2.0 rejects that write. Renderer 2.x loads
  // the texture only once a node shows it.
  const texture = createMemo<ImageTexture | null>(() => {
    if (Config.domRendererEnabled) {
      return null;
    }
    const srcTexture = renderer.createTexture('ImageTexture', props);
    if (props.fallback) {
      srcTexture.once('failed', useFallback);
    }
    return srcTexture;
  });

  // The DOM renderer: load the image, then show it.
  if (Config.domRendererEnabled) {
    createEffect(
      () => ({ source: props.src, fallback: props.fallback }),
      ({ source, fallback }) => {
        const img = new window.Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          setSrc(source);
        };
        if (fallback) {
          img.onerror = useFallback;
        }
        img.src = source;
      },
    );
  }

  return (
    <view
      {...props}
      src={src()}
      color={props.color || 0xffffffff}
      texture={texture()}
    />
  );
};
