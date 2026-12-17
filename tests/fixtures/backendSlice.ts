// What an app touches at startup, for tests/backendBundle.test.ts. An app
// calls isDomRenderer and registerDefaultShaders whatever it is built for, so
// neither may bring in the other backend.
export {
  createRenderer,
  loadFonts,
  Config,
  isDomRenderer,
  registerDefaultShaders,
} from '../../src/index.js';
