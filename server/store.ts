import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import {
  DEFAULT_ITU_CLUB,
  defaultClubConfig,
  emptyState,
  type ClubConfig,
  type ClubSnapshot,
  type Snapshot,
  type State,
} from "../shared/types.js";

export interface Store {
  load(): Promise<Snapshot>;
  save(state: State, expected: number): Promise<boolean>;
}

export interface ClubSummary {
  club: ClubConfig;
  players: number;
  tournaments: number;
  updatedAt?: string;
}

export interface MultiClubStore {
  loadClub(slug: string): Promise<ClubSnapshot | null>;
  saveClub(slug: string, state: State, expected: number): Promise<boolean>;
  createClub(config: ClubConfig, state: State): Promise<void>;
  updateClubConfig(slug: string, config: ClubConfig): Promise<void>;
  listClubs(): Promise<ClubSummary[]>;
  forClub(slug: string): Store;
}

export function isValidSlug(slug: string): boolean {
  return /^[a-z0-9][a-z0-9-]{1,31}$/.test(slug);
}

function normalizeClubConfig(slug: string, raw: unknown): ClubConfig {
  const obj =
    raw && typeof raw === "object" ? (raw as Partial<ClubConfig>) : {};
  return defaultClubConfig(slug, obj);
}

function clubAdapter(store: MultiClubStore, slug: string): Store {
  return {
    async load() {
      const snap = await store.loadClub(slug);
      if (!snap) throw new Error(`Kulüp bulunamadı: ${slug}`);
      return { revision: snap.revision, state: snap.state };
    },
    save(state, expected) {
      return store.saveClub(slug, state, expected);
    },
  };
}

