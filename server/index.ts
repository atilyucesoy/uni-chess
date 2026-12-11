import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { z, ZodError } from "zod";
import { createMultiClubStore, isValidSlug } from "./store.js";
import { cachedMultiClubStore } from "./cached-store.js";
import {
  authenticate,
  authenticateSuperadmin,
  hashPassword,
  LEGACY_SESSION_COOKIE,
  SESSION_COOKIE,
  tokenFor,
  verifyPassword,
  type AuthenticatedManager,
} from "./auth.js";
import { applyAction } from "./domain.js";
import { toTrf, ENGINE_VERSION, enginePath, verifyEngine } from "./engine.js";
import {
  defaultClubConfig,
  emptyState,
  tournamentFormat,
  type ClubConfig,
  type Manager,
  type State,
} from "../shared/types.js";
import { migrateState } from "../shared/migrate.js";
import {
  developerModeEnabled,
  onlineSandboxEnabled,
  canUseSandbox,
  LEGACY_SANDBOX_COOKIE,
  SANDBOX_COOKIE,
  SandboxRegistry,
  sandboxToken,
} from "./developer.js";

const production = process.env.NODE_ENV === "production";
const store = cachedMultiClubStore(createMultiClubStore());
const developerAvailable = developerModeEnabled();
const onlineSandboxAvailable = onlineSandboxEnabled();
const sandboxes = new SandboxRegistry();
const cleanupTimer = setInterval(() => sandboxes.cleanup(), 60_000);
cleanupTimer.unref();

let secret = process.env.SESSION_SECRET;
if (!secret) {
  if (production)
    throw new Error("SESSION_SECRET (at least 32 characters) required.");
  const path = resolve("data/session-secret");
  secret = existsSync(path)
    ? readFileSync(path, "utf8")
    : randomBytes(32).toString("hex");
  if (!existsSync(path)) writeFileSync(path, secret, { mode: 0o600 });
}
if (secret.length < 32)
  throw new Error("SESSION_SECRET must contain at least 32 characters.");
const sessionSecret = secret;

// Bootstrap default "itu" club and ensure a Platform Superadmin exists.
const ituSnapshot = await store.loadClub("itu");
if (!ituSnapshot)
  throw new Error("Başlangıç kulübü ('itu') veritabanında bulunamadı.");
const originalState = ituSnapshot.state;
ituSnapshot.state = migrateState(ituSnapshot.state);
let initializationChanged = ituSnapshot.state !== originalState;
if (!ituSnapshot.state.managers.length) {
  const password = process.env.ADMIN_PASSWORD;
  if (!password || password.length < 12)
    throw new Error(
      "First startup: set ADMIN_PASSWORD to at least 12 characters. No default password is provided.",
    );
  ituSnapshot.state.managers.push({
    id: randomUUID(),
    username: process.env.ADMIN_USERNAME ?? "atil",
    name: process.env.ADMIN_NAME ?? "Atıl",
    role: "owner",
    passwordHash: hashPassword(password),
    isSuperadmin: true,
  });
  initializationChanged = true;
} else if (!ituSnapshot.state.managers.some((m) => m.isSuperadmin)) {
  const primaryOwner = ituSnapshot.state.managers.find(
    (m) => m.role === "owner",
  );
  if (primaryOwner) {
    primaryOwner.isSuperadmin = true;
    initializationChanged = true;
  }
}
if (
  initializationChanged &&
  !(await store.saveClub("itu", ituSnapshot.state, ituSnapshot.revision))
)
  throw new Error("Concurrent setup detected; restart.");

await verifyEngine();

const app = express();
if (production) app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: production ? undefined : false }));
app.use(express.json({ limit: "1mb" }));
app.use("/api", (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

// Campus Wi-Fi may put every spectator behind one IP. Keep public polling
// usable for the whole club while applying a separate tighter login limit.
app.use(
  "/api",
  rateLimit({
    windowMs: 60_000,
    limit: 1200,
    standardHeaders: "draft-8",
    legacyHeaders: false,
  }),
);
app.use("/api", (req, res, next) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const expected =
      process.env.APP_ORIGIN ?? `${req.protocol}://${req.get("host")}`;
    const origin = req.get("origin");
    const devOrigins = ["http://localhost:5173", "http://127.0.0.1:5173"];
    if (
      req.get("sec-fetch-site") === "cross-site" ||
      (origin &&
        origin !== expected &&
        (production || !devOrigins.includes(origin)))
    ) {
      res.status(403).json({ error: "İstek kaynağına izin verilmedi." });
      return;
    }
  }
  next();
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 15,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
});

