import test from "node:test";
import assert from "node:assert/strict";
import {
  emptyState,
  type State,
  type Tournament,
  type MatchLeg,
  type TiebreakResult,
} from "../shared/types.js";
import { applyAction } from "../server/domain.js";
import { standings, championship } from "../shared/standings.js";
import {
  bracketOrder,
  bracketSizeFor,
  buildBracketViewModel,
  needsGrandFinalReset,
  plannedRoundsFor,
} from "../shared/knockout.js";
import { backupSchema } from "../server/backup-schema.js";
import { hashPassword } from "../server/auth.js";

async function koFixture(
  count: number,
  options: {
    style?: "single" | "double";
    matchFormat?: "single-game" | "two-game";
    thirdPlaceMatch?: boolean;
    countsPoints?: boolean;
    countsRating?: boolean;
  } = {},
) {
  const state = emptyState();
  state.managers.push({
    id: "mgr-1",
    username: "owner",
    name: "Owner",
    role: "owner",
    passwordHash: hashPassword("test-password-12345"),
  });
  for (let i = 0; i < count; i++) {
    await applyAction(
      state,
      "player.create",
      {
        name: `Oyuncu ${String(i + 1).padStart(2, "0")}`,
        official: 2200 - i * 15,
        officialType: "ELO",
      },
      true,
    );
  }
  await applyAction(
    state,
    "tournament.create",
    {
      name: "İTÜ Kupası",
      date: "2026-12-10",
      semester: state.activeSemester,
      format: "knockout",
      knockout: {
        style: options.style ?? "single",
        matchFormat: options.matchFormat ?? "two-game",
        thirdPlaceMatch: options.thirdPlaceMatch ?? true,
      },
      timeControl: "10+5",
      countsPoints: options.countsPoints ?? false,
      countsRating: options.countsRating ?? false,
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
  return { state, t };
}

async function saveMatchWinner(
  state: State,
  t: Tournament,
  board: number,
  winnerId: string,
  viaArmageddon = false,
) {
  const round = t.rounds.at(-1)!;
  const g = round.games.find((x) => x.board === board)!;
  assert.ok(g.black);
  const mf = t.knockout!.matchFormat;
  const winnerIsWhite = g.white === winnerId;
  let legs: MatchLeg[];
  let tiebreak: TiebreakResult | null = null;
  if (mf === "two-game") {
    if (viaArmageddon) {
      // 1-1 -> Armageddon winner
      legs = [
        { white: g.white, black: g.black, result: "1/2" },
        { white: g.black, black: g.white, result: "1/2" },
      ];
      tiebreak = { winner: winnerId, kind: "armageddon" };
    } else {
      // 1.5 - 0.5 decisive win
      legs = [
        {
          white: g.white,
          black: g.black,
          result: winnerIsWhite ? "1-0" : "0-1",
        },
        { white: g.black, black: g.white, result: "1/2" },
      ];
    }
  } else if (viaArmageddon) {
    legs = [{ white: g.white, black: g.black, result: "1/2" }];
    tiebreak = { winner: winnerId, kind: "armageddon" };
  } else {
    legs = [
      {
        white: g.white,
        black: g.black,
        result: winnerIsWhite ? "1-0" : "0-1",
      },
    ];
  }
  await applyAction(
    state,
    "round.results.save",
    {
      tournamentId: t.id,
      round: round.number,
      changes: [
        {
          board: g.board,
          white: g.white,
          black: g.black,
          previous: g.result,
          result: null,
          legs,
          previousLegs: g.legs,
          tiebreak,
          previousTiebreak: g.tiebreak ?? null,
        },
      ],
    },
    true,
  );
}

test("FIDE World Cup & Baran Berk N+1-x rule: 64-player single elimination with upsets", async () => {
  assert.equal(bracketSizeFor(64), 64);
  assert.equal(plannedRoundsFor(64, "single"), 6);
  const order64 = bracketOrder(64);
  assert.equal(order64.length, 64);
  assert.equal(new Set(order64).size, 64);

  const { state, t } = await koFixture(64, {
    style: "single",
    matchFormat: "two-game",
    thirdPlaceMatch: true,
    countsPoints: false,
    countsRating: false,
  });

  await applyAction(state, "round.generate", { tournamentId: t.id }, true);
  assert.equal(t.rounds.length, 1);
  assert.equal(t.rounds[0].label, "Son 64");
  assert.equal(t.rounds[0].games.length, 32);

  const seedOf = (id: string) =>
    t.entries.find((e) => e.playerId === id)!.number;

  // Verify every R1 match satisfies x + y = 65 (N + 1) and contiguous boards 1..32
  for (let i = 0; i < 32; i++) {
    const g = t.rounds[0].games[i];
    assert.equal(g.board, i + 1);
    assert.ok(g.black);
    const sA = seedOf(g.white);
    const sB = seedOf(g.black);
    assert.equal(sA + sB, 65, `Expected N+1=65 on board ${g.board}, got ${sA}+${sB}`);
    assert.equal(Math.min(sA, sB), i + 1, "Board order should match top seed");
  }

  // Round 1 color check: odd higher-seed slots get initialColor, even get opposite
  const b1 = t.rounds[0].games[0];
  const b2 = t.rounds[0].games[1];
  const seed1IsWhite = seedOf(b1.white) === 1;
  const seed2IsWhite = seedOf(b2.white) === 2;
  assert.equal(seed1IsWhite, t.initialColor === "w");
  assert.equal(seed2IsWhite, t.initialColor !== "w");

  // Simulate HUGE upsets: #64 beats #1 (via Armageddon!) and #33 beats #32!
  // Everyone else: higher seed wins.
  for (const g of t.rounds[0].games) {
    const sW = seedOf(g.white);
    const sB = seedOf(g.black!);
    const highId = sW < sB ? g.white : g.black!;
    const lowId = sW < sB ? g.black! : g.white;
    const minSeed = Math.min(sW, sB);
    if (minSeed === 1 || minSeed === 32) {
      await saveMatchWinner(state, t, g.board, lowId, minSeed === 1);
    } else {
      await saveMatchWinner(state, t, g.board, highId, false);
    }
  }

  // Round 2 (N = 32): #64 inherited x=1, #33 inherited x=32 -> MUST meet on Board 1 (1 + 32 = 33)!
  await applyAction(state, "round.generate", { tournamentId: t.id }, true);
  assert.equal(t.rounds[1].label, "Son 32");
  assert.equal(t.rounds[1].games.length, 16);
  const r2b1 = t.rounds[1].games[0];
  assert.deepEqual(
    [seedOf(r2b1.white), seedOf(r2b1.black!)].sort((a, b) => a - b),
    [33, 64],
    "#64 (x=1) must face #33 (x=32) per N+1-x rule!",
  );
  // Verify #2 (x=2) faces #31 (x=31) on Board 2!
  const r2b2 = t.rounds[1].games[1];
  assert.deepEqual(
    [seedOf(r2b2.white), seedOf(r2b2.black!)].sort((a, b) => a - b),
    [2, 31],
  );

  // Play through remaining rounds (R2..R6 including 3rd-place match!)
  while (t.rounds.length < 6) {
    for (const g of t.rounds.at(-1)!.games.filter((x) => x.black)) {
      const winner =
        seedOf(g.white) < seedOf(g.black!) ? g.white : g.black!;
      await saveMatchWinner(state, t, g.board, winner, false);
    }
    await applyAction(state, "round.generate", { tournamentId: t.id }, true);
  }

  // Final round has Final + 3rd place match = 2 boards!
  assert.equal(t.rounds[5].label, "Final ve 3.’lük Maçı");
  assert.equal(t.rounds[5].games.length, 2);
  assert.ok(t.rounds[5].games.some((g) => g.bracket === "final"));
  assert.ok(t.rounds[5].games.some((g) => g.bracket === "third"));

  for (const g of t.rounds[5].games) {
    await saveMatchWinner(state, t, g.board, g.white, g.bracket === "final");
  }

  // Finalize without needing tournament.lots
  await applyAction(state, "tournament.finalize", { tournamentId: t.id }, true);
  assert.equal(t.status, "finished");

  // Standings: unique 1st, 2nd, 3rd, 4th; 4 players tied at 5=; 8 at 9=; 16 at 17=; 32 at 33=
  const table = standings(t);
  assert.equal(table[0].rank, 1);
  assert.equal(table[0].tied, false);
  assert.equal(table[0].stageLabel, "Şampiyon");
  assert.equal(table[1].rank, 2);
  assert.equal(table[1].stageLabel, "Finalist");
  assert.equal(table[2].rank, 3);
  assert.equal(table[2].stageLabel, "3. sıra");
  assert.equal(table[3].rank, 4);
  assert.equal(table[3].stageLabel, "4. sıra");
  assert.equal(table.filter((r) => r.rank === 5 && r.tied).length, 4);
  assert.equal(table.filter((r) => r.rank === 9 && r.tied).length, 8);
  assert.equal(table.filter((r) => r.rank === 17 && r.tied).length, 16);
  assert.equal(table.filter((r) => r.rank === 33 && r.tied).length, 32);

  // GP and ITU Elo MUST remain completely untouched!
  assert.equal(championship(state, t.semester).length, 0);
  assert.ok(state.players.every((p) => p.itu === null && p.games === 0));

  // Backup schema MUST accept the finished 64-player knockout tournament!
  backupSchema.parse({ schemaVersion: 1, revision: 10, state });
});

test("Non-power-of-2 field (50 players): top 14 seeds receive Round 1 byes, physical boards 1..18", async () => {
  const { state, t } = await koFixture(50, {
    style: "single",
    matchFormat: "two-game",
    thirdPlaceMatch: false,
  });

  await applyAction(state, "round.generate", { tournamentId: t.id }, true);
  const r1 = t.rounds[0];
  const played = r1.games.filter((g) => g.board > 0);
  const byes = r1.games.filter((g) => g.board === 0 && g.result === "bye");
  assert.equal(played.length, 18);
  assert.equal(byes.length, 14);

  const seedOf = (id: string) =>
    t.entries.find((e) => e.playerId === id)!.number;

  // Top 14 seeds (1..14) got byes
  assert.deepEqual(
    byes.map((g) => seedOf(g.white)),
    Array.from({ length: 14 }, (_, i) => i + 1),
  );
  // Seeds 15..50 play 15v50, 16v49, ..., 32v33 on boards 1..18
  for (let i = 0; i < 18; i++) {
    assert.equal(played[i].board, i + 1);
    const sA = seedOf(played[i].white);
    const sB = seedOf(played[i].black!);
    assert.equal(sA + sB, 65);
    assert.equal(Math.min(sA, sB), 15 + i);
  }

  // Finish R1 -> R2 should have 16 played matches (32 players, 0 byes!)
  for (const g of played) {
    await saveMatchWinner(state, t, g.board, g.white);
  }
  await applyAction(state, "round.generate", { tournamentId: t.id }, true);
  assert.equal(t.rounds[1].games.filter((g) => g.board > 0).length, 16);
  assert.equal(t.rounds[1].games.filter((g) => g.result === "bye").length, 0);
  // Seed #1 faces winner of (32v33) on Board 1!
  const r2b1 = t.rounds[1].games[0];
  assert.ok([seedOf(r2b1.white), seedOf(r2b1.black!)].includes(1));
  assert.ok(
    [seedOf(r2b1.white), seedOf(r2b1.black!)].some((s) => s === 32 || s === 33),
  );
});

test("2-game match tied 1-1 blocks next round until Armageddon winner is set", async () => {
  const { state, t } = await koFixture(4, {
    style: "single",
    matchFormat: "two-game",
    thirdPlaceMatch: false,
  });
  await applyAction(state, "round.generate", { tournamentId: t.id }, true);
  const g1 = t.rounds[0].games[0];
  const g2 = t.rounds[0].games[1];

  // Board 1: 1-1 (White wins G1, Black-who-is-White-in-G2 wins G2) WITHOUT Armageddon!
  await applyAction(
    state,
    "round.results.save",
    {
      tournamentId: t.id,
      round: 1,
      changes: [
        {
          board: g1.board,
          white: g1.white,
          black: g1.black!,
          previous: null,
          result: null,
          legs: [
            { white: g1.white, black: g1.black!, result: "1-0" },
            { white: g1.black!, black: g1.white, result: "1-0" },
          ],
          previousLegs: g1.legs,
          tiebreak: null,
          previousTiebreak: null,
        },
      ],
    },
    true,
  );
  await saveMatchWinner(state, t, g2.board, g2.white);

  // Match 1 result must still be null; next round must reject!
  assert.equal(t.rounds[0].games[0].result, null);
  await assert.rejects(() =>
    applyAction(state, "round.generate", { tournamentId: t.id }, true),
  );

  // Now enter Armageddon winner for Board 1 -> unlocks Round 2!
  await saveMatchWinner(state, t, g1.board, g1.black!, true);
  assert.equal(t.rounds[0].games[0].result, "0-1");
  assert.equal(t.rounds[0].games[0].tiebreak?.winner, g1.black);

  await applyAction(state, "round.generate", { tournamentId: t.id }, true);
  assert.equal(t.rounds.length, 2);
});

test("Double Elimination (5 players, non-power-of-2) + Grand Final Reset + Undo", async () => {
  const { state, t } = await koFixture(5, {
    style: "double",
    matchFormat: "single-game",
    countsPoints: false,
    countsRating: false,
  });

  // Bracket size = 8 (k = 3) -> 6 planned waves initially (+ wave 7 Reset if LB champ wins GF)
  await applyAction(state, "round.generate", { tournamentId: t.id }, true);
  assert.equal(t.knockout?.bracketSize, 8);
  assert.equal(t.roundsPlanned, 6);

  // Play Waves 1..5 cleanly
  while (t.rounds.length < 6) {
    const r = t.rounds.at(-1)!;
    for (const g of r.games.filter((x) => x.black && !x.result)) {
      await saveMatchWinner(state, t, g.board, g.white);
    }
    await applyAction(state, "round.generate", { tournamentId: t.id }, true);
  }

  // Wave 6 is Grand Final!
  const gfRound = t.rounds[5];
  assert.equal(gfRound.label, "Büyük Final");
  assert.equal(gfRound.games.length, 1);
  const gf = gfRound.games[0];
  assert.equal(gf.bracket, "final");

  const vmBefore = buildBracketViewModel(t);
  const lbChampId = vmBefore.grandFinal!.slotB!.playerId;
  const wbChampId = vmBefore.grandFinal!.slotA!.playerId;
  assert.notEqual(lbChampId, wbChampId);

  // Let LB Champion win Grand Final -> MUST trigger Grand Final Reset!
  await saveMatchWinner(state, t, gf.board, lbChampId, true);
  assert.equal(needsGrandFinalReset(t), true);
  // Finalize must be rejected until Reset is played!
  await assert.rejects(() =>
    applyAction(state, "tournament.finalize", { tournamentId: t.id }, true),
  );

  // Generate Wave 7 (Grand Final Reset)
  await applyAction(state, "round.generate", { tournamentId: t.id }, true);
  assert.equal(t.rounds.length, 7);
  assert.equal(t.roundsPlanned, 7);
  assert.equal(t.rounds[6].games[0].bracket, "reset");

  // Undo Wave 7 -> roundsPlanned must revert to 6!
  await applyAction(
    state,
    "round.undo",
    { tournamentId: t.id, confirm: true },
    true,
  );
  assert.equal(t.rounds.length, 6);
  assert.equal(t.roundsPlanned, 6);

  // Re-generate Wave 7 and let LB Champion win the title!
  await applyAction(state, "round.generate", { tournamentId: t.id }, true);
  await saveMatchWinner(state, t, t.rounds[6].games[0].board, lbChampId);
  await applyAction(state, "tournament.finalize", { tournamentId: t.id }, true);

  const table = standings(t);
  assert.equal(table[0].playerId, lbChampId);
  assert.equal(table[0].stageLabel, "Şampiyon");
  assert.equal(table[1].playerId, wbChampId);
  assert.equal(table[1].stageLabel, "Finalist");
  assert.equal(table[2].rank, 3);
  assert.equal(table[3].rank, 4);
  assert.equal(table[4].rank, 5);

  backupSchema.parse({ schemaVersion: 1, revision: 20, state });
});

test("Double Elimination (8 players): WB Champ wins Grand Final -> ends immediately at Wave 6 (no Reset)", async () => {
  const { state, t } = await koFixture(8, {
    style: "double",
    matchFormat: "single-game",
  });

  for (let wave = 1; wave <= 6; wave++) {
    await applyAction(state, "round.generate", { tournamentId: t.id }, true);
    const r = t.rounds.at(-1)!;
    const vm = buildBracketViewModel(t);
    for (const g of r.games.filter((x) => x.black && !x.result)) {
      if (g.bracket === "final") {
        // WB champ wins Grand Final!
        await saveMatchWinner(state, t, g.board, vm.grandFinal!.slotA!.playerId);
      } else {
        await saveMatchWinner(state, t, g.board, g.white);
      }
    }
  }

  assert.equal(needsGrandFinalReset(t), false);
  await applyAction(state, "tournament.finalize", { tournamentId: t.id }, true);
  assert.equal(t.status, "finished");
  assert.equal(t.rounds.length, 6);
});

test("Knockout guards: lateEntry & lots rejected; rated 2-game knockout rates regular legs only (not Armageddon)", async () => {
  const { state, t } = await koFixture(4, {
    style: "single",
    matchFormat: "two-game",
    thirdPlaceMatch: false,
    countsPoints: true,
    countsRating: true,
  });

  await applyAction(state, "round.generate", { tournamentId: t.id }, true);

  // Late entry must fail for knockout
  await assert.rejects(() =>
    applyAction(
      state,
      "tournament.lateEntry",
      {
        tournamentId: t.id,
        newPlayer: { name: "Geç Gelen", official: 1600, officialType: "ELO" },
      },
      true,
    ),
  );

  // Finish R1 via Armageddon (2 regular draws + Armageddon)
  for (const g of t.rounds[0].games) {
    await saveMatchWinner(state, t, g.board, g.white, true);
  }
  await applyAction(state, "round.generate", { tournamentId: t.id }, true);
  // Finish Final with 1.5 - 0.5
  await saveMatchWinner(state, t, t.rounds[1].games[0].board, t.rounds[1].games[0].white, false);

  // Lots must fail for knockout
  await assert.rejects(() =>
    applyAction(
      state,
      "tournament.lots",
      { tournamentId: t.id, confirm: true },
      true,
    ),
  );

  await applyAction(state, "tournament.finalize", { tournamentId: t.id }, true);

  // Finalists played 2 (R1) + 2 (Final) = 4 rated regular games (Armageddon NOT counted!)
  // Semifinal losers played 2 rated regular games each!
  const gamesPlayed = state.players.map((p) => p.games).sort((a, b) => b - a);
  assert.deepEqual(gamesPlayed, [4, 4, 2, 2]);

  // Tied 3rd-4th share (15 + 12) / 2 = 13.5 GP points each!
  const gp = championship(state, t.semester);
  assert.equal(gp[0].points, 25);
  assert.equal(gp[1].points, 18);
  assert.equal(gp[2].points, 13.5);
  assert.equal(gp[3].points, 13.5);
});

test("Knockout targetSize: must be power of 2 (4..256), caps roster, and validates shrink", async () => {
  const state = emptyState();
  for (let i = 0; i < 6; i++) {
    await applyAction(
      state,
      "player.create",
      { name: `Kupa Oyuncu ${i + 1}`, official: 1700, officialType: "ELO" },
      true,
    );
  }

  // Non-power-of-2 targetSize must be rejected
  await assert.rejects(() =>
    applyAction(
      state,
      "tournament.create",
      {
        name: "Geçersiz Kapasite",
        date: "2026-12-10",
        semester: state.activeSemester,
        format: "knockout",
        knockout: {
          style: "single",
          matchFormat: "two-game",
          thirdPlaceMatch: true,
          targetSize: 50,
        },
        timeControl: "10+5",
        countsPoints: false,
        countsRating: false,
      },
      true,
    ),
  );

  // Create valid 4-player knockout
  await applyAction(
    state,
    "tournament.create",
    {
      name: "4 Kişilik Kupa",
      date: "2026-12-10",
      semester: state.activeSemester,
      format: "knockout",
      knockout: {
        style: "single",
        matchFormat: "two-game",
        thirdPlaceMatch: true,
        targetSize: 4,
      },
      timeControl: "10+5",
      countsPoints: false,
      countsRating: false,
    },
    true,
  );
  const t = state.tournaments[0];
  assert.equal(t.knockout?.targetSize, 4);
  assert.equal(t.roundsPlanned, 2);

  // Adding 5 players to a 4-player knockout must be rejected
  await assert.rejects(() =>
    applyAction(
      state,
      "tournament.entries",
      {
        tournamentId: t.id,
        playerIds: state.players.slice(0, 5).map((p) => p.id),
      },
      true,
    ),
  );

  // Expanding targetSize to 16 allows 6 players, then shrinking back to 4 must fail
  await applyAction(
    state,
    "tournament.update",
    {
      tournamentId: t.id,
      name: "16 Kişilik Kupa",
      date: "2026-12-10",
      semester: state.activeSemester,
      format: "knockout",
      knockout: {
        style: "single",
        matchFormat: "two-game",
        thirdPlaceMatch: true,
        targetSize: 16,
      },
      timeControl: "10+5",
      countsPoints: false,
      countsRating: false,
    },
    true,
  );
  assert.equal(t.roundsPlanned, 4);
  await applyAction(
    state,
    "tournament.entries",
    { tournamentId: t.id, playerIds: state.players.map((p) => p.id) },
    true,
  );
  await assert.rejects(() =>
    applyAction(
      state,
      "tournament.update",
      {
        tournamentId: t.id,
        name: "4 Kişilik Kupa",
        date: "2026-12-10",
        semester: state.activeSemester,
        format: "knockout",
        knockout: {
          style: "single",
          matchFormat: "two-game",
          thirdPlaceMatch: true,
          targetSize: 4,
        },
        timeControl: "10+5",
        countsPoints: false,
        countsRating: false,
      },
      true,
    ),
  );
});


test("Unrated events (countsRating: false) ignore ITU Elo completely and seed strictly by official rating (0 for unrated) in both Kupa and Swiss", async () => {
  const state = emptyState();
  state.managers.push({
    id: "mgr-1",
    username: "owner",
    name: "Owner",
    role: "owner",
    passwordHash: hashPassword("test-password-12345"),
  });

  // Conflicting ITU Elo vs Official ratings:
  // - Alpha: official 1900, ITU 1200 -> Seed #1
  // - Beta:  official 1400, ITU 2300 -> Seed #2
  // - Gamma: official 1150, ITU null -> Seed #3 (above Delta!)
  // - Delta: official null, ITU 2100 -> Seed #4 (seed = 0, unrated!)
  const specs = [
    { name: "Alpha", official: 1900, itu: 1200 },
    { name: "Beta", official: 1400, itu: 2300 },
    { name: "Gamma", official: 1150, itu: null },
    { name: "Delta", official: null, itu: 2100 },
  ];
  for (const s of specs) {
    await applyAction(
      state,
      "player.create",
      { name: s.name, official: s.official, officialType: "ELO" },
      true,
    );
    state.players.at(-1)!.itu = s.itu;
  }

  // 1) Kupa (Eleme) with countsRating: false
  await applyAction(
    state,
    "tournament.create",
    {
      name: "Resmî Ratingli Kupa",
      date: "2026-12-10",
      semester: state.activeSemester,
      format: "knockout",
      knockout: {
        style: "single",
        matchFormat: "single-game",
        thirdPlaceMatch: false,
        targetSize: 4,
      },
      timeControl: "10+5",
      countsPoints: false,
      countsRating: false,
    },
    true,
  );
  const ko = state.tournaments[0];
  await applyAction(
    state,
    "tournament.entries",
    { tournamentId: ko.id, playerIds: state.players.map((p) => p.id) },
    true,
  );
  await applyAction(state, "round.generate", { tournamentId: ko.id }, true);

  assert.deepEqual(
    ko.entries.map((e) => [e.number, e.name, e.seed, e.itu]),
    [
      [1, "Alpha", 1900, null],
      [2, "Beta", 1400, null],
      [3, "Gamma", 1150, null],
      [4, "Delta", 0, null],
    ],
  );
  const b1Names = [ko.rounds[0].games[0].white, ko.rounds[0].games[0].black!]
    .map((id) => ko.entries.find((e) => e.playerId === id)!.name)
    .sort();
  assert.deepEqual(b1Names, ["Alpha", "Delta"]);

  // 2) Swiss with countsRating: false (verify bbpPairings + backupSchema accept seed = 0!)
  await applyAction(
    state,
    "tournament.create",
    {
      name: "Resmî Ratingli İsviçre",
      date: "2026-12-11",
      semester: state.activeSemester,
      format: "swiss",
      roundsPlanned: 1,
      timeControl: "5+3",
      countsPoints: false,
      countsRating: false,
    },
    true,
  );
  const sw = state.tournaments[1];
  await applyAction(
    state,
    "tournament.entries",
    { tournamentId: sw.id, playerIds: state.players.map((p) => p.id) },
    true,
  );
  await applyAction(state, "round.generate", { tournamentId: sw.id }, true);
  assert.deepEqual(
    sw.entries.map((e) => [e.number, e.name, e.seed, e.itu]),
    [
      [1, "Alpha", 1900, null],
      [2, "Beta", 1400, null],
      [3, "Gamma", 1150, null],
      [4, "Delta", 0, null],
    ],
  );
  assert.equal(sw.rounds[0].games.length, 2);

  backupSchema.parse({ schemaVersion: 1, revision: 12, state });
});
