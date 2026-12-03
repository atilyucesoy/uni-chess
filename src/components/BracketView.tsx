import { useMemo, useState } from "react";
import { Crown, Search, Trophy, X } from "lucide-react";
import type { Entry, MatchFormat, Tournament } from "../../shared/types";
import {
  buildBracketViewModel,
  formatScoreHalf,
  resolveKnockoutMatch,
  type BracketColumn,
  type BracketNode,
  type SlotPlayer,
} from "../../shared/knockout";

function playerScoreInNode(
  node: BracketNode,
  playerId: string | undefined,
  matchFormat: MatchFormat,
): { text: string; armageddonWin: boolean } | null {
  if (!playerId || !node.game) return null;
  const g = node.game;
  if (g.result === "bye") return { text: "Bay", armageddonWin: false };
  if (!g.black) return null;
  if (g.result === "--") return { text: "−", armageddonWin: false };

  const isWhite = g.white === playerId;
  if (g.legs && g.legs.length > 0) {
    const s = resolveKnockoutMatch(
      g.white,
      g.black,
      matchFormat,
      g.legs,
      g.tiebreak,
    );
    if (s.legsCompleted === 0 && !g.result) return null;
    const pts = isWhite ? s.scoreA : s.scoreB;
    const armWin = s.needsTiebreak && s.winnerId === playerId;
    return {
      text: `${formatScoreHalf(pts)}${armWin ? "*" : ""}`,
      armageddonWin: armWin,
    };
  }
  if (!g.result) return null;
  if (g.result === "+-") return { text: isWhite ? "+" : "−", armageddonWin: false };
  if (g.result === "-+") return { text: isWhite ? "−" : "+", armageddonWin: false };
  if (g.result === "1-0") return { text: isWhite ? "1" : "0", armageddonWin: false };
  if (g.result === "0-1") return { text: isWhite ? "0" : "1", armageddonWin: false };
  return null;
}

function BracketCard({
  node,
  entriesById,
  matchFormat,
  highlightedIds,
  hasSearch,
  openPlayer,
  titleOverride,
}: {
  node: BracketNode;
  entriesById: Map<string, Entry>;
  matchFormat: MatchFormat;
  highlightedIds: Set<string>;
  hasSearch: boolean;
  openPlayer: (id: string) => void;
  titleOverride?: string;
}) {
  if (node.status === "phantom") {
    return <div className="bracket-card phantom" aria-hidden="true" />;
  }

  const slotA = node.slotA;
  const slotB = node.slotB;
  const isBye = node.game?.result === "bye" || (node.waveNumber === 1 && ((slotA && !slotB) || (!slotA && slotB)));

  const renderSlot = (
    slot: SlotPlayer | null,
    fallbackLabel: string,
    isBottom: boolean,
  ) => {
    const entry = slot ? entriesById.get(slot.playerId) : undefined;
    const isWinner =
      node.status === "done" &&
      !!slot &&
      node.winner?.playerId === slot.playerId;
    const isLoser =
      node.status === "done" &&
      !!slot &&
      (node.loser?.playerId === slot.playerId || node.game?.result === "--");
    const isHit = !!slot && highlightedIds.has(slot.playerId);
    const score = playerScoreInNode(node, slot?.playerId, matchFormat);
    const isWhiteG1 =
      !!slot && !!node.game?.black && node.game.white === slot.playerId;
    const isBlackG1 =
      !!slot && !!node.game?.black && node.game.black === slot.playerId;

    return (
      <div
        className={`bracket-slot ${isBottom ? "bottom" : "top"} ${isWinner ? "slot-winner" : ""} ${isLoser ? "slot-loser" : ""} ${isHit ? "highlighted" : ""}`}
      >
        <span className="bracket-seed">
          {slot ? `#${entry?.number || slot.seed}` : "—"}
        </span>
        {entry ? (
          <button
            type="button"
            className="bracket-player-btn"
            onClick={() => openPlayer(entry.playerId)}
            title={`${entry.name} (${entry.itu ? `İTÜ ${entry.itu}` : entry.official ? `${entry.officialType} ${entry.official}` : "Derecesiz"})`}
          >
            {isWhiteG1 && <i className="piece-dot white-piece" />}
            {isBlackG1 && <i className="piece-dot black-piece" />}
            <span className="bracket-player-name">{entry.name}</span>
          </button>
        ) : (
          <span className="bracket-placeholder">
            {isBye ? "Bay" : fallbackLabel}
          </span>
        )}
        <span
          className={`bracket-score ${score?.armageddonWin ? "arm-win" : ""}`}
          title={score?.armageddonWin ? "Armageddon ile kazandı" : undefined}
        >
          {score ? score.text : ""}
        </span>
      </div>
    );
  };

  const cardHit =
    (slotA && highlightedIds.has(slotA.playerId)) ||
    (slotB && highlightedIds.has(slotB.playerId));
  const dimmed = hasSearch && !cardHit;

  const badgeText =
    titleOverride ??
    (node.game?.board
      ? `Masa ${node.game.board}`
      : isBye
        ? "Bay"
        : `${node.waveNumber}. Tur`);

  return (
    <article
      className={`bracket-card ${node.status} ${isBye ? "is-bye" : ""} ${cardHit ? "card-hit" : ""} ${dimmed ? "dimmed" : ""}`}
      data-match-id={node.matchId}
    >
      <div className="bracket-card-head">
        <span>{badgeText}</span>
        {node.game?.tiebreak && <span className="bracket-arm-tag">Arm</span>}
        {node.status === "live" && !node.game?.result && (
          <span className="bracket-live-dot" title="Devam ediyor" />
        )}
      </div>
      {renderSlot(slotA, node.labelA ?? "Bekleniyor", false)}
      {renderSlot(slotB, node.labelB ?? "Bekleniyor", true)}
    </article>
  );
}

