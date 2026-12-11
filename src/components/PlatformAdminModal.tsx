import { useEffect, useState } from "react";
import {
  Check,
  ExternalLink,
  LogIn,
  LogOut,
  Plus,
  ShieldCheck,
} from "lucide-react";
import type { ClubConfig, ClubPalette, SessionUser } from "../../shared/types";
import { CLUB_LOGO_OPTIONS, CLUB_PRESETS, PALETTE_META } from "../lib/club";
import { Field } from "./UiPrimitives";

interface ClubSummary {
  club: ClubConfig;
  players: number;
  tournaments: number;
  updatedAt?: string;
}

export default function PlatformAdminModal({
  user,
  onUserChange,
  onClose,
}: {
  user: SessionUser | null;
  onUserChange: (u: SessionUser | null) => void;
  onClose: () => void;
}) {
  const [clubs, setClubs] = useState<ClubSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [slug, setSlug] = useState("");
  const [name, setName] = useState("");
  const [shortName, setShortName] = useState("");
  const [brandPrefix, setBrandPrefix] = useState("");
  const [ratingLabel, setRatingLabel] = useState("");
  const [gpLabel, setGpLabel] = useState("");
  const [palette, setPalette] = useState<ClubPalette>("crimson");
  const [logoUrl, setLogoUrl] = useState("/clubs/default-crest.svg");
  const [ownerUsername, setOwnerUsername] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [ownerPassword, setOwnerPassword] = useState("");
  const [creating, setCreating] = useState(false);

  async function refreshClubs() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/platform/clubs", { cache: "no-store" });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Kulüpler yüklenemedi.");
      }
      const d = await res.json();
      setClubs(d.clubs ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Kulüpler yüklenemedi.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (user?.isSuperadmin) void refreshClubs();
  }, [user?.isSuperadmin]);

  function applyPreset(key: "hacettepe" | "bogazici") {
    const preset = CLUB_PRESETS[key];
    if (!preset) return;
    setSlug(preset.slug);
    setName(preset.name);
    setShortName(preset.shortName);
    setBrandPrefix(preset.brandPrefix);
    setRatingLabel(preset.ratingLabel);
    setGpLabel(preset.gpLabel);
    setPalette(preset.palette);
    setLogoUrl(preset.logoUrl);
    setOwnerUsername(`${preset.slug}_admin`);
    setOwnerName(`${preset.shortName} Yöneticisi`);
  }

  if (!user?.isSuperadmin) {
    return (
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setError("");
          const d = new FormData(e.currentTarget);
          const res = await fetch("/api/platform/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              username: d.get("username"),
              password: d.get("password"),
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            setError(data.error || "Giriş yapılamadı.");
            return;
          }
          onUserChange(data.user);
        }}
      >
        <p className="form-intro">
          Platform yöneticisi (superadmin) olarak giriş yapın. Yeni üniversite
          kulüpleri oluşturabilir ve tüm kulüp yapılandırmalarını
          yönetebilirsiniz.
        </p>
        <Field label="Kullanıcı adı">
          <input name="username" required autoComplete="username" />
        </Field>
        <Field label="Şifre">
          <input
            name="password"
            type="password"
            required
            autoComplete="current-password"
          />
        </Field>
        {error && <p className="form-error">{error}</p>}
        <button className="button full" type="submit">
          <LogIn size={16} />
          Platform yöneticisi girişi
        </button>
      </form>
    );
  }

  return (
    <div className="platform-admin">
      <div className="platform-admin-bar">
        <span className="pill">
          <ShieldCheck size={14} /> {user.name} · Platform Yöneticisi
        </span>
        <button
          className="button secondary small"
          type="button"
          onClick={async () => {
            await fetch("/api/platform/logout", { method: "POST" });
            onUserChange(null);
            onClose();
          }}
        >
          <LogOut size={14} /> Çıkış
        </button>
      </div>

      {notice && <p className="platform-notice">{notice}</p>}
      {error && <p className="form-error">{error}</p>}

      <section className="platform-section">
        <h4>Kayıtlı üniversiteler ({clubs.length})</h4>
        {loading ? (
          <p className="muted">Yükleniyor…</p>
        ) : (
          <div className="platform-club-list">
            {clubs.map((item) => (
              <div className="platform-club-row" key={item.club.slug}>
                <div className="platform-club-info">
                  <span
                    className="palette-dot"
                    style={{
                      background:
                        PALETTE_META[item.club.palette]?.swatch ?? "#795b40",
                    }}
                  />
                  <div>
                    <strong>{item.club.name}</strong>
                    <small>
                      /{item.club.slug} · {item.players} oyuncu ·{" "}
                      {item.tournaments} turnuva
                    </small>
                  </div>
                </div>
                <a
                  className="button secondary small"
                  href={`/${item.club.slug}`}
                >
                  Aç <ExternalLink size={13} />
                </a>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="platform-section">
        <div className="platform-section-head">
          <h4>Yeni üniversite kulübü oluştur</h4>
          <div className="button-group">
            {!clubs.some((c) => c.club.slug === "hacettepe") && (
              <button
                className="button secondary small"
                type="button"
                onClick={() => applyPreset("hacettepe")}
              >
                Hacettepe şablonu
              </button>
            )}
            {!clubs.some((c) => c.club.slug === "bogazici") && (
              <button
                className="button secondary small"
                type="button"
                onClick={() => applyPreset("bogazici")}
              >
                Boğaziçi şablonu
              </button>
            )}
          </div>
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (creating) return;
            setCreating(true);
            setError("");
            setNotice("");
            try {
              const res = await fetch("/api/platform/clubs", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  slug,
                  name: name || undefined,
                  shortName: shortName || undefined,
                  brandPrefix: brandPrefix || undefined,
                  ratingLabel: ratingLabel || undefined,
                  gpLabel: gpLabel || undefined,
                  palette,
                  logoUrl,
                  ownerUsername,
                  ownerName,
                  ownerPassword,
                }),
              });
              const data = await res.json().catch(() => ({}));
              if (!res.ok) throw new Error(data.error || "Kulüp oluşturulamadı.");
              setNotice(
                `${data.club.name} oluşturuldu! Bağlantı: /${data.club.slug}`,
              );
              setSlug("");
              setName("");
              setShortName("");
              setBrandPrefix("");
              setRatingLabel("");
              setGpLabel("");
              setOwnerUsername("");
              setOwnerName("");
              setOwnerPassword("");
              await refreshClubs();
            } catch (err) {
              setError(
                err instanceof Error ? err.message : "Kulüp oluşturulamadı.",
              );
            } finally {
              setCreating(false);
            }
          }}
        >
          <div className="form-row">
            <Field label="URL kısa adı (slug)" hint="Örn. hacettepe, bogazici">
              <input
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                required
                pattern="[a-z0-9][a-z0-9-]{1,31}"
                placeholder="hacettepe"
              />
            </Field>
            <Field label="Tema paleti">
              <select
                value={palette}
                onChange={(e) => setPalette(e.target.value as ClubPalette)}
              >
                {(Object.keys(PALETTE_META) as ClubPalette[]).map((key) => (
                  <option key={key} value={key}>
                    {PALETTE_META[key].label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="form-row">
            <Field label="Kulüp tam adı">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Hacettepe Satranç Topluluğu"
              />
            </Field>
            <Field label="Kısa ad">
              <input
                value={shortName}
                onChange={(e) => setShortName(e.target.value)}
                placeholder="Hacettepe Satranç"
              />
            </Field>
          </div>
          <div className="form-row">
            <Field label="Elo etiketi">
              <input
                value={ratingLabel}
                onChange={(e) => setRatingLabel(e.target.value)}
                placeholder="Hacettepe Elo"
              />
            </Field>
            <Field label="Grand Prix etiketi">
              <input
                value={gpLabel}
                onChange={(e) => setGpLabel(e.target.value)}
                placeholder="Hacettepe Grand Prix"
              />
            </Field>
          </div>
          <div className="form-row">
            <Field label="Sol menü başlık ön eki">
              <input
                value={brandPrefix}
                onChange={(e) => setBrandPrefix(e.target.value)}
                placeholder="HACETTEPE"
              />
            </Field>
            <Field label="Logo">
              <select
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
              >
                {CLUB_LOGO_OPTIONS.map((opt) => (
                  <option key={opt.url} value={opt.url}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <hr className="platform-divider" />
          <p className="footnote">
            İlk kulüp yöneticisi (owner) — yalnızca bu üniversiteyi yönetebilir,
            kendi Elo politikasını ve alt yöneticilerini düzenleyebilir.
          </p>
          <div className="form-row">
            <Field label="Kulüp yöneticisi kullanıcı adı">
              <input
                value={ownerUsername}
                onChange={(e) => setOwnerUsername(e.target.value)}
                required
                pattern="[a-zA-Z0-9_.-]{3,40}"
                placeholder="hacettepe_admin"
              />
            </Field>
            <Field label="Kulüp yöneticisi adı">
              <input
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                required
                placeholder="Hacettepe Başkanı"
              />
            </Field>
          </div>
          <Field label="Başlangıç şifresi (en az 12 karakter)">
            <input
              type="password"
              value={ownerPassword}
              onChange={(e) => setOwnerPassword(e.target.value)}
              required
              minLength={12}
            />
          </Field>
          <button className="button full" type="submit" disabled={creating}>
            {creating ? <Check size={16} /> : <Plus size={16} />}
            {creating ? "Oluşturuluyor…" : "Üniversite kulübünü oluştur"}
          </button>
        </form>
      </section>
    </div>
  );
}
