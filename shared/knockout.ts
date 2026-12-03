import {
  scoreOf,
  type BracketSection,
  type Entry,
  type Game,
  type KnockoutStyle,
  type MatchFormat,
  type MatchLeg,
  type Result,
  type TiebreakResult,
  type Tournament,
} from "./types.js";

export const KNOCKOUT_ENGINE = "FIDE Dünya Kupası · Sabit Eleme Ağacı";
export const KNOCKOUT_SIZES = [4, 8, 16, 32, 64, 128, 256] as const;

export function isPowerOfTwo(n: number): boolean {
  return Number.isInteger(n) && n >= 2 && (n & (n - 1)) === 0;
}

export interface SlotPlayer {
  playerId: string;
  // Effective bracket seed x: starts at initial seed number and inherits
  // min(xA, xB) on every win, guaranteeing next opponent is always N + 1 - x.
  seed: number;
}

export interface MatchScoreSummary {
  scoreA: number;
  scoreB: number;
  legsCompleted: number;
  totalLegs: number;
  allLegsDone: boolean;
  needsTiebreak: boolean;
  result: Result | null;
  winnerId: string | null;
  loserId: string | null;
}

export interface BracketNode {
  matchId: string;
  bracket: BracketSection;
  roundIndex: number; // 0-based within its bracket section
  matchIndex: number; // 0-based within its round
  waveNumber: number; // 1-based tournament round/wave
  slotA: SlotPlayer | null;
  slotB: SlotPlayer | null;
  labelA?: string;
  labelB?: string;
  game: Game | null;
  status: "done" | "live" | "pending" | "phantom";
  winner: SlotPlayer | null;
  loser: SlotPlayer | null;
}

export interface BracketColumn {
  title: string;
  waveNumber: number;
  bracket: BracketSection;
  nodes: BracketNode[];
}

export interface BracketViewModel {
  style: KnockoutStyle;
  bracketSize: number;
  winners: BracketColumn[];
  losers: BracketColumn[];
  thirdPlace: BracketNode | null;
  grandFinal: BracketNode | null;
  grandFinalReset: BracketNode | null;
  needsReset: boolean;
  complete: boolean;
  championId: string | null;
  runnerUpId: string | null;
}

export function bracketSizeFor(playerCount: number): number {
  let size = 2;
  const target = Math.max(2, playerCount);
  while (size < target) size *= 2;
  return size;
}

// Canonical fixed-bracket seed layout matching FIDE World Cup & N+1-x rule:
// size=2 -> [1, 2]
// size=4 -> [1, 4, 2, 3]
// size=8 -> [1, 8, 4, 5, 2, 7, 3, 6]
// Every adjacent pair (2i, 2i+1) sums to size+1, and its min seed forms bracketOrder(size/2).
export function bracketOrder(size: number): number[] {
  let order = [1, 2];
  while (order.length < size) {
    const nextSize = order.length * 2;
    const next: number[] = [];
    for (const seed of order) next.push(seed, nextSize + 1 - seed);
    order = next;
  }
  return order;
}

export function plannedRoundsFor(
  playerCount: number,
  style: KnockoutStyle,
): number {
  const k = Math.round(Math.log2(bracketSizeFor(playerCount)));
  if (style === "single") return k;
  return k === 1 ? 2 : 2 * k;
}

export function expectedLegsCount(matchFormat: MatchFormat): number {
  return matchFormat === "two-game" ? 2 : 1;
}

export function stageNameForSize(remainingSize: number): string {
  if (remainingSize <= 2) return "Final";
  if (remainingSize === 4) return "Yarı Final";
  if (remainingSize === 8) return "Çeyrek Final";
  return `Son ${remainingSize}`;
}

export function singleElimRoundLabel(
  bracketSize: number,
  waveNumber: number,
  thirdPlaceMatch: boolean,
): string {
  const remaining = Math.max(2, Math.round(bracketSize / 2 ** (waveNumber - 1)));
  if (remaining === 2 && thirdPlaceMatch && bracketSize >= 4)
    return "Final ve 3.’lük Maçı";
  return stageNameForSize(remaining);
}

