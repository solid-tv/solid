// The task queue (scheduleTask): one task per `Config.taskDelay`, and none
// while the queue is paused. Lazy's eagerLoad mounts its items through it.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  Config,
  clearTasks,
  scheduleTask,
  setTasksEnabled,
} from '@solidtv/solid';

describe('scheduleTask', () => {
  const taskDelay = Config.taskDelay;
  let ran: string[];
  const task = (name: string) => () => {
    ran.push(name);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    ran = [];
    Config.taskDelay = 50;
    clearTasks();
    setTasksEnabled(true);
  });

  afterEach(() => {
    clearTasks();
    // As the queue is before a renderer first reports `idle`.
    setTasksEnabled(false);
    Config.taskDelay = taskDelay;
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('runs one task per taskDelay, however many wait', () => {
    scheduleTask(task('a'));
    scheduleTask(task('b'));
    scheduleTask(task('c'));

    vi.advanceTimersByTime(49);
    expect(ran).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(ran).toEqual(['a']);
    vi.advanceTimersByTime(50);
    expect(ran).toEqual(['a', 'b']);
    vi.advanceTimersByTime(50);
    expect(ran).toEqual(['a', 'b', 'c']);
  });

  // One task per frame, unless the app sets its own.
  it('runs a task every 16ms when Config.taskDelay is not set', () => {
    Config.taskDelay = undefined;
    scheduleTask(task('a'));
    scheduleTask(task('b'));

    vi.advanceTimersByTime(15);
    expect(ran).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(ran).toEqual(['a']);
    vi.advanceTimersByTime(16);
    expect(ran).toEqual(['a', 'b']);
  });

  it('a task that schedules itself again runs once per taskDelay', () => {
    let runs = 0;
    const again = () => {
      runs++;
      if (runs < 10) scheduleTask(again);
    };
    scheduleTask(again);

    vi.advanceTimersByTime(50);
    expect(runs).toBe(1);
    vi.advanceTimersByTime(50);
    expect(runs).toBe(2);
    vi.advanceTimersByTime(50);
    expect(runs).toBe(3);
    vi.advanceTimersByTime(350);
    expect(runs).toBe(10);
  });

  it('a paused queue runs nothing, and carries on when it is enabled again', () => {
    scheduleTask(task('a'));
    scheduleTask(task('b'));

    // Paused with a task already due, as a key press pauses it.
    setTasksEnabled(false);
    vi.advanceTimersByTime(500);
    expect(ran).toEqual([]);

    setTasksEnabled(true);
    vi.advanceTimersByTime(50);
    expect(ran).toEqual(['a']);
    vi.advanceTimersByTime(50);
    expect(ran).toEqual(['a', 'b']);
  });

  it('a high priority task runs before the ones waiting', () => {
    scheduleTask(task('a'));
    scheduleTask(task('b'), 'high');

    vi.advanceTimersByTime(100);
    expect(ran).toEqual(['b', 'a']);
  });

  it('clearTasks drops what is waiting', () => {
    scheduleTask(task('a'));
    clearTasks();

    vi.advanceTimersByTime(500);
    expect(ran).toEqual([]);
  });

  it('a task scheduled after clearTasks waits a whole taskDelay', () => {
    scheduleTask(task('a'));
    vi.advanceTimersByTime(40);
    clearTasks();
    scheduleTask(task('b'));

    // Not the 10ms left of the delay the cleared task had started.
    vi.advanceTimersByTime(49);
    expect(ran).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(ran).toEqual(['b']);
  });
});