const safeUser = (m: AuthenticatedManager | Manager | null) =>
  m
    ? {
        id: m.id,
        username: m.username,
        name: m.name,
        role: m.role,
        ...("clubSlug" in m ? { clubSlug: m.clubSlug } : {}),
        ...(m.isSuperadmin ? { isSuperadmin: true } : {}),
      }
    : null;

async function loadSuperadmins(): Promise<Manager[]> {
  const itu = await store.loadClub("itu");
  return (itu?.state.managers ?? []).filter((m) => m.isSuperadmin);
}

const clubConfigPatchSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  shortName: z.string().trim().min(2).max(60).optional(),
  brandPrefix: z.string().trim().min(1).max(24).optional(),
  brandAccent: z.string().trim().min(1).max(24).optional(),
  ratingLabel: z.string().trim().min(2).max(40).optional(),
  gpLabel: z.string().trim().min(2).max(50).optional(),
  logoUrl: z
    .string()
    .trim()
    .regex(/^\/[a-zA-Z0-9/_.-]{1,120}$/, "Logo yolu '/' ile başlamalıdır.")
    .optional(),
  palette: z.enum(["brown", "crimson", "navy", "forest"]).optional(),
  accessPolicy: z
    .object({
      visibility: z.enum(["public", "email-verified"]).default("public"),
      allowedEmailDomains: z
        .array(z.string().trim().min(3).max(120))
        .max(20)
        .optional(),
    })
    .optional(),
});

const createClubSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9][a-z0-9-]{1,31}$/,
      "Kısa ad 2-32 karakter, küçük harf, rakam ve tire içerebilir.",
    ),
  name: z.string().trim().min(2).max(100).optional(),
  shortName: z.string().trim().min(2).max(60).optional(),
  brandPrefix: z.string().trim().min(1).max(24).optional(),
  brandAccent: z.string().trim().min(1).max(24).optional(),
  ratingLabel: z.string().trim().min(2).max(40).optional(),
  gpLabel: z.string().trim().min(2).max(50).optional(),
  logoUrl: z
    .string()
    .trim()
    .regex(/^\/[a-zA-Z0-9/_.-]{1,120}$/)
    .optional(),
  palette: z.enum(["brown", "crimson", "navy", "forest"]).optional(),
  ownerUsername: z.string().regex(/^[a-zA-Z0-9_.-]{3,40}$/),
  ownerName: z.string().trim().min(1).max(80),
  ownerPassword: z.string().min(12).max(200),
});

async function clubContext(req: express.Request, slug: string) {
  const live = await store.loadClub(slug);
  if (!live) return null;
  live.state = migrateState(live.state);
  const superadmins = await loadSuperadmins();
  const user = authenticate(
    req.headers.cookie,
    live.state.managers,
    sessionSecret,
    slug,
    superadmins,
  );
  const token = sandboxToken(req.headers.cookie);
  if (!token)
    return {
      club: live.club,
      revision: live.revision,
      state: live.state,
      user,
      activeStore: store.forClub(slug),
      ratingBaseline: undefined,
      workspace: "club" as const,
    };
  // A stale or cross-club sandbox cookie NEVER falls back to real club records.
  const memory =
    canUseSandbox(user?.role, onlineSandboxAvailable, developerAvailable) &&
    user
      ? sandboxes.resolve(token, user.id, slug)
      : null;
  if (!memory)
    return {
      club: live.club,
      revision: 0,
      state: emptyState(),
      user,
      activeStore: null,
      ratingBaseline: undefined,
      workspace: "expired" as const,
    };
  return {
    club: live.club,
    ...(await memory.load()),
    user,
    activeStore: memory,
    ratingBaseline: memory.ratingBaseline(),
    workspace: "sandbox" as const,
  };
}

function clearSandbox(
  req: express.Request,
  res: express.Response,
  managerId?: string,
  clubSlug?: string,
) {
  const token = sandboxToken(req.headers.cookie);
  if (token && managerId) sandboxes.drop(token, managerId, clubSlug);
  const opts = {
    path: "/",
    httpOnly: true,
    sameSite: "strict" as const,
    secure: production,
  };
  res.clearCookie(SANDBOX_COOKIE, opts);
  res.clearCookie(LEGACY_SANDBOX_COOKIE, opts);
}

