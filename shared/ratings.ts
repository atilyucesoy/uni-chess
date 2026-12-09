import {
  played,
  scoreOf,
  type PublicState,
  type State,
  type Tournament,
  type Policy,
  type Result,
} from "./types.js";

export function expected(a: number, b: number) {
  return 1 / (1 + 10 ** ((b - a) / 400));
}
export function initialPerformance(opponents: number[], score: number) {
  // Half a virtual win and loss keep perfect/zero scores finite. This is a
  // custom club estimator, NOT FIDE's initial-rating formula.
  const n = opponents.length;
  return Math.round(
    opponents.reduce((a, b) => a + b, 0) / n +
      400 * Math.log10((score + 0.5) / (n - score + 0.5)),
  );
}
export type RatingBaseline = ReadonlyMap<
  string,
  Readonly<{ rating: number | null; games: number }>
>;

export function rebuildRatings(
  state: State,
  replacePolicy?: Policy,
  baseline?: RatingBaseline,
) {
  const ratings = new Map(
    state.players.map((p) => [
      p.id,
      {
        rating: baseline?.get(p.id)?.rating ?? null,
        games: baseline?.get(p.id)?.games ?? 0,
      },
    ]),
  );
  const events: (
    | { kind: "tournament"; at: string; t: Tournament }
    | { kind: "override"; at: string; playerId: string; value: number }
  )[] = [
    ...state.tournaments
      .filter((t) => t.status === "finished" && t.countsRating)
      .map((t) => ({ kind: "tournament" as const, at: t.finalizedAt!, t })),
    ...state.overrides.map((o) => ({ ...o, kind: "override" as const })),
  ];
  events.sort((a, b) => a.at.localeCompare(b.at));
  for (const event of events) {
    if (event.kind === "override") {
      ratings.get(event.playerId)!.rating = event.value;
      continue;
    }
    const t = event.t;
    if (replacePolicy) t.policy = { ...replacePolicy };
    const policy = t.policy;
    const starts = new Map(
      t.entries.map((e) => [
        e.playerId,
        ratings.get(e.playerId)!.rating ?? e.official ?? policy.reference,
      ]),
    );
    t.ratingChanges = t.entries.map((e) => {
      const current = ratings.get(e.playerId)!;
      const games = t.rounds
        .flatMap((r) =>
          r.games.flatMap(
            (g): { white: string; black: string | null; result: Result | null }[] =>
              g.legs ?? [g],
          ),
        )
        .filter(
          (g) =>
            played(g.result) &&
            (g.white === e.playerId || g.black === e.playerId),
        );
      const before = current.rating;
      const opponents = games.map((g) =>
        starts.get(g.white === e.playerId ? g.black! : g.white)!,
      );
      const score = games.reduce(
        (s, g) => s + scoreOf(g.result, g.white === e.playerId),
        0,
      );
      if (games.length) {
        if (
          before === null &&
          e.official === null &&
          policy.initialMethod === "performance"
        ) {
          current.rating = initialPerformance(opponents, score);
          if (policy.initialPerformanceCapEnabled)
            current.rating = Math.min(
              current.rating,
              policy.initialPerformanceCap ?? 1900,
            );
        } else {
          const start = starts.get(e.playerId)!;
          const delta = games.reduce(
            (sum, g, i) =>
              sum +
              (current.games + i < policy.provisionalGames
                ? policy.provisionalK
                : policy.establishedK) *
                (scoreOf(g.result, g.white === e.playerId) -
                  expected(start, opponents[i])),
            0,
          );
          current.rating = Math.round(start + delta);
        }
        current.rating = Math.max(100, Math.min(3500, current.rating));
      }
      current.games += games.length;
      return {
        playerId: e.playerId,
        before,
        after: current.rating,
        delta:
          current.rating === null
            ? null
            : current.rating - (before ?? e.official ?? current.rating),
        games: games.length,
      };
    });
  }
  for (const p of state.players) {
    const r = ratings.get(p.id)!;
    p.itu = r.rating;
    p.games = r.games;
  }
}


export interface PlayerGameHistoryRow {
  round: number;
  roundLabel?: string;
  legIndex?: number;
  opponentId: string | null;
  opponentName: string;
  opponentRating: number | null;
  color: "w" | "b" | null;
  result: Result | null;
  score: number;
  scoreText: string;
  eloDelta: number | null;
  initialPerformance: boolean;
  armageddon?: "win" | "loss";
}

