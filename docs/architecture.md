# Architecture and Trade-offs

## Scope

UniChess is a multi-university chess club tournament platform designed for student clubs running weekly OTB events (~20–80 players per event) on zero-budget infrastructure (Render Free + Supabase Free). It is not an officially endorsed FIDE tournament handler. Browser visitors have read-only access to each club's direct URL unless a club manager signs in.

```text
React 19 / TypeScript SPA
  ├── /                → Minimal UniChess landing (no public club switcher)
  └── /:slug#route     → Club UI (/itu, /hacettepe, /bogazici, …)
          │
          │ JSON API (/api/clubs/:slug/*), ETag, signed HttpOnly cookie
          ▼
Express 5 Server ──────► bbpPairings 6.0.0 (C++20)
          │              fixed-width TRF IPC / validated pair output
          │
          ├── Per-club persistent store (Supabase Postgres / local SQLite)
          │     clubs(slug PK, config JSONB, revision INT, state JSONB)
          │     per-slug atomic CAS + 5s copy-isolated read cache
          │
          ├── Future member verification table
          │     member_identities(id, email UNIQUE, club_slug FK, verified_at)
          │
          └── Disposable online sandboxes
                in-memory stores scoped by (clubSlug, managerId, token)
```

## Multi-Tenancy and Access Isolation

- **URL routing without a public switcher:** Each university has a dedicated URL prefix (`/:slug`) paired with hash sub-routes (`#home`, `#tournaments`, `#tournament/:id`, `#projection/:id`). The root page `/` explains UniChess and directs users to open their own club's link without listing registered clubs.
- **Server-enforced tenant RBAC:** URL obscurity is treated strictly as a UX choice, never as a security boundary.
  - Club manager cookies (`unichess_session`) embed `{ id, clubSlug, expires, fp }` signed with HMAC-SHA256.
  - Every `/api/clubs/:slug/*` handler verifies `session.clubSlug === slug` (unless the caller is a Platform Superadmin with `clubSlug === "*"`).
  - A Hacettepe `owner` can manage Hacettepe's organizers, rating policy, semesters, theme, and backups, while appearing completely unauthenticated (`user: null`) on `/itu` and receiving `401`/`403` on any cross-club write or platform endpoint.
- **Future email-verification seam:** Each `ClubConfig` supports an optional `accessPolicy: { visibility: "public" | "email-verified", allowedEmailDomains?: string[] }` alongside the `member_identities` table (RLS-locked to `service_role`). Clubs default to `"public"` so spectators experience zero sign-in friction until a club opts into university email gating.

## Pairing is Separate from Rating

The application does not implement an approximate Swiss algorithm. For Swiss events it exports to TRF, invokes the pinned `bbpPairings 6.0.0` Dutch engine, and validates returned player identities and coverage. Engine failure is surfaced directly; no improvised fallback pairings are produced.

Knockout (single/double elimination with FIDE World Cup $N+1-x$ seeding and Armageddon resolution) and Round-Robin (FIDE Berger tables) are deterministic pure-TypeScript modules under `shared/`.

At event start, participants receive immutable snapshots of their name, official rating, club rating, guest flag, and effective seed:

```text
effective seed = Club Elo ?? entered official Elo/UKD ?? club reference
```

## Club Rating Model & Guest Players

- Each university maintains its own isolated club Elo pool (`İTÜ Elo`, `Hacettepe Elo`, etc.), preventing rating-scale drift across independent player pools.
- Official Elo/UKD is manually entered and never modified by club results.
- Ratings use a logistic expectation $1 / (1 + 10^{(R_{\text{opp}} - R)/400})$, configurable provisional/established K-factors, an optional first-performance cap for completely unrated newcomers, and an immutable policy snapshot per event.
- **Guest players (`guest: true`, optional `affiliation`):** Visiting players from another university earn and retain club Elo in the host club normally, display a compact `M` badge with hover tooltip (`Misafir oyuncu · Boğaziçi`), and are automatically excluded when computing the host club's semester F1 Grand Prix standings.

## Persistence, Concurrency, and Scale Trade-offs

Each club is stored as an independent versioned JSONB document in `public.clubs` (keyed by `slug`), updated via an atomic compare-and-swap RPC (`save_club_state_by_slug`).

- **Why per-club JSONB instead of normalized relational tables right now:**
  - Keeps event finalization, rating replay, audit logs, and backup/restore atomic inside a single CAS update per club.
  - Concurrent tournaments at different universities (e.g. İTÜ and Hacettepe playing on the same Friday night) have independent `revision` counters and never conflict.
  - A 5-second per-club copy-isolated read cache (`cachedMultiClubStore`) plus ETag conditional polling minimizes database egress on free tiers.
- **When to normalize:** If a single club grows past several hundred tournaments or if UniChess introduces cross-university global player accounts and inter-university leagues, extracting `players`, `tournaments`, and `games` into normalized tables with `club_slug` foreign keys is the natural next architectural phase.

## Disposable Online Workspaces

Authenticated managers can open in-memory sandboxes per club (`POST /api/clubs/:slug/sandbox/enter`). Sessions are bound to `(token, managerId, clubSlug)`, seeded with a deep copy of that club's roster and an immutable `RatingBaseline`, and strictly isolated from persistent storage, backups, and other clubs.