export function doubleElimWaveLabel(
  bracketSize: number,
  waveNumber: number,
): string {
  const k = Math.round(Math.log2(bracketSize));
  if (k === 1) {
    if (waveNumber === 1) return "Üst Grup Finali";
    if (waveNumber === 2) return "Büyük Final";
    return "Büyük Final (Rövanş)";
  }
  if (waveNumber === 1) return `Üst Grup (${stageNameForSize(bracketSize)})`;
  if (waveNumber === 2 * k) return "Büyük Final";
  if (waveNumber === 2 * k + 1) return "Büyük Final (Rövanş)";
  if (waveNumber === 2 * k - 1) return "Alt Grup Finali";
  if (waveNumber === 2 * k - 2) return "Üst Grup Finali · Alt Grup Yarı Finali";
  if (waveNumber % 2 === 0) {
    const j = waveNumber / 2;
    const wbRemaining = Math.round(bracketSize / 2 ** j);
    const lbRound = 2 * j - 1;
    return `Üst Grup (${stageNameForSize(wbRemaining)}) & Alt Grup ${lbRound}. Tur`;
  }
  const j = (waveNumber - 1) / 2;
  const lbRound = 2 * j;
  return `Alt Grup ${lbRound}. Tur`;
}

export function losersRoundTitle(bracketSize: number, lbRound: number): string {
  const k = Math.round(Math.log2(bracketSize));
  const totalLb = 2 * k - 2;
  if (lbRound === totalLb) return "Alt Grup Finali";
  if (lbRound === totalLb - 1) return "Alt Grup Yarı Finali";
  return `Alt Grup ${lbRound}. Tur`;
}

export function winnersRoundTitle(
  bracketSize: number,
  wbRound: number,
  style: KnockoutStyle,
): string {
  const remaining = Math.max(2, Math.round(bracketSize / 2 ** (wbRound - 1)));
  if (style === "single") return stageNameForSize(remaining);
  if (remaining === 2) return "Üst Grup Finali";
  if (remaining === 4) return "Üst Grup Yarı Finali";
  if (remaining === 8) return "Üst Grup Çeyrek Finali";
  return `Üst Grup · Son ${remaining}`;
}

export function bracketSectionLabel(section?: BracketSection): string {
  switch (section) {
    case "winners":
      return "Üst Grup";
    case "losers":
      return "Alt Grup";
    case "final":
      return "Büyük Final";
    case "reset":
      return "Final Rövanşı";
    case "third":
      return "3.’lük Maçı";
    default:
      return "";
  }
}

export function initialLegs(
  whiteId: string,
  blackId: string,
  matchFormat: MatchFormat,
): MatchLeg[] {
  if (matchFormat === "two-game") {
    return [
      { white: whiteId, black: blackId, result: null },
      { white: blackId, black: whiteId, result: null },
    ];
  }
  return [{ white: whiteId, black: blackId, result: null }];
}

export function resolveKnockoutMatch(
  whiteId: string,
  blackId: string,
  matchFormat: MatchFormat,
  legs: MatchLeg[] | undefined,
  tiebreak: TiebreakResult | null | undefined,
): MatchScoreSummary {
  const totalLegs = expectedLegsCount(matchFormat);
  const normalizedLegs = legs ?? initialLegs(whiteId, blackId, matchFormat);
  let scoreA = 0;
  let scoreB = 0;
  let legsCompleted = 0;

  for (const leg of normalizedLegs) {
    if (!leg.result) continue;
    legsCompleted++;
    const aIsWhite = leg.white === whiteId;
    scoreA += scoreOf(leg.result, aIsWhite);
    scoreB += scoreOf(leg.result, !aIsWhite);
  }

  const allLegsDone =
    normalizedLegs.length === totalLegs && legsCompleted === totalLegs;

  if (!allLegsDone) {
    return {
      scoreA,
      scoreB,
      legsCompleted,
      totalLegs,
      allLegsDone: false,
      needsTiebreak: false,
      result: null,
      winnerId: null,
      loserId: null,
    };
  }

  if (normalizedLegs.every((l) => l.result === "--")) {
    return {
      scoreA: 0,
      scoreB: 0,
      legsCompleted,
      totalLegs,
      allLegsDone: true,
      needsTiebreak: false,
      result: "--",
      winnerId: null,
      loserId: null,
    };
  }

  const allForfeits = normalizedLegs.every(
    (l) => l.result === "+-" || l.result === "-+" || l.result === "--",
  );

  if (scoreA > scoreB) {
    return {
      scoreA,
      scoreB,
      legsCompleted,
      totalLegs,
      allLegsDone: true,
      needsTiebreak: false,
      result: allForfeits ? "+-" : "1-0",
      winnerId: whiteId,
      loserId: blackId,
    };
  }

  if (scoreB > scoreA) {
    return {
      scoreA,
      scoreB,
      legsCompleted,
      totalLegs,
      allLegsDone: true,
      needsTiebreak: false,
      result: allForfeits ? "-+" : "0-1",
      winnerId: blackId,
      loserId: whiteId,
    };
  }

  // Tied regular score (1-1 in two-game or 0.5-0.5 in single-game) -> Armageddon required.
  const winnerId =
    tiebreak && (tiebreak.winner === whiteId || tiebreak.winner === blackId)
      ? tiebreak.winner
      : null;
  const loserId = winnerId
    ? winnerId === whiteId
      ? blackId
      : whiteId
    : null;
  const result: Result | null = winnerId
    ? winnerId === whiteId
      ? "1-0"
      : "0-1"
    : null;

  return {
    scoreA,
    scoreB,
    legsCompleted,
    totalLegs,
    allLegsDone: true,
    needsTiebreak: true,
    result,
    winnerId,
    loserId,
  };
}

