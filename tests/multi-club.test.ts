import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  DEFAULT_HACETTEPE_CLUB,
  DEFAULT_ITU_CLUB,
  emptyState,
  type Manager,
} from "../shared/types.js";
import { championship, playerLeaderboardMovements } from "../shared/standings.js";
import { applyAction } from "../server/domain.js";
import {
  authenticate,
  authenticateSuperadmin,
  hashPassword,
  SESSION_COOKIE,
  tokenFor,
} from "../server/auth.js";
import { createMultiClubStore } from "../server/store.js";
import { cachedMultiClubStore } from "../server/cached-store.js";

test("guest players earn club Elo normally but are automatically excluded from Grand Prix standings", async () => {
  const state = emptyState();
  await applyAction(
    state,
    "player.create",
    {
      name: "Misafir Boğaziçili",
      official: 1900,
      officialType: "ELO",
      guest: true,
      affiliation: "Boğaziçi",
    },
    true,
  );
  await applyAction(
    state,
    "player.create",
    {
      name: "İTÜ Birinci",
      official: 1750,
      officialType: "ELO",
    },
    true,
  );
  await applyAction(
    state,
    "player.create",
    {
      name: "İTÜ İkinci",
      official: 1650,
      officialType: "ELO",
    },
    true,
  );
  await applyAction(
    state,
    "player.create",
    {
      name: "İTÜ Üçüncü",
      official: 1550,
      officialType: "ELO",
    },
    true,
  );

  assert.equal(state.players[0].guest, true);
  assert.equal(state.players[0].affiliation, "Boğaziçi");
  assert.equal(state.players[1].guest, undefined);

  await applyAction(
    state,
    "tournament.create",
    {
      name: "Misafirli Turnuva",
      date: "2026-12-11",
      format: "round-robin",
      roundRobin: { doubleRound: false },
      timeControl: "3+2",
      countsPoints: true,
      countsRating: true,
    },
    true,
  );
  const t = state.tournaments[0];
  await applyAction(
    state,
    "tournament.entries",
    { tournamentId: t.id, playerIds: state.players.map((p) => p.id) },
    true,
  );

  const guestId = state.players[0].id;
  const itu1Id = state.players[1].id;
  const itu2Id = state.players[2].id;
  const itu3Id = state.players[3].id;
  const rankOrder = [guestId, itu1Id, itu2Id, itu3Id];

  // Play all 3 rounds of 4-player round-robin so guest wins every game,
  // itu1 beats itu2 & itu3, itu2 beats itu3.
  for (let roundNum = 1; roundNum <= 3; roundNum++) {
    await applyAction(state, "round.generate", { tournamentId: t.id }, true);
    const round = t.rounds[roundNum - 1];
    for (const g of round.games) {
      if (!g.black) continue;
      const wIdx = rankOrder.indexOf(g.white);
      const bIdx = rankOrder.indexOf(g.black);
      const result = wIdx < bIdx ? "1-0" : "0-1";
      await applyAction(
        state,
        "round.result",
        { tournamentId: t.id, round: roundNum, board: g.board, result },
        true,
      );
    }
  }
  await applyAction(state, "tournament.finalize", { tournamentId: t.id }, true);

  // Guest still earned club Elo!
  const guestAfter = state.players.find((p) => p.id === guestId)!;
  assert.ok(guestAfter.itu !== null && guestAfter.itu > 1900);
  assert.equal(guestAfter.games, 3);

  // Guest is excluded from Grand Prix points (İTÜ Birinci gets 25 pts),
  // while medals reflect actual tournament finishing rank (Guest 1st -> İTÜ Birinci gets Silver, not Gold).
  const gp = championship(state, state.activeSemester);
  assert.equal(gp.length, 3);
  assert.equal(
    gp.some((row) => row.playerId === guestId),
    false,
  );
  assert.equal(gp[0].playerId, itu1Id);
  assert.equal(gp[0].points, 25);
  assert.equal(gp[0].wins, 0);
  assert.deepEqual(gp[0].medals, { gold: 0, silver: 1, bronze: 0 });
  assert.equal(gp[1].playerId, itu2Id);
  assert.equal(gp[1].points, 18);
  assert.deepEqual(gp[1].medals, { gold: 0, silver: 0, bronze: 1 });
  assert.equal(gp[2].playerId, itu3Id);
  assert.equal(gp[2].points, 15);
  assert.deepEqual(gp[2].medals, { gold: 0, silver: 0, bronze: 0 });
});

