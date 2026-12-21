import { createServer } from './server.ts';

const address = await createServer().listen({ host: '127.0.0.1', port: 3000 });
console.log(`API listening at ${address}`);
