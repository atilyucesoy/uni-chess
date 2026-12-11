import { useEffect, useRef, useState } from "react";
import {
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  Clock3,
  Copy,
  Download,
  Flag,
  Maximize,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Settings,
  Shuffle,
  Trash2,
  Trophy,
  Users,
} from "lucide-react";
import {
  F1,
  tournamentFormat,
  type PublicState,
  type Result,
  type SessionUser,
  type Tournament,
} from "../../shared/types";
import { standings } from "../../shared/standings";
import {
  activeKnockoutPlayers,
  bracketSectionLabel,
  bracketSizeFor,
  initialLegs,
  isKnockoutComplete,
  knockoutScoreText,
  needsGrandFinalReset,
  resolveKnockoutMatch,
} from "../../shared/knockout";
import { MAX_ROUND_ROBIN_PLAYERS } from "../../shared/round-robin";
import { clubApiUrl, useClub } from "../lib/club";
import {
  csv,
  date,
  fmt,
  formatBadge,
  knockoutPreviewText,
  matchFormatLabel,
  resultLabel,
  roundRobinPreviewText,
  signed,
} from "../lib/format";
import { Badge, Empty, GuestBadge, Rating } from "./UiPrimitives";
import BracketView from "./BracketView";
import CrosstableView from "./CrosstableView";
import KnockoutResultEditor, {
  type KnockoutMatchDraft,
} from "./KnockoutResultEditor";
import ParticipantPicker from "./ParticipantPicker";
import type { ClubAction } from "./SettingsPage";

