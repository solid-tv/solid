import type { Component } from 'solid-js';
import type { RowProps } from './types.js';
import { createNavigable } from './utils/createNavigable.jsx';

// Row and Column are one component (utils/createNavigable.tsx), along x or y.
export const Row: Component<RowProps> = /* @__PURE__ */ createNavigable(true);
