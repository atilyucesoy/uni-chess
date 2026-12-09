import { useMemo, useState } from "react";
import { CalendarDays, Grid3X3 } from "lucide-react";
import { scoreOf, type Result, type Tournament } from "../../shared/types";
import { standings } from "../../shared/standings";
import { roundRobinSchedule } from "../../shared/round-robin";

interface CellMatch {
  round: number;
  cycle: 1 | 2;
  color: "w" | "b";
  result: Result | null;
  played: boolean;
  scoreText: string;
  tone: "win" | "draw" | "loss" | "pending";
}

function shortColumnName(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 7);
  return `${parts[0].slice(0, 1)}. ${parts[parts.length - 1].slice(0, 7)}`;
}

function fmtScore(n: number): string {
  return n.toLocaleString("tr-TR", { maximumFractionDigits: 2 });
}

function cellResultInfo(
  result: Result | null,
  isWhite: boolean,
): { text: string; tone: "win" | "draw" | "loss" | "pending" } {
  if (!result) return { text: "·", tone: "pending" };
  if (result === "1/2") return { text: "½", tone: "draw" };
  if (result === "+-")
    return isWhite
      ? { text: "+", tone: "win" }
      : { text: "−", tone: "loss" };
  if (result === "-+")
    return isWhite
      ? { text: "−", tone: "loss" }
      : { text: "+", tone: "win" };
  if (result === "--") return { text: "−", tone: "loss" };
  const s = scoreOf(result, isWhite);
  return s === 1
    ? { text: "1", tone: "win" }
    : { text: "0", tone: "loss" };
}

