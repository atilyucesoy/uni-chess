import { useState } from "react";
import { Check, ShieldCheck } from "lucide-react";
import type { Player } from "../../shared/types";
import { useClub } from "../lib/club";
import { Field } from "./UiPrimitives";

export default function PlayerForm({
  player,
  onSave,
}: {
  player?: Player;
  onSave: (data: object) => Promise<void>;
}) {
  const club = useClub();
  const [saving, setSaving] = useState(false);
  const [guest, setGuest] = useState(Boolean(player?.guest));
  const [affiliation, setAffiliation] = useState(player?.affiliation ?? "");

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (saving) return;
        setSaving(true);
        const d = new FormData(e.currentTarget);
        await onSave({
          name: d.get("name"),
          official: d.get("official") ? Number(d.get("official")) : null,
          officialType: d.get("officialType"),
          guest,
          affiliation: guest ? affiliation.trim() : "",
        });
        setSaving(false);
      }}
    >
      <Field label="Ad soyad">
        <input
          name="name"
          autoFocus
          required
          maxLength={120}
          defaultValue={player?.name}
        />
      </Field>
      <div className="form-row">
        <Field label="Resmî rating" hint="Ratingi yoksa boş bırak.">
          <input
            name="official"
            type="number"
            min={100}
            max={3500}
            defaultValue={player?.official ?? ""}
            placeholder="—"
          />
        </Field>
        <Field label="Rating türü">
          <select
            name="officialType"
            defaultValue={player?.officialType ?? "ELO"}
          >
            <option value="ELO">FIDE Standart Elo</option>
            <option value="UKD">UKD</option>
          </select>
        </Field>
      </div>
      <label className="check-row">
        <input
          type="checkbox"
          name="guest"
          checked={guest}
          onChange={(e) => setGuest(e.target.checked)}
        />
        <span>
          <strong>Misafir oyuncu</strong>
          <small>
            Listede M rozeti görünür. {club.ratingLabel} kazanabilir ancak dönem
            Grand Prix puanlarına otomatik olarak dahil edilmez.
          </small>
        </span>
      </label>
      {guest && (
        <Field
          label="Üniversite / Kurum (isteğe bağlı)"
          hint="M rozetinin üzerine gelindiğinde görünür (örn. Boğaziçi)."
        >
          <input
            name="affiliation"
            maxLength={40}
            value={affiliation}
            onChange={(e) => setAffiliation(e.target.value)}
            placeholder="Örn. Boğaziçi"
          />
        </Field>
      )}
      <div className="info-box">
        <ShieldCheck size={19} />
        <p>
          {club.ratingLabel} otomatik hesaplanır. İlk turnuvada resmî rating,
          sonraki turnuvalarda {club.ratingLabel} kullanılır.
        </p>
      </div>
      <button disabled={saving} className="button full" type="submit">
        <Check size={17} />
        {saving ? "Kaydediliyor…" : "Oyuncuyu kaydet"}
      </button>
    </form>
  );
}