// Computes a player's per-game opponent, score, and exact Elo contribution for
// every finished tournament, matching rebuildRatings() (including provisional K
// transitions and recorded ratingChanges.before values).
export function playerTournamentGameHistory(
  state: PublicState,
  playerId: string,
): Map<string, PlayerGameHistoryRow[]> {
  const finished = state.tournaments
    .filter(
      (t) =>
        t.status === "finished" &&
        t.entries.some((e) => e.playerId === playerId),
    )
    .sort((a, b) => (a.finalizedAt ?? "").localeCompare(b.finalizedAt ?? ""));

  const result = new Map<string, PlayerGameHistoryRow[]>();
  let cumulativeRatedGames = 0;

  for (const t of finished) {
    const myEntry = t.entries.find((e) => e.playerId === playerId)!;
    const myChange = t.ratingChanges.find((c) => c.playerId === playerId);
    const policy = t.policy;
    const isInitialPerf =
      t.countsRating &&
      myChange !== undefined &&
      myChange.before === null &&
      myEntry.official === null &&
      policy.initialMethod === "performance";

    const startRatingOf = (pid: string): number => {
      const entry = t.entries.find((e) => e.playerId === pid);
      const change = t.ratingChanges.find((c) => c.playerId === pid);
      return (
        change?.before ??
        entry?.itu ??
        entry?.official ??
        policy.reference
      );
    };

    const myStart = startRatingOf(playerId);
    let ratedGameIdx = 0;
    const rows: PlayerGameHistoryRow[] = [];

    for (const r of t.rounds) {
      const g = r.games.find(
        (x) => x.white === playerId || x.black === playerId,
      );
      if (!g) {
        if (r.number < (myEntry.joinedRound ?? 1)) {
          rows.push({
            round: r.number,
            roundLabel: r.label,
            opponentId: null,
            opponentName: "Geç katılım",
            opponentRating: null,
            color: null,
            result: "absent",
            score: 0,
            scoreText: "0",
            eloDelta: null,
            initialPerformance: false,
          });
        }
        continue;
      }

      if (!g.black) {
        const isBye = g.result === "bye";
        rows.push({
          round: r.number,
          roundLabel: r.label,
          opponentId: null,
          opponentName: isBye
            ? "Bay (Tur atladı)"
            : t.format === "round-robin"
              ? "Serbest tur"
              : "Oynamadı",
          opponentRating: null,
          color: null,
          result: g.result,
          score: isBye ? 1 : 0,
          scoreText: isBye ? "1" : "0",
          eloDelta: null,
          initialPerformance: false,
        });
        continue;
      }

      const legs = g.legs && g.legs.length > 0 ? g.legs : [g];
      const hasMultipleLegs = legs.length > 1;

      legs.forEach((leg, legIdx) => {
        const isWhite = leg.white === playerId;
        const oppId = isWhite ? leg.black! : leg.white;
        const oppEntry = t.entries.find((e) => e.playerId === oppId);
        const s = scoreOf(leg.result, isWhite);
        const oppStart = startRatingOf(oppId);
        const oppDisplayRating = t.countsRating
          ? (t.ratingChanges.find((c) => c.playerId === oppId)?.before ??
            oppEntry?.official ??
            null)
          : (oppEntry?.official ?? null);

        let eloDelta: number | null = null;
        if (t.countsRating && played(leg.result) && !isInitialPerf) {
          const k =
            cumulativeRatedGames + ratedGameIdx < policy.provisionalGames
              ? policy.provisionalK
              : policy.establishedK;
          const raw = k * (s - expected(myStart, oppStart));
          eloDelta = Math.round(raw * 10) / 10;
          ratedGameIdx++;
        } else if (t.countsRating && played(leg.result) && isInitialPerf) {
          ratedGameIdx++;
        }

        const scoreText =
          leg.result === "1/2"
            ? "½"
            : leg.result === "+-"
              ? isWhite
                ? "+"
                : "−"
              : leg.result === "-+"
                ? isWhite
                  ? "−"
                  : "+"
                : leg.result === "--"
                  ? "−"
                  : s === 1
                    ? "1"
                    : "0";

        const isLastLeg = legIdx === legs.length - 1;
        const armageddon =
          isLastLeg && g.tiebreak
            ? g.tiebreak.winner === playerId
              ? ("win" as const)
              : ("loss" as const)
            : undefined;

        rows.push({
          round: r.number,
          roundLabel: r.label,
          legIndex: hasMultipleLegs ? legIdx + 1 : undefined,
          opponentId: oppId,
          opponentName: oppEntry?.name ?? "—",
          opponentRating: oppDisplayRating,
          color: isWhite ? "w" : "b",
          result: leg.result,
          score: s,
          scoreText,
          eloDelta,
          initialPerformance: isInitialPerf && played(leg.result),
          armageddon,
        });
      });
    }

    if (t.countsRating) {
      cumulativeRatedGames += myChange?.games ?? ratedGameIdx;
    }
    result.set(t.id, rows);
  }

  return result;
}