export function gameOutcome(g: Game): {
  done: boolean;
  winnerId: string | null;
  loserId: string | null;
  doubleForfeit: boolean;
} {
  if (!g.result)
    return { done: false, winnerId: null, loserId: null, doubleForfeit: false };
  if (g.result === "bye")
    return {
      done: true,
      winnerId: g.white,
      loserId: null,
      doubleForfeit: false,
    };
  if (g.result === "--" || g.result === "absent")
    return {
      done: true,
      winnerId: null,
      loserId: null,
      doubleForfeit: g.result === "--",
    };
  if (g.result === "1-0" || g.result === "+-")
    return {
      done: true,
      winnerId: g.white,
      loserId: g.black,
      doubleForfeit: false,
    };
  if (g.result === "0-1" || g.result === "-+")
    return {
      done: true,
      winnerId: g.black,
      loserId: g.white,
      doubleForfeit: false,
    };
  // Draw without tiebreak is incomplete in knockout.
  return { done: false, winnerId: null, loserId: null, doubleForfeit: false };
}

export function formatScoreHalf(score: number): string {
  const whole = Math.floor(score);
  const half = score - whole >= 0.25;
  if (whole === 0 && half) return "½";
  return half ? `${whole}½` : String(whole);
}

export function knockoutScoreText(
  g: Game,
  matchFormat: MatchFormat = "two-game",
): string {
  if (g.result === "bye") return "Bay";
  if (g.result === "absent") return "0";
  if (!g.black) return "Bay";
  if (g.result === "--") return "− – −";
  if (g.result === "+-" && (!g.legs || g.legs.every((l) => l.result === "+-" || l.result === "-+")))
    return "+ – −";
  if (g.result === "-+" && (!g.legs || g.legs.every((l) => l.result === "+-" || l.result === "-+")))
    return "− – +";

  if (g.legs && g.legs.length > 0) {
    const summary = resolveKnockoutMatch(
      g.white,
      g.black,
      matchFormat,
      g.legs,
      g.tiebreak,
    );
    if (summary.legsCompleted === 0 && !g.result) return "· · ·";
    const base = `${formatScoreHalf(summary.scoreA)} – ${formatScoreHalf(summary.scoreB)}`;
    if (summary.needsTiebreak) {
      if (summary.winnerId === g.white) return `${base} · Arm (B)`;
      if (summary.winnerId === g.black) return `${base} · Arm (S)`;
      return `${base} · Arm?`;
    }
    return base;
  }

  if (g.result === "1-0") return "1 – 0";
  if (g.result === "0-1") return "0 – 1";
  if (g.result === "1/2") return "½ – ½";
  return "· · ·";
}

// Anti-rematch mapping for Losers Bracket major drop-down rounds L_{2j} (j >= 1):
// Odd j -> full reverse; Even j -> reverse each half (identity when m <= 2).
function losersDropdownIndex(j: number, i: number, m: number): number {
  if (j % 2 === 1) return m - 1 - i;
  if (m <= 2) return i;
  const half = m / 2;
  return i < half ? half - 1 - i : m + half - 1 - i;
}

