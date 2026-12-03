import type {
  Game,
  LegResult,
  MatchFormat,
  MatchLeg,
  TiebreakResult,
} from "../../shared/types";
import {
  formatScoreHalf,
  initialLegs,
  resolveKnockoutMatch,
} from "../../shared/knockout";

// Invert a leg result between canonical (leg.white - leg.black) and
// display orientation (Left/PlayerA - Right/PlayerB) for Game 2 where colors swap.
function flipLegResult(r: LegResult | null): LegResult | null {
  if (r === "1-0") return "0-1";
  if (r === "0-1") return "1-0";
  if (r === "+-") return "-+";
  if (r === "-+") return "+-";
  return r;
}

export interface KnockoutMatchDraft {
  board: number;
  white: string;
  black: string;
  previousLegs: MatchLeg[];
  previousTiebreak: TiebreakResult | null;
  legs: MatchLeg[];
  tiebreak: TiebreakResult | null;
}

export default function KnockoutResultEditor({
  game,
  matchFormat,
  whiteName,
  blackName,
  draft,
  disabled,
  saving,
  onChange,
}: {
  game: Game;
  matchFormat: MatchFormat;
  whiteName: string;
  blackName: string;
  draft?: KnockoutMatchDraft;
  disabled: boolean;
  saving: boolean;
  onChange: (next: { legs: MatchLeg[]; tiebreak: TiebreakResult | null }) => void;
}) {
  const black = game.black!;
  const currentLegs =
    draft?.legs ?? game.legs ?? initialLegs(game.white, black, matchFormat);
  const currentTiebreak =
    draft !== undefined ? draft.tiebreak : (game.tiebreak ?? null);

  const summary = resolveKnockoutMatch(
    game.white,
    black,
    matchFormat,
    currentLegs,
    currentTiebreak,
  );

  function updateLeg(index: number, displayVal: string) {
    const raw = (displayVal || null) as LegResult | null;
    const canonical = index === 1 ? flipLegResult(raw) : raw;
    const nextLegs = currentLegs.map((l, i) =>
      i === index ? { ...l, result: canonical } : { ...l },
    );
    const nextSummary = resolveKnockoutMatch(
      game.white,
      black,
      matchFormat,
      nextLegs,
      currentTiebreak,
    );
    onChange({
      legs: nextLegs,
      tiebreak: nextSummary.needsTiebreak ? currentTiebreak : null,
    });
  }

  function updateTiebreak(winnerId: string) {
    onChange({
      legs: currentLegs.map((l) => ({ ...l })),
      tiebreak: winnerId ? { winner: winnerId, kind: "armageddon" } : null,
    });
  }

  const leg0Display = currentLegs[0]?.result ?? "";
  const leg1Display =
    matchFormat === "two-game"
      ? (flipLegResult(currentLegs[1]?.result ?? null) ?? "")
      : "";

  const scoreText =
    summary.legsCompleted > 0
      ? summary.result === "--"
        ? "− – −"
        : `${formatScoreHalf(summary.scoreA)} – ${formatScoreHalf(summary.scoreB)}`
      : null;

  return (
    <div className="ko-result-editor">
      {matchFormat === "two-game" ? (
        <div className="ko-legs-row">
          <label className="ko-leg-field">
            <span className="ko-leg-label">
              1. Oyun{" "}
              <i className="piece-dot white-piece" title="Sol oyuncu Beyaz" />–
              <i className="piece-dot black-piece" title="Sağ oyuncu Siyah" />
            </span>
            <select
              aria-label={`Masa ${game.board} 1. oyun sonucu`}
              className={`result-select ko-leg-select ${leg0Display ? "has-result" : ""}`}
              value={leg0Display}
              disabled={disabled}
              onChange={(e) => updateLeg(0, e.target.value)}
            >
              <option value="">Seç</option>
              <option value="1-0">1 – 0</option>
              <option value="1/2">½ – ½</option>
              <option value="0-1">0 – 1</option>
              <option value="+-">+ – −</option>
              <option value="-+">− – +</option>
              <option value="--">− – −</option>
            </select>
          </label>
          <label className="ko-leg-field">
            <span className="ko-leg-label">
              2. Oyun{" "}
              <i className="piece-dot black-piece" title="Sol oyuncu Siyah" />–
              <i className="piece-dot white-piece" title="Sağ oyuncu Beyaz" />
            </span>
            <select
              aria-label={`Masa ${game.board} 2. oyun sonucu`}
              className={`result-select ko-leg-select ${leg1Display ? "has-result" : ""}`}
              value={leg1Display}
              disabled={disabled}
              onChange={(e) => updateLeg(1, e.target.value)}
            >
              <option value="">Seç</option>
              <option value="1-0">1 – 0</option>
              <option value="1/2">½ – ½</option>
              <option value="0-1">0 – 1</option>
              <option value="+-">+ – −</option>
              <option value="-+">− – +</option>
              <option value="--">− – −</option>
            </select>
          </label>
        </div>
      ) : (
        <select
          aria-label={`Masa ${game.board} sonucu`}
          className={`result-select ${leg0Display ? "has-result" : ""}`}
          value={leg0Display}
          disabled={disabled}
          onChange={(e) => updateLeg(0, e.target.value)}
        >
          <option value="">Sonuç seç</option>
          <option value="1-0">1 – 0</option>
          <option value="1/2">½ – ½ (Armageddon)</option>
          <option value="0-1">0 – 1</option>
          <option value="+-">+ – − (hükmen)</option>
          <option value="-+">− – + (hükmen)</option>
          <option value="--">− – − (çift hükmen)</option>
        </select>
      )}

      {summary.needsTiebreak && (
        <div className="ko-armageddon-row">
          <select
            aria-label={`Masa ${game.board} Armageddon kazananı`}
            className={`result-select ko-armageddon-select ${currentTiebreak ? "has-result" : "needs-tiebreak"}`}
            value={currentTiebreak?.winner ?? ""}
            disabled={disabled}
            onChange={(e) => updateTiebreak(e.target.value)}
          >
            <option value="">Armageddon kazananı seç</option>
            <option value={game.white}>Armageddon: {whiteName}</option>
            <option value={black}>Armageddon: {blackName}</option>
          </select>
        </div>
      )}

      <div className="ko-result-meta">
        {scoreText && (
          <span
            className={`ko-match-total ${summary.result ? "decided" : "pending"}`}
          >
            Skor: {scoreText}
            {summary.needsTiebreak && currentTiebreak
              ? ` · Arm: ${currentTiebreak.winner === game.white ? whiteName : blackName}`
              : ""}
          </span>
        )}
        {(draft || game.result || summary.needsTiebreak) && (
          <small className="board-result-state">
            {draft
              ? saving
                ? "Kaydediliyor…"
                : summary.needsTiebreak && !currentTiebreak
                  ? "Armageddon seçin"
                  : "Kaydedilmedi"
              : summary.needsTiebreak && !currentTiebreak
                ? "Armageddon bekleniyor"
                : game.result
                  ? "Kaydedildi"
                  : "Kısmi kayıt"}
          </small>
        )}
      </div>
    </div>
  );
}
