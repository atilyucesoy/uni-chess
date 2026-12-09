import type { Entry, Game, Tournament } from "./types.js";

export const ROUND_ROBIN_ENGINE = "FIDE Berger · Döner Turnuva";
export const MAX_ROUND_ROBIN_PLAYERS = 32;

export interface ScheduledMatch {
  board: number;
  white: string;
  black: string;
}

export interface ScheduledRound {
  number: number;
  cycle: 1 | 2;
  label: string;
  matches: ScheduledMatch[];
  byePlayerId: string | null;
}

export function roundRobinRoundsFor(
  playerCount: number,
  doubleRound: boolean,
): number {
  if (playerCount < 2) return 1;
  const single = playerCount % 2 === 0 ? playerCount - 1 : playerCount;
  return doubleRound ? single * 2 : single;
}

function orderedEntries(entries: Entry[]): Entry[] {
  return [...entries].sort(
    (a, b) =>
      (a.number || Number.MAX_SAFE_INTEGER) -
        (b.number || Number.MAX_SAFE_INTEGER) ||
      b.seed - a.seed ||
      a.name.localeCompare(b.name, "tr") ||
      a.playerId.localeCompare(b.playerId),
  );
}

// FIDE C.05 Berger Tables (circle method with step M/2):
// - Even M = N (or N+1 with a virtual BYE seat when N is odd).
// - Every pair of real players meets once in cycle 1 (and again with reversed
//   colors in cycle 2 if doubleRound is true).
// - Colors alternate strictly round-to-round so no player gets 3 consecutive
//   identical colors and White/Black counts differ by at most 1.
export function roundRobinSchedule(
  entries: Entry[],
  doubleRound: boolean,
  initialColor: "w" | "b" = "w",
): ScheduledRound[] {
  const sorted = orderedEntries(entries);
  const n = sorted.length;
  if (n < 2) return [];

  const hasBye = n % 2 === 1;
  const m = hasBye ? n + 1 : n;
  const half = m / 2;
  const ringSize = m - 1;
  // 1-indexed seat -> Entry | null (seat m is BYE when n is odd).
  const seat = (k: number): Entry | null => (k <= n ? sorted[k - 1] : null);

  const cycle1: ScheduledRound[] = [];

  for (let r = 0; r < ringSize; r++) {
    // Berger pivot advances by half each round modulo (m - 1).
    const pivot = ((r * half) % ringSize) + 1;
    // In standard Berger tables, the fixed seat m alternates White/Black each round.
    const fixedIsWhite = r % 2 === 1;

    const rawPairs: Array<[number, number]> = [];
    rawPairs.push(fixedIsWhite ? [m, pivot] : [pivot, m]);

    for (let k = 1; k < half; k++) {
      const a = ((pivot - 1 + k) % ringSize) + 1;
      const b = ((pivot - 1 - k + ringSize) % ringSize) + 1;
      // Alternating polarity along chords preserves FIDE Berger color balance.
      rawPairs.push(k % 2 === 1 ? [a, b] : [b, a]);
    }

    // Honor tournament initialColor draw: flip all colors globally when initialColor === "b".
    const flip = initialColor === "b";
    const matches: ScheduledMatch[] = [];
    let byePlayerId: string | null = null;

    for (const [wSeat, bSeat] of rawPairs) {
      const first = seat(flip ? bSeat : wSeat);
      const second = seat(flip ? wSeat : bSeat);
      if (!first && !second) continue;
      if (!first && second) {
        byePlayerId = second.playerId;
        continue;
      }
      if (first && !second) {
        byePlayerId = first.playerId;
        continue;
      }
      matches.push({
        board: matches.length + 1,
        white: first!.playerId,
        black: second!.playerId,
      });
    }

    cycle1.push({
      number: r + 1,
      cycle: 1,
      label: doubleRound ? `1. Devre · ${r + 1}. Tur` : `${r + 1}. Tur`,
      matches,
      byePlayerId,
    });
  }

  if (!doubleRound) return cycle1;

  const cycle2: ScheduledRound[] = cycle1.map((round, i) => ({
    number: ringSize + i + 1,
    cycle: 2,
    label: `2. Devre · ${i + 1}. Tur`,
    matches: round.matches.map((match) => ({
      board: match.board,
      white: match.black,
      black: match.white,
    })),
    byePlayerId: round.byePlayerId,
  }));

  return [...cycle1, ...cycle2];
}

export function pairRoundRobin(t: Tournament): {
  games: Game[];
  trf: string;
  engine: string;
  label: string;
} {
  const doubleRound = t.roundRobin?.doubleRound ?? false;
  const schedule = roundRobinSchedule(t.entries, doubleRound, t.initialColor);
  const nextIndex = t.rounds.length;
  const scheduled = schedule[nextIndex];
  if (!scheduled) throw new Error("Planlanan tüm döner turnuva turları oynandı.");

  const withdrawn = new Set(
    t.entries.filter((e) => e.withdrawn).map((e) => e.playerId),
  );

  const games: Game[] = scheduled.matches.map((m) => {
    const wOut = withdrawn.has(m.white);
    const bOut = withdrawn.has(m.black);
    const result =
      wOut && bOut ? "--" : wOut ? "-+" : bOut ? "+-" : null;
    return {
      board: m.board,
      white: m.white,
      black: m.black,
      result,
    };
  });

  // In Round-Robin, an odd-field free round is worth 0 points (every player sits out once).
  if (scheduled.byePlayerId) {
    games.push({
      board: 0,
      white: scheduled.byePlayerId,
      black: null,
      result: "absent",
    });
  }

  return {
    games,
    trf: "",
    engine: ROUND_ROBIN_ENGINE,
    label: scheduled.label,
  };
}
