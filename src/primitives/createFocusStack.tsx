/**
 * Focus Stack Utility
 *
 * This utility manages a stack of focused elements, allowing for easy restoration
 * of the previous focus state when navigating through a UI.
 *
 * Usage:
 * ```ts
 * const { storeFocus, restoreFocus, clearFocusStack } = useFocusStack();
 * storeFocus(element); // Store the currently focused element
 * const success = restoreFocus(); // Restore the last stored focus and return success status
 * clearFocusStack(); // Empty the focus stack
 * ```
 *
 * Functions:
 * - `storeFocus(element: ElementNode, prevElement?: ElementNode)`: Stores the provided element in the focus stack.
 * - `restoreFocus()`: Restores focus to the last stored element and removes it from the stack, skipping (and removing) destroyed elements. Returns `true` if successful, `false` otherwise.
 * - `clearFocusStack()`: Empties the focus stack.
 */
import * as s from 'solid-js';
import { type ElementNode } from '@solidtv/solid';

interface FocusStackContextType {
  storeFocus: (element: ElementNode, prevElement?: ElementNode) => void;
  restoreFocus: () => boolean;
  clearFocusStack: () => void;
}

const FocusStackContext = s.createContext<FocusStackContextType | undefined>(undefined);

export function FocusStackProvider(props: { children: s.Element}) {
  // ownedWrite: written from key handlers, which the focus manager runs
  // inside its owner; Solid 2.0 rejects such a write otherwise.
  const [_focusStack, setFocusStack] = s.createSignal<ElementNode[]>([], {
    ownedWrite: true,
  });

  function storeFocus(element: ElementNode, prevElement?: ElementNode) {
    const elm = prevElement || element;
    if (elm) {
      setFocusStack(stack => [...stack, elm]);
    }
  }

  function restoreFocus(): boolean {
    let wasFocused = false;
    setFocusStack((stack) => {
      let prevElement = stack.pop();
      // Skip elements destroyed since they were stored
      while (prevElement?.destroyed) {
        prevElement = stack.pop();
      }
      if (prevElement && typeof prevElement.setFocus === 'function') {
        prevElement.setFocus();
        wasFocused = true;
      }
      return [...stack];
    });
    return wasFocused;
  }

  function clearFocusStack() {
    setFocusStack([]);
  }

  return (
    <FocusStackContext value={{ storeFocus, restoreFocus, clearFocusStack }}>
      {props.children}
    </FocusStackContext>
  );
}

export function useFocusStack(autoClear = true) {
  const context = s.useContext(FocusStackContext);
  if (!context) {
    throw new Error("useFocusStack must be used within a FocusStackProvider");
  }

  if (autoClear) {
    s.onCleanup(() => {
      // delay clearing the focus stack so restoreFocus can happen first.
      setTimeout(() => context.clearFocusStack(), 5);
    });
  }

  return context;
}
