import {
  F1,
  effectiveRating,
  scoreOf,
  tournamentFormat,
  type Player,
  type RatingChange,
  type Tournament,
  type Standing,
  type PublicState,
} from "./types.js";
import {
  buildBracketViewModel,
  gameOutcome,
  losersRoundTitle,
  stageNameForSize,
} from "./knockout.js";

function knockoutStandings(t: Tournament): Standing[] {
  const vm = buildBracketViewModel(t);
  const wins = new Map<string, number>();
  const losses = new Map<string, number>();
  const scoreMap = new Map<string, number>();

  for (const e of t.entries) {
    wins.set(e.playerId, 0);
    losses.set(e.playerId, 0);
    scoreMap.set(e.playerId, 0);
  }

  for (const r of t.rounds) {
    for (const g of r.games) {
      const out = gameOutcome(g);
      if (!out.done) continue;
      if (g.result === "bye") {
        scoreMap.set(g.white, (scoreMap.get(g.white) ?? 0) + 1);
      } else if (out.doubleForfeit) {
        losses.set(g.white, (losses.get(g.white) ?? 0) + 1);
        if (g.black) losses.set(g.black, (losses.get(g.black) ?? 0) + 1);
      } else if (out.winnerId) {
        wins.set(out.winnerId, (wins.get(out.winnerId) ?? 0) + 1);
        scoreMap.set(out.winnerId, (scoreMap.get(out.winnerId) ?? 0) + 1);
        if (out.loserId)
          losses.set(out.loserId, (losses.get(out.loserId) ?? 0) + 1);
      }
    }
  }

  const tierMap = new Map<
    string,
    { tier: number; stageLabel: string; eliminated: boolean }
  >();

  if (t.status === "draft") {
    for (const e of t.entries) {
      tierMap.set(e.playerId, {
        tier: 0,
        stageLabel: "Hazır",
        eliminated: false,
      });
    }
  } else if (vm.style === "single") {
    const thirdPlayers = new Set<string>();
    if (vm.thirdPlace) {
      if (vm.thirdPlace.slotA) thirdPlayers.add(vm.thirdPlace.slotA.playerId);
      if (vm.thirdPlace.slotB) thirdPlayers.add(vm.thirdPlace.slotB.playerId);
    }

    if (vm.championId) {
      tierMap.set(vm.championId, {
        tier: 1000,
        stageLabel: "Şampiyon",
        eliminated: false,
      });
    }
    if (vm.runnerUpId) {
      tierMap.set(vm.runnerUpId, {
        tier: 900,
        stageLabel: "Finalist",
        eliminated: true,
      });
    }
    if (vm.thirdPlace) {
      if (vm.thirdPlace.status === "done") {
        if (vm.thirdPlace.winner) {
          tierMap.set(vm.thirdPlace.winner.playerId, {
            tier: 800,
            stageLabel: "3. sıra",
            eliminated: true,
          });
        }
        if (vm.thirdPlace.loser) {
          tierMap.set(vm.thirdPlace.loser.playerId, {
            tier: 700,
            stageLabel: "4. sıra",
            eliminated: true,
          });
        }
        if (vm.thirdPlace.game?.result === "--") {
          for (const pid of [
            vm.thirdPlace.game.white,
            vm.thirdPlace.game.black,
          ]) {
            if (pid && !tierMap.has(pid))
              tierMap.set(pid, {
                tier: 700,
                stageLabel: "3.’lük Maçı",
                eliminated: true,
              });
          }
        }
      } else {
        for (const pid of thirdPlayers) {
          if (!tierMap.has(pid)) {
            tierMap.set(pid, {
              tier: 750,
              stageLabel: "3.’lük Maçı",
              eliminated: false,
            });
          }
        }
      }
    }

    // Track eliminations in earlier rounds (W1..Wk).
    vm.winners.forEach((col, rIdx) => {
      const remaining = Math.max(2, Math.round(vm.bracketSize / 2 ** rIdx));
      const label = stageNameForSize(remaining);
      for (const node of col.nodes) {
        if (node.status !== "done" || !node.game) continue;
        if (node.game.result === "--") {
          for (const pid of [node.game.white, node.game.black]) {
            if (pid && !tierMap.has(pid)) {
              tierMap.set(pid, {
                tier: (rIdx + 1) * 10,
                stageLabel: label,
                eliminated: true,
              });
            }
          }
        } else if (node.loser && !tierMap.has(node.loser.playerId)) {
          tierMap.set(node.loser.playerId, {
            tier: (rIdx + 1) * 10,
            stageLabel: label,
            eliminated: true,
          });
        }
      }
    });

    // Still-active players in live tournament.
    for (const e of t.entries) {
      if (tierMap.has(e.playerId)) continue;
      let highestRound = 0;
      vm.winners.forEach((col, rIdx) => {
        for (const node of col.nodes) {
          if (
            node.slotA?.playerId === e.playerId ||
            node.slotB?.playerId === e.playerId
          ) {
            highestRound = Math.max(highestRound, rIdx);
          }
        }
      });
      tierMap.set(e.playerId, {
        tier: 500 + highestRound * 10,
        stageLabel: "Devam ediyor",
        eliminated: false,
      });
    }
  } else {
    // Double Elimination
    if (vm.complete) {
      if (vm.championId) {
        tierMap.set(vm.championId, {
          tier: 1000,
          stageLabel: "Şampiyon",
          eliminated: false,
        });
      }
      if (vm.runnerUpId) {
        tierMap.set(vm.runnerUpId, {
          tier: 900,
          stageLabel: "Finalist",
          eliminated: true,
        });
      }
    }

    // Check double forfeit in GF / GF-R.
    for (const node of [vm.grandFinalReset, vm.grandFinal]) {
      if (node?.status === "done" && node.game?.result === "--") {
        for (const pid of [node.game.white, node.game.black]) {
          if (pid && !tierMap.has(pid)) {
            tierMap.set(pid, {
              tier: 850,
              stageLabel: "Büyük Final",
              eliminated: true,
            });
          }
        }
      }
    }

    // Track Losers Bracket eliminations from deepest round back to L1.
    const totalLb = vm.losers.length;
    for (let lIdx = totalLb - 1; lIdx >= 0; lIdx--) {
      const col = vm.losers[lIdx];
      const baseLabel = losersRoundTitle(vm.bracketSize, lIdx + 1);
      const label =
        lIdx === totalLb - 1
          ? "3. sıra"
          : lIdx === totalLb - 2
            ? "4. sıra"
            : baseLabel;
      for (const node of col.nodes) {
        if (node.status !== "done" || !node.game) continue;
        if (node.game.result === "--") {
          for (const pid of [node.game.white, node.game.black]) {
            if (pid && !tierMap.has(pid)) {
              tierMap.set(pid, {
                tier: (lIdx + 1) * 10,
                stageLabel: label,
                eliminated: true,
              });
            }
          }
        } else if (node.loser && !tierMap.has(node.loser.playerId)) {
          tierMap.set(node.loser.playerId, {
            tier: (lIdx + 1) * 10,
            stageLabel: label,
            eliminated: true,
          });
        }
      }
    }

    // Check direct double-forfeit eliminations in Winners Bracket.
    vm.winners.forEach((col, rIdx) => {
      for (const node of col.nodes) {
        if (node.status === "done" && node.game?.result === "--") {
          for (const pid of [node.game.white, node.game.black]) {
            if (pid && !tierMap.has(pid)) {
              tierMap.set(pid, {
                tier: (rIdx + 1) * 5,
                stageLabel: col.title,
                eliminated: true,
              });
            }
          }
        }
      }
    });

    // Still-active players in live double elimination.
    for (const e of t.entries) {
      if (tierMap.has(e.playerId)) continue;
      const lossCount = losses.get(e.playerId) ?? 0;
      const winCount = wins.get(e.playerId) ?? 0;
      tierMap.set(e.playerId, {
        tier: 500 + (lossCount === 0 ? 100 : 0) + winCount,
        stageLabel: lossCount === 0 ? "Üst Grup" : "Alt Grup",
        eliminated: false,
      });
    }
  }

  const rows: (Standing & { _tier: number })[] = t.entries.map((e) => {
    const info = tierMap.get(e.playerId) ?? {
      tier: 0,
      stageLabel: "—",
      eliminated: false,
    };
    return {
      playerId: e.playerId,
      name: e.name,
      number: e.number,
      score: scoreMap.get(e.playerId) ?? 0,
      bh: 0,
      bhCut: 0,
      sb: 0,
      rank: 0,
      tied: false,
      itu: e.itu,
      official: e.official,
      officialType: e.officialType,
      stageLabel: info.stageLabel,
      eliminated: info.eliminated,
      matchWins: wins.get(e.playerId) ?? 0,
      matchLosses: losses.get(e.playerId) ?? 0,
      guest: e.guest,
      affiliation: e.affiliation,
      _tier: info.tier,
    };
  });

  rows.sort((a, b) => b._tier - a._tier || a.number - b.number);
  rows.forEach((r) => {
    const group = rows.filter((x) => x._tier === r._tier);
    r.tied = group.length > 1;
    r.rank = rows.findIndex((x) => x._tier === r._tier) + 1;
  });

  return rows.map(({ _tier: _ignored, ...standing }) => standing);
}

