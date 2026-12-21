import { appRouter, type Viewer, type Services } from '@acme/api';
import { mobileOrigin } from '@acme/auth';
import type { SocialProvider } from '@acme/core/domain';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import {
  fastifyTRPCPlugin,
  type CreateFastifyContextOptions,
  type FastifyTRPCPluginOptions,
} from '@trpc/server/adapters/fastify';
import { fromNodeHeaders } from 'better-auth/node';
import Fastify, { LogController, type LogLevel } from 'fastify';

const bodyLimit = 64 * 1024;
const internalError = { message: 'Please try again later.' };

export function createServer(
  checkDatabase: () => Promise<unknown>,
  auth?: {
    origin: string;
    providers?: SocialProvider[];
    services: Services;
    readViewer: (headers: Headers) => Promise<Viewer | null>;
    handler: (request: Request) => Promise<Response>;
  },
  options: {
    mode?: 'development' | 'production' | 'test';
    trustedProxies?: string[] | undefined;
    logLevel?: LogLevel | undefined;
    stream?: { write(message: string): void };
  } = {},
) {
  const mode = options.mode ?? 'test';
  const server = Fastify({
    trustProxy: options.trustedProxies ?? false,
    bodyLimit,
    genReqId: () => crypto.randomUUID(),
    requestIdHeader: false,
    logController: new LogController({ disableRequestLogging: true }),
    logger: {
      level: options.logLevel ?? (mode === 'test' ? 'silent' : 'info'),
      ...(options.stream && { stream: options.stream }),
      ...(mode !== 'production' &&
        mode !== 'test' &&
        !options.stream && {
          transport: { target: 'pino-pretty' },
        }),
      redact: [
        'req',
        'res',
        'err',
        'headers',
        'body',
        'password',
        'token',
        'cookie',
        'authorization',
      ],
    },
  });
  server.addHook('onResponse', async (request, reply) => {
    const statusCode = reply.statusCode;
    request.log[statusCode >= 500 ? 'error' : 'info'](
      {
        method: request.method,
        route: request.routeOptions.url,
        statusCode,
        durationMs: reply.elapsedTime,
      },
      'Request completed',
    );
  });
  server.setErrorHandler((error, _, reply) => {
    const status =
      error instanceof Error && 'statusCode' in error
        ? error.statusCode
        : undefined;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      return reply.code(status).send({ message: 'Request rejected.' });
    }
    return reply.code(500).send(internalError);
  });
  server.register(helmet);
  server.addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id);
    if (request.method !== 'POST') return;
    const { origin, cookie } = request.headers;
    const source = origin ?? request.headers['expo-origin'];
    if (source === undefined && !cookie) return;
    if (!auth || (source !== auth.origin && source !== mobileOrigin)) {
      return reply.code(403).send({ message: 'Forbidden' });
    }
  });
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
        headers.set('x-forwarded-for', request.ip);
        headers.set('x-request-id', request.id);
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
        if (response.status >= 500) return reply.code(500).send(internalError);
        return reply.send(response);
      },
    });
  server.register(rateLimit, { max: 120, timeWindow: '1 minute' });
  server.register(fastifyTRPCPlugin, {
    prefix: '/api/trpc',
    trpcOptions: {
      router: appRouter,
      maxBodySize: bodyLimit,
      onError({ error, req, type }) {
        if (error.code === 'INTERNAL_SERVER_ERROR') {
          req.log.error({ code: error.code, type }, 'Unexpected tRPC failure');
        }
      },
      createContext({ req, res }: CreateFastifyContextOptions) {
        res.header('Cache-Control', 'no-store');
        let viewer: Promise<Viewer | null> | undefined;
        return {
          providers: auth?.providers,
          services: auth?.services,
          readViewer: () =>
            (viewer ??= auth
              ? auth.readViewer(fromNodeHeaders(req.headers))
              : Promise.resolve(null)),
        };
      },
    },
  } satisfies FastifyTRPCPluginOptions<typeof appRouter>);
  return server;
}
