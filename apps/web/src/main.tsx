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
const loadSession = () => import('./session');
const signIn = createRoute({
  getParentRoute: () => root,
  path: '/sign-in',
  component: lazyRouteComponent(loadSession, 'SignIn'),
});
const recovery = lazyRouteComponent(() => import('./recovery'), 'Recovery');
const forgotPassword = createRoute({
  getParentRoute: () => root,
  path: '/forgot-password',
  component: recovery,
});
const resetPassword = createRoute({
  getParentRoute: () => root,
  path: '/reset-password',
  component: recovery,
});
const authenticated = createRoute({
  getParentRoute: () => root,
  id: 'authenticated',
  component: lazyRouteComponent(loadSession, 'Authenticated'),
});
const home = createRoute({
  getParentRoute: () => authenticated,
  path: '/home',
  component: lazyRouteComponent(loadSession, 'Home'),
});
const profile = createRoute({
  getParentRoute: () => authenticated,
  path: '/profile',
  component: lazyRouteComponent(() => import('./profile'), 'ProfilePage'),
});
const sessions = createRoute({
  getParentRoute: () => authenticated,
  path: '/sessions',
  component: lazyRouteComponent(() => import('./sessions'), 'Sessions'),
});
const router = createRouter({
  routeTree: root.addChildren([
    index,
    verification,
    signIn,
    forgotPassword,
    resetPassword,
    authenticated.addChildren([home, profile, sessions]),
  ]),
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

createRoot(document.getElementById('root')!).render(
  <RouterProvider router={router} />,
);