export default function CrosstableView({
  t,
  openPlayer,
}: {
  t: Tournament;
  openPlayer: (id: string) => void;
}) {
  const [sortBy, setSortBy] = useState<"rank" | "seed">("rank");
  const [hoverCell, setHoverCell] = useState<{
    row: string;
    col: string;
  } | null>(null);

  const doubleRound = t.roundRobin?.doubleRound ?? false;
  const rows = useMemo(() => standings(t), [t]);
  const schedule = useMemo(
    () => roundRobinSchedule(t.entries, doubleRound, t.initialColor),
    [t.entries, doubleRound, t.initialColor],
  );

  const ordered = useMemo(() => {
    if (sortBy === "rank") return rows;
    return [...rows].sort((a, b) => a.number - b.number);
  }, [rows, sortBy]);

  const byId = useMemo(
    () => new Map(t.entries.map((e) => [e.playerId, e])),
    [t.entries],
  );

  // Build matrix: rowId -> colId -> CellMatch[] (1 item for single, 2 for double).
  const matrix = useMemo(() => {
    const map = new Map<string, Map<string, CellMatch[]>>();
    for (const e of t.entries) map.set(e.playerId, new Map());

    const pushCell = (rowId: string, colId: string, cell: CellMatch) => {
      const inner = map.get(rowId);
      if (!inner) return;
      const list = inner.get(colId) ?? [];
      list.push(cell);
      inner.set(colId, list);
    };

    // Index actual generated games by round number + pair key.
    const actualByRound = new Map<
      number,
      Map<string, { white: string; black: string; result: Result | null }>
    >();
    for (const r of t.rounds) {
      const m = new Map<
        string,
        { white: string; black: string; result: Result | null }
      >();
      for (const g of r.games) {
        if (!g.black) continue;
        m.set(`${g.white}:${g.black}`, {
          white: g.white,
          black: g.black,
          result: g.result,
        });
      }
      actualByRound.set(r.number, m);
    }

    for (const sr of schedule) {
      const actual = actualByRound.get(sr.number);
      for (const sm of sr.matches) {
        const g =
          actual?.get(`${sm.white}:${sm.black}`) ??
          actual?.get(`${sm.black}:${sm.white}`);
        const white = g?.white ?? sm.white;
        const black = g?.black ?? sm.black;
        const res = g?.result ?? null;
        const wInfo = cellResultInfo(res, true);
        const bInfo = cellResultInfo(res, false);
        pushCell(white, black, {
          round: sr.number,
          cycle: sr.cycle,
          color: "w",
          result: res,
          played: res !== null,
          scoreText: wInfo.text,
          tone: wInfo.tone,
        });
        pushCell(black, white, {
          round: sr.number,
          cycle: sr.cycle,
          color: "b",
          result: res,
          played: res !== null,
          scoreText: bInfo.text,
          tone: bInfo.tone,
        });
      }
    }

    return map;
  }, [t.entries, t.rounds, schedule]);

  if (t.entries.length < 2) {
    return (
      <div className="card padded">
        <p className="muted">
          Çapraz tablo ve tur çizelgesi en az 2 oyuncu kaydedildiğinde
          oluşturulur.
        </p>
      </div>
    );
  }

  const totalMatches = schedule.reduce((s, r) => s + r.matches.length, 0);
  const completedMatches = t.rounds.reduce(
    (s, r) => s + r.games.filter((g) => g.black && g.result).length,
    0,
  );

  return (
    <div className="crosstable-stack">
      <div className="card">
        <div className="crosstable-toolbar">
          <div className="crosstable-title">
            <Grid3X3 size={18} />
            <div>
              <h2>Çapraz tablo</h2>
              <small>
                {t.entries.length} oyuncu ·{" "}
                {doubleRound ? "Çift devre" : "Tek devre"} ({schedule.length}{" "}
                tur) · {completedMatches}/{totalMatches} maç tamamlandı
              </small>
            </div>
          </div>
          <div className="tabs">
            <button
              type="button"
              className={sortBy === "rank" ? "selected" : ""}
              onClick={() => setSortBy("rank")}
            >
              Sıralamaya göre
            </button>
            <button
              type="button"
              className={sortBy === "seed" ? "selected" : ""}
              onClick={() => setSortBy("seed")}
            >
              Başlangıç no.
            </button>
          </div>
        </div>

        <div className="table-wrap crosstable-wrap">
          <table className="crosstable-table">
            <thead>
              <tr>
                <th className="ct-rank-col">
                  {sortBy === "rank" ? "Sıra" : "No"}
                </th>
                <th className="ct-player-col">Oyuncu</th>
                {ordered.map((col, idx) => (
                  <th
                    key={col.playerId}
                    className={`ct-matrix-head${hoverCell?.col === col.playerId ? " ct-col-hover" : ""}`}
                    title={`${idx + 1}. ${col.name}`}
                  >
                    <span className="ct-head-num">{idx + 1}</span>
                    <span className="ct-head-name">
                      {shortColumnName(col.name)}
                    </span>
                  </th>
                ))}
                <th className="ct-stat-col">Puan</th>
                <th className="ct-stat-col" title="Sonneborn-Berger">
                  SB
                </th>
              </tr>
            </thead>
            <tbody>
              {ordered.map((row, rIdx) => (
                <tr
                  key={row.playerId}
                  className={
                    hoverCell?.row === row.playerId ? "ct-row-hover" : undefined
                  }
                >
                  <td className="ct-rank-col">
                    {sortBy === "rank"
                      ? t.status === "finished" && row.rank <= 3 && !row.tied
                        ? (
                            <span className={`medal medal-${row.rank}`}>
                              {row.rank}
                            </span>
                          )
                        : `${row.rank}${row.tied ? "=" : ""}`
                      : row.number || rIdx + 1}
                  </td>
                  <td className="ct-player-col">
                    <button
                      type="button"
                      className="player-name ct-player-btn"
                      onClick={() => openPlayer(row.playerId)}
                    >
                      <span className="ct-row-index">{rIdx + 1}.</span>
                      <span>{row.name}</span>
                    </button>
                    <small className="ct-player-rating">
                      {t.countsRating
                        ? row.itu !== null
                          ? `İTÜ ${row.itu}`
                          : row.official !== null
                            ? `${row.officialType} ${row.official}`
                            : "—"
                        : row.official !== null
                          ? `${row.officialType} ${row.official}`
                          : "—"}
                    </small>
                  </td>
                  {ordered.map((col) => {
                    if (row.playerId === col.playerId) {
                      return (
                        <td
                          key={col.playerId}
                          className="ct-cell ct-diagonal"
                          aria-label="Kendisi"
                        >
                          ×
                        </td>
                      );
                    }
                    const cells =
                      matrix.get(row.playerId)?.get(col.playerId) ?? [];
                    const isHover =
                      hoverCell?.row === row.playerId ||
                      hoverCell?.col === col.playerId;
                    return (
                      <td
                        key={col.playerId}
                        className={`ct-cell${doubleRound ? " double" : ""}${isHover ? " ct-cross-hover" : ""}`}
                        onMouseEnter={() =>
                          setHoverCell({ row: row.playerId, col: col.playerId })
                        }
                        onMouseLeave={() => setHoverCell(null)}
                      >
                        <div className="ct-cell-items">
                          {cells.map((c) => (
                            <span
                              key={c.round}
                              className={`ct-score ${c.tone}`}
                              title={`${c.round}. tur (${c.color === "w" ? "Beyaz" : "Siyah"}) · ${col.name}${c.played ? "" : " · Oynanmadı"}`}
                            >
                              <i
                                className={`ct-dot ${c.color === "w" ? "white" : "black"}`}
                              />
                              {c.scoreText}
                            </span>
                          ))}
                        </div>
                      </td>
                    );
                  })}
                  <td className="ct-stat-col">
                    <b className="score-value">{fmtScore(row.score)}</b>
                  </td>
                  <td className="ct-stat-col">{fmtScore(row.sb)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="footnote inset">
          Küçük noktalar satırdaki oyuncunun o maçtaki rengini (açık: Beyaz,
          koyu: Siyah) gösterir. Hücrenin üzerine gelerek tur bilgisini
          görebilirsin.
        </p>
      </div>

      <section className="card padded">
        <div className="fixture-header">
          <CalendarDays size={18} />
          <div>
            <h2>Tur çizelgesi (Fikstür)</h2>
            <small>
              FIDE Berger tablosuna göre tüm turların eşlendirme programı
            </small>
          </div>
        </div>
        <div className="fixture-grid">
          {schedule.map((sr) => {
            const actualRound = t.rounds.find((r) => r.number === sr.number);
            const isLive =
              t.status === "live" && actualRound?.number === t.rounds.length;
            const isDone =
              !!actualRound &&
              actualRound.games.every((g) => g.result !== null);
            return (
              <article
                key={sr.number}
                className={`fixture-card${isLive ? " is-live" : ""}${isDone ? " is-done" : ""}`}
              >
                <header className="fixture-card-head">
                  <strong>{sr.label}</strong>
                  <span className="fixture-status">
                    {isDone
                      ? "Tamamlandı"
                      : isLive
                        ? "Güncel tur"
                        : "Planlandı"}
                  </span>
                </header>
                <ul className="fixture-matches">
                  {sr.matches.map((m) => {
                    const g = actualRound?.games.find(
                      (x) =>
                        (x.white === m.white && x.black === m.black) ||
                        (x.white === m.black && x.black === m.white),
                    );
                    const white = byId.get(g?.white ?? m.white);
                    const black = byId.get(g?.black ?? m.black);
                    const resText =
                      g?.result === "1-0"
                        ? "1–0"
                        : g?.result === "0-1"
                          ? "0–1"
                          : g?.result === "1/2"
                            ? "½–½"
                            : g?.result === "+-"
                              ? "+–−"
                              : g?.result === "-+"
                                ? "−–+"
                                : g?.result === "--"
                                  ? "−–−"
                                  : "vs";
                    return (
                      <li key={m.board}>
                        <span className="fixture-board">{m.board}</span>
                        <button
                          type="button"
                          className="fixture-player white"
                          onClick={() => openPlayer(white?.playerId ?? m.white)}
                        >
                          <i className="piece-dot white-piece" />
                          <span>{white?.name ?? "—"}</span>
                        </button>
                        <span
                          className={`fixture-res${g?.result ? " decided" : ""}`}
                        >
                          {resText}
                        </span>
                        <button
                          type="button"
                          className="fixture-player black"
                          onClick={() => openPlayer(black?.playerId ?? m.black)}
                        >
                          <span>{black?.name ?? "—"}</span>
                          <i className="piece-dot black-piece" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {sr.byePlayerId && (
                  <div className="fixture-bye">
                    Serbest tur:{" "}
                    <strong>{byId.get(sr.byePlayerId)?.name ?? "—"}</strong>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