test("tenant-scoped auth strictly isolates Hacettepe owner from ITU while superadmin accesses all clubs", () => {
  const secret = "test-secret-with-at-least-32-characters-1234";
  const superadmin: Manager = {
    id: "super-1",
    username: "atil",
    name: "Atıl",
    role: "owner",
    passwordHash: hashPassword("super-secret-password-123"),
    isSuperadmin: true,
  };
  const hacettepeOwner: Manager = {
    id: "hac-1",
    username: "hacettepe_admin",
    name: "Hacettepe Başkanı",
    role: "owner",
    passwordHash: hashPassword("hacettepe-secret-password"),
  };

  const hacCookie = `${SESSION_COOKIE}=${tokenFor(hacettepeOwner, secret, "hacettepe")}`;
  const superCookie = `${SESSION_COOKIE}=${tokenFor(superadmin, secret, "itu")}`;

  // Hacettepe owner authenticates ONLY on hacettepe
  const onHac = authenticate(
    hacCookie,
    [hacettepeOwner],
    secret,
    "hacettepe",
    [superadmin],
  );
  assert.equal(onHac?.id, "hac-1");
  assert.equal(onHac?.clubSlug, "hacettepe");
  assert.equal(onHac?.role, "owner");

  // Hacettepe owner is strictly rejected on ITU (even if same manager ID existed or not)
  const onItu = authenticate(
    hacCookie,
    [superadmin, hacettepeOwner],
    secret,
    "itu",
    [superadmin],
  );
  assert.equal(onItu, null);

  // Hacettepe owner is NOT a platform superadmin
  assert.equal(authenticateSuperadmin(hacCookie, secret, [superadmin]), null);

  // Superadmin authenticates on ITU, Hacettepe, and platform routes
  assert.equal(
    authenticate(superCookie, [hacettepeOwner], secret, "hacettepe", [superadmin])
      ?.isSuperadmin,
    true,
  );
  assert.equal(
    authenticateSuperadmin(superCookie, secret, [superadmin])?.id,
    "super-1",
  );
});