function clearSessionCookies(res: express.Response) {
  const opts = {
    path: "/",
    httpOnly: true,
    sameSite: "strict" as const,
    secure: production,
  };
  res.clearCookie(SESSION_COOKIE, opts);
  res.clearCookie(LEGACY_SESSION_COOKIE, opts);
}

function setSessionCookie(
  res: express.Response,
  manager: Manager,
  clubSlug: string,
) {
  res.cookie(SESSION_COOKIE, tokenFor(manager, sessionSecret, clubSlug), {
    httpOnly: true,
    sameSite: "strict",
    secure: production,
    maxAge: 12 * 60 * 60_000,
    path: "/",
  });
}

function publicData(state: State) {
  return {
    semesters: state.semesters,
    activeSemester: state.activeSemester,
    players: state.players,
    tournaments: state.tournaments.map((t) => ({
      ...t,
      rounds: t.rounds.map((r) => ({ ...r, trf: "" })),
    })),
    policy: state.policy,
    overrides: [],
    audit: [],
  };
}

app.get("/api/health", (_req, res) =>
  res.json({
    ok: true,
    app: "uni-chess",
    engine: ENGINE_VERSION,
    engineInstalled: existsSync(enginePath()),
    engineReady: true,
    onlineSandboxEnabled: onlineSandboxAvailable,
    storage: process.env.SUPABASE_URL ? "supabase" : "sqlite",
  }),
);

// Platform superadmin endpoints (never expose club directory to non-superadmins).
app.get("/api/platform/me", async (req, res) => {
  const superadmins = await loadSuperadmins();
  const user = authenticateSuperadmin(
    req.headers.cookie,
    sessionSecret,
    superadmins,
  );
  res.json({ user: safeUser(user) });
});

app.post("/api/platform/login", loginLimiter, async (req, res) => {
  const input = z
    .object({ username: z.string().max(80), password: z.string().max(200) })
    .parse(req.body);
  const superadmins = await loadSuperadmins();
  const admin = superadmins.find(
    (m) => m.username.toLowerCase() === input.username.toLowerCase(),
  );
  const valid = verifyPassword(
    input.password,
    admin?.passwordHash ?? `${"0".repeat(32)}:${"0".repeat(128)}`,
  );
  if (!admin || !valid) {
    res.status(401).json({ error: "Kullanıcı adı veya şifre hatalı." });
    return;
  }
  clearSandbox(req, res, admin.id);
  setSessionCookie(res, admin, "*");
  res.json({ user: safeUser({ ...admin, clubSlug: "*" }) });
});

app.post("/api/platform/logout", async (req, res) => {
  const superadmins = await loadSuperadmins();
  const user = authenticateSuperadmin(
    req.headers.cookie,
    sessionSecret,
    superadmins,
  );
  clearSandbox(req, res, user?.id);
  clearSessionCookies(res);
  res.json({ ok: true });
});

app.get("/api/platform/clubs", async (req, res) => {
  const superadmins = await loadSuperadmins();
  const user = authenticateSuperadmin(
    req.headers.cookie,
    sessionSecret,
    superadmins,
  );
  if (!user) {
    res.status(403).json({ error: "Platform yöneticisi yetkisi gerekli." });
    return;
  }
  const clubs = await store.listClubs();
  res.json({ clubs });
});

app.post("/api/platform/clubs", async (req, res) => {
  const superadmins = await loadSuperadmins();
  const user = authenticateSuperadmin(
    req.headers.cookie,
    sessionSecret,
    superadmins,
  );
  if (!user) {
    res.status(403).json({ error: "Platform yöneticisi yetkisi gerekli." });
    return;
  }
  const input = createClubSchema.parse(req.body);
  const reserved = new Set(["api", "platform", "clubs", "assets", "public"]);
  if (reserved.has(input.slug)) {
    res.status(400).json({ error: "Bu kısa ad sistem için ayrılmıştır." });
    return;
  }
  const config: ClubConfig = defaultClubConfig(input.slug, {
    ...(input.name ? { name: input.name } : {}),
    ...(input.shortName ? { shortName: input.shortName } : {}),
    ...(input.brandPrefix ? { brandPrefix: input.brandPrefix } : {}),
    ...(input.brandAccent ? { brandAccent: input.brandAccent } : {}),
    ...(input.ratingLabel ? { ratingLabel: input.ratingLabel } : {}),
    ...(input.gpLabel ? { gpLabel: input.gpLabel } : {}),
    ...(input.logoUrl ? { logoUrl: input.logoUrl } : {}),
    ...(input.palette ? { palette: input.palette } : {}),
  });
  const initialState = emptyState();
  initialState.managers.push({
    id: randomUUID(),
    username: input.ownerUsername,
    name: input.ownerName,
    role: "owner",
    passwordHash: hashPassword(input.ownerPassword),
  });
  await store.createClub(config, initialState);
  res.status(201).json({ ok: true, club: config });
});

