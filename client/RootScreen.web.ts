import type { ComponentType } from 'react';

// Load only the requested screen. The demo frame does not initialize the app's auth client.
const demoLens = typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('demo-lens') === '1';

const RootScreen: ComponentType = demoLens
  ? require('./DemoLetterLens.web').default
  : require('../App').default;

export default RootScreen;