test("SQLite multi-club store losslessly migrates legacy club_state(id=1) and isolates revisions per club", async () => {
  const dir = mkdtempSync(join(tmpdir(), "unichess-store-"));
  const dbPath = join(dir, "legacy.sqlite");
  const prevDbPath = process.env.DB_PATH;
  const prevSupaUrl = process.env.SUPABASE_URL;
  const prevSupaKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    // Seed a legacy single-club database before opening createMultiClubStore
    const legacyState = emptyState();
    await applyAction(
      legacyState,
      "player.create",
      { name: "Eski İTÜ Oyuncusu", official: 1700, officialType: "ELO" },
      true,
    );
    const raw = new DatabaseSync(dbPath);
    raw.exec(
      "CREATE TABLE club_state (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, state TEXT NOT NULL)",
    );
    raw
      .prepare("INSERT INTO club_state VALUES (1, 7, ?)")
      .run(JSON.stringify(legacyState));
    raw.close();

    process.env.DB_PATH = dbPath;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    const store = cachedMultiClubStore(createMultiClubStore());
    const itu = await store.loadClub("itu");
    assert.ok(itu);
    assert.equal(itu.club.slug, DEFAULT_ITU_CLUB.slug);
    assert.equal(itu.revision, 7);
    assert.equal(itu.state.players.length, 1);
    assert.equal(itu.state.players[0].name, "Eski İTÜ Oyuncusu");

    // Create Hacettepe independently
    const hacState = emptyState();
    await store.createClub(DEFAULT_HACETTEPE_CLUB, hacState);
    const hac = await store.loadClub("hacettepe");
    assert.ok(hac);
    assert.equal(hac.club.palette, "crimson");
    assert.equal(hac.revision, 0);
    assert.equal(hac.state.players.length, 0);

    // Mutating Hacettepe does not touch ITU's revision or players
    await applyAction(
      hac.state,
      "player.create",
      { name: "Hacettepe Oyuncusu", official: 1600, officialType: "UKD" },
      true,
    );
    assert.equal(await store.saveClub("hacettepe", hac.state, 0), true);
    assert.equal((await store.loadClub("hacettepe"))?.revision, 1);
    assert.equal((await store.loadClub("itu"))?.revision, 7);
    assert.equal((await store.loadClub("itu"))?.state.players.length, 1);

    // Unknown club returns null
    assert.equal(await store.loadClub("nonexistent"), null);
  } finally {
    if (prevDbPath === undefined) delete process.env.DB_PATH;
    else process.env.DB_PATH = prevDbPath;
    if (prevSupaUrl !== undefined) process.env.SUPABASE_URL = prevSupaUrl;
    if (prevSupaKey !== undefined)
      process.env.SUPABASE_SERVICE_ROLE_KEY = prevSupaKey;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("playerLeaderboardMovements computes exact rank climbs/drops and latest tournament Elo delta", async () => {
  const state = emptyState();
  await applyAction(
    state,
    "player.create",
    { name: "Birinci", official: 1900, officialType: "ELO" },
    true,
  );
  await applyAction(
    state,
    "player.create",
    { name: "İkinci", official: 1850, officialType: "ELO" },
    true,
  );
  await applyAction(
    state,
    "player.create",
    { name: "Üçüncü", official: 1800, officialType: "ELO" },
    true,
  );
  const [p1, p2, p3] = state.players;
  // Simulate latest finalized rated tournament where p1 dropped to 3rd and p3 climbed to 1st
  p1.itu = 1780;
  p2.itu = 1855;
  p3.itu = 1890;
  state.tournaments.push({
    id: "t-latest",
    name: "Son Turnuva",
    date: "2026-12-10",
    semester: state.activeSemester,
    roundsPlanned: 3,
    timeControl: "3+2",
    countsPoints: true,
    countsRating: true,
    status: "finished",
    entries: [
      { playerId: p1.id, name: p1.name, official: 1900, officialType: "ELO", itu: 1900, seed: 1900, number: 1, withdrawn: false },
      { playerId: p2.id, name: p2.name, official: 1850, officialType: "ELO", itu: 1850, seed: 1850, number: 2, withdrawn: false },
      { playerId: p3.id, name: p3.name, official: 1800, officialType: "ELO", itu: 1800, seed: 1800, number: 3, withdrawn: false },
    ],
    rounds: [],
    policy: state.policy,
    initialColor: "w",
    finalizedAt: "2026-12-10T20:00:00.000Z",
    ratingChanges: [
      { playerId: p1.id, before: 1900, after: 1780, delta: -120, games: 3 },
      { playerId: p2.id, before: 1850, after: 1855, delta: 5, games: 3 },
      { playerId: p3.id, before: 1800, after: 1890, delta: 90, games: 3 },
    ],
    lotOrder: [],
    createdAt: "2026-12-10T18:00:00.000Z",
  });

  const movements = playerLeaderboardMovements(state);
  assert.equal(movements.get(p3.id)?.rank, 1);
  assert.equal(movements.get(p3.id)?.previousRank, 3);
  assert.equal(movements.get(p3.id)?.rankDelta, 2);
  assert.equal(movements.get(p3.id)?.lastChange?.delta, 90);

  assert.equal(movements.get(p2.id)?.rank, 2);
  assert.equal(movements.get(p2.id)?.rankDelta, 0);
  assert.equal(movements.get(p2.id)?.lastChange?.delta, 5);

  assert.equal(movements.get(p1.id)?.rank, 3);
  assert.equal(movements.get(p1.id)?.previousRank, 1);
  assert.equal(movements.get(p1.id)?.rankDelta, -2);
  assert.equal(movements.get(p1.id)?.lastChange?.delta, -120);
});
