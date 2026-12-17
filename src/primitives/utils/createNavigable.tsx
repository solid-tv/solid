import { type Component, untrack } from 'solid-js';
import {
  combineStyles,
  type ElementNode,
  type NodeStyles,
} from '@solidtv/solid';
import { chainFunctions } from './chainFunctions.js';
import {
  handleNavigation,
  navigableForwardFocus,
  defaultTransitionBack,
  defaultTransitionForward,
  defaultTransitionDown,
  defaultTransitionUp,
} from './handleNavigation.js';
import { scrollColumn, scrollRow } from './withScrolling.js';
import type { ColumnProps, RowProps } from '../types.js';

const RowStyles: NodeStyles = {
  display: 'flex',
  gap: 30,
};

const ColumnStyles: NodeStyles = {
  display: 'flex',
  flexDirection: 'column',
  gap: 30,
};

/**
 * Row (`isRow`) or Column: the same component along the x axis or the y
 * axis. What differs is the scroller, the default style, and the names of
 * the two keys and their transitions.
 */
export function createNavigable(isRow: true): Component<RowProps>;
export function createNavigable(isRow: false): Component<ColumnProps>;
export function createNavigable(
  isRow: boolean,
): Component<RowProps & ColumnProps> {
  const scroll = isRow ? scrollRow : scrollColumn;
  const styles = isRow ? RowStyles : ColumnStyles;
  const onBack = handleNavigation(isRow ? 'left' : 'up');
  const onForward = handleNavigation(isRow ? 'right' : 'down');

  function scrollToIndex(
    this: ElementNode,
    index: number,
    options?: { noFocus?: boolean },
  ): void {
    const lastSelected = this.selected;
    this.selected = index;
    scroll(
      index,
      this,
      undefined,
      lastSelected === index ? undefined : lastSelected,
    );
    if (!options?.noFocus) {
      this.children[index]?.setFocus();
    }
  }

  return (props) => {
    // Solid 2.0 has no `/* @once */`: a prop expression with a call or a member
    // read in it is read again every time the spread below runs. What is made
    // once is made here and passed by name.
    const once = untrack(() => ({
      onBack: chainFunctions(isRow ? props.onLeft : props.onUp, onBack),
      onForward: chainFunctions(
        isRow ? props.onRight : props.onDown,
        onForward,
      ),
      onLayout: props.selected
        ? chainFunctions(props.onLayout, scroll)
        : props.onLayout,
      onSelectedChanged: chainFunctions(
        props.onSelectedChanged,
        props.scroll !== 'none' ? scroll : undefined,
      ),
      style: combineStyles(props.style, styles),
    }));
    const onBackOnce = once.onBack;
    const onForwardOnce = once.onForward;
    const onLayoutOnce = once.onLayout;
    const onSelectedChangedOnce = once.onSelectedChanged;
    const styleOnce = once.style;
    if (isRow) {
      return (
        <view
          transitionLeft={defaultTransitionBack}
          transitionRight={defaultTransitionForward}
          {...props}
          selected={props.selected || 0}
          onLeft={onBackOnce}
          onRight={onForwardOnce}
          forwardFocus={navigableForwardFocus}
          scrollToIndex={scrollToIndex}
          onLayout={onLayoutOnce}
          onSelectedChanged={onSelectedChangedOnce}
          style={styleOnce}
        />
      );
    }
    return (
      <view
        transitionUp={defaultTransitionUp}
        transitionDown={defaultTransitionDown}
        {...props}
        onUp={onBackOnce}
        onDown={onForwardOnce}
        selected={props.selected || 0}
        scrollToIndex={scrollToIndex}
        forwardFocus={navigableForwardFocus}
        onLayout={onLayoutOnce}
        onSelectedChanged={onSelectedChangedOnce}
        style={styleOnce}
      />
    );
  };
}
