import './styles.css';
import {
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { createRoot } from 'react-dom/client';

import { App } from './app';

const root = createRootRoute();
const index = createRoute({
  getParentRoute: () => root,
  path: '/',
  component: App,
});
const router = createRouter({ routeTree: root.addChildren([index]) });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

createRoot(document.getElementById('root')!).render(
  <RouterProvider router={router} />,
);