function BracketSectionTree({
  columns,
  entriesById,
  matchFormat,
  highlightedIds,
  hasSearch,
  openPlayer,
  treeType,
  extraNode,
}: {
  columns: BracketColumn[];
  entriesById: Map<string, Entry>;
  matchFormat: MatchFormat;
  highlightedIds: Set<string>;
  hasSearch: boolean;
  openPlayer: (id: string) => void;
  treeType: "winners" | "losers";
  extraNode?: BracketNode | null;
}) {
  return (
    <div
      className="bracket-scroll"
      role="region"
      aria-label={treeType === "winners" ? "Üst grup turnuva ağacı" : "Alt grup turnuva ağacı"}
    >
      <div className={`bracket-tree ${treeType}`}>
        {columns.map((col, colIdx) => {
          const isLast = colIdx === columns.length - 1;
          const visibleNodes = col.nodes.filter((n) => n.status !== "phantom");
          const key = `${treeType}-${colIdx}`;
          return (
            <div className={`bracket-col ${isLast ? "last-col" : ""}`} key={key}>
              <div className="bracket-col-head">
                <strong>{col.title}</strong>
                <small>{visibleNodes.length} maç</small>
              </div>
              <div className="bracket-col-nodes">
                {col.nodes.map((node, nodeIdx) => (
                  <div
                    className={`bracket-node-wrap ${!isLast && treeType === "winners" ? (nodeIdx % 2 === 0 ? "pair-top" : "pair-bottom") : ""}`}
                    key={node.matchId}
                  >
                    <BracketCard
                      node={node}
                      entriesById={entriesById}
                      matchFormat={matchFormat}
                      highlightedIds={highlightedIds}
                      hasSearch={hasSearch}
                      openPlayer={openPlayer}
                    />
                  </div>
                ))}
                {isLast && extraNode && (
                  <div className="bracket-third-wrap">
                    <div className="bracket-third-heading">3.’lük Maçı</div>
                    <BracketCard
                      node={extraNode}
                      entriesById={entriesById}
                      matchFormat={matchFormat}
                      highlightedIds={highlightedIds}
                      hasSearch={hasSearch}
                      openPlayer={openPlayer}
                      titleOverride={
                        extraNode.game?.board
                          ? `Masa ${extraNode.game.board} · 3.’lük`
                          : "3.’lük Maçı"
                      }
                    />
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function BracketView({
  t,
  openPlayer,
}: {
  t: Tournament;
  openPlayer: (id: string) => void;
}) {
  const vm = useMemo(() => buildBracketViewModel(t), [t]);
  const entriesById = useMemo(
    () => new Map(t.entries.map((e) => [e.playerId, e])),
    [t.entries],
  );
  const [query, setQuery] = useState("");
  const [sectionFilter, setSectionFilter] = useState<
    "all" | "winners" | "losers" | "final"
  >("all");

  const normalizedQuery = query.trim().toLocaleLowerCase("tr");
  const highlightedIds = useMemo(() => {
    if (!normalizedQuery) return new Set<string>();
    return new Set(
      t.entries
        .filter((e) =>
          e.name.toLocaleLowerCase("tr").includes(normalizedQuery),
        )
        .map((e) => e.playerId),
    );
  }, [t.entries, normalizedQuery]);

  const matchFormat = t.knockout?.matchFormat ?? "two-game";

  if (t.entries.length < 2) {
    return (
      <div className="card padded">
        <p className="muted">
          Turnuva ağacı en az 2 oyuncu kaydedildiğinde oluşturulur.
        </p>
      </div>
    );
  }

  const champion = vm.championId ? entriesById.get(vm.championId) : undefined;
  const runnerUp = vm.runnerUpId ? entriesById.get(vm.runnerUpId) : undefined;

  return (
    <div className="bracket-container">
      <div className="bracket-toolbar card">
        <div className="bracket-toolbar-row">
          <label className="search-box bracket-search">
            <Search size={16} />
            <input
              aria-label="Ağaçta oyuncu ara"
              placeholder="Ağaçta oyuncu vurgula…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                className="icon-button"
                aria-label="Aramayı temizle"
                onClick={() => setQuery("")}
              >
                <X size={14} />
              </button>
            )}
          </label>

          {vm.style === "double" && (
            <div className="tabs bracket-section-tabs">
              {(
                [
                  ["all", "Tümü"],
                  ["winners", "Üst Grup"],
                  ["losers", "Alt Grup"],
                  ["final", "Büyük Final"],
                ] as const
              ).map(([key, label]) => (
                <button
                  type="button"
                  key={key}
                  className={sectionFilter === key ? "selected" : ""}
                  onClick={() => setSectionFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {champion && vm.complete && (
        <div className="bracket-champion-strip">
          <Crown size={20} />
          <span>
            <strong>{champion.name}</strong> · Turnuva Şampiyonu
            {runnerUp ? ` · Finalist: ${runnerUp.name}` : ""}
          </span>
        </div>
      )}

      {vm.style === "single" ? (
        <div className="card bracket-card-shell">
          <BracketSectionTree
            columns={vm.winners}
            entriesById={entriesById}
            matchFormat={matchFormat}
            highlightedIds={highlightedIds}
            hasSearch={!!normalizedQuery}
            openPlayer={openPlayer}
            treeType="winners"
            extraNode={vm.thirdPlace}
          />
        </div>
      ) : (
        <div className="bracket-double-stack">
          {(sectionFilter === "all" || sectionFilter === "final") &&
            vm.grandFinal && (
              <section className="card padded bracket-gf-section">
                <div className="bracket-section-title">
                  <Trophy size={17} />
                  <h3>Büyük Final</h3>
                  <small>
                    Alt Grup şampiyonu ilk finali kazanırsa rövanş (Reset) oynanır.
                  </small>
                </div>
                <div className="bracket-gf-grid">
                  <BracketCard
                    node={vm.grandFinal}
                    entriesById={entriesById}
                    matchFormat={matchFormat}
                    highlightedIds={highlightedIds}
                    hasSearch={!!normalizedQuery}
                    openPlayer={openPlayer}
                    titleOverride={
                      vm.grandFinal.game?.board
                        ? `Masa ${vm.grandFinal.game.board} · Büyük Final`
                        : "Büyük Final"
                    }
                  />
                  {vm.grandFinalReset && (
                    <BracketCard
                      node={vm.grandFinalReset}
                      entriesById={entriesById}
                      matchFormat={matchFormat}
                      highlightedIds={highlightedIds}
                      hasSearch={!!normalizedQuery}
                      openPlayer={openPlayer}
                      titleOverride={
                        vm.grandFinalReset.game?.board
                          ? `Masa ${vm.grandFinalReset.game.board} · Final Rövanşı`
                          : "Final Rövanşı (Reset)"
                      }
                    />
                  )}
                </div>
              </section>
            )}

          {(sectionFilter === "all" || sectionFilter === "winners") && (
            <section className="card bracket-card-shell">
              <div className="bracket-section-banner winners">
                <strong>Üst Grup (Kazananlar)</strong>
                <small>
                  {vm.bracketSize}’lik ağaç · Yenilen Alt Gruba düşer
                </small>
              </div>
              <BracketSectionTree
                columns={vm.winners}
                entriesById={entriesById}
                matchFormat={matchFormat}
                highlightedIds={highlightedIds}
                hasSearch={!!normalizedQuery}
                openPlayer={openPlayer}
                treeType="winners"
              />
            </section>
          )}

          {(sectionFilter === "all" || sectionFilter === "losers") &&
            vm.losers.length > 0 && (
              <section className="card bracket-card-shell">
                <div className="bracket-section-banner losers">
                  <strong>Alt Grup (Kaybedenler)</strong>
                  <small>İkinci mağlubiyette elenme</small>
                </div>
                <BracketSectionTree
                  columns={vm.losers}
                  entriesById={entriesById}
                  matchFormat={matchFormat}
                  highlightedIds={highlightedIds}
                  hasSearch={!!normalizedQuery}
                  openPlayer={openPlayer}
                  treeType="losers"
                />
              </section>
            )}
        </div>
      )}

      <p className="footnote">
        FIDE Dünya Kupası sabit eleme ağacı (N+1−x). Yıldıza (*) sahip skorlar
        Armageddon galibiyetini gösterir. Oyuncu adına tıklayarak profilini
        açabilirsin.
      </p>
    </div>
  );
}
