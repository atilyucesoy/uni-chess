import test from "node:test";
import assert from "node:assert/strict";
import { emptyState, type State, type Tournament } from "../shared/types.js";
import { applyAction } from "../server/domain.js";
import { standings, championship } from "../shared/standings.js";
import { playerTournamentGameHistory } from "../shared/ratings.js";
import {
  roundRobinRoundsFor,
  roundRobinSchedule,
} from "../shared/round-robin.js";
import { backupSchema } from "../server/backup-schema.js";
import { hashPassword } from "../server/auth.js";

async function rrFixture(
  count: number,
  options: {
    doubleRound?: boolean;
    countsPoints?: boolean;
    countsRating?: boolean;
  } = {},
) {
  const state = emptyState();
  state.managers.push({
    id: "mgr-owner",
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
        official: 2000 - i * 40,
        officialType: "ELO",
      },
      true,
    );
  }
  await applyAction(
    state,
    "tournament.create",
    {
      name: "İTÜ Döner Turnuva",
      date: "2026-12-10",
      semester: state.activeSemester,
      format: "round-robin",
      roundRobin: { doubleRound: options.doubleRound ?? false },
      timeControl: "10+5",
      countsPoints: options.countsPoints ?? true,
      countsRating: options.countsRating ?? true,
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

async function finishRoundRobin(state: State, t: Tournament) {
  while (t.rounds.length < t.roundsPlanned) {
    await applyAction(state, "round.generate", { tournamentId: t.id }, true);
    const round = t.rounds.at(-1)!;
    for (const g of round.games.filter((x) => x.black)) {
      const wIdx = t.entries.find((e) => e.playerId === g.white)!.number;
      const bIdx = t.entries.find((e) => e.playerId === g.black)!.number;
      const res =
        wIdx === 1
          ? "1-0"
          : bIdx === 1
            ? "0-1"
            : wIdx < bIdx
              ? "1-0"
              : (wIdx + bIdx + round.number) % 5 === 0
                ? "1/2"
                : "0-1";
      await applyAction(
        state,
        "round.result",
        { tournamentId: t.id, round: round.number, board: g.board, result: res },
        true,
      );
    }
  }
  if (standings(t).some((r) => r.tied)) {
    await applyAction(
      state,
      "tournament.lots",
      { tournamentId: t.id, confirm: true },
      true,
    );
  }
  await applyAction(state, "tournament.finalize", { tournamentId: t.id }, true);
}

test("FIDE Berger Round-Robin (6 players, double round): everyone meets twice with reversed colors and balanced colors", async () => {
  assert.equal(roundRobinRoundsFor(6, false), 5);
  assert.equal(roundRobinRoundsFor(6, true), 10);
  const { state, t } = await rrFixture(6, { doubleRound: true });
  assert.equal(t.roundsPlanned, 10);

  await finishRoundRobin(state, t);
  assert.equal(t.status, "finished");
  assert.equal(t.rounds.length, 10);

  // Verify every pair met exactly twice: once as White-Black and once as Black-White.
  const pairCounts = new Map<string, number>();
  for (const r of t.rounds) {
    assert.equal(r.games.length, 3);
    const seen = new Set<string>();
    for (const g of r.games) {
      assert.ok(g.black);
      assert.ok(!seen.has(g.white) && !seen.has(g.black));
      seen.add(g.white);
      seen.add(g.black);
      const key = `${g.white}->${g.black}`;
      pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
    }
  }
  for (const a of t.entries) {
    for (const b of t.entries) {
      if (a.playerId === b.playerId) continue;
      assert.equal(
        pairCounts.get(`${a.playerId}->${b.playerId}`),
        1,
        `${a.name} should play White vs ${b.name} exactly once`,
      );
    }
  }

  // Backup schema must accept finished Round-Robin tournament
  backupSchema.parse({ schemaVersion: 1, revision: 15, state });
});

test("Odd-player Round-Robin (5 players, single round): each player sits out once with 0 pts and plays 4 opponents", async () => {
  assert.equal(roundRobinRoundsFor(5, false), 5);
  const { state, t } = await rrFixture(5, { doubleRound: false });
  assert.equal(t.roundsPlanned, 5);

  const sched = roundRobinSchedule(t.entries, false, t.initialColor);
  assert.equal(sched.length, 5);
  assert.equal(new Set(sched.map((s) => s.byePlayerId)).size, 5);

  await finishRoundRobin(state, t);
  // Every player played exactly 4 rated games (free round is 0 pts, not rated)
  assert.ok(state.players.every((p) => p.games === 4));
  // Each player sat out exactly once as absent (0 pts)
  const freeRounds = t.rounds.flatMap((r) =>
    r.games.filter((g) => g.board === 0 && g.result === "absent"),
  );
  assert.equal(freeRounds.length, 5);
  assert.equal(new Set(freeRounds.map((g) => g.white)).size, 5);

  // Player 1 beat everyone -> 4 points (not 5!)
  const table = standings(t);
  assert.equal(table[0].score, 4);
  assert.equal(table[0].matchWins, 4);
});

test("Player profile game-by-game Elo history matches exact rebuildRatings delta", async () => {
  const { state, t } = await rrFixture(4, {
    doubleRound: false,
    countsRating: true,
    countsPoints: true,
  });
  await finishRoundRobin(state, t);

  for (const p of state.players) {
    const history = playerTournamentGameHistory(state, p.id).get(t.id)!;
    assert.equal(history.length, 3);
    const sumDelta = history.reduce((s, row) => s + (row.eloDelta ?? 0), 0);
    const recorded = t.ratingChanges.find((c) => c.playerId === p.id)!;
    // Sum of 1-decimal per-game deltas must equal recorded rounded tournament delta within rounding tolerance
    assert.ok(
      Math.abs(Math.round(sumDelta) - recorded.delta!) <= 1,
      `Per-game Elo sum (${sumDelta}) should match recorded delta (${recorded.delta}) for ${p.name}`,
    );
    for (const row of history) {
      assert.ok(row.opponentId !== null);
      assert.ok(row.eloDelta !== null);
      assert.ok(row.color === "w" || row.color === "b");
    }
  }
});

test("Tournament rename (any status) & delete (organizer + owner) cleans deleted event Elo/GP without harming other tournaments", async () => {
  const { state, t: t1 } = await rrFixture(4, {
    doubleRound: false,
    countsRating: true,
    countsPoints: true,
  });
  await finishRoundRobin(state, t1);

  // Snapshot ratings and GP after Tournament 1 ONLY
  const afterT1Players = state.players.map((p) => ({
    id: p.id,
    itu: p.itu,
    games: p.games,
  }));
  const afterT1Gp = championship(state, t1.semester);

  // Create & finish a second tournament (Tournament 2)
  await applyAction(
    state,
    "tournament.create",
    {
      name: "Yanlışlıkla Açılan Turnuva",
      date: "2026-12-12",
      semester: state.activeSemester,
      format: "round-robin",
      roundRobin: { doubleRound: false },
      timeControl: "5+3",
      countsPoints: true,
      countsRating: true,
    },
    false, // organizer (YK) role!
  );
  const t2 = state.tournaments[1];
  await applyAction(
    state,
    "tournament.entries",
    { tournamentId: t2.id, playerIds: state.players.map((p) => p.id) },
    false,
  );
  await finishRoundRobin(state, t2);

  // Verify T2 changed ratings & GP
  assert.ok(state.players.every((p) => p.games === 6));

  // Organizer (YK, owner=false) can rename a finished tournament!
  await applyAction(
    state,
    "tournament.rename",
    { tournamentId: t1.id, name: "İTÜ Döner 2026 · Güncel" },
    false,
  );
  assert.equal(t1.name, "İTÜ Döner 2026 · Güncel");

  // Resetting T2 clears rounds/Elo/GP while preserving T2 roster & settings and T1 ratings!
  await applyAction(
    state,
    "tournament.reset",
    { tournamentId: t2.id, confirm: true },
    false,
  );
  assert.equal(t2.status, "draft");
  assert.equal(t2.rounds.length, 0);
  assert.equal(t2.entries.length, 4);
  assert.deepEqual(
    state.players.map((p) => ({ id: p.id, itu: p.itu, games: p.games })),
    afterT1Players,
  );
  assert.deepEqual(championship(state, t1.semester), afterT1Gp);

  // Re-finish T2 then delete it -> T1 ratings, games & GP must still be 100% intact!
  await finishRoundRobin(state, t2);
  assert.ok(state.players.every((p) => p.games === 6));

  // Delete requires confirm: true
  await assert.rejects(() =>
    applyAction(state, "tournament.delete", { tournamentId: t2.id }, false),
  );

  // Organizer (YK, owner=false) deletes T2 -> T1 ratings, games & GP must be 100% restored!
  await applyAction(
    state,
    "tournament.delete",
    { tournamentId: t2.id, confirm: true },
    false,
  );
  assert.equal(state.tournaments.length, 1);
  assert.equal(state.tournaments[0].id, t1.id);
  assert.deepEqual(
    state.players.map((p) => ({ id: p.id, itu: p.itu, games: p.games })),
    afterT1Players,
  );
  assert.deepEqual(championship(state, t1.semester), afterT1Gp);

  // Deleting a draft tournament works immediately even without affecting anything
  await applyAction(
    state,
    "tournament.create",
    {
      name: "Hatalı Taslak",
      date: "2026-12-15",
      semester: state.activeSemester,
      format: "swiss",
      roundsPlanned: 5,
      timeControl: "3+2",
      countsPoints: true,
      countsRating: true,
    },
    false,
  );
  const draft = state.tournaments[1];
  await applyAction(
    state,
    "tournament.delete",
    { tournamentId: draft.id, confirm: true },
    false,
  );
  assert.equal(state.tournaments.length, 1);
});