function roundRobinStandings(t: Tournament): Standing[] {
  const scores = new Map<string, number>();
  const wins = new Map<string, number>();
  const losses = new Map<string, number>();
  // Pairwise results: playerId -> opponentId -> array of player's scores in decided games
  const headToHead = new Map<string, Map<string, number[]>>();

  for (const e of t.entries) {
    scores.set(e.playerId, 0);
    wins.set(e.playerId, 0);
    losses.set(e.playerId, 0);
    headToHead.set(e.playerId, new Map());
  }

  for (const r of t.rounds) {
    for (const g of r.games) {
      if (!g.black || !g.result) continue;
      const wScore = scoreOf(g.result, true);
      const bScore = scoreOf(g.result, false);
      scores.set(g.white, (scores.get(g.white) ?? 0) + wScore);
      scores.set(g.black, (scores.get(g.black) ?? 0) + bScore);
      if (wScore === 1) wins.set(g.white, (wins.get(g.white) ?? 0) + 1);
      if (bScore === 1) wins.set(g.black, (wins.get(g.black) ?? 0) + 1);
      if (wScore === 0 && g.result !== "absent")
        losses.set(g.white, (losses.get(g.white) ?? 0) + 1);
      if (bScore === 0 && g.result !== "absent")
        losses.set(g.black, (losses.get(g.black) ?? 0) + 1);

      const wMap = headToHead.get(g.white);
      if (wMap) {
        const arr = wMap.get(g.black) ?? [];
        arr.push(wScore);
        wMap.set(g.black, arr);
      }
      const bMap = headToHead.get(g.black);
      if (bMap) {
        const arr = bMap.get(g.white) ?? [];
        arr.push(bScore);
        bMap.set(g.white, arr);
      }
    }
  }

  const sbMap = new Map<string, number>();
  for (const e of t.entries) {
    let sb = 0;
    const opps = headToHead.get(e.playerId);
    if (opps) {
      for (const [oppId, gameScores] of opps) {
        const oppTotal = scores.get(oppId) ?? 0;
        for (const s of gameScores) sb += oppTotal * s;
      }
    }
    sbMap.set(e.playerId, sb);
  }

  // Direct encounter (FIDE C.07): applies within a tied-score group iff every
  // pair in that group has played the full expected number of games against each other.
  const expectedBetween = t.roundRobin?.doubleRound ? 2 : 1;
  const directScore = new Map<string, number>();
  const byScore = new Map<number, string[]>();
  for (const e of t.entries) {
    const s = scores.get(e.playerId) ?? 0;
    const list = byScore.get(s) ?? [];
    list.push(e.playerId);
    byScore.set(s, list);
  }
  for (const group of byScore.values()) {
    if (group.length < 2) continue;
    let allMet = true;
    for (let i = 0; i < group.length && allMet; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const played = headToHead.get(group[i])?.get(group[j])?.length ?? 0;
        if (played < expectedBetween) {
          allMet = false;
          break;
        }
      }
    }
    if (!allMet) continue;
    for (const id of group) {
      let sum = 0;
      for (const other of group) {
        if (other === id) continue;
        for (const s of headToHead.get(id)?.get(other) ?? []) sum += s;
      }
      directScore.set(id, sum);
    }
  }

  const rows: (Standing & { _de: number })[] = t.entries.map((e) => ({
    playerId: e.playerId,
    name: e.name,
    number: e.number,
    score: scores.get(e.playerId) ?? 0,
    bh: 0,
    bhCut: 0,
    sb: sbMap.get(e.playerId) ?? 0,
    rank: 0,
    tied: false,
    itu: e.itu,
    official: e.official,
    officialType: e.officialType,
    matchWins: wins.get(e.playerId) ?? 0,
    matchLosses: losses.get(e.playerId) ?? 0,
    guest: e.guest,
    affiliation: e.affiliation,
    _de: directScore.get(e.playerId) ?? 0,
  }));

  const equal = (a: (typeof rows)[number], b: (typeof rows)[number]) =>
    a.score === b.score &&
    a._de === b._de &&
    a.sb === b.sb &&
    (a.matchWins ?? 0) === (b.matchWins ?? 0);

  const lot = (id: string) => {
    const i = t.lotOrder.indexOf(id);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };

  rows.sort(
    (a, b) =>
      b.score - a.score ||
      b._de - a._de ||
      b.sb - a.sb ||
      (b.matchWins ?? 0) - (a.matchWins ?? 0) ||
      lot(a.playerId) - lot(b.playerId) ||
      a.number - b.number,
  );

  rows.forEach((r, i) => {
    const tiedGroup = rows.filter((x) => equal(r, x));
    const resolved = tiedGroup.every((x) => t.lotOrder.includes(x.playerId));
    r.tied = tiedGroup.length > 1 && !resolved;
    r.rank = r.tied ? rows.findIndex((x) => equal(r, x)) + 1 : i + 1;
  });

  return rows.map(({ _de: _ignored, ...standing }) => standing);
}

