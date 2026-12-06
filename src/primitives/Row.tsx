import { type Component, untrack } from 'solid-js';
import {
  combineStyles,
  type NodeStyles,
  type ElementNode,
} from '@solidtv/solid';
import { chainFunctions } from './utils/chainFunctions.js';
import {
  handleNavigation,
  navigableForwardFocus,
  defaultTransitionBack,
  defaultTransitionForward,
} from './utils/handleNavigation.js';
import type { RowProps } from './types.js';
import { scrollRow } from './utils/withScrolling.js';

const RowStyles: NodeStyles = {
  display: 'flex',
  gap: 30,
};

function scrollToIndex(this: ElementNode, index: number, options?: { noFocus?: boolean }) {
  const lastSelected = this.selected;
  this.selected = index;
  scrollRow(index, this, undefined, lastSelected === index ? undefined : lastSelected);
  if (!options?.noFocus) {
    this.children[index]?.setFocus();
  }
}

const onLeft = handleNavigation('left');
const onRight = handleNavigation('right');

export const Row: Component<RowProps> = (props) => {
  // Solid 2.0 has no `/* @once */`: a prop expression with a call or a member
  // read in it is read again every time the spread below runs. What is made
  // once is made here and passed by name.
  const once = untrack(() => ({
    onLeft: chainFunctions(props.onLeft, onLeft),
    onRight: chainFunctions(props.onRight, onRight),
    onLayout: props.selected
      ? chainFunctions(props.onLayout, scrollRow)
      : props.onLayout,
    onSelectedChanged: chainFunctions(
      props.onSelectedChanged,
      props.scroll !== 'none' ? scrollRow : undefined,
    ),
    style: combineStyles(props.style, RowStyles),
  }));
  const onLeftOnce = once.onLeft;
  const onRightOnce = once.onRight;
  const onLayoutOnce = once.onLayout;
  const onSelectedChangedOnce = once.onSelectedChanged;
  const styleOnce = once.style;
  return (
    <view
      transitionLeft={defaultTransitionBack}
      transitionRight={defaultTransitionForward}
      {...props}
      selected={props.selected || 0}
      onLeft={onLeftOnce}
      onRight={onRightOnce}
      forwardFocus={navigableForwardFocus}
      scrollToIndex={scrollToIndex}
      onLayout={onLayoutOnce}
      onSelectedChanged={onSelectedChangedOnce}
      style={styleOnce}
    />
  );
};