function buildInitialSlots(entries: Entry[], bracketSize: number): (SlotPlayer | null)[] {
  const sorted = [...entries].sort(
    (a, b) =>
      (a.number || Number.MAX_SAFE_INTEGER) -
        (b.number || Number.MAX_SAFE_INTEGER) ||
      b.seed - a.seed ||
      a.name.localeCompare(b.name, "tr"),
  );
  const bySeed = new Map<number, Entry>();
  sorted.forEach((e, idx) => bySeed.set(e.number > 0 ? e.number : idx + 1, e));
  return bracketOrder(bracketSize).map((seed) => {
    const entry = bySeed.get(seed);
    return entry ? { playerId: entry.playerId, seed } : null;
  });
}

function resolveNode(
  matchId: string,
  bracket: BracketSection,
  roundIndex: number,
  matchIndex: number,
  waveNumber: number,
  slotA: SlotPlayer | null,
  slotB: SlotPlayer | null,
  gamesByMatchId: Map<string, Game>,
  feedersComplete: boolean,
  labelA?: string,
  labelB?: string,
): BracketNode {
  const game = gamesByMatchId.get(matchId) ?? null;

  if (game) {
    const outcome = gameOutcome(game);
    if (!outcome.done) {
      return {
        matchId,
        bracket,
        roundIndex,
        matchIndex,
        waveNumber,
        slotA,
        slotB,
        labelA,
        labelB,
        game,
        status: "live",
        winner: null,
        loser: null,
      };
    }
    if (game.result === "bye") {
      const winner =
        slotA?.playerId === game.white
          ? slotA
          : slotB?.playerId === game.white
            ? slotB
            : { playerId: game.white, seed: game.slotA ?? 999 };
      return {
        matchId,
        bracket,
        roundIndex,
        matchIndex,
        waveNumber,
        slotA,
        slotB,
        labelA,
        labelB,
        game,
        status: "done",
        winner,
        loser: null,
      };
    }
    if (outcome.doubleForfeit || !outcome.winnerId) {
      return {
        matchId,
        bracket,
        roundIndex,
        matchIndex,
        waveNumber,
        slotA,
        slotB,
        labelA,
        labelB,
        game,
        status: "done",
        winner: null,
        loser: null,
      };
    }
    const inheritedSeed = Math.min(
      slotA?.seed ?? game.slotA ?? 999,
      slotB?.seed ?? game.slotB ?? 999,
    );
    const loserSlot =
      slotA?.playerId === outcome.loserId
        ? slotA
        : slotB?.playerId === outcome.loserId
          ? slotB
          : outcome.loserId
            ? {
                playerId: outcome.loserId,
                seed:
                  outcome.loserId === game.white
                    ? (game.slotA ?? 999)
                    : (game.slotB ?? 999),
              }
            : null;
    return {
      matchId,
      bracket,
      roundIndex,
      matchIndex,
      waveNumber,
      slotA,
      slotB,
      labelA,
      labelB,
      game,
      status: "done",
      winner: { playerId: outcome.winnerId, seed: inheritedSeed },
      loser: loserSlot,
    };
  }

  // No game generated yet for this node.
  if (feedersComplete && !slotA && !slotB) {
    return {
      matchId,
      bracket,
      roundIndex,
      matchIndex,
      waveNumber,
      slotA: null,
      slotB: null,
      labelA,
      labelB,
      game: null,
      status: "phantom",
      winner: null,
      loser: null,
    };
  }

  return {
    matchId,
    bracket,
    roundIndex,
    matchIndex,
    waveNumber,
    slotA,
    slotB,
    labelA,
    labelB,
    game: null,
    status: "pending",
    winner: null,
    loser: null,
  };
}

