import { useState } from "react";
import { Check, Copy, Plus } from "lucide-react";
import type { Player, Tournament } from "../../shared/types";
import { Empty, GuestBadge, Rating, SearchBox } from "./UiPrimitives";

export default function ParticipantPicker({
  selected,
  setSelected,
  dirty,
  changed,
  savedCount,
  maxPlayers = 200,
  showCap = false,
  knockoutPreview,
  onDiscard,
  disabled,
  players,
  last,
  onSave,
  onNewPlayer,
}: {
  selected: Set<string>;
  setSelected: (ids: Set<string>) => void;
  dirty: boolean;
  changed: boolean;
  savedCount: number;
  maxPlayers?: number;
  showCap?: boolean;
  knockoutPreview?: string;
  onDiscard: () => void;
  disabled: boolean;
  players: Player[];
  last?: Tournament;
  onSave: (ids: string[]) => Promise<void>;
  onNewPlayer: (ids: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const visible = players.filter((p) =>
    p.name.toLocaleLowerCase("tr").includes(search.toLocaleLowerCase("tr")),
  );
  const allVisibleSelected = visible.every((p) => selected.has(p.id));
  const overCap = selected.size > maxPlayers;

  return (
    <div className="card">
      <div className="picker-heading">
        <div>
          <h2>Katılımcılar</h2>
          <p className="muted">Kayıtlı oyuncuları seç, kadroyu kaydet.</p>
        </div>
        <div className="picker-pills">
          {knockoutPreview && <span className="pill">{knockoutPreview}</span>}
          <span className="pill">
            {showCap ? `${selected.size} / ${maxPlayers}` : selected.size} seçili
          </span>
        </div>
      </div>
      <div className="toolbar inset">
        <SearchBox
          value={search}
          onChange={setSearch}
          placeholder="Oyuncu ara…"
        />
        <div className="button-group">
          <button
            className="button secondary small"
            disabled={disabled || saving || selected.size >= maxPlayers}
            onClick={() => onNewPlayer([...selected])}
          >
            <Plus size={16} />
            Yeni oyuncu oluştur ve ekle
          </button>
          {last && (
            <button
              className="button secondary small"
              onClick={() =>
                setSelected(
                  new Set(
                    last.entries
                      .filter((e) =>
                        players.some(
                          (p) => p.id === e.playerId && !p.archivedAt,
                        ),
                      )
                      .map((e) => e.playerId),
                  ),
                )
              }
            >
              <Copy size={14} />
              Son turnuvadan al
            </button>
          )}
          <button
            className="text-button"
            onClick={() => {
              const next = new Set(selected);
              if (allVisibleSelected) visible.forEach((p) => next.delete(p.id));
              else visible.forEach((p) => next.add(p.id));
              setSelected(next);
            }}
          >
            {allVisibleSelected
              ? search
                ? "Görünenlerin seçimini temizle"
                : "Seçimi temizle"
              : search
                ? "Görünenleri seç"
                : "Tümünü seç"}
          </button>
        </div>
      </div>
      <div className="player-picker">
        {[...players]
          .sort((a, b) => a.name.localeCompare(b.name, "tr"))
          .filter((p) =>
            p.name
              .toLocaleLowerCase("tr")
              .includes(search.toLocaleLowerCase("tr")),
          )
          .map((p) => (
            <label
              className={`pick-player ${selected.has(p.id) ? "picked" : ""}`}
              key={p.id}
            >
              <input
                type="checkbox"
                checked={selected.has(p.id)}
                onChange={(e) => {
                  const next = new Set(selected);
                  e.target.checked ? next.add(p.id) : next.delete(p.id);
                  setSelected(next);
                }}
              />
              <span className="avatar">{p.name[0]}</span>
              <span>
                <strong className="player-name-inline">
                  {p.name}
                  <GuestBadge guest={p.guest} affiliation={p.affiliation} />
                </strong>
                {p.archivedAt && <small>Arşivli · mevcut katılımcı</small>}
                <Rating
                  itu={p.itu}
                  official={p.official}
                  kind={p.officialType}
                />
              </span>
            </label>
          ))}
      </div>
      {!players.length && (
        <Empty title="Kayıtlı oyuncu yok">
          Üstteki yeni oyuncu düğmesiyle burada oluşturup doğrudan turnuvaya
          ekleyebilirsiniz. Oyuncu genel listeye de kaydedilir.
        </Empty>
      )}
      <div className="picker-footer">
        <span className="footnote" role="status">
          {changed
            ? "Kayıtlı kadro başka bir yönetici tarafından değiştirildi. Kaydedersen bu seçim uygulanır."
            : `${savedCount} kayıtlı${dirty ? ` · ${selected.size} seçili, henüz kaydedilmedi` : ""}`}
        </span>
        {dirty && (
          <button
            className="button secondary"
            disabled={saving}
            onClick={onDiscard}
          >
            Kayıtlı seçime dön
          </button>
        )}
        <button
          className="button"
          disabled={disabled || saving || !dirty || overCap}
          onClick={async () => {
            setSaving(true);
            await onSave([...selected]);
            setSaving(false);
          }}
        >
          <Check size={17} />
          {saving ? "Kaydediliyor…" : `${selected.size} oyuncuyu kaydet`}
        </button>
      </div>
    </div>
  );
}