export default function TournamentDesk({
  t,
  state,
  user,
  busy,
  disconnected,
  lastChecked,
  sandbox,
  action,
  openPlayer,
  notify,
  onLateEntry,
  onRename,
  onReset,
  onDelete,
  onNewPlayer,
  onEdit,
}: {
  t: Tournament;
  state: PublicState;
  user: SessionUser | null;
  busy: boolean;
  disconnected: boolean;
  lastChecked: Date | null;
  sandbox: boolean;
  action: ClubAction;
  openPlayer: (id: string) => void;
  notify: (s: string, e?: boolean) => void;
  onLateEntry: () => void;
  onRename: () => void;
  onReset: () => void;
  onDelete: () => void;
  onNewPlayer: (ids: string[], onCommitted: () => void) => void;
  onEdit: () => void;
}) {
  const club = useClub();
  const format = tournamentFormat(t);
  const isKnockout = format === "knockout";
  const isRoundRobin = format === "round-robin";
  const rrDouble = t.roundRobin?.doubleRound ?? false;
  const koStyle = t.knockout?.style ?? "single";
  const koMatchFormat = t.knockout?.matchFormat ?? "two-game";
  const [editMenuOpen, setEditMenuOpen] = useState(false);
  const editMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!editMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        editMenuRef.current &&
        !editMenuRef.current.contains(e.target as Node)
      )
        setEditMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setEditMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [editMenuOpen]);

  const [tab, setTab] = useState(
    t.status === "draft"
      ? "participants"
      : isKnockout && t.status === "finished"
        ? "bracket"
        : isRoundRobin && t.status === "finished"
          ? "crosstable"
          : "pairings",
  );
  const [rosterDraft, setRosterDraft] = useState<{
    selected: Set<string>;
    base: string;
  } | null>(null);
  const savedRoster = t.entries.map((entry) => entry.playerId);
  const rosterVersion = [...savedRoster].sort().join(",");
  const selectedRoster = rosterDraft?.selected ?? new Set(savedRoster);
  const rosterDirty =
    t.status === "draft" &&
    (selectedRoster.size !== savedRoster.length ||
      savedRoster.some((id) => !selectedRoster.has(id)));
  const rosterChanged = rosterDirty && rosterDraft?.base !== rosterVersion;

  function selectRoster(next: Set<string>) {
    setRosterDraft(
      next.size === savedRoster.length &&
        savedRoster.every((id) => next.has(id))
        ? null
        : { selected: next, base: rosterDraft?.base ?? rosterVersion },
    );
  }

  const [resultSaving, setResultSaving] = useState(false);
  const [resultError, setResultError] = useState("");
  const [selectedRound, setSelectedRound] = useState(t.rounds.length);
  const [resultDraft, setResultDraft] = useState<
    Record<
      number,
      {
        board: number;
        white: string;
        black: string;
        previous: Result | null;
        result: Result | null;
      }
    >
  >({});
  const [koResultDraft, setKoResultDraft] = useState<
    Record<number, KnockoutMatchDraft>
  >({});

  useEffect(() => {
    setSelectedRound(t.rounds.length);
    setResultDraft({});
    setKoResultDraft({});
    setResultError("");
  }, [t.rounds.length]);

  const draftResults = Object.values(resultDraft);
  const koDraftResults = Object.values(koResultDraft);
  const hasPendingResults = isKnockout
    ? koDraftResults.length > 0
    : draftResults.length > 0;
  const rows = standings(t);
  const playerById = new Map(state.players.map((p) => [p.id, p]));
  const guestMeta = (playerId: string, fallbackGuest?: boolean, fallbackAff?: string) => {
    const p = playerById.get(playerId);
    return {
      guest: p ? Boolean(p.guest) : Boolean(fallbackGuest),
      affiliation: p ? p.affiliation : fallbackAff,
    };
  };
  const eligibleRows = rows.filter(
    (r) => !guestMeta(r.playerId, r.guest, r.affiliation).guest,
  );
  const gpForRow = (r: (typeof rows)[number]): string | number => {
    if (guestMeta(r.playerId, r.guest, r.affiliation).guest) return "—";
    const eligibleIdx = eligibleRows.findIndex((x) => x.playerId === r.playerId);
    if (eligibleIdx < 0) return "—";
    if (isKnockout && r.tied) {
      const start = eligibleRows.findIndex((x) => x.rank === r.rank);
      const groupSize = eligibleRows.filter((x) => x.rank === r.rank).length;
      let sum = 0;
      for (let k = start; k < start + groupSize; k++) sum += F1[k] ?? 0;
      const val = Math.round((sum / groupSize) * 10) / 10;
      return val > 0 ? fmt(val) : "—";
    }
    return F1[eligibleIdx] ?? "—";
  };

  const round = t.rounds.find((r) => r.number === selectedRound);
  const editingResults =
    !!user && t.status === "live" && round?.number === t.rounds.length;
  const shownResult = (game: Tournament["rounds"][number]["games"][number]) => {
    if (isKnockout && editingResults && koResultDraft[game.board] && game.black) {
      return resolveKnockoutMatch(
        game.white,
        game.black,
        koMatchFormat,
        koResultDraft[game.board].legs,
        koResultDraft[game.board].tiebreak,
      ).result;
    }
    return editingResults && resultDraft[game.board]
      ? resultDraft[game.board].result
      : game.result;
  };
  const missingResults =
    t.rounds.at(-1)?.games.filter((game) => game.black && !game.result)
      .length ?? 0;

  async function saveResults() {
    setResultError("");
    setResultSaving(true);
    const changes = isKnockout
      ? koDraftResults.map((d) => ({
          board: d.board,
          white: d.white,
          black: d.black,
          previous: null,
          result: null,
          legs: d.legs,
          previousLegs: d.previousLegs,
          tiebreak: d.tiebreak,
          previousTiebreak: d.previousTiebreak,
        }))
      : draftResults;
    if (
      await action(
        "round.results.save",
        { tournamentId: t.id, round: t.rounds.length, changes },
        "Tur sonuçları kaydedildi",
        setResultError,
      )
    ) {
      setResultDraft({});
      setKoResultDraft({});
    }
    setResultSaving(false);
  }

  const name = (id: string) =>
    t.entries.find((e) => e.playerId === id)?.name ?? "—";
  const entry = (id: string) => t.entries.find((e) => e.playerId === id)!;
  const allDone =
    t.rounds.length > 0 &&
    t.rounds.every((r) => r.games.every((g) => g.result));
  const resetPending =
    isKnockout && t.status === "live" && allDone && needsGrandFinalReset(t);
  const finalRound = isKnockout
    ? isKnockoutComplete(t)
    : t.rounds.length === t.roundsPlanned;
  const needsLots = !isKnockout && rows.some((r) => r.tied);
  const activeKoSet = isKnockout ? activeKnockoutPlayers(t) : null;
  const lastTournament = [...state.tournaments]
    .filter((x) => x.id !== t.id && x.entries.length)
    .sort((a, b) => b.date.localeCompare(a.date))[0];

  return (
    <>
      <a className="back-link" href="#tournaments">
        <ChevronLeft size={16} />
        Turnuvalara dön
      </a>
      <div className="page-heading tournament-heading">
        <div>
          <div className="eyebrow">{t.semester}</div>
          <h1>{t.name}</h1>
          <div className="detail-meta">
            <span>
              <CalendarDays size={16} />
              {date(t.date)}
            </span>
            <span>
              <Clock3 size={16} />
              {t.timeControl}
            </span>
            <span>
              <Users size={16} />
              {t.status === "draft" && t.knockout?.targetSize
                ? `${t.entries.length} / ${t.knockout.targetSize} oyuncu`
                : `${t.entries.length} oyuncu`}
            </span>
            <span className="pill">{formatBadge(t)}</span>
            {isKnockout && (
              <span className="pill">{matchFormatLabel(koMatchFormat)}</span>
            )}
            <Badge status={t.status} />
          </div>
        </div>
        <div className="button-group">
          {user &&
            format === "swiss" &&
            t.status === "live" &&
            t.rounds.length < t.roundsPlanned && (
              <button
                className="button secondary small"
                disabled={busy}
                onClick={onLateEntry}
              >
                <Plus size={16} />
                Geç katılım ekle
              </button>
            )}
          <button
            className="button secondary small"
            disabled={sandbox}
            title={
              sandbox
                ? "Deneme turnuvası yalnız bu tarayıcıya özel ve geçicidir; bağlantı arkadaşlarınızda açılmaz. Paylaşılabilir turnuva için kulüp kayıtlarına dönün."
                : undefined
            }
            onClick={() => {
              navigator.clipboard
                .writeText(location.href)
                .then(() => notify("Turnuva bağlantısı kopyalandı"))
                .catch(() =>
                  notify("Adres çubuğundaki bağlantıyı kopyalayabilirsin."),
                );
            }}
          >
            <Copy size={15} />
            Paylaş
          </button>
          {user && (
            <div className="edit-menu-wrap" ref={editMenuRef}>
              <button
                type="button"
                className="button secondary small"
                disabled={busy}
                aria-haspopup="menu"
                aria-expanded={editMenuOpen}
                onClick={() => setEditMenuOpen((v) => !v)}
              >
                <Pencil size={15} />
                Düzenle
              </button>
              {editMenuOpen && (
                <div
                  className="edit-menu-popover"
                  role="menu"
                  aria-label="Turnuva düzenleme menüsü"
                >
                  <button
                    type="button"
                    role="menuitem"
                    disabled={busy}
                    onClick={() => {
                      setEditMenuOpen(false);
                      onRename();
                    }}
                  >
                    <Pencil size={15} />
                    İsim değiştir
                  </button>
                  {t.status === "draft" && (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={busy}
                      onClick={() => {
                        setEditMenuOpen(false);
                        onEdit();
                      }}
                    >
                      <Settings size={15} />
                      Turnuva ayarları
                    </button>
                  )}
                  {t.status === "live" && (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={busy}
                      onClick={() => {
                        setEditMenuOpen(false);
                        if (
                          confirm(
                            "Son turun TÜM eşlendirmeleri ve sonuçları silinecek. Devam edilsin mi?",
                          )
                        )
                          action(
                            "round.undo",
                            { tournamentId: t.id, confirm: true },
                            "Son tur geri alındı",
                          );
                      }}
                    >
                      <RotateCcw size={15} />
                      Son turu geri al
                    </button>
                  )}
                  {user.role === "owner" && t.status === "finished" && (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={busy}
                      onClick={() => {
                        setEditMenuOpen(false);
                        if (
                          confirm(
                            "Turnuva yeniden açılacak. Verilen dönem puanları geri alınacak ve ratingler yeniden hesaplanacak. Devam?",
                          )
                        )
                          action("tournament.reopen", {
                            tournamentId: t.id,
                            confirm: true,
                          });
                      }}
                    >
                      <RotateCcw size={15} />
                      Yeniden aç
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    disabled={busy || (t.status === "draft" && !t.rounds.length)}
                    title={
                      t.status === "draft" && !t.rounds.length
                        ? "Turnuva henüz başlamadı."
                        : undefined
                    }
                    onClick={() => {
                      setEditMenuOpen(false);
                      onReset();
                    }}
                  >
                    <RotateCcw size={15} />
                    Turnuvayı resetle
                  </button>
                  <hr className="edit-menu-divider" />
                  <button
                    type="button"
                    role="menuitem"
                    className="danger-item"
                    disabled={busy}
                    onClick={() => {
                      setEditMenuOpen(false);
                      onDelete();
                    }}
                  >
                    <Trash2 size={15} />
                    Turnuvayı sil
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {t.status === "finished" && (
        <div className="podium-banner">
          <Trophy size={33} />
          <div>
            <span>TURNUVANIN PODYUMU</span>
            <div className="podium-names">
              {rows.slice(0, 3).map((r, i) => {
                const gm = guestMeta(r.playerId, r.guest, r.affiliation);
                return (
                  <button
                    onClick={() => openPlayer(r.playerId)}
                    key={r.playerId}
                  >
                    <span className={`medal medal-${i + 1}`}>
                      {r.rank}
                      {r.tied ? "=" : ""}
                    </span>
                    <strong className="player-name-inline">
                      {r.name}
                      <GuestBadge
                        guest={gm.guest}
                        affiliation={gm.affiliation}
                      />
                    </strong>
                    <small>
                      {isKnockout
                        ? (r.stageLabel ?? `${r.rank}. sıra`)
                        : `${fmt(r.score)} puan`}
                    </small>
                  </button>
                );
              })}
            </div>
          </div>
          <CheckCircle2 className="finished-check" size={28} />
        </div>
      )}
      <div className="round-progress">
        <div>
          <span className="eyebrow">TURNUVA AKIŞI</span>
          <strong>
            {t.status === "draft"
              ? isKnockout
                ? knockoutPreviewText(
                    t.entries.length,
                    koStyle,
                    t.knockout?.targetSize,
                  )
                : isRoundRobin
                  ? roundRobinPreviewText(t.entries.length, rrDouble)
                  : "Oyuncular bekleniyor"
              : (isKnockout || isRoundRobin) && t.rounds.at(-1)?.label
                ? `${t.rounds.length} / ${t.roundsPlanned} tur · ${t.rounds.at(-1)!.label}`
                : `${t.rounds.length} / ${t.roundsPlanned} tur`}
          </strong>
        </div>
        <div className="round-dots">
          {Array.from(
            {
              length: Math.max(
                t.roundsPlanned,
                resetPending ? t.rounds.length + 1 : 0,
              ),
            },
            (_, i) => (
              <span
                className={
                  i < t.rounds.length - (allDone ? 0 : 1)
                    ? "done"
                    : i === t.rounds.length - 1
                      ? "current"
                      : ""
                }
                key={i}
              >
                {i < t.rounds.length - (allDone ? 0 : 1) ? (
                  <Check size={15} />
                ) : (
                  i + 1
                )}
              </span>
            ),
          )}
        </div>
        {user && t.status !== "finished" && (
          <div className="round-next">
            <button
              className="button"
              disabled={
                busy ||
                disconnected ||
                rosterDirty ||
                hasPendingResults ||
                (t.status === "draft" ? t.entries.length < 2 : !allDone)
              }
              onClick={async () => {
                if (finalRound && !resetPending) {
                  if (needsLots) {
                    if (
                      confirm(
                        "Tüm tie-break değerleri eşit olan oyuncular için rastgele son sıralama kurası çekilsin mi?",
                      )
                    )
                      await action(
                        "tournament.lots",
                        { tournamentId: t.id, confirm: true },
                        "Sıralama kurası kaydedildi",
                      );
                  } else if (
                    confirm(
                      isKnockout
                        ? "Turnuva tamamlansın mı? Şampiyon ve final sıralaması kesinleşecek."
                        : `Turnuva tamamlansın mı? Dönem puanları ve varsa ${club.ratingLabel} güncellenecek.`,
                    )
                  )
                    await action(
                      "tournament.finalize",
                      { tournamentId: t.id },
                      "Turnuva tamamlandı!",
                    );
                } else if (
                  await action(
                    "round.generate",
                    { tournamentId: t.id },
                    resetPending
                      ? "Final rövanşı eşlendirildi"
                      : "Eşlendirmeler hazır",
                  )
                )
                  setTab("pairings");
              }}
            >
              {finalRound && !resetPending ? (
                needsLots ? (
                  <Shuffle size={17} />
                ) : (
                  <Flag size={17} />
                )
              ) : (
                <Play size={18} fill="currentColor" />
              )}{" "}
              {resetPending
                ? "Final rövanşını eşlendir"
                : finalRound
                  ? needsLots
                    ? "Eşitlik kurasını çek"
                    : "Turnuvayı tamamla"
                  : `${t.rounds.length + 1}. turu eşlendir`}
            </button>
            {t.status === "draft" && (
              <small>
                {savedRoster.length} kayıtlı oyuncu
                {rosterDirty
                  ? ` · ${selectedRoster.size} seçili, önce kadroyu kaydet.`
                  : ""}
              </small>
            )}
            {t.status === "live" &&
              (hasPendingResults || missingResults > 0) && (
                <small>
                  {hasPendingResults
                    ? "Önce sonuçları kaydet."
                    : `${missingResults} maçın sonucu eksik.`}
                </small>
              )}
          </div>
        )}
      </div>
      <div className="toolbar detail-toolbar">
        <div className="tabs">
          {(isKnockout
            ? [
                ["bracket", "Turnuva ağacı"],
                ["pairings", "Eşlendirmeler"],
                ["standings", "Sıralama"],
                ["participants", "Oyuncular"],
                ["info", "Bilgiler"],
              ]
            : isRoundRobin
              ? [
                  ["crosstable", "Çapraz tablo"],
                  ["pairings", "Eşlendirmeler"],
                  ["standings", "Sıralama"],
                  ["participants", "Oyuncular"],
                  ["info", "Bilgiler"],
                ]
              : [
                  ["pairings", "Eşlendirmeler"],
                  ["standings", "Sıralama"],
                  ["participants", "Oyuncular"],
                  ["info", "Bilgiler"],
                ]
          ).map(([key, label]) => (
            <button
              className={tab === key ? "selected" : ""}
              onClick={() => setTab(key)}
              key={key}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "pairings" && !!t.rounds.length && (
          <div className="pairings-toolbar-actions">
            <select
              aria-label="Tur seç"
              value={selectedRound}
              onChange={(e) => setSelectedRound(Number(e.target.value))}
            >
              {t.rounds.map((r) => (
                <option value={r.number} key={r.number}>
                  {r.number}. tur{r.label ? ` · ${r.label}` : ""}
                </option>
              ))}
            </select>
            <a className="button secondary small" href={`#projection/${t.id}`}>
              <Maximize size={15} />
              Tam ekran eşlendirmeler
            </a>
          </div>
        )}
        {tab === "standings" && (
          <button
            className="button secondary small"
            onClick={() =>
              csv(
                `${club.slug}-siralama-${t.date}.csv`,
                isKnockout
                  ? [
                      [
                        "Sıra",
                        "Ad",
                        club.ratingLabel,
                        "Resmî rating",
                        "Aşama",
                        "Galibiyet",
                        "Mağlubiyet",
                      ],
                      ...rows.map((r) => [
                        `${r.rank}${r.tied ? "=" : ""}`,
                        r.name,
                        r.itu,
                        r.official,
                        r.stageLabel ?? "",
                        r.matchWins ?? 0,
                        r.matchLosses ?? 0,
                      ]),
                    ]
                  : isRoundRobin
                    ? [
                        [
                          "Sıra",
                          "Ad",
                          club.ratingLabel,
                          "Resmî rating",
                          "Puan",
                          "SB",
                          "Galibiyet",
                        ],
                        ...rows.map((r) => [
                          `${r.rank}${r.tied ? "=" : ""}`,
                          r.name,
                          r.itu,
                          r.official,
                          r.score,
                          r.sb,
                          r.matchWins ?? 0,
                        ]),
                      ]
                    : [
                        [
                          "Sıra",
                          "Ad",
                          club.ratingLabel,
                          "Resmî rating",
                          "Puan",
                          "BH-C1",
                          "BH",
                          "SB",
                        ],
                        ...rows.map((r) => [
                          r.rank,
                          r.name,
                          r.itu,
                          r.official,
                          r.score,
                          r.bhCut,
                          r.bh,
                          r.sb,
                        ]),
                      ],
              )
            }
          >
            <Download size={15} />
            CSV
          </button>
        )}
      </div>
      {tab === "bracket" && isKnockout && (
        <BracketView t={t} openPlayer={openPlayer} />
      )}
      {tab === "crosstable" && isRoundRobin && (
        <CrosstableView t={t} openPlayer={openPlayer} />
      )}
      {tab === "pairings" && (
        <div className="card">
          {!round ? (
            <Empty icon={<Play size={40} />} title="İlk eşlendirme bekleniyor">
              {user
                ? "Oyuncular sekmesinden katılımcıları seç, ardından ilk turu eşlendir."
                : "Turnuva yöneticisi ilk turu eşlendirdiğinde burada görebilirsin."}
            </Empty>
          ) : (
            <>
              <div className="card-section-heading">
                <h2>
                  {round.label
                    ? `${round.number}. tur · ${round.label}`
                    : `${round.number}. tur eşlendirmeleri`}
                </h2>
                <span className="muted round-data-status">
                  {lastChecked && (
                    <span>
                      {disconnected ? "Son bağlantı" : "Son kontrol"}{" "}
                      {lastChecked.toLocaleTimeString("tr-TR", {
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                      })}
                    </span>
                  )}
                  {round.games.filter((g) => g.board && shownResult(g)).length}{" "}
                  / {round.games.filter((g) => g.board).length} sonuç
                </span>
              </div>
              <div className="table-wrap">
                <table
                  className={`pairings-table${editingResults ? " editing-results" : ""}${isKnockout && koMatchFormat === "two-game" ? " ko-two-game-table" : ""}`}
                  role="table"
                >
                  <thead>
                    <tr>
                      <th>Masa</th>
                      <th>
                        <span className="piece-dot white-piece" />
                        {isKnockout && koMatchFormat === "two-game"
                          ? "1. Oyun Beyaz"
                          : "Beyaz"}
                      </th>
                      <th className="result-col">Sonuç</th>
                      <th>
                        <span className="piece-dot black-piece" />
                        {isKnockout && koMatchFormat === "two-game"
                          ? "1. Oyun Siyah"
                          : "Siyah"}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {round.games
                      .filter((g) => g.board > 0)
                      .map((g) => {
                        const showSectionPill =
                          isKnockout &&
                          (koStyle === "double" ||
                            g.bracket === "third" ||
                            g.bracket === "final" ||
                            g.bracket === "reset");
                        const wEntry = entry(g.white);
                        const wGuest = guestMeta(
                          g.white,
                          wEntry.guest,
                          wEntry.affiliation,
                        );
                        const bEntry = g.black ? entry(g.black) : null;
                        const bGuest =
                          g.black && bEntry
                            ? guestMeta(
                                g.black,
                                bEntry.guest,
                                bEntry.affiliation,
                              )
                            : null;
                        return (
                          <tr key={g.board} role="row">
                            <td role="cell" className="pairing-board-cell">
                              <span className="board-number">{g.board}</span>
                              {showSectionPill && g.bracket && (
                                <span
                                  className={`ko-section-pill ${g.bracket}`}
                                >
                                  {bracketSectionLabel(g.bracket)}
                                </span>
                              )}
                            </td>
                            <td role="cell" className="pairing-white">
                              <small className="pairing-color">
                                {isKnockout && koMatchFormat === "two-game"
                                  ? "1. Oyun Beyaz"
                                  : "Beyaz"}
                              </small>
                              <button
                                className="player-name"
                                onClick={() => openPlayer(g.white)}
                              >
                                {isKnockout && wEntry.number > 0 && (
                                  <span className="seed-tag">
                                    #{wEntry.number}
                                  </span>
                                )}{" "}
                                {name(g.white)}
                                <GuestBadge
                                  guest={wGuest.guest}
                                  affiliation={wGuest.affiliation}
                                />
                              </button>
                              <Rating
                                itu={wEntry.itu}
                                official={wEntry.official}
                                kind={wEntry.officialType}
                                officialOnly={!t.countsRating}
                              />
                            </td>
                            <td role="cell" className="result-col">
                              {user &&
                              t.status === "live" &&
                              round.number === t.rounds.length &&
                              g.black ? (
                                isKnockout ? (
                                  <KnockoutResultEditor
                                    game={g}
                                    matchFormat={koMatchFormat}
                                    whiteName={name(g.white)}
                                    blackName={name(g.black)}
                                    draft={koResultDraft[g.board]}
                                    disabled={busy}
                                    saving={resultSaving}
                                    onChange={({ legs, tiebreak }) => {
                                      setResultError("");
                                      const black = g.black!;
                                      const baseLegs =
                                        g.legs ??
                                        initialLegs(
                                          g.white,
                                          black,
                                          koMatchFormat,
                                        );
                                      const baseTb = g.tiebreak ?? null;
                                      const same =
                                        JSON.stringify(legs) ===
                                          JSON.stringify(baseLegs) &&
                                        JSON.stringify(tiebreak) ===
                                          JSON.stringify(baseTb);
                                      setKoResultDraft((current) => {
                                        const next = { ...current };
                                        if (same) delete next[g.board];
                                        else
                                          next[g.board] = {
                                            board: g.board,
                                            white: g.white,
                                            black,
                                            previousLegs: current[g.board]
                                              ? current[g.board].previousLegs
                                              : baseLegs,
                                            previousTiebreak: current[g.board]
                                              ? current[g.board]
                                                  .previousTiebreak
                                              : baseTb,
                                            legs,
                                            tiebreak,
                                          };
                                        return next;
                                      });
                                    }}
                                  />
                                ) : (
                                  <div className="board-result-editor">
                                    <select
                                      aria-label={`Masa ${g.board} sonucu`}
                                      className={`result-select ${shownResult(g) ? "has-result" : ""}`}
                                      value={shownResult(g) ?? ""}
                                      disabled={busy}
                                      onChange={(e) => {
                                        setResultError("");
                                        const result = (e.target.value ||
                                          null) as Result | null;
                                        const black = g.black!;
                                        setResultDraft((current) => {
                                          const next = { ...current };
                                          if (result === g.result)
                                            delete next[g.board];
                                          else
                                            next[g.board] = {
                                              board: g.board,
                                              white: g.white,
                                              black,
                                              previous: current[g.board]
                                                ? current[g.board].previous
                                                : g.result,
                                              result,
                                            };
                                          return next;
                                        });
                                      }}
                                    >
                                      <option value="">Sonuç seç</option>
                                      <option value="1-0">1 – 0</option>
                                      <option value="1/2">½ – ½</option>
                                      <option value="0-1">0 – 1</option>
                                      <option value="+-">+ – − (hükmen)</option>
                                      <option value="-+">− – + (hükmen)</option>
                                      <option value="--">
                                        − – − (çift hükmen)
                                      </option>
                                    </select>
                                    {(resultDraft[g.board] || g.result) && (
                                      <small className="board-result-state">
                                        {resultDraft[g.board]
                                          ? resultSaving
                                            ? "Kaydediliyor…"
                                            : "Kaydedilmedi"
                                          : "Kaydedildi"}
                                      </small>
                                    )}
                                  </div>
                                )
                              ) : (
                                <span
                                  className={`result ${g.result ? "has-result" : ""}`}
                                >
                                  {isKnockout
                                    ? knockoutScoreText(g, koMatchFormat)
                                    : resultLabel(g.result)}
                                </span>
                              )}
                            </td>
                            <td role="cell" className="pairing-black">
                              <small className="pairing-color">
                                {isKnockout && koMatchFormat === "two-game"
                                  ? "1. Oyun Siyah"
                                  : "Siyah"}
                              </small>
                              {g.black && bEntry ? (
                                <>
                                  <button
                                    className="player-name"
                                    onClick={() => openPlayer(g.black!)}
                                  >
                                    {isKnockout && bEntry.number > 0 && (
                                      <span className="seed-tag">
                                        #{bEntry.number}
                                      </span>
                                    )}{" "}
                                    {name(g.black)}
                                    {bGuest && (
                                      <GuestBadge
                                        guest={bGuest.guest}
                                        affiliation={bGuest.affiliation}
                                      />
                                    )}
                                  </button>
                                  <Rating
                                    itu={bEntry.itu}
                                    official={bEntry.official}
                                    kind={bEntry.officialType}
                                    officialOnly={!t.countsRating}
                                  />
                                </>
                              ) : (
                                <span className="bye-label">
                                  Tur atladı{" "}
                                  <small>1 puan · ratinge dahil değil</small>
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
              {editingResults && round.games.some((g) => g.black) && (
                <div className="round-save">
                  {resultError && (
                    <p className="form-error round-save-error" role="alert">
                      {resultError}
                    </p>
                  )}
                  <span role="status">
                    {hasPendingResults
                      ? `${isKnockout ? koDraftResults.length : draftResults.length} değişiklik kaydedilmedi`
                      : missingResults > 0
                        ? "Sonuçlar kaydedildiğinde yayınlanır."
                        : "Tüm sonuçlar kaydedildi."}
                  </span>
                  {hasPendingResults && (
                    <button
                      className="button secondary"
                      disabled={busy}
                      onClick={() => {
                        setResultDraft({});
                        setKoResultDraft({});
                        setResultError("");
                      }}
                    >
                      Değişiklikleri geri al
                    </button>
                  )}
                  <button
                    className="button"
                    disabled={busy || disconnected || !hasPendingResults}
                    onClick={saveResults}
                  >
                    <Check size={16} />
                    {resultError
                      ? "Kaydetmeyi tekrar dene"
                      : "Sonuçları kaydet"}
                  </button>
                </div>
              )}
              {round.games.some(
                (g) => g.board === 0 && g.result === "bye",
              ) && (
                <p className="footnote inset ko-byes-strip">
                  <strong>Doğrudan tur atlayanlar (Bay):</strong>{" "}
                  {round.games
                    .filter((g) => g.board === 0 && g.result === "bye")
                    .map(
                      (g) =>
                        `#${entry(g.white).number || g.slotA || ""} ${name(g.white)}`,
                    )
                    .join(", ")}
                </p>
              )}
              {round.games.some((g) => g.result === "absent") && (
                <p className="footnote inset">
                  {isRoundRobin ? "Serbest tur (Bay):" : "Oynamayanlar:"}{" "}
                  {round.games
                    .filter((g) => g.result === "absent")
                    .map((g) => name(g.white))
                    .join(", ")}{" "}
                  · 0 puan
                </p>
              )}
            </>
          )}
        </div>
      )}
      {tab === "standings" && (
        <>
          <div className="card table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Sıra</th>
                  <th>Oyuncu</th>
                  <th>
                    {t.countsRating
                      ? `${club.ratingLabel} / Resmî`
                      : "Resmî rating"}
                  </th>
                  {isKnockout ? (
                    <>
                      <th>Aşama / Derece</th>
                      <th>Maç (G–M)</th>
                    </>
                  ) : isRoundRobin ? (
                    <>
                      <th>Puan</th>
                      <th title="Sonneborn-Berger">SB</th>
                      <th>Galibiyet</th>
                    </>
                  ) : (
                    <>
                      <th>Puan</th>
                      <th title="Buchholz Cut-1">BH-C1</th>
                      <th title="Buchholz">BH</th>
                      <th title="Sonneborn-Berger">SB</th>
                    </>
                  )}
                  {t.status === "finished" && t.countsRating && (
                    <th>{club.ratingLabel} değişimi</th>
                  )}
                  {t.status === "finished" && t.countsPoints && <th>GP</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const change = t.ratingChanges.find(
                    (c) => c.playerId === r.playerId,
                  );
                  const gm = guestMeta(r.playerId, r.guest, r.affiliation);
                  return (
                    <tr key={r.playerId}>
                      <td>
                        {t.status === "finished" && r.rank <= 3 && !r.tied ? (
                          <span className={`medal medal-${r.rank}`}>
                            {r.rank}
                          </span>
                        ) : (
                          `${r.rank}${r.tied ? "=" : ""}`
                        )}
                      </td>
                      <td>
                        <button
                          className="player-name"
                          onClick={() => openPlayer(r.playerId)}
                        >
                          {r.name}
                          <GuestBadge
                            guest={gm.guest}
                            affiliation={gm.affiliation}
                          />
                        </button>
                      </td>
                      <td>
                        <Rating
                          itu={r.itu}
                          official={r.official}
                          kind={r.officialType}
                          officialOnly={!t.countsRating}
                        />
                      </td>
                      {isKnockout ? (
                        <>
                          <td>
                            <span
                              className={`pill ${r.stageLabel === "Şampiyon" ? "champion-pill" : r.eliminated ? "muted-pill" : ""}`}
                            >
                              {r.stageLabel ?? "—"}
                            </span>
                          </td>
                          <td>
                            <b className="score-value">
                              {r.matchWins ?? 0}–{r.matchLosses ?? 0}
                            </b>
                          </td>
                        </>
                      ) : isRoundRobin ? (
                        <>
                          <td>
                            <b className="score-value">{fmt(r.score)}</b>
                          </td>
                          <td>{fmt(r.sb)}</td>
                          <td>{r.matchWins ?? 0}</td>
                        </>
                      ) : (
                        <>
                          <td>
                            <b className="score-value">{fmt(r.score)}</b>
                          </td>
                          <td>{fmt(r.bhCut)}</td>
                          <td>{fmt(r.bh)}</td>
                          <td>{fmt(r.sb)}</td>
                        </>
                      )}
                      {t.status === "finished" && t.countsRating && (
                        <td>
                          {change?.after !== null &&
                          change?.after !== undefined ? (
                            <span
                              className={
                                change.delta! >= 0 ? "positive" : "negative"
                              }
                            >
                              {change.before === null
                                ? `${change.after} (ilk)`
                                : signed(change.delta!)}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                      )}
                      {t.status === "finished" && t.countsPoints && (
                        <td
                          title={
                            gm.guest
                              ? "Misafir oyuncular dönem Grand Prix puanı almaz"
                              : undefined
                          }
                        >
                          <strong>{gpForRow(r)}</strong>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!rows.length && (
              <Empty title="Henüz oyuncu yok">
                Katılımcılar eklendiğinde sıralama burada görünür.
              </Empty>
            )}
          </div>
          <p className="footnote">
            {isKnockout
              ? "Sıralama elenilen tura göre belirlenir. Aynı turda elenen oyuncular eşit sıra (“=”) paylaşır."
              : isRoundRobin
                ? "Sıralama: Puan → Kendi aralarındaki maç → Sonneborn-Berger (SB) → Galibiyet sayısı → kayıtlı kura. Tam eşitliklerde “=” gösterilir."
                : "Sıralama: Puan → BH-C1 → BH → SB → kayıtlı kura. Tam eşitliklerde “=” gösterilir. Canlı tie-break değerleri geçicidir. Ratingler katılım sırasında kaydedilen değerlerdir."}
          </p>
        </>
      )}
      {tab === "participants" &&
        (t.status === "draft" && user ? (
          <ParticipantPicker
            selected={selectedRoster}
            setSelected={selectRoster}
            dirty={rosterDirty}
            changed={rosterChanged}
            savedCount={savedRoster.length}
            maxPlayers={
              isKnockout
                ? (t.knockout?.targetSize ?? 256)
                : isRoundRobin
                  ? MAX_ROUND_ROBIN_PLAYERS
                  : 200
            }
            showCap={
              (isKnockout && !!t.knockout?.targetSize) || isRoundRobin
            }
            knockoutPreview={
              isKnockout
                ? knockoutPreviewText(
                    selectedRoster.size,
                    koStyle,
                    t.knockout?.targetSize,
                  )
                : isRoundRobin
                  ? roundRobinPreviewText(selectedRoster.size, rrDouble)
                  : undefined
            }
            onDiscard={() => setRosterDraft(null)}
            disabled={busy || disconnected}
            players={state.players.filter(
              (p) =>
                !p.archivedAt || t.entries.some((e) => e.playerId === p.id),
            )}
            last={lastTournament}
            onNewPlayer={(ids) => onNewPlayer(ids, () => setRosterDraft(null))}
            onSave={async (ids) => {
              if (
                await action("tournament.entries", {
                  tournamentId: t.id,
                  playerIds: ids,
                })
              )
                setRosterDraft(null);
            }}
          />
        ) : (
          <div className="card table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Başlangıç no.</th>
                  <th>Oyuncu</th>
                  <th>
                    {t.countsRating
                      ? `${club.ratingLabel} / Resmî`
                      : "Resmî rating"}
                  </th>
                  <th>Eşlendirme ratingi</th>
                  {!isKnockout && <th>Katılım</th>}
                  <th>Durum</th>
                  {user && t.status === "live" && <th />}
                </tr>
              </thead>
              <tbody>
                {t.entries.map((e) => {
                  const koStanding = isKnockout
                    ? rows.find((r) => r.playerId === e.playerId)
                    : undefined;
                  const koActive = activeKoSet?.has(e.playerId) ?? true;
                  const gm = guestMeta(e.playerId, e.guest, e.affiliation);
                  return (
                    <tr key={e.playerId}>
                      <td>{e.number || "—"}</td>
                      <td>
                        <button
                          className="player-name"
                          onClick={() => openPlayer(e.playerId)}
                        >
                          {e.name}
                          <GuestBadge
                            guest={gm.guest}
                            affiliation={gm.affiliation}
                          />
                        </button>
                      </td>
                      <td>
                        <Rating
                          itu={e.itu}
                          official={e.official}
                          kind={e.officialType}
                          officialOnly={!t.countsRating}
                        />
                      </td>
                      <td>{e.seed || "—"}</td>
                      {!isKnockout && (
                        <td>{e.joinedRound ?? 1}. turdan itibaren</td>
                      )}
                      <td>
                        <span
                          className={`pill ${isKnockout && koStanding?.eliminated ? "muted-pill" : ""}`}
                        >
                          {e.withdrawn
                            ? "Çekildi"
                            : isKnockout
                              ? (koStanding?.stageLabel ?? "Aktif")
                              : (e.joinedRound ?? 1) > t.rounds.length
                                ? `${e.joinedRound}. turu bekliyor`
                                : "Aktif"}
                        </span>
                      </td>
                      {user && t.status === "live" && (
                        <td>
                          {(!isKnockout || koActive) && (
                            <button
                              className="text-button"
                              disabled={!allDone || busy}
                              onClick={() => {
                                if (
                                  confirm(
                                    `${e.name} ${e.withdrawn ? "yeniden eşlendirmeye alınsın" : "sonraki turlardan çekilsin"} mı?`,
                                  )
                                )
                                  action("player.withdraw", {
                                    tournamentId: t.id,
                                    playerId: e.playerId,
                                    withdrawn: !e.withdrawn,
                                  });
                              }}
                            >
                              {e.withdrawn
                                ? "Geri al"
                                : "Çekildi olarak işaretle"}
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
      {tab === "info" && (
        <div className="settings-grid">
          <div className="card padded">
            <h2>Turnuva kuralları</h2>
            <dl>
              <dt>Format</dt>
              <dd>{formatBadge(t)}</dd>
              <dt>Eşlendirme</dt>
              <dd>
                {isKnockout
                  ? "FIDE Dünya Kupası sabit eleme ağacı (N+1−x)"
                  : isRoundRobin
                    ? "FIDE Berger · Döner Turnuva"
                    : "FIDE Dutch 2026 · bbpPairings 6.0.0"}
              </dd>
              {isRoundRobin && (
                <>
                  <dt>Devre türü</dt>
                  <dd>
                    {rrDouble
                      ? "Çift Maç (Çift Devre · Rövanşlı)"
                      : "Tek Maç (Tek Devre)"}
                  </dd>
                </>
              )}
              {isKnockout && (
                <>
                  {t.knockout?.targetSize && (
                    <>
                      <dt>Oyuncu kapasitesi</dt>
                      <dd>{t.knockout.targetSize} oyuncu</dd>
                    </>
                  )}
                  <dt>Maç formatı</dt>
                  <dd>{matchFormatLabel(koMatchFormat)}</dd>
                  {koStyle === "single" ? (
                    <>
                      <dt>Üçüncülük maçı</dt>
                      <dd>{t.knockout?.thirdPlaceMatch ? "Var" : "Yok"}</dd>
                    </>
                  ) : (
                    <>
                      <dt>Büyük Final kuralı</dt>
                      <dd>
                        Alt Grup şampiyonu ilk finali kazanırsa rövanş (Reset)
                      </dd>
                    </>
                  )}
                </>
              )}
              <dt>Başlangıç sıralaması</dt>
              <dd>
                {t.countsRating
                  ? `${club.ratingLabel} → resmî Elo/UKD → geçici referans`
                  : `Yalnız resmî Elo/UKD (${club.ratingLabel} kullanılmaz)`}
              </dd>
              <dt>Tur sayısı</dt>
              <dd>
                {isKnockout
                  ? `${t.roundsPlanned} (${t.knockout?.bracketSize || bracketSizeFor(Math.max(2, t.entries.length))}’lük ağaç)`
                  : isRoundRobin
                    ? `${t.roundsPlanned} (FIDE Berger)`
                    : `${t.roundsPlanned} (başlangıçta sabit)`}
              </dd>
              {!isKnockout && (
                <>
                  <dt>Skor</dt>
                  <dd>Galibiyet 1 · Beraberlik ½ · Mağlubiyet 0</dd>
                  {format === "swiss" && (
                    <>
                      <dt>Geç katılım</dt>
                      <dd>
                        Sonraki eşlendirilmemiş tur · kaçırılan turlar 0 puan,
                        rating dışı
                      </dd>
                    </>
                  )}
                </>
              )}
              <dt>Dönem puanları</dt>
              <dd>{t.countsPoints ? "Dahil" : "Hariç"}</dd>
              <dt>{club.ratingLabel}</dt>
              <dd>{t.countsRating ? "Dahil" : "Hariç"}</dd>
              <dt>Renk kurası</dt>
              <dd>
                1 numaranın başlangıç rengi:{" "}
                {t.initialColor === "w" ? "Beyaz" : "Siyah"}
              </dd>
            </dl>
            <p className="footnote">
              Kulüp turnuvasıdır; resmî FIDE ratingi üretmez.
            </p>
            {user && format === "swiss" && allDone && (
              <a
                className="button secondary small"
                href={clubApiUrl(club.slug, `/tournaments/${t.id}/trf`)}
              >
                <Download size={15} />
                TRF indir
              </a>
            )}
          </div>
          <div className="card padded">
            <h2>Rating politikası</h2>
            <dl>
              <dt>Referans</dt>
              <dd>{t.policy.reference}</dd>
              <dt>İlk rating</dt>
              <dd>
                {t.policy.initialMethod === "performance"
                  ? "Yumuşatılmış performans"
                  : "Referans + Elo değişimi"}
              </dd>
              <dt>Geçici dönem</dt>
              <dd>
                {t.policy.provisionalGames} maç · K={t.policy.provisionalK}
              </dd>
              <dt>Yerleşik rating</dt>
              <dd>K={t.policy.establishedK}</dd>
              <dt>İlk performans üst sınırı</dt>
              <dd>
                {t.policy.initialMethod === "performance" &&
                t.policy.initialPerformanceCapEnabled
                  ? (t.policy.initialPerformanceCap ?? 1900)
                  : "Kapalı"}
              </dd>
            </dl>
            <p className="footnote">
              Politika turnuva başlangıcında kaydedilir. Byeler ve hükmen
              sonuçlar Elo hesaplamasına girmez.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
