import type { ElementNode } from '@solidtv/solid';
import { getOwner, onCleanup, untrack } from 'solid-js';
import SpeechEngine, { type SeriesResult, type SpeechType } from './speech.js';
import { focusPath } from '../useFocusManager.js';

type DebounceWithFlushFunction<T> = {
  (newValue: T): void;
  flush(): void;
  clear: VoidFunction;
};

declare module '@solidtv/solid' {
  /**
   * Augment the existing ElementNode interface with our own
   * Announcer-specific properties.
   */
  interface ElementNode {
    announce?: SpeechType;
    announceContext?: SpeechType;
    title?: SpeechType;
    loading?: boolean;
  }
}

let resetFocusPathTimer: DebounceWithFlushFunction<void>;
let prevFocusPath: ElementNode[] = [];
let currentlySpeaking: SeriesResult | undefined;
let voiceOutDisabled = false;
const fiveMinutes = 300000;

/**
 * `callback`, called with the last value once `time` ms have passed with no
 * newer one. `flush` calls it now; `clear` drops the pending call.
 */
function debounceWithFlush<T>(
  callback: (newValue: T) => void,
  time?: number,
): DebounceWithFlushFunction<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let scopedValue: T;

  const fire = () => callback(scopedValue);
  const clear = () => clearTimeout(timer);
  // A call still pending goes with the owner the timers were set up under.
  if (getOwner()) {
    onCleanup(clear);
  }

  const debounced = (newValue: T) => {
    scopedValue = newValue;
    clearTimeout(timer);
    timer = setTimeout(fire, time);
  };

  debounced.flush = () => {
    clear();
    callback(scopedValue);
  };

  debounced.clear = clear;

  return debounced;
}

function getElmName(elm: ElementNode): string {
  return (elm.id || elm.name) as string;
}

function onFocusChangeCore(focusPath: ElementNode[] = []) {
  if (!Announcer.onFocusChange || !Announcer.enabled) {
    return;
  }

  const loaded = focusPath.every((elm) => !elm.loading);
  const focusDiff = focusPath.filter((elm) => !prevFocusPath.includes(elm));

  resetFocusPathTimer();

  if (!loaded && Announcer.onFocusChange) {
    Announcer.onFocusChange([]);
    return;
  }

  prevFocusPath = focusPath.slice(0);

  const toAnnounceText: SpeechType[] = [];
  const toAnnounce = focusDiff
    .reverse()
    .reduce((acc: [string, string, SpeechType][], elm) => {
      if (elm.announce) {
        acc.push([getElmName(elm), 'Announce', elm.announce]);
        toAnnounceText.push(elm.announce);
      } else if (elm.title) {
        acc.push([getElmName(elm), 'Title', elm.title]);
        toAnnounceText.push(elm.title);
      } else {
        acc.push([getElmName(elm), 'No Announce', '']);
      }
      return acc;
    }, []);

  focusDiff.reverse().reduce((acc, elm) => {
    if (elm.announceContext) {
      acc.push([getElmName(elm), 'Context', elm.announceContext]);
      toAnnounceText.push(elm.announceContext);
    } else {
      acc.push([getElmName(elm), 'No Context', '']);
    }
    return acc;
  }, toAnnounce);

  if (Announcer.debug) {
    console.table(toAnnounce);
  }

  if (toAnnounceText.length) {
    return Announcer.speak(
      toAnnounceText.reduce((acc: SpeechType[], val) => acc.concat(val), []),
    );
  }
}

function textToSpeech(
  toSpeak: SpeechType,
  aria: boolean,
  lang: string,
  voice?: string,
) {
  if (voiceOutDisabled) {
    return;
  }

  return (currentlySpeaking = SpeechEngine(toSpeak, aria, lang, voice));
}

export interface Announcer {
  debug: boolean;
  enabled: boolean;
  lang: string;
  aria: boolean;
  voice?: string;
  cancel: VoidFunction;
  clearPrevFocus: (depth?: number) => void;
  speak: (
    text: SpeechType,
    options?: { append?: boolean; notification?: boolean },
  ) => SeriesResult;
  setupTimers: (options?: {
    focusDebounce?: number;
    focusChangeTimeout?: number;
  }) => void;
  onFocusChange?: DebounceWithFlushFunction<ElementNode[]>;
  refresh: (depth?: number) => void;
}

export const Announcer: Announcer = {
  debug: false,
  enabled: true,
  lang: 'en-US',
  aria: false,
  cancel: function () {
    currentlySpeaking?.cancel();
  },
  clearPrevFocus: function (depth = 0) {
    prevFocusPath = prevFocusPath.slice(0, depth);
    resetFocusPathTimer();
  },
  speak: function (text, { append = false, notification = false } = {}) {
    if (Announcer.onFocusChange && Announcer.enabled) {
      if (append && currentlySpeaking && currentlySpeaking.active) {
        currentlySpeaking.append(text);
      } else {
        Announcer.cancel();
        textToSpeech(text, Announcer.aria, Announcer.lang, Announcer.voice);
      }

      if (notification) {
        voiceOutDisabled = true;
        currentlySpeaking?.series
          .finally(() => {
            voiceOutDisabled = false;
            Announcer.refresh();
          })
          .catch(console.error);
      }
    }

    return currentlySpeaking as SeriesResult;
  },
  refresh: function (depth = 0) {
    Announcer.clearPrevFocus(depth);
    if (Announcer.onFocusChange) {
      Announcer.onFocusChange(untrack(() => focusPath()));
    }
  },
  setupTimers: function ({
    focusDebounce = 400,
    focusChangeTimeout = fiveMinutes,
  } = {}) {
    Announcer.onFocusChange = debounceWithFlush(
      onFocusChangeCore,
      focusDebounce,
    );

    resetFocusPathTimer = debounceWithFlush(() => {
      // Reset focus path for full announce
      prevFocusPath = [];
    }, focusChangeTimeout);
  },
};