export function buildBracketViewModel(t: Tournament): BracketViewModel {
  const config = t.knockout ?? {
    style: "single" as const,
    matchFormat: "two-game" as const,
    thirdPlaceMatch: true,
    bracketSize: bracketSizeFor(t.entries.length),
  };
  const bracketSize =
    config.bracketSize > 0
      ? config.bracketSize
      : bracketSizeFor(t.entries.length);
  const k = Math.round(Math.log2(bracketSize));

  const gamesByMatchId = new Map<string, Game>();
  for (const r of t.rounds) {
    for (const g of r.games) {
      if (g.matchId) gamesByMatchId.set(g.matchId, g);
    }
  }

  const r1Slots = buildInitialSlots(t.entries, bracketSize);

  // Build Winners (or Single Elimination Main) rounds W1..Wk.
  const winnersCols: BracketColumn[] = [];
  for (let r = 1; r <= k; r++) {
    const count = bracketSize / 2 ** r;
    const waveNumber = config.style === "single" ? r : r === 1 ? 1 : 2 * (r - 1);
    const nodes: BracketNode[] = [];
    for (let i = 0; i < count; i++) {
      const matchId = `W${r}-${i}`;
      let slotA: SlotPlayer | null = null;
      let slotB: SlotPlayer | null = null;
      let feedersComplete = true;
      let labelA: string | undefined;
      let labelB: string | undefined;

      if (r === 1) {
        slotA = r1Slots[2 * i];
        slotB = r1Slots[2 * i + 1];
      } else {
        const prevA = winnersCols[r - 2].nodes[2 * i];
        const prevB = winnersCols[r - 2].nodes[2 * i + 1];
        slotA = prevA.winner;
        slotB = prevB.winner;
        feedersComplete =
          (prevA.status === "done" || prevA.status === "phantom") &&
          (prevB.status === "done" || prevB.status === "phantom");
      }

      const section: BracketSection =
        config.style === "single" && r === k ? "final" : "winners";
      nodes.push(
        resolveNode(
          matchId,
          section,
          r - 1,
          i,
          waveNumber,
          slotA,
          slotB,
          gamesByMatchId,
          feedersComplete,
          labelA,
          labelB,
        ),
      );
    }
    winnersCols.push({
      title: winnersRoundTitle(bracketSize, r, config.style),
      waveNumber,
      bracket: config.style === "single" && r === k ? "final" : "winners",
      nodes,
    });
  }

  if (config.style === "single") {
    let thirdPlace: BracketNode | null = null;
    if (config.thirdPlaceMatch && k >= 2) {
      const semiA = winnersCols[k - 2].nodes[0];
      const semiB = winnersCols[k - 2].nodes[1];
      const feedersComplete =
        (semiA.status === "done" || semiA.status === "phantom") &&
        (semiB.status === "done" || semiB.status === "phantom");
      thirdPlace = resolveNode(
        "3RD",
        "third",
        k - 1,
        0,
        k,
        semiA.loser,
        semiB.loser,
        gamesByMatchId,
        feedersComplete,
        "Yarı Final 1 kaybedeni",
        "Yarı Final 2 kaybedeni",
      );
    }
    const finalNode = winnersCols[k - 1].nodes[0];
    const finalDone =
      finalNode.status === "done" || finalNode.status === "phantom";
    const thirdDone =
      !thirdPlace ||
      thirdPlace.status === "done" ||
      thirdPlace.status === "phantom";
    const complete = t.rounds.length >= k && finalDone && thirdDone;

    return {
      style: "single",
      bracketSize,
      winners: winnersCols,
      losers: [],
      thirdPlace,
      grandFinal: finalNode,
      grandFinalReset: null,
      needsReset: false,
      complete,
      championId: finalNode.winner?.playerId ?? null,
      runnerUpId: finalNode.loser?.playerId ?? null,
    };
  }

  // Double Elimination Losers Bracket L1..L_{2k-2} (when k >= 2).
  const losersCols: BracketColumn[] = [];
  if (k >= 2) {
    const totalLb = 2 * k - 2;
    for (let l = 1; l <= totalLb; l++) {
      const waveNumber = l + 1; // L1 in Wave 2, L2 in Wave 3, ..., L_{2k-2} in Wave 2k-1
      const nodes: BracketNode[] = [];
      if (l === 1) {
        const count = bracketSize / 4;
        for (let i = 0; i < count; i++) {
          const wA = winnersCols[0].nodes[2 * i];
          const wB = winnersCols[0].nodes[2 * i + 1];
          const feedersComplete =
            (wA.status === "done" || wA.status === "phantom") &&
            (wB.status === "done" || wB.status === "phantom");
          nodes.push(
            resolveNode(
              `L1-${i}`,
              "losers",
              0,
              i,
              waveNumber,
              wA.loser,
              wB.loser,
              gamesByMatchId,
              feedersComplete,
              `ÜG 1. Tur M${2 * i + 1} kaybedeni`,
              `ÜG 1. Tur M${2 * i + 2} kaybedeni`,
            ),
          );
        }
      } else if (l % 2 === 1) {
        // Odd consolidation round: winners of L_{l-1} pair up.
        const prevCol = losersCols[l - 2];
        const count = prevCol.nodes.length / 2;
        for (let i = 0; i < count; i++) {
          const pA = prevCol.nodes[2 * i];
          const pB = prevCol.nodes[2 * i + 1];
          const feedersComplete =
            (pA.status === "done" || pA.status === "phantom") &&
            (pB.status === "done" || pB.status === "phantom");
          nodes.push(
            resolveNode(
              `L${l}-${i}`,
              "losers",
              l - 1,
              i,
              waveNumber,
              pA.winner,
              pB.winner,
              gamesByMatchId,
              feedersComplete,
            ),
          );
        }
      } else {
        // Even drop-down round L_{2j}: winners of L_{2j-1} vs losers of W_{j+1}.
        const j = l / 2;
        const prevLbCol = losersCols[l - 2];
        const wbCol = winnersCols[j]; // W_{j+1} is at index j
        const count = prevLbCol.nodes.length;
        for (let i = 0; i < count; i++) {
          const lbNode = prevLbCol.nodes[i];
          const wbIdx = losersDropdownIndex(j, i, count);
          const wbNode = wbCol.nodes[wbIdx];
          const feedersComplete =
            (lbNode.status === "done" || lbNode.status === "phantom") &&
            (wbNode.status === "done" || wbNode.status === "phantom");
          nodes.push(
            resolveNode(
              `L${l}-${i}`,
              "losers",
              l - 1,
              i,
              waveNumber,
              lbNode.winner,
              wbNode.loser,
              gamesByMatchId,
              feedersComplete,
              undefined,
              `${wbCol.title} kaybedeni`,
            ),
          );
        }
      }
      losersCols.push({
        title: losersRoundTitle(bracketSize, l),
        waveNumber,
        bracket: "losers",
        nodes,
      });
    }
  }

  // Grand Final (Wave 2k, or Wave 2 when k=1)
  const gfWave = k === 1 ? 2 : 2 * k;
  const wbFinalNode = winnersCols[k - 1].nodes[0];
  const lbFinalNode = k >= 2 ? losersCols[losersCols.length - 1].nodes[0] : null;
  const wbChamp = wbFinalNode.winner;
  const lbChamp = k === 1 ? wbFinalNode.loser : (lbFinalNode?.winner ?? null);
  const gfFeedersDone =
    (wbFinalNode.status === "done" || wbFinalNode.status === "phantom") &&
    (!lbFinalNode ||
      lbFinalNode.status === "done" ||
      lbFinalNode.status === "phantom");

  const grandFinal = resolveNode(
    "GF",
    "final",
    0,
    0,
    gfWave,
    wbChamp,
    lbChamp,
    gamesByMatchId,
    gfFeedersDone,
    "Üst Grup Şampiyonu",
    "Alt Grup Şampiyonu",
  );

  // Bracket Reset: triggered iff GF finished, both champs existed, and LB champ won GF!
  const needsReset =
    grandFinal.status === "done" &&
    !!wbChamp &&
    !!lbChamp &&
    grandFinal.winner?.playerId === lbChamp.playerId;

  const grandFinalReset = needsReset
    ? resolveNode(
        "GF-R",
        "reset",
        1,
        0,
        gfWave + 1,
        wbChamp,
        lbChamp,
        gamesByMatchId,
        true,
        "Üst Grup Şampiyonu (1 mağlubiyet)",
        "Alt Grup Şampiyonu (1 mağlubiyet)",
      )
    : null;

  const complete = needsReset
    ? grandFinalReset!.status === "done"
    : grandFinal.status === "done" ||
      (t.rounds.length >= gfWave && grandFinal.status === "phantom");

  const decidingNode =
    needsReset && grandFinalReset?.status === "done"
      ? grandFinalReset
      : grandFinal;

  return {
    style: "double",
    bracketSize,
    winners: winnersCols,
    losers: losersCols,
    thirdPlace: null,
    grandFinal,
    grandFinalReset,
    needsReset,
    complete,
    championId: complete ? (decidingNode.winner?.playerId ?? null) : null,
    runnerUpId: complete ? (decidingNode.loser?.playerId ?? null) : null,
  };
}

