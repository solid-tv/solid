// The DOM renderer's `idle`: raised once what it shows has stopped changing,
// as @solidtv/renderer raises it when its frame loop stops. The task queue
// (scheduleTask, Lazy's eagerLoad) starts on it, and starts again on it after
// a key press paused it.
import * as v from 'vitest';
import * as lng from '@solidtv/solid';
import { renderer } from './setup.js';

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

v.describe('DOM renderer: idle', () => {
  let node: lng.ElementNode;
  let dispose: () => void;
  const idle = v.vi.fn();

  v.beforeEach(async () => {
    dispose = renderer.render(() => (
      <view ref={node} width={100} height={100} />
    ));
    // What came before this test, and this render, have gone quiet.
    await wait(100);
    idle.mockClear();
    renderer.renderer.on('idle', idle);
  });

  v.afterEach(() => {
    renderer.renderer.off('idle', idle);
    dispose();
  });

  v.test('is raised once the writes have stopped, and again only after the next one', async () => {
    node.x = 10;
    v.expect(idle).not.toHaveBeenCalled();
    await wait(100);
    v.expect(idle).toHaveBeenCalledTimes(1);

    // Nothing changed since: it is not raised again.
    await wait(100);
    v.expect(idle).toHaveBeenCalledTimes(1);

    node.x = 20;
    await wait(100);
    v.expect(idle).toHaveBeenCalledTimes(2);
  });

  v.test('is not raised while an animation runs, and is when it ends', async () => {
    const controller = node.animate({ x: 100 }, { duration: 200 }).start();
    await wait(100);
    v.expect(controller.state).toBe('running');
    v.expect(idle).not.toHaveBeenCalled();

    // jsdom's frame clock runs behind performance.now(), so the animation
    // ends later than its duration: wait for it rather than for a time.
    await v.vi.waitFor(() => v.expect(controller.state).toBe('stopped'), {
      timeout: 5000,
    });
    await wait(100);
    v.expect(node.x).toBe(100);
    v.expect(idle).toHaveBeenCalledTimes(1);
  });

  v.test('a paused animation does not hold it off', async () => {
    const controller = node.animate({ x: 100 }, { duration: 60_000 }).start();
    await wait(50);
    controller.pause();
    await wait(100);
    v.expect(idle).toHaveBeenCalledTimes(1);
    controller.stop();
  });

  v.test('an animation made but never started does not hold it off', async () => {
    const controller = node.animate({ x: 100 }, { duration: 60_000 });
    node.y = 10;
    await wait(100);
    v.expect(idle).toHaveBeenCalledTimes(1);
    controller.stop();
  });

  v.test('the task queue starts on it, with nothing enabling it by hand', async () => {
    const taskDelay = lng.Config.taskDelay;
    lng.Config.taskDelay = 1;
    lng.setTasksEnabled(false);
    const task = v.vi.fn();
    try {
      lng.scheduleTask(task);
      node.x = 30;
      await wait(150);
      v.expect(task).toHaveBeenCalledTimes(1);
    } finally {
      lng.Config.taskDelay = taskDelay;
      lng.clearTasks();
      lng.setTasksEnabled(false);
    }
  });
});
