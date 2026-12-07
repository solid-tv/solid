import type { Component } from 'solid-js';
import type { ColumnProps } from './types.js';
import { createNavigable } from './utils/createNavigable.jsx';

// Row and Column are one component (utils/createNavigable.tsx), along x or y.
export const Column: Component<ColumnProps> =
  /* @__PURE__ */ createNavigable(false);
