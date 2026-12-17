import { createEffect } from 'solid-js';
import { Announcer } from './announcer.js';
import { focusPath } from '../useFocusManager.js';

let doOnce = false;
export const useAnnouncer = (options?: {
  focusDebounce?: number;
  focusChangeTimeout?: number;
}) => {
  if (doOnce) {
    return Announcer;
  }
  doOnce = true;
  Announcer.setupTimers(options);
  // Each focus change after this one: the path as it is now is not announced.
  const onFocusChange = Announcer.onFocusChange!;
  createEffect(
    focusPath,
    (path) => {
      onFocusChange(path);
    },
    { defer: true },
  );

  return Announcer;
};

export { Announcer };
