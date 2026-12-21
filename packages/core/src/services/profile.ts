import { DomainError } from '../domain/error.ts';
import {
  profileUpdateSchema,
  type Profile,
  type ProfileUpdate,
} from '../domain/profile.ts';

export interface ProfileStore {
  find(userId: string): Promise<Profile | undefined>;
  rename(userId: string, name: string): Promise<Profile | undefined>;
}

function requireProfile(profile: Profile | undefined) {
  if (!profile) throw new DomainError('not_found');
  return profile;
}

export function createProfileService(store: ProfileStore) {
  return {
    async get(viewerId: string) {
      return requireProfile(await store.find(viewerId));
    },
    async update(viewerId: string, edit: ProfileUpdate) {
      const parsed = profileUpdateSchema.safeParse(edit);
      if (!parsed.success) throw new DomainError('invalid');
      return requireProfile(await store.rename(viewerId, parsed.data.name));
    },
  };
}