export function needsGrandFinalReset(t: Tournament): boolean {
  if (!t.knockout || t.knockout.style !== "double") return false;
  const vm = buildBracketViewModel(t);
  return vm.needsReset && !vm.grandFinalReset?.game;
}

export function isKnockoutComplete(t: Tournament): boolean {
  if (!t.knockout || t.rounds.length === 0) return false;
  const vm = buildBracketViewModel(t);
  return vm.complete;
}

export function activeKnockoutPlayers(t: Tournament): Set<string> {
  const eliminated = new Set<string>();
  const losses = new Map<string, number>();
  const maxLosses = t.knockout?.style === "double" ? 2 : 1;

  for (const r of t.rounds) {
    for (const g of r.games) {
      if (g.bracket === "third") continue;
      const out = gameOutcome(g);
      if (!out.done) continue;
      if (out.doubleForfeit) {
        if (g.white) eliminated.add(g.white);
        if (g.black) eliminated.add(g.black);
      } else if (out.loserId) {
        const count = (losses.get(out.loserId) ?? 0) + 1;
        losses.set(out.loserId, count);
        if (count >= maxLosses) eliminated.add(out.loserId);
      }
    }
  }
  return new Set(
    t.entries
      .filter((e) => !eliminated.has(e.playerId))
      .map((e) => e.playerId),
  );
}

