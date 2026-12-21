import { appRouter } from '@acme/api';
import { fastifyTRPCPlugin } from '@trpc/server/adapters/fastify';
import Fastify from 'fastify';

export function createServer(checkDatabase: () => Promise<unknown>) {
  const server = Fastify();
  server.get('/health/live', async () => ({ live: true }));
  server.get('/health/ready', async (_, reply) => {
    try {
      await checkDatabase();
      return { ready: true };
    } catch {
      return reply.code(503).send({ ready: false });
    }
  });
  server.register(fastifyTRPCPlugin, {
    prefix: '/api/trpc',
    trpcOptions: { router: appRouter },
  });
  return server;
}
