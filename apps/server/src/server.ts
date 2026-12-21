import { appRouter } from '@acme/api';
import { fastifyTRPCPlugin } from '@trpc/server/adapters/fastify';
import Fastify from 'fastify';

export function createServer() {
  const server = Fastify();
  server.register(fastifyTRPCPlugin, {
    prefix: '/api/trpc',
    trpcOptions: { router: appRouter },
  });
  return server;
}
