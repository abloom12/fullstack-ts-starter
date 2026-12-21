import { z } from 'zod';

const port = z.coerce.number().int().min(1).max(65535);

export function readPort(key: string, value: string | number) {
  const result = port.safeParse(value);
  if (!result.success) throw new Error('Invalid ' + key);
  return result.data;
}
