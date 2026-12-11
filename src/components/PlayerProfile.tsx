import { useState } from "react";
import {
  tournamentFormat,
  type Player,
  type PublicState,
} from "../../shared/types";
import { standings } from "../../shared/standings";
import { playerTournamentGameHistory } from "../../shared/ratings";
import { useClub } from "../lib/club";
import { date, fmt, signed } from "../lib/format";
import { Field, GuestBadge, Rating } from "./UiPrimitives";

export default function PlayerProfile({
  player: p,
  state,
  owner,
  canEdit,
  onEdit,
  onOpenPlayer,
  onOverride,
}: {
  player: Player;
  state: PublicState;
  owner: boolean;
  canEdit: boolean;
  onEdit: () => void;
  onOpenPlayer: (id: string) => void;
  onOverride: (v: number, r: string) => Promise<void>;
}) {
  const club = useClub();
  const events = state.tournaments
    .filter(
      (t) =>
        t.status === "finished" && t.entries.some((e) => e.playerId === p.id),
    )
    .sort((a, b) => a.finalizedAt!.localeCompare(b.finalizedAt!));
  const gameHistory = playerTournamentGameHistory(state, p.id);
  const changes = events.flatMap((t) => {
    const c = t.ratingChanges.find((c) => c.playerId === p.id);
    return c?.after === null || !c ? [] : [{ date: t.date, rating: c.after! }];
  });
  const values = changes.map((c) => c.rating);
  const min = Math.min(...values) - 50,
    max = Math.max(...values) + 50;
  const chartW = 500;
  const chartH = 148;
  const padX = 32;
  const topY = 34;
  const bottomY = 114;
  const chartPoints = changes.map((c, i) => {
    const x =
      changes.length > 1
        ? padX + (i * (chartW - padX * 2)) / (changes.length - 1)
        : chartW / 2;
    const y = bottomY - ((c.rating - min) / (max - min)) * (bottomY - topY);
    return { ...c, x, y };
  });
  const chartNodes = chartPoints.reduce<
    Array<(typeof chartPoints)[number] & { labelY: number }>
  >((acc, pt, i) => {
    const prev = chartPoints[i - 1];
    const next = chartPoints[i + 1];
    const isValley = Boolean(prev && next && pt.y > prev.y && pt.y > next.y);
    let placeBelow = isValley;
    const prevNode = acc[i - 1];
    if (prevNode) {
      const candY = placeBelow ? pt.y + 18 : pt.y - 11;
      if (
        Math.abs(pt.x - prevNode.x) < 42 &&
        Math.abs(candY - prevNode.labelY) < 15
      ) {
        placeBelow = !placeBelow;
      }
    }
    const rawLabelY = placeBelow ? pt.y + 18 : pt.y - 11;
    const labelY = Math.max(15, Math.min(chartH - 6, rawLabelY));
    acc.push({ ...pt, labelY });
    return acc;
  }, []);
  const [saving, setSaving] = useState(false);
  const signedDelta = (d: number) =>
    d > 0 ? `+${fmt(d)}` : d < 0 ? `−${fmt(Math.abs(d))}` : "0";

  return (
    <div>
      <div className="profile-summary">
        <span className="avatar large">{p.name[0]}</span>
        <div>
          <Rating itu={p.itu} official={p.official} kind={p.officialType} />
          <p>
            {p.games} maç · {events.length} turnuva
            {p.itu !== null && p.games < state.policy.provisionalGames
              ? " · Geçici rating"
              : ""}
            {p.guest && (
              <>
                {" · "}
                <GuestBadge guest={p.guest} affiliation={p.affiliation} />{" "}
                {p.affiliation ? `Misafir (${p.affiliation})` : "Misafir oyuncu"}
              </>
            )}
          </p>
        </div>
        {canEdit && (
          <button className="button secondary small" onClick={onEdit}>
            Düzenle
          </button>
        )}
      </div>
      {changes.length > 1 && (
        <div className="rating-chart">
          <span className="eyebrow">
            {club.ratingLabel.toLocaleUpperCase("tr")} DEĞİŞİMİ
          </span>
          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            role="img"
            aria-label={`Turnuvalara göre ${club.ratingLabel} değişim grafiği`}
          >
            <path
              d={`M ${chartNodes.map((pt) => `${pt.x},${pt.y}`).join(" L ")}`}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="3"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {chartNodes.map((pt, i) => (
              <g key={i} className="rating-chart-node">
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r="4.5"
                  fill="var(--accent)"
                  stroke="var(--hover)"
                  strokeWidth="2"
                />
                <text
                  x={pt.x}
                  y={pt.labelY}
                  textAnchor="middle"
                  className="rating-chart-value"
                >
                  {pt.rating}
                </text>
                <title>
                  {pt.date}: {pt.rating}
                </title>
              </g>
            ))}
          </svg>
          <div className="chart-labels">
            <span>{changes[0].date}</span>
            <span>{changes.at(-1)!.date}</span>
          </div>
        </div>
      )}
      <h3>Turnuva geçmişi</h3>
      {!events.length && (
        <p className="muted">Henüz tamamlanmış turnuvası yok.</p>
      )}
      {[...events].reverse().map((t) => {
        const r = standings(t).find((r) => r.playerId === p.id)!;
        const c = t.ratingChanges.find((c) => c.playerId === p.id);
        const games = gameHistory.get(t.id) ?? [];
        return (
          <div className="profile-event-block" key={t.id}>
            <div className="profile-event">
              <span
                className={
                  r.rank <= 3 && !r.tied ? `medal medal-${r.rank}` : "place"
                }
              >
                {r.rank}.{r.tied ? "=" : ""}
              </span>
              <div>
                <strong>{t.name}</strong>
                <small>
                  {date(t.date)} ·{" "}
                  {tournamentFormat(t) === "knockout"
                    ? (r.stageLabel ?? `${r.rank}. sıra`)
                    : `${fmt(r.score)} puan`}
                </small>
              </div>
              <b>
                {c?.after ?? "—"}
                {c?.delta !== null && c?.delta !== undefined && (
                  <small className={c.delta >= 0 ? "positive" : "negative"}>
                    {signed(c.delta)}
                  </small>
                )}
              </b>
            </div>
            {games.length > 0 && (
              <ul className="profile-games" aria-label={`${t.name} maçları`}>
                {games.map((g, gi) => (
                  <li key={`${g.round}-${g.legIndex ?? 0}-${gi}`}>
                    <span className="pg-round">
                      T{g.round}
                      {g.legIndex ? `.${g.legIndex}` : ""}
                    </span>
                    <span className="pg-color">
                      {g.color === "w" ? (
                        <i className="piece-dot white-piece" title="Beyaz" />
                      ) : g.color === "b" ? (
                        <i className="piece-dot black-piece" title="Siyah" />
                      ) : (
                        <span className="pg-color-empty">—</span>
                      )}
                    </span>
                    <span className="pg-opp">
                      {g.opponentId ? (
                        <button
                          type="button"
                          className="pg-opp-btn"
                          onClick={() => onOpenPlayer(g.opponentId!)}
                        >
                          {g.opponentName}
                        </button>
                      ) : (
                        <span className="muted">{g.opponentName}</span>
                      )}
                      {g.opponentRating !== null && (
                        <small className="pg-opp-rating">
                          {g.opponentRating}
                        </small>
                      )}
                    </span>
                    <span
                      className={`pg-score ${g.score === 1 ? "win" : g.score === 0.5 ? "draw" : "loss"}`}
                    >
                      {g.scoreText}
                      {g.armageddon && (
                        <small
                          className="pg-arm"
                          title={
                            g.armageddon === "win"
                              ? "Armageddon galibiyeti"
                              : "Armageddon mağlubiyeti"
                          }
                        >
                          Arm {g.armageddon === "win" ? "+" : "−"}
                        </small>
                      )}
                    </span>
                    <span className="pg-delta">
                      {g.eloDelta !== null ? (
                        <small
                          className={
                            g.eloDelta > 0
                              ? "positive"
                              : g.eloDelta < 0
                                ? "negative"
                                : "muted"
                          }
                        >
                          {signedDelta(g.eloDelta)}
                        </small>
                      ) : g.initialPerformance ? (
                        <small className="muted">ilk</small>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
      {owner && (
        <details className="advanced">
          <summary>Manuel {club.ratingLabel} düzeltmesi</summary>
          <p className="footnote">
            Resmî ratingi değiştirmez. Yeni değer gerekçesiyle geçmişe
            kaydedilir.
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSaving(true);
              const d = new FormData(e.currentTarget);
              await onOverride(Number(d.get("value")), String(d.get("reason")));
              setSaving(false);
            }}
          >
            <Field label={`Yeni ${club.ratingLabel}`}>
              <input
                name="value"
                type="number"
                required
                min={100}
                max={3500}
                defaultValue={p.itu ?? 1500}
              />
            </Field>
            <Field label="Gerekçe">
              <input name="reason" required maxLength={120} />
            </Field>
            <button className="button secondary" disabled={saving}>
              Düzeltmeyi kaydet
            </button>
          </form>
        </details>
      )}
    </div>
  );
}
