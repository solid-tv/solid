import { type Component, untrack } from 'solid-js';
import { ElementNode, combineStyles, type NodeStyles } from '@solidtv/solid';
import {
  navigableForwardFocus,
  handleNavigation,
  defaultTransitionDown,
  defaultTransitionUp,
} from './utils/handleNavigation.js';
import { scrollColumn } from './utils/withScrolling.js';
import { chainFunctions } from './utils/chainFunctions.js';
import type { ColumnProps } from './types.js';

const ColumnStyles: NodeStyles = {
  display: 'flex',
  flexDirection: 'column',
  gap: 30,
};

function scrollToIndex(
  this: ElementNode,
  index: number,
  options?: { noFocus?: boolean },
): void {
  const lastSelected = this.selected;
  this.selected = index;
  scrollColumn(index, this, undefined, lastSelected === index ? undefined : lastSelected);
  if (!options?.noFocus) {
    this.children[index]?.setFocus();
  }
}

const onUp = handleNavigation('up');
const onDown = handleNavigation('down');

export const Column: Component<ColumnProps> = (props) => {
  // Solid 2.0 has no `/* @once */`: a prop expression with a call or a member
  // read in it is read again every time the spread below runs. What is made
  // once is made here and passed by name.
  const once = untrack(() => ({
    onUp: chainFunctions(props.onUp, onUp),
    onDown: chainFunctions(props.onDown, onDown),
    onLayout: props.selected
      ? chainFunctions(props.onLayout, scrollColumn)
      : props.onLayout,
    onSelectedChanged: chainFunctions(
      props.onSelectedChanged,
      props.scroll !== 'none' ? scrollColumn : undefined,
    ),
    style: combineStyles(props.style, ColumnStyles),
  }));
  const onUpOnce = once.onUp;
  const onDownOnce = once.onDown;
  const onLayoutOnce = once.onLayout;
  const onSelectedChangedOnce = once.onSelectedChanged;
  const styleOnce = once.style;
  return (
    <view
      transitionUp={defaultTransitionUp}
      transitionDown={defaultTransitionDown}
      {...props}
      onUp={onUpOnce}
      onDown={onDownOnce}
      selected={props.selected || 0}
      scrollToIndex={scrollToIndex}
      forwardFocus={navigableForwardFocus}
      onLayout={onLayoutOnce}
      onSelectedChanged={onSelectedChangedOnce}
      style={styleOnce}
    />
  );
};
