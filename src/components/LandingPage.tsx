import { useEffect, useState } from "react";
import {
  Award,
  BarChart3,
  Crown,
  Link2,
  Moon,
  ShieldCheck,
  Sun,
  Swords,
  X,
} from "lucide-react";
import type { SessionUser } from "../../shared/types";
import PlatformAdminModal from "./PlatformAdminModal";

export default function LandingPage({
  dark,
  onToggleDark,
  notFoundSlug,
}: {
  dark: boolean;
  onToggleDark: () => void;
  notFoundSlug?: string;
}) {
  const [platformUser, setPlatformUser] = useState<SessionUser | null>(null);
  const [showAdmin, setShowAdmin] = useState(false);

  useEffect(() => {
    document.title = "UniChess · Üniversite Satranç Turnuva Yönetimi";
    document.documentElement.dataset.palette = "brown";
    fetch("/api/platform/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { user: null }))
      .then((d) => setPlatformUser(d.user ?? null))
      .catch(() => {});
  }, []);

  return (
    <div className="landing-shell">
      <header className="landing-header">
        <div className="landing-brand">
          <img
            src="/clubs/default-crest.svg"
            alt=""
            width={34}
            height={34}
            aria-hidden="true"
          />
          <div>
            <strong>
              UNI<b>CHESS</b>
            </strong>
            <small>Üniversite Satranç Platformu</small>
          </div>
        </div>
        <div className="landing-header-actions">
          <button
            className="icon-button"
            onClick={onToggleDark}
            aria-label={dark ? "Açık tema" : "Koyu tema"}
            title={dark ? "Açık tema" : "Koyu tema"}
          >
            {dark ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button
            className="button secondary small"
            onClick={() => setShowAdmin(true)}
          >
            <ShieldCheck size={15} />
            {platformUser ? "Platform yönetimi" : "Platform girişi"}
          </button>
        </div>
      </header>

      <main className="landing-main">
        {notFoundSlug ? (
          <section className="card padded landing-alert">
            <h1>Bu kulüp bağlantısı bulunamadı</h1>
            <p className="muted">
              <code>/{notFoundSlug}</code> adresine kayıtlı bir üniversite
              satranç kulübü yok. Bağlantıyı kulüp yöneticinizden kontrol edip
              tekrar deneyin.
            </p>
          </section>
        ) : (
          <>
            <section className="landing-hero card">
              <div className="landing-hero-copy">
                <span className="eyebrow">
                  ÜNİVERSİTE SATRANÇ KULÜPLERİ İÇİN
                </span>
                <h1>
                  Turnuva yönetimi, FIDE İsviçre eşlendirme ve kulüp Elo
                  sistemi.
                </h1>
                <p>
                  UniChess; üniversite satranç kulüplerinin haftalık turnuvalarını
                  yönetmesi, canlı eşlendirme yayınlaması ve kulübe özel Elo ile
                  dönem Grand Prix sıralamalarını takip etmesi için geliştirilmiş
                  çoklu kulüp platformudur.
                </p>
                <div className="landing-access-box">
                  <Link2 size={18} />
                  <div>
                    <strong>Kulübünüzün bağlantısıyla giriş yapın</strong>
                    <span>
                      Her üniversite kulübünün kendi özel adresi vardır (örneğin{" "}
                      <code>{window.location.host}/universite-kodu</code>).
                      Kulüp yöneticinizin paylaştığı doğrudan bağlantıyı açın.
                    </span>
                  </div>
                </div>
              </div>
            </section>

            <section className="landing-features">
              <article className="card padded">
                <Swords size={22} className="landing-icon" />
                <h3>İsviçre, Kupa ve Döner Sistem</h3>
                <p className="muted">
                  Gerçek FIDE Dutch eşlendirme motoru (bbpPairings 6.0.0), tek ve
                  çift elemeli kupa ağaçları, Berger döner turnuva çapraz
                  tabloları ve salon projeksiyon görünümü.
                </p>
              </article>
              <article className="card padded">
                <BarChart3 size={22} className="landing-icon" />
                <h3>Kulübe Özel Elo ve Grand Prix</h3>
                <p className="muted">
                  Her üniversite kendi izole oyuncu havuzuna, özelleştirilebilir
                  Elo politikasına, dönem şampiyonasına ve misafir oyuncu
                  yönetimine sahiptir.
                </p>
              </article>
              <article className="card padded">
                <Award size={22} className="landing-icon" />
                <h3>İzole Kulüp Yönetimi ve Deneme Alanı</h3>
                <p className="muted">
                  Her kulübün kendi yöneticileri, teması ve güvenli bellek içi
                  deneme alanı bulunur. Kulüp verileri birbirinden tamamen
                  izoledir.
                </p>
              </article>
            </section>
          </>
        )}
      </main>

      <footer className="landing-footer">
        <span>
          <Crown size={14} /> UniChess · Açık Kaynak Üniversite Satranç Altyapısı
        </span>
        <span>Doğrudan kulüp bağlantınızla erişin</span>
      </footer>

      {showAdmin && (
        <div
          className="landing-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Platform yönetimi"
        >
          <div className="landing-modal card">
            <div className="modal-head">
              <h3>Platform yönetimi</h3>
              <button
                className="icon-button"
                onClick={() => setShowAdmin(false)}
                aria-label="Kapat"
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <PlatformAdminModal
                user={platformUser}
                onUserChange={setPlatformUser}
                onClose={() => setShowAdmin(false)}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
