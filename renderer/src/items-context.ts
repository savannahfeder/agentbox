import { createContext } from 'react';
import type { WorkItem } from './types';

/** Your rows, so a row that waits on another can name it. App.tsx provides it. */
export const ItemsContext = createContext<readonly WorkItem[]>([]);