// FIDE World Cup color allocation:
// - Round 1: odd higher-seed slots get t.initialColor, even higher-seed slots get opposite.
// - Subsequent rounds: balance cumulative White-Black differential (or Game 1 colors in two-game),
//   then avoid repeating previous Game 1 color, then alternate by round/slot parity.
function assignKnockoutColors(
  t: Tournament,
  slotA: SlotPlayer,
  slotB: SlotPlayer,
  waveNumber: number,
): { white: SlotPlayer; black: SlotPlayer } {
  const high = slotA.seed <= slotB.seed ? slotA : slotB;
  const low = high === slotA ? slotB : slotA;

  if (waveNumber === 1) {
    const highGetsWhite =
      high.seed % 2 === 1 ? t.initialColor === "w" : t.initialColor === "b";
    return highGetsWhite
      ? { white: high, black: low }
      : { white: low, black: high };
  }

  // Track Game 1 color history for both players across earlier played matches.
  const stats = (id: string) => {
    let whites = 0;
    let blacks = 0;
    let last: "w" | "b" | null = null;
    for (const r of t.rounds) {
      for (const g of r.games) {
        if (!g.black || g.result === "bye" || g.result === "absent") continue;
        if (g.white === id) {
          whites++;
          last = "w";
        } else if (g.black === id) {
          blacks++;
          last = "b";
        }
      }
    }
    return { diff: whites - blacks, last };
  };

  const sHigh = stats(high.playerId);
  const sLow = stats(low.playerId);

  if (sHigh.diff !== sLow.diff) {
    return sHigh.diff < sLow.diff
      ? { white: high, black: low }
      : { white: low, black: high };
  }
  if (sHigh.last !== sLow.last) {
    if (sHigh.last === "b") return { white: high, black: low };
    if (sLow.last === "b") return { white: low, black: high };
  }
  // Tie-breaker: alternate based on waveNumber + high.seed + initialColor.
  const parity = (waveNumber + high.seed) % 2 === 0;
  const highGetsWhite = t.initialColor === "w" ? parity : !parity;
  return highGetsWhite
    ? { white: high, black: low }
    : { white: low, black: high };
}

