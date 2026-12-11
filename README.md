# UniChess

[![CI](https://github.com/atilyucesoy/uni-chess/actions/workflows/ci.yml/badge.svg)](https://github.com/atilyucesoy/uni-chess/actions/workflows/ci.yml)

**English** · [Türkçe](README.tr.md) · [Architecture & Trade-offs](docs/architecture.md) · [Deployment Guide (TR)](YAYINLAMA.md)

**UniChess** is a multi-university chess tournament management, pairing, and club-rating platform originally built for **Istanbul Technical University (İTÜ)** and expanded to host independent university chess clubs (such as **Hacettepe University**) on a single zero-budget infrastructure.

Each university operates at its own direct URL (`/:slug`, e.g. `/itu`, `/hacettepe`) with its own visual theme, crest, player roster, isolated Elo rating pool, semester Grand Prix standings, and club-scoped admin accounts — with no cross-club data leakage and no mandatory spectator login.

![Club overview](docs/screenshots/overview.png)

> Screenshots use fictional automated-test fixtures, not live club data. [1080p Hall Projection](docs/screenshots/projection.png) · [Standings](docs/screenshots/standings.png) · [Mobile Layout](docs/screenshots/mobile-overview.png)

---

## Key Capabilities

- **Three Official OTB Tournament Formats**
  - **Swiss System (FIDE Dutch 2026):** Integrates the compiled C++ **bbpPairings 6.0.0** engine over fixed-width TRF IPC with SHA-256 binary/source verification and output validation — no improvised fallback pairing algorithm.
  - **Knockout / Cup (Single & Double Elimination):** Fixed FIDE World Cup bracket seeding ($N + 1 - x$), automatic bye distribution for non-power-of-2 fields, 1-game or 2-game + Armageddon match resolution, 3rd-place playoff, and Grand Final reset logic.
  - **Round-Robin (Single & Double Round):** FIDE Berger tables with balanced colors, interactive crosstable matrix, and head-to-head direct-encounter tie-breaks.
- **Multi-Tenant University Isolation**
  - Direct club URLs (`/itu`, `/hacettepe`, `/bogazici`, …) with white-label branding, custom club crests, and club-specific themes (`brown`, `crimson`, `navy`, `forest`) in light and dark modes.
  - Minimal landing page at `/` with no public club directory/switcher.
  - **Server-enforced tenant RBAC:** Club owners manage their own organizers, rating policies, semesters, themes, and backups — strictly bound to their `clubSlug` via signed `HttpOnly` cookies. A separate Platform Superadmin provisions new universities without SQL access.
  - **Future-ready email verification seam:** Database schema (`member_identities`) and per-club `accessPolicy` are prepared for optional university-email gating without adding friction for public clubs today.
- **Mathematical Club Elo & Grand Prix Engine**
  - Frozen tournament-start rating snapshots ensure mid-event edits never distort published pairings or ratings.
  - Replayable rating history: changing club Elo parameters or adding timestamped manual overrides deterministically replays every rated event in chronological order.
  - **Guest Players (`M` badge):** Visiting players from other universities earn and keep local club Elo normally while being automatically excluded from the host club's semester F1 Grand Prix standings (`25–18–15–12–10–8–6–4–2–1`).
- **Live Operations & Safety**
  - **Hall Projection Mode (`#projection/:id`):** Read-only, responsive 1080p layout displaying up to 20 boards on a single screen with automatic 20-second polling.
  - **Disposable Online Sandboxes:** Manager- and club-bound in-memory workspaces seeded with a deep copy of the live roster so new organizers can rehearse full tournaments with zero risk to live data.
  - **Late Entries & Draft Roster Protection:** Atomic player registration + admission, provisional TPN re-seeding (FIDE C.04.2), explicit round undo, and batch result entry.

---

## System Architecture

```mermaid
flowchart LR
    Client["React 19 + TypeScript + Vite SPA<br/>/ (Landing) · /:slug (Club App)"]
    Client -->|"JSON API + ETag<br/>Signed HttpOnly Cookie"| Express["Express 5 API Server<br/>Tenant Guard + Zod + Rate Limit"]
    Express -->|"TRF IPC"| Engine["bbpPairings 6.0.0 (C++)<br/>FIDE Dutch Swiss"]
    Express -->|"Per-Club Cache (5s)<br/>Atomic CAS per slug"| DB[("Supabase Postgres / SQLite<br/>clubs (slug PK, config, revision, state)")]
    Express -->|"In-Memory Isolated"| Sandbox["SandboxRegistry<br/>(clubSlug + managerId scoped)"]
```

- **Stack:** React 19, TypeScript (strict), Vite 6, Express 5, Zod 4, Supabase PostgreSQL / Node `node:sqlite`, `bbpPairings 6.0.0` (C++20), Playwright E2E, Node native test runner.
- **Modular Frontend:** Cleanly separated into `src/lib/` (routing, club context, formatters) and `src/components/` (`TournamentDesk`, `BracketView`, `CrosstableView`, `Projection`, `PlayerProfile`, `SettingsPage`, `PlatformAdminModal`, `LandingPage`).

---

## Mathematical & Algorithmic Notes

- **Swiss Pairing:** Delegates to `bbpPairings 6.0.0`, solving maximum-weight matching across score groups under FIDE Dutch (Feb 2026) colour, float, and bye constraints.
- **Tie-Breaks (FIDE C.07, Mar 2026):** Score → Buchholz Cut-1 (with voluntary unplayed-round adjustment) → Buchholz → Sonneborn-Berger → recorded random lot.
- **Club Elo Model:**
  - Expected score: $E(R_a, R_b) = \frac{1}{1 + 10^{(R_b - R_a)/400}}$
  - Rating update: $\Delta R = K \cdot (S - E)$, with configurable provisional window ($K=40$ for first 30 rated games, $K=20$ afterwards).
  - Unrated first-event estimator (smoothed performance): $\bar{R}_{\text{opp}} + 400 \log_{10}\!\left(\frac{S + 0.5}{N - S + 0.5}\right)$ with optional configurable first-performance cap (never a lifelong ceiling).
  - Byes, absences, and unplayed forfeits are strictly excluded from rating updates.

---

## Run Locally

Requires **Linux x64**, **Node 22.13+**, `npm`, and `tar` (plus `g++` C++20 & `make` if building `bbpPairings` from source). No paid services or external API keys are required locally.

```bash
git clone https://github.com/atilyucesoy/uni-chess.git
cd uni-chess
npm ci
npm run setup
npm run engine:install
npm run dev
```

- Landing page: **http://127.0.0.1:5173/**
- Default İTÜ club: **http://127.0.0.1:5173/itu**
- Platform Superadmin login (`atil` + generated password in `.env`) lets you create additional universities (such as `/hacettepe` or `/bogazici`) directly from the UI with one-click presets.
- Local SQLite database: `data/club.sqlite` (automatically and losslessly migrates legacy single-club `club_state` databases into `clubs(slug='itu')`).

---

## Verification & Testing

```bash
npm test              # 77 unit & integration tests (real C++ engine, Elo, multi-club isolation, guest GP)
npm run build         # Strict TypeScript check + Vite production bundle + server build
npx playwright install chromium
npm run test:e2e      # Full E2E browser suite (including production TLS proxy & multi-club isolation)
```

---

## Hosting (Zero-Budget Production)

Production runs on **Render Free Web Service** + **Supabase Free Postgres**:

1. For a **fresh install**, run [`supabase/schema.sql`](supabase/schema.sql) in the Supabase SQL Editor.
2. For **upgrading an existing single-club İTÜ database**, run [`supabase/migrations/20261211000000_multi_club.sql`](supabase/migrations/20261211000000_multi_club.sql) — it copies `club_state (id = 1)` into `clubs (slug = 'itu')` without altering or deleting existing rows.
3. Deploy via [`render.yaml`](render.yaml) with `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SESSION_SECRET`, `ADMIN_USERNAME`, `ADMIN_NAME`, `ADMIN_PASSWORD`, and `APP_ORIGIN`.

> **Disclaimer:** UniChess uses `bbpPairings v6.0.0` (Apache-2.0, license retained in `bin/bbpPairings-v6.0.0/`) for FIDE Dutch pairings but is an independent student-club platform, not FIDE-endorsed software.