export function createMultiClubStore(): MultiClubStore {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const db = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { persistSession: false } },
    );
    const multi: MultiClubStore = {
      async loadClub(slug) {
        if (!isValidSlug(slug)) return null;
        const { data, error } = await db
          .from("clubs")
          .select("slug, config, revision, state")
          .eq("slug", slug)
          .maybeSingle();
        if (error) throw new Error(`Veritabanı okunamadı: ${error.message}`);
        if (!data) return null;
        return {
          club: normalizeClubConfig(data.slug, data.config),
          revision: data.revision as number,
          state: data.state as State,
        };
      },
      async saveClub(slug, state, expected) {
        if (!isValidSlug(slug)) return false;
        const { data, error } = await db.rpc("save_club_state_by_slug", {
          target_slug: slug,
          expected_revision: expected,
          new_state: state,
        });
        if (error) throw new Error(`Veritabanı yazılamadı: ${error.message}`);
        return data === true;
      },
      async createClub(config, state) {
        if (!isValidSlug(config.slug))
          throw new Error("Geçersiz kulüp kısa adı.");
        const { error } = await db.from("clubs").insert({
          slug: config.slug,
          config,
          revision: 0,
          state,
        });
        if (error) {
          if (error.code === "23505")
            throw new Error("Bu kulüp bağlantısı zaten kullanılıyor.");
          throw new Error(`Kulüp oluşturulamadı: ${error.message}`);
        }
      },
      async updateClubConfig(slug, config) {
        if (!isValidSlug(slug)) throw new Error("Geçersiz kulüp kısa adı.");
        const { error } = await db
          .from("clubs")
          .update({ config: { ...config, slug }, updated_at: new Date().toISOString() })
          .eq("slug", slug);
        if (error)
          throw new Error(`Kulüp ayarları güncellenemedi: ${error.message}`);
      },
      async listClubs() {
        const { data, error } = await db
          .from("clubs")
          .select("slug, config, state, updated_at")
          .order("created_at", { ascending: true });
        if (error) throw new Error(`Kulüpler okunamadı: ${error.message}`);
        return (data ?? []).map((row) => {
          const st = row.state as State;
          return {
            club: normalizeClubConfig(row.slug, row.config),
            players: st.players?.length ?? 0,
            tournaments: st.tournaments?.length ?? 0,
            updatedAt: row.updated_at as string | undefined,
          };
        });
      },
      forClub(slug) {
        return clubAdapter(multi, slug);
      },
    };
    return multi;
  }

  if (process.env.NODE_ENV === "production" && !process.env.ALLOW_LOCAL_DB)
    throw new Error(
      "Production requires Supabase. Ephemeral hosting must not use SQLite.",
    );

  const path = resolve(process.env.DB_PATH ?? "data/club.sqlite");
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS clubs (
      slug TEXT PRIMARY KEY,
      config TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 0,
      state TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS member_identities (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      club_slug TEXT NOT NULL,
      verified_at TEXT NOT NULL
    );
  `);

  // Lossless local SQLite migration: copy legacy single-club club_state(id=1) into clubs('itu').
  const hasItu = db
    .prepare("SELECT 1 FROM clubs WHERE slug = 'itu'")
    .get();
  if (!hasItu) {
    const legacyTable = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='club_state'",
      )
      .get();
    const now = new Date().toISOString();
    if (legacyTable) {
      const legacyRow = db
        .prepare("SELECT revision, state FROM club_state WHERE id = 1")
        .get() as { revision: number; state: string } | undefined;
      if (legacyRow) {
        db.prepare(
          "INSERT INTO clubs (slug, config, revision, state, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
        ).run(
          "itu",
          JSON.stringify(DEFAULT_ITU_CLUB),
          legacyRow.revision,
          legacyRow.state,
          now,
          now,
        );
      }
    }
    db.prepare(
      "INSERT OR IGNORE INTO clubs (slug, config, revision, state, created_at, updated_at) VALUES (?, ?, 0, ?, ?, ?)",
    ).run(
      "itu",
      JSON.stringify(DEFAULT_ITU_CLUB),
      JSON.stringify(emptyState()),
      now,
      now,
    );
  }

  const multi: MultiClubStore = {
    async loadClub(slug) {
      if (!isValidSlug(slug)) return null;
      const row = db
        .prepare("SELECT slug, config, revision, state FROM clubs WHERE slug = ?")
        .get(slug) as
        | { slug: string; config: string; revision: number; state: string }
        | undefined;
      if (!row) return null;
      return {
        club: normalizeClubConfig(row.slug, JSON.parse(row.config)),
        revision: row.revision,
        state: JSON.parse(row.state) as State,
      };
    },
    async saveClub(slug, state, expected) {
      if (!isValidSlug(slug)) return false;
      const now = new Date().toISOString();
      return (
        db
          .prepare(
            "UPDATE clubs SET state = ?, revision = revision + 1, updated_at = ? WHERE slug = ? AND revision = ?",
          )
          .run(JSON.stringify(state), now, slug, expected).changes === 1
      );
    },
    async createClub(config, state) {
      if (!isValidSlug(config.slug))
        throw new Error("Geçersiz kulüp kısa adı.");
      const existing = db
        .prepare("SELECT 1 FROM clubs WHERE slug = ?")
        .get(config.slug);
      if (existing) throw new Error("Bu kulüp bağlantısı zaten kullanılıyor.");
      const now = new Date().toISOString();
      db.prepare(
        "INSERT INTO clubs (slug, config, revision, state, created_at, updated_at) VALUES (?, ?, 0, ?, ?, ?)",
      ).run(
        config.slug,
        JSON.stringify(config),
        JSON.stringify(state),
        now,
        now,
      );
    },
    async updateClubConfig(slug, config) {
      if (!isValidSlug(slug)) throw new Error("Geçersiz kulüp kısa adı.");
      const now = new Date().toISOString();
      const changes = db
        .prepare("UPDATE clubs SET config = ?, updated_at = ? WHERE slug = ?")
        .run(JSON.stringify({ ...config, slug }), now, slug).changes;
      if (changes !== 1) throw new Error("Kulüp bulunamadı.");
    },
    async listClubs() {
      const rows = db
        .prepare(
          "SELECT slug, config, state, updated_at FROM clubs ORDER BY created_at ASC",
        )
        .all() as Array<{
        slug: string;
        config: string;
        state: string;
        updated_at: string;
      }>;
      return rows.map((row) => {
        const st = JSON.parse(row.state) as State;
        return {
          club: normalizeClubConfig(row.slug, JSON.parse(row.config)),
          players: st.players?.length ?? 0,
          tournaments: st.tournaments?.length ?? 0,
          updatedAt: row.updated_at,
        };
      });
    },
    forClub(slug) {
      return clubAdapter(multi, slug);
    },
  };
  return multi;
}

// Backwards-compatible helper for single-club scripts/tools (defaults to "itu").
export function createStore(slug = "itu"): Store {
  return createMultiClubStore().forClub(slug);
}