export function pairKnockout(t: Tournament): {
  games: Game[];
  trf: string;
  engine: string;
  label: string;
} {
  const config = t.knockout;
  if (!config) throw new Error("Eleme turnuvası ayarları eksik.");

  const vm = buildBracketViewModel(t);
  if (vm.complete) throw new Error("Turnuvanın tüm maçları tamamlandı.");

  const nextWave = t.rounds.length + 1;
  const withdrawnSet = new Set(
    t.entries.filter((e) => e.withdrawn).map((e) => e.playerId),
  );

  // Collect all nodes belonging to nextWave.
  const waveNodes: BracketNode[] = [];
  for (const col of vm.winners) {
    if (col.waveNumber === nextWave) waveNodes.push(...col.nodes);
  }
  for (const col of vm.losers) {
    if (col.waveNumber === nextWave) waveNodes.push(...col.nodes);
  }
  if (vm.thirdPlace && vm.thirdPlace.waveNumber === nextWave) {
    waveNodes.push(vm.thirdPlace);
  }
  if (
    vm.style === "double" &&
    vm.grandFinal &&
    vm.grandFinal.waveNumber === nextWave
  ) {
    waveNodes.push(vm.grandFinal);
  }
  if (
    vm.style === "double" &&
    vm.grandFinalReset &&
    vm.grandFinalReset.waveNumber === nextWave
  ) {
    waveNodes.push(vm.grandFinalReset);
  }

  const playedGames: Game[] = [];
  const byeGames: Game[] = [];

  for (const node of waveNodes) {
    if (node.status === "phantom") continue;
    const a = node.slotA;
    const b = node.slotB;

    if (!a && !b) continue; // Phantom empty slot (e.g. double bye or double forfeit)

    if (a && !b) {
      byeGames.push({
        board: 0,
        white: a.playerId,
        black: null,
        result: "bye",
        matchId: node.matchId,
        bracket: node.bracket,
        slotA: a.seed,
      });
      continue;
    }

    if (!a && b) {
      byeGames.push({
        board: 0,
        white: b.playerId,
        black: null,
        result: "bye",
        matchId: node.matchId,
        bracket: node.bracket,
        slotA: b.seed,
      });
      continue;
    }

    // Both players present!
    const { white, black } = assignKnockoutColors(t, a!, b!, nextWave);
    const legs = initialLegs(white.playerId, black.playerId, config.matchFormat);
    const whiteWithdrawn = withdrawnSet.has(white.playerId);
    const blackWithdrawn = withdrawnSet.has(black.playerId);

    let result: Result | null = null;
    if (whiteWithdrawn && blackWithdrawn) {
      result = "--";
      legs.forEach((l) => {
        l.result = "--";
      });
    } else if (whiteWithdrawn) {
      result = "-+";
      legs.forEach((l) => {
        l.result = l.white === white.playerId ? "-+" : "+-";
      });
    } else if (blackWithdrawn) {
      result = "+-";
      legs.forEach((l) => {
        l.result = l.white === white.playerId ? "+-" : "-+";
      });
    }

    playedGames.push({
      board: 0, // Assigned sequentially below
      white: white.playerId,
      black: black.playerId,
      result,
      matchId: node.matchId,
      bracket: node.bracket,
      slotA: white.seed,
      slotB: black.seed,
      legs,
      tiebreak: null,
    });
  }

  // Sort played boards: Final/Reset first, then Winners, then Third-place, then Losers;
  // within each section, sort by strongest effective seed (min(slotA, slotB)) ascending!
  const sectionOrder: Record<BracketSection, number> = {
    reset: 0,
    final: 1,
    winners: 2,
    third: 3,
    losers: 4,
  };
  playedGames.sort((a, b) => {
    const sA = sectionOrder[a.bracket ?? "winners"];
    const sB = sectionOrder[b.bracket ?? "winners"];
    if (sA !== sB) return sA - sB;
    const minA = Math.min(a.slotA ?? 999, a.slotB ?? 999);
    const minB = Math.min(b.slotA ?? 999, b.slotB ?? 999);
    return minA - minB;
  });
  playedGames.forEach((g, i) => {
    g.board = i + 1;
  });

  // Sort byes by seed ascending (board stays 0 so physical tables stay contiguous 1..K).
  byeGames.sort((a, b) => (a.slotA ?? 999) - (b.slotA ?? 999));

  const label =
    config.style === "single"
      ? singleElimRoundLabel(vm.bracketSize, nextWave, config.thirdPlaceMatch)
      : doubleElimWaveLabel(vm.bracketSize, nextWave);

  return {
    games: [...playedGames, ...byeGames],
    trf: "",
    engine: KNOCKOUT_ENGINE,
    label,
  };
}