app.patch("/api/platform/clubs/:slug", async (req, res) => {
  const superadmins = await loadSuperadmins();
  const user = authenticateSuperadmin(
    req.headers.cookie,
    sessionSecret,
    superadmins,
  );
  if (!user) {
    res.status(403).json({ error: "Platform yöneticisi yetkisi gerekli." });
    return;
  }
  const slug = String(req.params.slug ?? "").toLowerCase();
  const existing = await store.loadClub(slug);
  if (!existing) {
    res.status(404).json({ error: "Kulüp bulunamadı." });
    return;
  }
  const patch = clubConfigPatchSchema.parse(req.body);
  const updated: ClubConfig = {
    ...existing.club,
    ...patch,
    slug,
  };
  await store.updateClubConfig(slug, updated);
  res.json({ ok: true, club: updated });
});

// Club-scoped router mounted both at /api/clubs/:slug and legacy /api (defaulting to "itu").
function createClubRouter(fixedSlug?: string) {
  const router = express.Router({ mergeParams: true });
  const resolveSlug = (req: express.Request): string | null => {
    const raw = fixedSlug ?? String(req.params.slug ?? "").toLowerCase();
    return isValidSlug(raw) ? raw : null;
  };

  router.get("/state", async (req, res) => {
    const slug = resolveSlug(req);
    if (!slug) {
      res.status(404).json({ error: "Kulüp bulunamadı." });
      return;
    }
    const ctx = await clubContext(req, slug);
    if (!ctx) {
      res.status(404).json({ error: "Kulüp bulunamadı." });
      return;
    }
    const { club, revision, state, user, workspace } = ctx;
    const body = JSON.stringify({
      club,
      revision,
      state: user
        ? {
            ...publicData(state),
            audit: state.audit,
            overrides: state.overrides,
          }
        : publicData(state),
      user: safeUser(user),
      workspace,
      developerAvailable: developerAvailable && user?.role === "owner",
      sandboxAvailable: canUseSandbox(
        user?.role,
        onlineSandboxAvailable,
        developerAvailable,
      ),
    });
    const tag = `"${createHash("sha256").update(body).digest("hex")}"`;
    res.setHeader("ETag", tag);
    res.vary("Cookie");
    if (req.get("if-none-match") === tag) {
      res.status(304).end();
      return;
    }
    res.type("application/json").send(body);
  });

  router.post(
    ["/sandbox/enter", "/developer/enter"],
    async (req, res) => {
      const slug = resolveSlug(req);
      if (!slug) {
        res.status(404).json({ error: "Kulüp bulunamadı." });
        return;
      }
      const legacy = req.path.startsWith("/developer/");
      if (
        legacy
          ? !developerAvailable
          : !(onlineSandboxAvailable || developerAvailable)
      ) {
        res.status(404).json({ error: "Deneme alanı bu sunucuda kapalı." });
        return;
      }
      const live = await store.loadClub(slug);
      if (!live) {
        res.status(404).json({ error: "Kulüp bulunamadı." });
        return;
      }
      const superadmins = await loadSuperadmins();
      const user = authenticate(
        req.headers.cookie,
        live.state.managers,
        sessionSecret,
        slug,
        superadmins,
      );
      if (!user) {
        res
          .status(401)
          .json({ error: "Deneme alanı için yönetici girişi gerekli." });
        return;
      }
      if (
        legacy
          ? user.role !== "owner"
          : !canUseSandbox(user.role, onlineSandboxAvailable, developerAvailable)
      ) {
        res.status(403).json({ error: "Deneme alanı yetkisi gerekli." });
        return;
      }
      if (req.body.confirm !== true) {
        res.status(400).json({ error: "Deneme ortamı onayı gerekli." });
        return;
      }
      clearSandbox(req, res, user.id, slug);
      const token = sandboxes.create(user.id, migrateState(live.state), slug);
      res.cookie(SANDBOX_COOKIE, token, {
        httpOnly: true,
        sameSite: "strict",
        secure: production,
        path: "/",
      });
      res.json({ ok: true });
    },
  );

  router.post(
    ["/sandbox/reset", "/developer/reset"],
    async (req, res) => {
      const slug = resolveSlug(req);
      if (!slug) {
        res.status(404).json({ error: "Kulüp bulunamadı." });
        return;
      }
      const legacy = req.path.startsWith("/developer/");
      if (
        legacy
          ? !developerAvailable
          : !(onlineSandboxAvailable || developerAvailable)
      ) {
        res.status(404).json({ error: "Deneme alanı kapalı." });
        return;
      }
      const ctx = await clubContext(req, slug);
      if (!ctx) {
        res.status(404).json({ error: "Kulüp bulunamadı." });
        return;
      }
      if (!ctx.user) {
        res.status(401).json({ error: "Yönetici girişi gerekli." });
        return;
      }
      if (
        legacy
          ? ctx.user.role !== "owner"
          : !canUseSandbox(
              ctx.user.role,
              onlineSandboxAvailable,
              developerAvailable,
            )
      ) {
        res.status(403).json({ error: "Yetkisiz." });
        return;
      }
      if (
        ctx.workspace !== "sandbox" ||
        !ctx.activeStore ||
        req.body.confirm !== true
      ) {
        res
          .status(400)
          .json({ error: "Yalnız açık deneme alanı sıfırlanabilir." });
        return;
      }
      if (req.body.revision !== ctx.revision) {
        res
          .status(409)
          .json({ error: "Deneme kayıtları değişti; yenileyip tekrar deneyin." });
        return;
      }
      const live = await store.loadClub(slug);
      if (!live) {
        res.status(404).json({ error: "Kulüp bulunamadı." });
        return;
      }
      const token = sandboxToken(req.headers.cookie)!;
      const memory = sandboxes.resolve(token, ctx.user.id, slug);
      if (!memory) {
        res.status(410).json({ error: "Deneme oturumu sona erdi." });
        return;
      }
      if (!memory.reset(migrateState(live.state), ctx.revision)) {
        res
          .status(409)
          .json({ error: "Deneme kayıtları değişti; tekrar deneyin." });
        return;
      }
      res.json({ ok: true });
    },
  );

  router.post(
    ["/sandbox/exit", "/developer/exit"],
    async (req, res) => {
      const slug = resolveSlug(req);
      if (slug) {
        const live = await store.loadClub(slug);
        if (live) {
          const superadmins = await loadSuperadmins();
          const user = authenticate(
            req.headers.cookie,
            live.state.managers,
            sessionSecret,
            slug,
            superadmins,
          );
          clearSandbox(req, res, user?.id, slug);
          res.json({ ok: true });
          return;
        }
      }
      clearSandbox(req, res);
      res.json({ ok: true });
    },
  );

  router.post("/login", loginLimiter, async (req, res) => {
    const slug = resolveSlug(req);
    if (!slug) {
      res.status(404).json({ error: "Kulüp bulunamadı." });
      return;
    }
    const input = z
      .object({ username: z.string().max(80), password: z.string().max(200) })
      .parse(req.body);
    const live = await store.loadClub(slug);
    if (!live) {
      res.status(404).json({ error: "Kulüp bulunamadı." });
      return;
    }
    const superadmins = await loadSuperadmins();
    const clubManager = live.state.managers.find(
      (m) => m.username.toLowerCase() === input.username.toLowerCase(),
    );
    const manager =
      clubManager ??
      superadmins.find(
        (m) => m.username.toLowerCase() === input.username.toLowerCase(),
      );
    // Always derive password even for nonexistent users to avoid timing leaks.
    const valid = verifyPassword(
      input.password,
      manager?.passwordHash ?? `${"0".repeat(32)}:${"0".repeat(128)}`,
    );
    if (!manager || !valid) {
      res.status(401).json({ error: "Kullanıcı adı veya şifre hatalı." });
      return;
    }
    const scope = manager.isSuperadmin ? "*" : slug;
    clearSandbox(req, res, manager.id);
    setSessionCookie(res, manager, scope);
    res.json({ user: safeUser({ ...manager, clubSlug: scope }) });
  });

  router.post("/logout", async (req, res) => {
    const slug = resolveSlug(req);
    if (slug) {
      const live = await store.loadClub(slug);
      if (live) {
        const superadmins = await loadSuperadmins();
        const user = authenticate(
          req.headers.cookie,
          live.state.managers,
          sessionSecret,
          slug,
          superadmins,
        );
        clearSandbox(req, res, user?.id, slug);
      }
    }
    clearSessionCookies(res);
    res.json({ ok: true });
  });

  router.post("/action", async (req, res) => {
    const slug = resolveSlug(req);
    if (!slug) {
      res.status(404).json({ error: "Kulüp bulunamadı." });
      return;
    }
    const input = z
      .object({
        revision: z.number().int().nonnegative(),
        workspace: z.enum(["club", "sandbox"]).default("club"),
        action: z.string().max(80),
        payload: z.record(z.string(), z.unknown()),
      })
      .parse(req.body);
    const ctx = await clubContext(req, slug);
    if (!ctx) {
      res.status(404).json({ error: "Kulüp bulunamadı." });
      return;
    }
    const { revision, state, user, activeStore, workspace, ratingBaseline } =
      ctx;
    if (!user) {
      res.status(401).json({ error: "Yönetici girişi gerekli." });
      return;
    }
    if (!activeStore) {
      res
        .status(410)
        .json({ error: "Deneme oturumu sona erdi. Kulüp kayıtlarına dönün." });
      return;
    }
    if (input.workspace !== workspace) {
      res.status(409).json({
        error: "Çalışma alanı değişti. Sayfayı yenileyip işlemi tekrar deneyin.",
      });
      return;
    }
    if (revision !== input.revision) {
      res.status(409).json({
        error:
          "Başka bir yönetici değişiklik yaptı. Sayfa yenilendi; işlemi tekrar deneyin.",
      });
      return;
    }
    if (workspace === "sandbox" && input.action === "ratings.recalculate") {
      res.status(400).json({
        error:
          "Deneme alanında turnuva geçmişi kopyalanmadığı için ratingler yeniden hesaplanamaz. Örnek bir turnuva oynayarak deneyin.",
      });
      return;
    }
    if (input.action === "club.config") {
      if (workspace !== "club") {
        res
          .status(403)
          .json({ error: "Deneme alanında kulüp kimliği değiştirilemez." });
        return;
      }
      if (user.role !== "owner") {
        res.status(403).json({ error: "Kulüp yöneticisi yetkisi gerekli." });
        return;
      }
      const patch = clubConfigPatchSchema.parse(input.payload);
      const updated: ClubConfig = { ...ctx.club, ...patch, slug };
      await store.updateClubConfig(slug, updated);
      res.json({ ok: true, club: updated });
      return;
    }
    if (input.action.startsWith("manager.")) {
      if (workspace !== "club") {
        res
          .status(403)
          .json({ error: "Deneme alanında yönetici hesapları değiştirilemez." });
        return;
      }
      if (user.role !== "owner") {
        res.status(403).json({ error: "Kulüp yöneticisi yetkisi gerekli." });
        return;
      }
      if (input.action === "manager.create") {
        const p = z
          .object({
            username: z.string().regex(/^[a-zA-Z0-9_.-]{3,40}$/),
            name: z.string().trim().min(1).max(80),
            password: z.string().min(12).max(200),
          })
          .parse(input.payload);
        if (
          state.managers.some(
            (m) => m.username.toLowerCase() === p.username.toLowerCase(),
          )
        )
          throw new Error("Kullanıcı adı zaten kullanılıyor.");
        state.managers.push({
          id: randomUUID(),
          username: p.username,
          name: p.name,
          role: "organizer",
          passwordHash: hashPassword(p.password),
        });
      } else if (input.action === "manager.remove") {
        if (input.payload.id === user.id)
          throw new Error("Kendi hesabınızı silemezsiniz.");
        state.managers = state.managers.filter(
          (m) => m.id !== input.payload.id || m.role === "owner",
        );
      } else if (input.action === "manager.password") {
        const p = z
          .object({ id: z.string(), password: z.string().min(12).max(200) })
          .parse(input.payload);
        const m = state.managers.find((m) => m.id === p.id);
        if (!m) throw new Error("Yönetici bulunamadı.");
        m.passwordHash = hashPassword(p.password);
      } else throw new Error("Bilinmeyen yönetici işlemi.");
    } else
      await applyAction(
        state,
        input.action,
        input.payload,
        user.role === "owner",
        ratingBaseline,
      );
    state.audit.unshift({
      at: new Date().toISOString(),
      by: user.name,
      action: input.action,
    });
    state.audit = state.audit.slice(0, 2000);
    if (!(await activeStore.save(state, revision))) {
      res.status(409).json({
        error: "Eşzamanlı değişiklik algılandı. Yenileyip tekrar deneyin.",
      });
      return;
    }
    res.json({ ok: true });
  });

  router.get("/managers", async (req, res) => {
    const slug = resolveSlug(req);
    if (!slug) {
      res.status(404).json({ error: "Kulüp bulunamadı." });
      return;
    }
    const ctx = await clubContext(req, slug);
    if (!ctx) {
      res.status(404).json({ error: "Kulüp bulunamadı." });
      return;
    }
    if (ctx.user?.role !== "owner") {
      res.status(403).json({ error: "Yetkisiz." });
      return;
    }
    if (ctx.workspace !== "club") {
      res.json([]);
      return;
    }
    res.json(ctx.state.managers.map(safeUser));
  });

  router.get("/backup", async (req, res) => {
    const slug = resolveSlug(req);
    if (!slug) {
      res.status(404).json({ error: "Kulüp bulunamadı." });
      return;
    }
    const ctx = await clubContext(req, slug);
    if (!ctx) {
      res.status(404).json({ error: "Kulüp bulunamadı." });
      return;
    }
    if (ctx.user?.role !== "owner" || ctx.workspace !== "club") {
      res.status(403).json({ error: "Yetkisiz." });
      return;
    }
    // Includes password hashes: owner-only attachment; never cached.
    res
      .attachment(
        `${slug}-satranc-yedek-${new Date().toISOString().slice(0, 10)}.json`,
      )
      .json({
        schemaVersion: 1,
        clubSlug: slug,
        revision: ctx.revision,
        state: ctx.state,
      });
  });

  router.get("/tournaments/:id/trf", async (req, res) => {
    const slug = resolveSlug(req);
    if (!slug) {
      res.status(404).json({ error: "Kulüp bulunamadı." });
      return;
    }
    const ctx = await clubContext(req, slug);
    if (!ctx) {
      res.status(404).json({ error: "Kulüp bulunamadı." });
      return;
    }
    if (!ctx.user) {
      res.status(403).json({ error: "Yetkisiz." });
      return;
    }
    if (ctx.workspace === "expired") {
      res.status(410).json({ error: "Deneme oturumu sona erdi." });
      return;
    }
    const t = ctx.state.tournaments.find((t) => t.id === req.params.id);
    if (!t) {
      res.status(404).json({ error: "Turnuva bulunamadı." });
      return;
    }
    if (tournamentFormat(t) !== "swiss") {
      res.status(400).json({
        error:
          "TRF dışa aktarma yalnız İsviçre sistemi turnuvaları için kullanılabilir.",
      });
      return;
    }
    res
      .attachment(`${slug}-${t.date}.trf`)
      .type("text/plain")
      .send(toTrf(t, false, ctx.club.name));
  });

  return router;
}

app.use("/api/clubs/:slug", createClubRouter());
app.use("/api", createClubRouter("itu"));

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "İşlem bulunamadı." });
});

if (existsSync(resolve("dist/index.html"))) {
  app.use(express.static(resolve("dist")));
  app.get("/{*path}", (_req, res) => res.sendFile(resolve("dist/index.html")));
}

app.use(
  (
    err: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    if (err instanceof ZodError) {
      res.status(400).json({
        error: "Bilgileri kontrol edin.",
        details: err.issues
          .map((i) => `${i.path.join(".")}: ${i.message}`)
          .join(" · "),
      });
      return;
    }
    console.error(err.message);
    res.status(400).json({ error: err.message || "İşlem tamamlanamadı." });
  },
);

const port = Number(process.env.PORT ?? 3001);
app.listen(
  port,
  process.env.HOST ?? (production ? "0.0.0.0" : "127.0.0.1"),
  () => console.log(`UniChess: http://127.0.0.1:${port}/itu`),
);