// FIDE C.07, effective March 2026, art. 16. All unplayed rounds are
// represented explicitly, including post-withdrawal zero-point absences.
export function standings(t: Tournament): Standing[] {
  if (tournamentFormat(t) === "knockout") return knockoutStandings(t);
  if (tournamentFormat(t) === "round-robin") return roundRobinStandings(t);
  const records = new Map(
    t.entries.map((e) => [
      e.playerId,
      t.rounds.map((r) => {
        const g = r.games.find(
          (g) => g.white === e.playerId || g.black === e.playerId,
        );
        if (!g && r.number < (e.joinedRound ?? 1))
          return {
            opponent: null as string | null,
            score: 0,
            kind: "absent",
            vur: true,
          };
        if (!g || !g.result)
          return {
            opponent: null as string | null,
            score: 0,
            kind: "pending",
            vur: false,
          };
        const white = g.white === e.playerId;
        const result = g.result;
        return {
          opponent: white ? g.black : g.white,
          score: scoreOf(result, white),
          kind: result,
          vur:
            result === "absent" ||
            result === "--" ||
            (result === "+-" && !white) ||
            (result === "-+" && white),
        };
      }),
    ]),
  );
  const scores = new Map(
    [...records].map(([id, rows]) => [
      id,
      rows.reduce((s, r) => s + r.score, 0),
    ]),
  );
  const adjusted = new Map(
    [...records].map(([id, rows]) => [
      id,
      rows.reduce((s, r, i) => {
        // Requested zero-point byes followed only by voluntary unplayed rounds count as draws for opponents.
        if (
          r.kind === "absent" &&
          rows.slice(i + 1).every((x) => x.vur || x.kind === "pending")
        )
          return s + 0.5;
        return s + r.score;
      }, 0),
    ]),
  );
  const cap = t.rounds.length * 0.5; // current completed/scheduled rounds for provisional standings
  const rows: Standing[] = t.entries.map((e) => {
    const score = scores.get(e.playerId)!;
    const contributions = records
      .get(e.playerId)!
      .filter((r) => r.kind !== "pending")
      .map((r) => {
        const regular = ["1-0", "0-1", "1/2"].includes(r.kind);
        const opponentScore = regular
          ? adjusted.get(r.opponent!)!
          : Math.min(score, r.opponent ? adjusted.get(r.opponent)! : cap);
        return { bh: opponentScore, sb: opponentScore * r.score, vur: r.vur };
      });
    const bh = contributions.reduce((s, c) => s + c.bh, 0);
    const voluntary = contributions.filter((c) => c.vur);
    const cut = voluntary.length
      ? Math.min(...voluntary.map((c) => c.bh))
      : contributions.length
        ? Math.min(...contributions.map((c) => c.bh))
        : 0;
    return {
      playerId: e.playerId,
      name: e.name,
      number: e.number,
      score,
      bh,
      bhCut: bh - cut,
      sb: contributions.reduce((s, c) => s + c.sb, 0),
      rank: 0,
      tied: false,
      itu: e.itu,
      official: e.official,
      officialType: e.officialType,
      guest: e.guest,
      affiliation: e.affiliation,
    };
  });
  const equal = (a: Standing, b: Standing) =>
    a.score === b.score &&
    a.bhCut === b.bhCut &&
    a.bh === b.bh &&
    a.sb === b.sb;
  const lot = (id: string) => {
    const i = t.lotOrder.indexOf(id);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  rows.sort(
    (a, b) =>
      b.score - a.score ||
      b.bhCut - a.bhCut ||
      b.bh - a.bh ||
      b.sb - a.sb ||
      lot(a.playerId) - lot(b.playerId) ||
      a.number - b.number,
  );
  rows.forEach((r, i) => {
    const tiedGroup = rows.filter((x) => equal(r, x));
    const resolved = tiedGroup.every((x) => t.lotOrder.includes(x.playerId));
    r.tied = tiedGroup.length > 1 && !resolved;
    r.rank = r.tied ? rows.findIndex((x) => equal(r, x)) + 1 : i + 1;
  });
  return rows;
}
export function championship(state: PublicState, semester: string) {
  const totals = new Map<
    string,
    {
      playerId: string;
      name: string;
      points: number;
      events: number;
      wins: number;
      places: number[];
      medals: { gold: number; silver: number; bronze: number };
    }
  >();
  const playerById = new Map(state.players.map((p) => [p.id, p]));
  const isGuest = (playerId: string, entryGuest?: boolean) => {
    const p = playerById.get(playerId);
    return p ? Boolean(p.guest) : Boolean(entryGuest);
  };
  for (const t of state.tournaments.filter(
    (t) => t.status === "finished" && t.countsPoints && t.semester === semester,
  )) {
    const table = standings(t);
    const eligible = table.filter((r) => !isGuest(r.playerId, r.guest));
    const isKnockout = tournamentFormat(t) === "knockout";
    eligible.forEach((r, i) => {
      const row = totals.get(r.playerId) ?? {
        playerId: r.playerId,
        name: playerById.get(r.playerId)?.name ?? r.name,
        points: 0,
        events: 0,
        wins: 0,
        places: [],
        medals: { gold: 0, silver: 0, bronze: 0 },
      };
      const eligibleRank =
        isKnockout && r.tied
          ? eligible.findIndex((x) => x.rank === r.rank) + 1
          : i + 1;
      if (isKnockout && r.tied) {
        const start = eligibleRank - 1;
        const groupSize = eligible.filter((x) => x.rank === r.rank).length;
        let sum = 0;
        for (let k = start; k < start + groupSize; k++) sum += F1[k] ?? 0;
        row.points += Math.round((sum / groupSize) * 10) / 10;
      } else {
        row.points += F1[i] ?? 0;
      }
      row.events++;
      row.wins += r.rank === 1 && !r.tied ? 1 : 0;
      row.places.push(eligibleRank);
      // Medals always reflect actual tournament finishing rank (including guests).
      if (r.rank === 1) row.medals.gold++;
      else if (r.rank === 2) row.medals.silver++;
      else if (r.rank === 3) row.medals.bronze++;
      totals.set(r.playerId, row);
    });
  }
  const compare = (
    a: typeof totals extends Map<string, infer T> ? T : never,
    b: typeof totals extends Map<string, infer T> ? T : never,
  ) => {
    if (a.points !== b.points) return b.points - a.points;
    for (let place = 1; place <= 200; place++) {
      const diff =
        b.places.filter((x) => x === place).length -
        a.places.filter((x) => x === place).length;
      if (diff) return diff;
    }
    return 0;
  };
  const rows = [...totals.values()].sort(
    (a, b) => compare(a, b) || a.name.localeCompare(b.name, "tr"),
  );
  return rows.map((row, i) => ({
    ...row,
    rank: rows.findIndex((x) => compare(x, row) === 0) + 1,
    tied: rows.some((x, j) => i !== j && compare(x, row) === 0),
  }));
}

export interface PlayerLeaderboardMovement {
  rank: number;
  previousRank: number | null;
  rankDelta: number | null;
  lastTournamentName: string | null;
  lastChange: RatingChange | null;
  isInitialUnrated: boolean;
}

// Computes each active player's current leaderboard rank, rank change relative
// to right before the most recently finalized rated tournament, and their
// rating delta from that tournament.
export function playerLeaderboardMovements(
  state: PublicState,
): Map<string, PlayerLeaderboardMovement> {
  const active = state.players.filter((p) => !p.archivedAt);
  const currentOrder = [...active].sort(
    (a, b) =>
      effectiveRating(b, state.policy.reference) -
        effectiveRating(a, state.policy.reference) ||
      a.name.localeCompare(b.name, "tr"),
  );

  const latestRated = [...state.tournaments]
    .filter((t) => t.status === "finished" && t.countsRating && t.finalizedAt)
    .sort((a, b) => b.finalizedAt!.localeCompare(a.finalizedAt!))[0];

  const changeById = new Map<string, RatingChange>(
    (latestRated?.ratingChanges ?? []).map((c) => [c.playerId, c]),
  );
  const entryById = new Map(
    (latestRated?.entries ?? []).map((e) => [e.playerId, e]),
  );

  const prevRankById = new Map<string, number>();
  if (latestRated) {
    const prevPool = active.filter(
      (p) =>
        changeById.has(p.id) ||
        entryById.has(p.id) ||
        p.createdAt <= latestRated.finalizedAt!,
    );
    const prevRatingOf = (p: Player) => {
      const c = changeById.get(p.id);
      const prevItu = c ? c.before : p.itu;
      const official = entryById.get(p.id)?.official ?? p.official;
      return effectiveRating(
        { itu: prevItu, official },
        state.policy.reference,
      );
    };
    const prevOrder = [...prevPool].sort(
      (a, b) =>
        prevRatingOf(b) - prevRatingOf(a) || a.name.localeCompare(b.name, "tr"),
    );
    prevOrder.forEach((p, idx) => prevRankById.set(p.id, idx + 1));
  }

  const out = new Map<string, PlayerLeaderboardMovement>();
  currentOrder.forEach((p, idx) => {
    const rank = idx + 1;
    const previousRank = prevRankById.get(p.id) ?? null;
    const rankDelta = previousRank !== null ? previousRank - rank : null;
    const lastChange = changeById.get(p.id) ?? null;
    const entry = entryById.get(p.id);
    const isInitialUnrated = Boolean(
      lastChange &&
        lastChange.before === null &&
        lastChange.after !== null &&
        (entry?.official ?? p.official) === null,
    );
    out.set(p.id, {
      rank,
      previousRank,
      rankDelta,
      lastTournamentName: latestRated?.name ?? null,
      lastChange,
      isInitialUnrated,
    });
  });
  return out;
}
