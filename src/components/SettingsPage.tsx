import { useEffect, useState } from "react";
import {
  Check,
  Download,
  Palette,
  Plus,
  RotateCcw,
  ShieldCheck,
  X,
} from "lucide-react";
import type {
  ClubPalette,
  PublicState,
  SessionUser,
} from "../../shared/types";
import {
  CLUB_LOGO_OPTIONS,
  PALETTE_META,
  clubApiUrl,
  useClub,
} from "../lib/club";
import { auditLabel } from "../lib/format";
import { Field } from "./UiPrimitives";
import SemesterSettings from "./SemesterSettings";
import RatingPolicyForm from "./RatingPolicyForm";

export type ClubAction = (
  name: string,
  payload: object,
  success?: string,
  onError?: (message: string) => void,
) => Promise<boolean>;

export default function SettingsPage({
  state,
  user,
  action,
  revision,
  sandbox,
  onOpenPlatformAdmin,
}: {
  state: PublicState;
  user: SessionUser;
  action: ClubAction;
  revision: number;
  sandbox: boolean;
  onOpenPlatformAdmin?: () => void;
}) {
  const club = useClub();
  const [managers, setManagers] = useState<SessionUser[]>([]);
  const [saving, setSaving] = useState(false);
  const [clubPalette, setClubPalette] = useState<ClubPalette>(club.palette);
  const [clubLogo, setClubLogo] = useState(club.logoUrl);
  const owner = user.role === "owner";

  useEffect(() => {
    setClubPalette(club.palette);
    setClubLogo(club.logoUrl);
  }, [club.palette, club.logoUrl]);

  useEffect(() => {
    if (owner && !sandbox)
      fetch(clubApiUrl(club.slug, "/managers"))
        .then((r) => (r.ok ? r.json() : []))
        .then(setManagers)
        .catch(() => {});
  }, [owner, revision, sandbox, club.slug]);

  const auditRows = state.audit.slice(0, 12).map((a, i) => (
    <div key={i}>
      <span className="audit-dot" />
      <div>
        <strong>{a.by}</strong>
        <span>{auditLabel(a.action)}</span>
      </div>
      <time>
        {new Date(a.at).toLocaleString("tr-TR", {
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        })}
      </time>
    </div>
  ));

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Kulüp ayarları</h1>
          <p>
            {club.name} — rating politikası, tema, yönetici hesapları ve veriler.
          </p>
        </div>
        {user.isSuperadmin && onOpenPlatformAdmin && (
          <button
            className="button secondary"
            onClick={onOpenPlatformAdmin}
            type="button"
          >
            <ShieldCheck size={16} />
            Platform üniversiteleri
          </button>
        )}
      </div>
      <div className="settings-grid">
        <div className="settings-stack">
          <SemesterSettings state={state} owner={owner} action={action} />
          <section className="card padded">
            <h2>{club.ratingLabel} politikası</h2>
            <p className="muted">
              Kulüp içinde karar verdikçe değiştirilebilir.
            </p>
            <RatingPolicyForm
              key={JSON.stringify(state.policy)}
              policy={state.policy}
              canEdit={true}
              onSave={(policy) => action("policy.save", policy)}
            />
            <div className="info-box">
              <ShieldCheck size={19} />
              <p>
                Değişiklikler yeni başlayacak turnuvalara uygulanır. Mevcut
                turnuvaların başlangıç sıralaması değişmez.
              </p>
            </div>
            <details className="advanced">
              <summary>Hesaplama nasıl çalışır?</summary>
              <p>
                Resmî ratingi olan oyuncu bu değerden başlar. Daha sonra yalnız{" "}
                {club.ratingLabel} kullanılır. Elo beklentisi: 1 / (1 +
                10^((rakip − oyuncu) / 400)). Değişim: K × (sonuç − beklenti).
              </p>
              <p>
                Derecesiz ilk rating: rakiplerin ortalama başlangıç ratingi +
                400 × log10((puan + 0,5) / (oynanan maç − puan + 0,5)). Bu
                kulübe özel, yumuşatılmış bir tahmindir; FIDE’nin ilk rating
                formülü değildir. Byeler/hükmen sonuçlar dışlanır. Değerler
                100–3500 aralığında tutulur.
              </p>
              <p>
                Her turnuva için başlangıç ratingleri sabittir. Geçmiş yeniden
                hesaplanırsa Elo hesapları yenilenir, oynanmış eşlendirmeler ve
                başlangıç snapshotları korunur. Geçmiş resmî ratingler giriş
                snapshotlarından alınır.
              </p>
            </details>
          </section>
        </div>
        <div className="settings-stack">
          {owner && !sandbox && (
            <section className="card padded">
              <h2>
                <Palette size={17} className="inline-icon" /> Kulüp kimliği ve
                tema
              </h2>
              <p className="muted">
                Kulüp bağlantısı: <code>/{club.slug}</code>
              </p>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setSaving(true);
                  const d = new FormData(e.currentTarget);
                  await action(
                    "club.config",
                    {
                      name: d.get("name"),
                      shortName: d.get("shortName"),
                      ratingLabel: d.get("ratingLabel"),
                      gpLabel: d.get("gpLabel"),
                      palette: clubPalette,
                      logoUrl: clubLogo,
                    },
                    "Kulüp kimliği güncellendi",
                  );
                  setSaving(false);
                }}
              >
                <div className="form-row">
                  <Field label="Kulüp adı">
                    <input
                      key={club.name}
                      name="name"
                      required
                      maxLength={100}
                      defaultValue={club.name}
                    />
                  </Field>
                  <Field label="Kısa ad">
                    <input
                      key={club.shortName}
                      name="shortName"
                      required
                      maxLength={60}
                      defaultValue={club.shortName}
                    />
                  </Field>
                </div>
                <div className="form-row">
                  <Field label="Elo etiketi">
                    <input
                      key={club.ratingLabel}
                      name="ratingLabel"
                      required
                      maxLength={40}
                      defaultValue={club.ratingLabel}
                    />
                  </Field>
                  <Field label="Grand Prix adı">
                    <input
                      key={club.gpLabel}
                      name="gpLabel"
                      required
                      maxLength={50}
                      defaultValue={club.gpLabel}
                    />
                  </Field>
                </div>
                <div className="form-row">
                  <Field label="Renk teması">
                    <select
                      value={clubPalette}
                      onChange={(e) =>
                        setClubPalette(e.target.value as ClubPalette)
                      }
                    >
                      {(Object.keys(PALETTE_META) as ClubPalette[]).map(
                        (key) => (
                          <option key={key} value={key}>
                            {PALETTE_META[key].label}
                          </option>
                        ),
                      )}
                    </select>
                  </Field>
                  <Field label="Kulüp logosu">
                    <select
                      value={clubLogo}
                      onChange={(e) => setClubLogo(e.target.value)}
                    >
                      {CLUB_LOGO_OPTIONS.map((opt) => (
                        <option key={opt.url} value={opt.url}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                <button
                  className="button secondary"
                  type="submit"
                  disabled={saving}
                >
                  <Check size={16} />
                  Kulüp kimliğini kaydet
                </button>
              </form>
            </section>
          )}
          <section className="card padded">
            <h2>{sandbox ? "Deneme verileri" : "Veriler ve yedekleme"}</h2>
            <p className="muted">
              {sandbox
                ? "Deneme alanı kalıcı veritabanına yazılmaz. Üstteki sıfırlama düğmesi tüm deneme verilerini temizler."
                : "Her turnuva sonrası yedek almanı öneririz."}
            </p>
            {owner && !sandbox && (
              <a
                className="button secondary"
                href={clubApiUrl(club.slug, "/backup")}
              >
                <Download size={17} />
                Tam yedek indir
              </a>
            )}
            <p className="footnote">
              {sandbox
                ? "Deneme alanında tam yedek indirme kapalıdır. Kendi indirdiğiniz CSV/TRF dosyaları sıfırlamayla bilgisayarınızdan silinmez."
                : "Tam yedek yönetici şifre hashlerini de içerir; özel tut. Geri yükleme sunucu bakım aracıyla yapılır."}
            </p>
            {owner && (
              <details className="advanced">
                <summary>Geçmiş ratingleri yeniden hesapla</summary>
                <p className="footnote">
                  Kayıtlı yeni politika tüm rating turnuvalarına uygulanır.
                  Manuel düzeltmeler tarih sırasıyla korunur. Puanlar ve eski
                  eşlendirmeler değişmez.
                  {sandbox &&
                    " Deneme alanında turnuva geçmişi kopyalanmadığı için yeniden hesaplama kapalıdır."}
                </p>
                <button
                  className="button danger"
                  disabled={saving || sandbox}
                  title={
                    sandbox
                      ? "Deneme alanında turnuva geçmişi kopyalanmadığı için yeniden hesaplama kapalıdır."
                      : undefined
                  }
                  onClick={async () => {
                    if (
                      confirm(
                        `TÜM geçmiş ${club.ratingLabel} değerleri mevcut politikayla yeniden hesaplansın mı? Önce yedek almanız önerilir.`,
                      )
                    ) {
                      setSaving(true);
                      await action(
                        "ratings.recalculate",
                        { confirm: true },
                        "Rating geçmişi yeniden hesaplandı",
                      );
                      setSaving(false);
                    }
                  }}
                >
                  <RotateCcw size={16} />
                  Geçmişi yeniden hesapla
                </button>
              </details>
            )}
          </section>
          {owner && !sandbox && (
            <section className="card padded">
              <h2>Turnuva yöneticileri</h2>
              {managers.map((m) => (
                <div className="manager-row" key={m.id}>
                  <span className="avatar">{m.name[0]}</span>
                  <div>
                    <strong>{m.name}</strong>
                    <small>
                      {m.username} ·{" "}
                      {m.role === "owner" ? "Kulüp yöneticisi" : "Organizatör"}
                    </small>
                  </div>
                  {m.role !== "owner" && (
                    <button
                      className="icon-button danger-text"
                      aria-label={`${m.name} hesabını kaldır`}
                      onClick={() => {
                        if (confirm(`${m.name} hesabı kaldırılsın mı?`))
                          action("manager.remove", { id: m.id });
                      }}
                    >
                      <X size={16} />
                    </button>
                  )}
                  <button
                    className="text-button"
                    onClick={() => {
                      const password = prompt(
                        `${m.name} için yeni şifre (en az 12 karakter):`,
                      );
                      if (password)
                        action("manager.password", { id: m.id, password });
                    }}
                  >
                    Şifre
                  </button>
                </div>
              ))}
              <details className="advanced settings-create">
                <summary className="button secondary">
                  <Plus size={17} /> Yeni yönetici ekle
                </summary>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setSaving(true);
                    const form = e.currentTarget;
                    const d = new FormData(form);
                    if (
                      await action("manager.create", {
                        name: d.get("name"),
                        username: d.get("username"),
                        password: d.get("password"),
                      })
                    )
                      form.reset();
                    setSaving(false);
                  }}
                >
                  <Field label="Ad">
                    <input name="name" required maxLength={80} />
                  </Field>
                  <Field label="Kullanıcı adı">
                    <input
                      name="username"
                      required
                      pattern="[a-zA-Z0-9_.\-]{3,40}"
                      maxLength={40}
                    />
                  </Field>
                  <Field label="Başlangıç şifresi">
                    <input
                      name="password"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={12}
                      maxLength={200}
                    />
                  </Field>
                  <button className="button secondary" disabled={saving}>
                    <Plus size={16} />
                    Hesap oluştur
                  </button>
                </form>
              </details>
            </section>
          )}
          <section className="card padded">
            <h2>Son işlemler</h2>
            <div className="audit-list">
              {auditRows.slice(0, 4)}
              {!state.audit.length && <p className="muted">Henüz işlem yok.</p>}
            </div>
            {auditRows.length > 4 && (
              <details className="advanced">
                <summary>Daha eski işlemleri göster</summary>
                <div className="audit-list">{auditRows.slice(4)}</div>
              </details>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
