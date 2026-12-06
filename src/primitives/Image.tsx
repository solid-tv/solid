import { type Component, createRenderEffect, createSignal } from 'solid-js';
import { ImageTexture, renderer, type NodeProps } from '@solidtv/solid';
import { Config } from '../core/config.js';

export interface ImageProps extends NodeProps {
  src: string;
  /* image to load while src is being loaded */
  placeholder?: string;
  fallback?: string;
}

export const Image: Component<ImageProps> = (props) => {
  const [texture, setTexture] = createSignal<ImageTexture | null>(null);
  const [src, setSrc] = createSignal<string | null>(props.placeholder || null);

  const useFallback = () => {
    if (props.fallback === props.placeholder) {
      return;
    }
    setSrc(props.fallback!);
  };

  // The compute reads what the image is loaded from: `src` on the DOM
  // renderer, and on WebGL every prop the renderer builds the texture from.
  createRenderEffect(
    () => ({
      fallback: props.fallback,
      source: Config.domRendererEnabled
        ? props.src
        : renderer.createTexture('ImageTexture', props),
    }),
    ({ fallback, source }) => {
      if (typeof source === 'string') {
        const img = new window.Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          setSrc(source);
        };
        if (fallback) {
          img.onerror = useFallback;
        }
        img.src = source;
        return;
      }

      if (fallback) {
        source.once('failed', useFallback);
      }

      // Renderer 2.x loads a texture only once a node shows it
      setTexture(source);
    },
  );

  return (
    <view
      {...props}
      src={src()}
      color={props.color || 0xffffffff}
      texture={texture()}
    />
  );
};
