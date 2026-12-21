import type { ProfileStore } from '@acme/core';
import { eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { user } from '../schemas/auth.ts';

const details = { name: user.name, email: user.email };

export function createProfileStore(db: NodePgDatabase): ProfileStore {
  return {
    async find(id) {
      const [profile] = await db
        .select(details)
        .from(user)
        .where(eq(user.id, id));
      return profile;
    },
    async rename(id, name) {
      const [profile] = await db
        .update(user)
        .set({ name })
        .where(eq(user.id, id))
        .returning(details);
      return profile;
    },
  };
}
