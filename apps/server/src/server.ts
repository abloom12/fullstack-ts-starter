import { appRouter } from '@acme/api';
import { fastifyTRPCPlugin } from '@trpc/server/adapters/fastify';
import { fromNodeHeaders } from 'better-auth/node';
import Fastify from 'fastify';

export function createServer(
  checkDatabase: () => Promise<unknown>,
  auth?: { origin: string; handler: (request: Request) => Promise<Response> },
) {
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
  if (auth)
    server.route({
      method: ['GET', 'POST'],
      url: '/api/auth/*',
      async handler(request, reply) {
        const headers = fromNodeHeaders(request.headers);
        headers.delete('content-length');
        const response = await auth.handler(
          new Request(auth.origin + request.url, {
            headers,
            method: request.method,
            ...(request.body !== undefined && {
              body: JSON.stringify(request.body),
            }),
          }),
        );
        return reply.send(response);
      },
    });
  server.register(fastifyTRPCPlugin, {
    prefix: '/api/trpc',
    trpcOptions: { router: appRouter },
  });
  return server;
}
