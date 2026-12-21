import './styles.css';
import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  RouterProvider,
  Outlet,
} from '@tanstack/react-router';
import { createRoot } from 'react-dom/client';

import { App } from './app';

const loadRegistration = () => import('./registration');
const root = createRootRoute({
  component: () => (
    <App>
      <Outlet />
    </App>
  ),
});
const index = createRoute({
  getParentRoute: () => root,
  path: '/',
  component: lazyRouteComponent(loadRegistration, 'Registration'),
});
const verification = createRoute({
  getParentRoute: () => root,
  path: '/verify-email',
  component: lazyRouteComponent(loadRegistration, 'Verification'),
});
const router = createRouter({
  routeTree: root.addChildren([index, verification]),
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

createRoot(document.getElementById('root')!).render(
  <RouterProvider router={router} />,
);
