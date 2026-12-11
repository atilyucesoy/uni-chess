import { useState } from "react";
import { Check, Plus } from "lucide-react";
import {
  tournamentFormat,
  type KnockoutStyle,
  type MatchFormat,
  type Tournament,
  type TournamentFormat,
} from "../../shared/types";
import { KNOCKOUT_SIZES, plannedRoundsFor } from "../../shared/knockout";
import { MAX_ROUND_ROBIN_PLAYERS } from "../../shared/round-robin";
import { useClub } from "../lib/club";
import { Field } from "./UiPrimitives";

export function RenameTournamentForm({
  currentName,
  onSave,
}: {
  currentName: string;
  onSave: (name: string) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (saving) return;
        setSaving(true);
        const d = new FormData(e.currentTarget);
        await onSave(String(d.get("name") ?? ""));
        setSaving(false);
      }}
    >
      <Field label="Yeni turnuva adı">
        <input
          autoFocus
          name="name"
          required
          maxLength={120}
          defaultValue={currentName}
        />
      </Field>
      <button className="button full" type="submit" disabled={saving}>
        <Check size={17} />
        {saving ? "Kaydediliyor…" : "Adı kaydet"}
      </button>
    </form>
  );
}

export function TournamentForm({
  tournament: t,
  semesters,
  activeSemester,
  onSave,
}: {
  tournament?: Tournament;
  semesters: string[];
  activeSemester: string;
  onSave: (data: object) => Promise<void>;
}) {
  const club = useClub();
  const [format, setFormat] = useState<TournamentFormat>(
    t ? tournamentFormat(t) : "swiss",
  );
  const [style, setStyle] = useState<KnockoutStyle>(
    t?.knockout?.style ?? "single",
  );
  const [targetSize, setTargetSize] = useState<number>(
    t?.knockout?.targetSize ?? 64,
  );
  const [matchFormat, setMatchFormat] = useState<MatchFormat>(
    t?.knockout?.matchFormat ?? "two-game",
  );
  const [thirdPlace, setThirdPlace] = useState(
    t?.knockout?.thirdPlaceMatch ?? true,
  );
  const [doubleRound, setDoubleRound] = useState(
    t?.roundRobin?.doubleRound ?? false,
  );
  const [points, setPoints] = useState(t?.countsPoints ?? true);
  const [rated, setRated] = useState(t?.countsRating ?? true);
  const [togglesTouched, setTogglesTouched] = useState(!!t);
  const [saving, setSaving] = useState(false);

  function switchFormat(next: TournamentFormat) {
    setFormat(next);
    if (!togglesTouched) {
      const def = next !== "knockout";
      setPoints(def);
      setRated(def);
    }
  }

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (saving) return;
        setSaving(true);
        const d = new FormData(e.currentTarget);
        await onSave({
          name: d.get("name"),
          date: d.get("date"),
          semester: d.get("semester"),
          format,
          ...(format === "swiss"
            ? { roundsPlanned: Number(d.get("rounds")) }
            : format === "knockout"
              ? {
                  knockout: {
                    style,
                    matchFormat,
                    thirdPlaceMatch: style === "single" ? thirdPlace : false,
                    targetSize,
                  },
                }
              : {
                  roundRobin: {
                    doubleRound,
                  },
                }),
          timeControl: d.get("time"),
          countsPoints: points,
          countsRating: rated,
        });
        setSaving(false);
      }}
    >
      <Field label="Turnuva adı">
        <input
          autoFocus
          name="name"
          required
          maxLength={120}
          placeholder={
            format === "knockout"
              ? `Örn. ${club.brandPrefix} Kupası 2026`
              : format === "round-robin"
                ? `Örn. ${club.brandPrefix} Döner Turnuva`
                : "Örn. Cuma Yıldırım Turnuvası"
          }
          defaultValue={t?.name}
        />
      </Field>
      <div className="field">
        <span>Turnuva formatı</span>
        <div
          className="format-segmented format-segmented-3"
          role="radiogroup"
          aria-label="Turnuva formatı"
        >
          <button
            type="button"
            role="radio"
            aria-checked={format === "swiss"}
            className={format === "swiss" ? "selected" : ""}
            onClick={() => switchFormat("swiss")}
          >
            <strong>İsviçre sistemi</strong>
            <small>FIDE Dutch · sabit tur</small>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={format === "knockout"}
            className={format === "knockout" ? "selected" : ""}
            onClick={() => switchFormat("knockout")}
          >
            <strong>Kupa (Eleme)</strong>
            <small>FIDE Dünya Kupası ağacı</small>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={format === "round-robin"}
            className={format === "round-robin" ? "selected" : ""}
            onClick={() => switchFormat("round-robin")}
          >
            <strong>Döner (Round-Robin)</strong>
            <small>Herkes birbiriyle oynar</small>
          </button>
        </div>
      </div>
      {format === "knockout" && (
        <div className="knockout-form-panel">
          <div className="form-row">
            <Field label="Eleme türü">
              <select
                name="knockoutStyle"
                value={style}
                onChange={(e) => setStyle(e.target.value as KnockoutStyle)}
              >
                <option value="single">Tek Elemeli</option>
                <option value="double">Çift Elemeli</option>
              </select>
            </Field>
            <Field label="Oyuncu sayısı">
              <select
                name="targetSize"
                value={targetSize}
                onChange={(e) => setTargetSize(Number(e.target.value))}
              >
                {KNOCKOUT_SIZES.map((n) => (
                  <option value={n} key={n}>
                    {n} oyuncu
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Maç formatı">
            <select
              name="matchFormat"
              value={matchFormat}
              onChange={(e) => setMatchFormat(e.target.value as MatchFormat)}
            >
              <option value="two-game">2 Oyun + Armageddon</option>
              <option value="single-game">1 Oyun + Armageddon</option>
            </select>
          </Field>
          {style === "single" ? (
            <label className="check-row">
              <input
                type="checkbox"
                checked={thirdPlace}
                onChange={(e) => setThirdPlace(e.target.checked)}
              />
              <span>
                <strong>Üçüncülük maçı</strong>
                <small>
                  Yarı finalde kaybedenler final turunda 3.’lük maçı oynar.
                </small>
              </span>
            </label>
          ) : (
            <p className="footnote knockout-panel-note">
              Alt Grup şampiyonu Büyük Finali kazanırsa şampiyonu belirlemek
              için Final Rövanşı (Reset) oynanır.
            </p>
          )}
        </div>
      )}
      {format === "round-robin" && (
        <div className="knockout-form-panel">
          <Field label="Devre türü">
            <select
              name="roundRobinMode"
              value={doubleRound ? "double" : "single"}
              onChange={(e) => setDoubleRound(e.target.value === "double")}
            >
              <option value="single">Tek Maç (Tek Devre)</option>
              <option value="double">Çift Maç (Çift Devre · Rövanşlı)</option>
            </select>
          </Field>
          <p className="footnote knockout-panel-note">
            FIDE Berger tablosu ile tüm oyuncular birbiriyle{" "}
            {doubleRound
              ? "biri Beyaz biri Siyah olmak üzere 2 kez"
              : "1 kez"}{" "}
            karşılaşır. En fazla {MAX_ROUND_ROBIN_PLAYERS} oyuncu eklenebilir.
          </p>
        </div>
      )}
      <div className="form-row">
        <Field label="Tarih">
          <input
            name="date"
            type="date"
            required
            defaultValue={t?.date ?? new Date().toLocaleDateString("en-CA")}
          />
        </Field>
        <Field label="Dönem">
          <select
            name="semester"
            required
            defaultValue={t?.semester ?? activeSemester}
          >
            {semesters.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
      </div>
      <div className="form-row">
        {format === "swiss" ? (
          <Field label="Tur sayısı">
            <input
              name="rounds"
              type="number"
              required
              min={1}
              max={15}
              defaultValue={t?.roundsPlanned ?? 7}
            />
          </Field>
        ) : format === "knockout" ? (
          <div className="field">
            <span>Tur sayısı</span>
            <div className="auto-rounds-box">
              {plannedRoundsFor(targetSize, style)} tur
              {style === "double" ? " (+ rövanş)" : ""} · {targetSize}’lik ağaç
            </div>
          </div>
        ) : (
          <div className="field">
            <span>Tur sayısı</span>
            <div className="auto-rounds-box">
              Otomatik (örn. 8 oyuncu → {doubleRound ? "14 tur" : "7 tur"})
            </div>
          </div>
        )}
        <Field label="Zaman kontrolü">
          <input
            name="time"
            required
            maxLength={30}
            defaultValue={
              t?.timeControl ?? (format === "knockout" ? "10+5" : "3+2")
            }
          />
        </Field>
      </div>
      <label className="check-row">
        <input
          type="checkbox"
          checked={points}
          onChange={(e) => {
            setTogglesTouched(true);
            setPoints(e.target.checked);
          }}
        />
        <span>
          <strong>Dönem puanlarına dahil</strong>
          <small>İlk 10 kulüp oyuncusuna Grand Prix puanı ver.</small>
        </span>
      </label>
      <label className="check-row">
        <input
          type="checkbox"
          checked={rated}
          onChange={(e) => {
            setTogglesTouched(true);
            setRated(e.target.checked);
          }}
        />
        <span>
          <strong>{club.ratingLabel}’ya dahil</strong>
          <small>
            Oynanan maçlarla kulüp ratinglerini güncelle ve eşlendirmede{" "}
            {club.ratingLabel} kullan. Kapalıysa yalnız resmî Elo/UKD
            kullanılır.
          </small>
        </span>
      </label>
      <p className="footnote">
        {format === "knockout"
          ? "FIDE Dünya Kupası sabit eleme ağacı (N+1−x). Katılımcı sayısı 2’nin kuvveti değilse liste başları ilk turu bay geçer."
          : format === "round-robin"
            ? "FIDE Berger döner turnuva · Puan → Aralarındaki maç → Sonneborn-Berger → Galibiyet sayısı → kura."
            : "FIDE Dutch · Score → Buchholz Cut-1 → Buchholz → Sonneborn-Berger → kura. Eşlendirme için resmî FIDE turnuva kaydı gerekmez."}
      </p>
      <button className="button full" type="submit" disabled={saving}>
        <Plus size={17} />
        {saving ? "Kaydediliyor…" : t ? "Ayarları kaydet" : "Turnuva oluştur"}
      </button>
    </form>
  );
}
