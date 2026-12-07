// The announcer's focus debounce (Announcer.setupTimers): a focus change is
// announced once the focus has rested for `focusDebounce`, and the pending
// announcement can be flushed, cleared, or dropped with its owner.
import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  vi,
  type MockInstance,
} from 'vitest';
import { createRoot } from 'solid-js';
import type { ElementNode } from '@solidtv/solid';
import { Announcer } from '../src/primitives/announcer/index.js';

const element = (id: string, announce: string) =>
  ({ id, announce }) as unknown as ElementNode;

describe('Announcer focus debounce', () => {
  let speak: MockInstance<typeof Announcer.speak>;

  beforeEach(() => {
    vi.useFakeTimers();
    // What is said, without a speech engine behind it.
    speak = vi
      .spyOn(Announcer, 'speak')
      .mockImplementation(() => undefined as never);
  });

  afterEach(() => {
    Announcer.clearPrevFocus();
    speak.mockRestore();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('announces once, with the last focus path, when the focus has rested', () => {
    Announcer.setupTimers({ focusDebounce: 400 });

    Announcer.onFocusChange!([element('a', 'First')]);
    vi.advanceTimersByTime(399);
    // A second change before the first was announced starts the wait again.
    Announcer.onFocusChange!([element('b', 'Second')]);
    vi.advanceTimersByTime(399);
    expect(speak).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(speak).toHaveBeenCalledTimes(1);
    expect(speak).toHaveBeenCalledWith(['Second']);
  });

  it('flush announces at once, and nothing is left pending', () => {
    Announcer.setupTimers({ focusDebounce: 400 });

    Announcer.onFocusChange!([element('a', 'First')]);
    Announcer.onFocusChange!.flush();
    expect(speak).toHaveBeenCalledTimes(1);
    expect(speak).toHaveBeenCalledWith(['First']);

    vi.advanceTimersByTime(1000);
    expect(speak).toHaveBeenCalledTimes(1);
  });

  it('clear drops the pending announcement', () => {
    Announcer.setupTimers({ focusDebounce: 400 });

    Announcer.onFocusChange!([element('a', 'First')]);
    Announcer.onFocusChange!.clear();

    vi.advanceTimersByTime(1000);
    expect(speak).not.toHaveBeenCalled();
  });

  it('a pending announcement goes with the owner that set the timers up', () => {
    const dispose = createRoot((d) => {
      Announcer.setupTimers({ focusDebounce: 400 });
      return d;
    });

    Announcer.onFocusChange!([element('a', 'First')]);
    dispose();

    vi.advanceTimersByTime(1000);
    expect(speak).not.toHaveBeenCalled();
  });
});
