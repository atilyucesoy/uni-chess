import type { ClubConfig, ClubSnapshot, Snapshot, State } from "../shared/types.js";
import type { MultiClubStore, Store } from "./store.js";

// Share short-lived source reads across spectators. Mutations still use the
// source's atomic CAS; successful saves invalidate cache and in-flight reads.
// Always return copies so a request cannot mutate the shared authenticated state.
export function cachedStore(source: Store, ttl = 5000, now = Date.now): Store {
  let generation = 0;
  let cached: { snapshot: Snapshot; expires: number } | null = null;
  let pending: { generation: number; promise: Promise<Snapshot> } | null = null;
  return {
    async load() {
      if (cached && cached.expires > now())
        return structuredClone(cached.snapshot);
      const epoch = generation;
      const promise =
        pending?.generation === epoch ? pending.promise : source.load();
      pending = { generation: epoch, promise };
      try {
        const snapshot = await promise;
        if (generation === epoch)
          cached = {
            snapshot: structuredClone(snapshot),
            expires: now() + ttl,
          };
        return structuredClone(snapshot);
      } finally {
        if (pending?.promise === promise) pending = null;
      }
    },
    async save(state, expected) {
      const saved = await source.save(state, expected);
      if (saved) {
        generation++;
        cached = null;
        pending = null;
      }
      return saved;
    },
  };
}

interface ClubCacheSlot {
  generation: number;
  cached: { snapshot: ClubSnapshot; expires: number } | null;
  pending: { generation: number; promise: Promise<ClubSnapshot | null> } | null;
}

export function cachedMultiClubStore(
  source: MultiClubStore,
  ttl = 5000,
  now = Date.now,
): MultiClubStore {
  const slots = new Map<string, ClubCacheSlot>();
  const slotFor = (slug: string): ClubCacheSlot => {
    let slot = slots.get(slug);
    if (!slot) {
      slot = { generation: 0, cached: null, pending: null };
      slots.set(slug, slot);
    }
    return slot;
  };
  const invalidate = (slug: string) => {
    const slot = slots.get(slug);
    if (!slot) return;
    slot.generation++;
    slot.cached = null;
    slot.pending = null;
  };

  const multi: MultiClubStore = {
    async loadClub(slug) {
      const slot = slotFor(slug);
      if (slot.cached && slot.cached.expires > now())
        return structuredClone(slot.cached.snapshot);
      const epoch = slot.generation;
      const promise =
        slot.pending?.generation === epoch
          ? slot.pending.promise
          : source.loadClub(slug);
      slot.pending = { generation: epoch, promise };
      try {
        const snapshot = await promise;
        if (!snapshot) return null;
        if (slot.generation === epoch) {
          slot.cached = {
            snapshot: structuredClone(snapshot),
            expires: now() + ttl,
          };
        }
        return structuredClone(snapshot);
      } finally {
        if (slot.pending?.promise === promise) slot.pending = null;
      }
    },
    async saveClub(slug: string, state: State, expected: number) {
      const saved = await source.saveClub(slug, state, expected);
      if (saved) invalidate(slug);
      return saved;
    },
    async createClub(config: ClubConfig, state: State) {
      await source.createClub(config, state);
      invalidate(config.slug);
    },
    async updateClubConfig(slug: string, config: ClubConfig) {
      await source.updateClubConfig(slug, config);
      invalidate(slug);
    },
    listClubs() {
      return source.listClubs();
    },
    forClub(slug: string): Store {
      return {
        async load() {
          const snap = await multi.loadClub(slug);
          if (!snap) throw new Error(`Kulüp bulunamadı: ${slug}`);
          return { revision: snap.revision, state: snap.state };
        },
        save(state, expected) {
          return multi.saveClub(slug, state, expected);
        },
      };
    },
  };
  return multi;
}
