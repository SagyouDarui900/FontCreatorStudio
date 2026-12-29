import { loadPaper } from '../utils/paperLoader';

// Preload Paper.js once per Vitest worker so existing synchronous boolean,
// eraser, fill, and font compilation tests run without per-file boilerplate.
await loadPaper();
