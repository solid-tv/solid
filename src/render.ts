import { createRenderer as solidCreateRenderer } from '@solidjs/universal';
import {
  Config,
  type NodeProps,
  type TextProps,
  startLightningRenderer,
  type RendererMainSettings,
  DomRendererMainSettings,
} from './core/index.js';
import nodeOpts from './solidOpts.js';
import {
  omit,
  createMemo,
  createRenderEffect,
  untrack,
  type Element as JSXElement,
  createRoot,
  type Component,
} from 'solid-js';
import type { SolidNode } from './types.js';
import { activeElement } from './core/activeElement.js';

const solidRenderer = solidCreateRenderer<SolidNode>(nodeOpts);

let renderer;
export const rootNode = nodeOpts.createElement('App');

const render = function (code: () => JSXElement) {
  // @ts-expect-error - code returns a JSX Element, not a SolidNode yet
  return solidRenderer.render(code, rootNode);
};

export function createRenderer(
  rendererOptions?: RendererMainSettings | DomRendererMainSettings,
  node?: HTMLElement | string,
) {
  const options = rendererOptions || Config.rendererOptions;

  renderer = startLightningRenderer(options!, node || 'app');
  rootNode.lng = renderer.root!;
  rootNode.rendered = true;
  renderer.on('idle', () => {
    tasksEnabled = true;
    processTasks();
  });

  return {
    renderer,
    rootNode,
    render,
  };
}

export const {
  effect,
  memo,
  createComponent,
  createElement,
  createTextNode,
  insertNode,
  insert,
  spread,
  setProp,
  applyRef,
  ref,
} = solidRenderer;

// Re-export a Proxy-free-safe mergeProps in place of the renderer's own so the
// JSX compiler routes compiled spreads through it — fixes dropped spread props
// on engines without Proxy (Chrome 38 / webOS 3). See ./mergeProps.ts.
export { mergeProps } from './mergeProps.js';

type Task = () => void;
const taskQueue: Task[] = [];
let tasksEnabled = false;
// The queue's one timer; undefined while none is armed.
let taskTimer: ReturnType<typeof setTimeout> | undefined;
/** `Config.taskDelay` when the app sets none: a task per frame, in ms. */
const DEFAULT_TASK_DELAY = 16;

createRoot(() => {
  // should change whenever a keypress occurs, so we disable the task queue
  // until the renderer is idle again. Solid 2.0 splits this into a tracked
  // compute and an untracked effect.
  createRenderEffect(
    () => activeElement(),
    () => {
      tasksEnabled = false;
    },
  );
});

export function setTasksEnabled(enabled: boolean): void {
  tasksEnabled = enabled;
  if (enabled) {
    processTasks();
  }
}

export function clearTasks(): void {
  taskQueue.length = 0;
  // Nothing is left for the timer to run.
  if (taskTimer !== undefined) {
    clearTimeout(taskTimer);
    taskTimer = undefined;
  }
}

export function scheduleTask(
  callback: Task,
  priority: 'high' | 'low' = 'low',
): void {
  if (priority === 'high') {
    taskQueue.unshift(callback);
  } else {
    taskQueue.push(callback);
  }
  processTasks();
}

// Arms the timer for the next task, unless it is armed already: one task per
// `Config.taskDelay`, however often a task is scheduled or the renderer
// reports `idle`.
function processTasks(): void {
  if (taskTimer === undefined && tasksEnabled && taskQueue.length > 0) {
    taskTimer = setTimeout(runTask, Config.taskDelay || DEFAULT_TASK_DELAY);
  }
}

function runTask(): void {
  taskTimer = undefined;
  // Paused since the timer was armed (a key press): `idle`, or
  // setTasksEnabled(true), arms it again.
  if (!tasksEnabled) {
    return;
  }
  const task = taskQueue.shift();
  if (task !== undefined) {
    try {
      task();
    } finally {
      processTasks();
    }
  }
}

/**
 * renders an arbitrary custom or native component and passes the other props
 * ```typescript
 * <Dynamic component={multiline() ? 'textarea' : 'input'} value={value()} />
 * ```
 * @description https://www.solidjs.com/docs/latest/api#dynamic
 */
export function Dynamic<T extends Record<string, any>>(
  props: T & { component?: Component<T> | undefined | null },
): JSXElement {
  const others = omit(props, 'component');

  const cached = createMemo(() => props.component);

  return createMemo(() => {
    const component = cached();
    switch (typeof component) {
      case 'function':
        return untrack(() => component(others as T));

      case 'string': {
        const el = createElement(component);
        (el as { componentName?: string }).componentName = component;
        spread(el, others as object);
        return el;
      }

      default:
        break;
    }
  }) as unknown as JSXElement;
}

// Dont use JSX as it creates circular dependencies and causes trouble with the playground.
/**
 * @deprecated Use the lowercase `<view>` intrinsic element instead. The `View` component will be removed in a future release.
 */
export const View = (props: NodeProps) => {
  const el = createElement('node');
  spread(el, props, false);
  return el as unknown as JSXElement;
};

/**
 * @deprecated Use the lowercase `<text>` intrinsic element instead. The `Text` component will be removed in a future release.
 */
export const Text = (props: TextProps) => {
  const el = createElement('text');
  spread(el, props, false);
  return el as unknown as JSXElement;
};

export function registerDefaultShader(_name: string, _shader: any) {
  // noop for v2
  // renderer.stage.shManager.registerShaderType('rounded', Rounded);
}
