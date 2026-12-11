import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Crown,
  Download,
  Flag,
  FlaskConical,
  LayoutDashboard,
  LogIn,
  LogOut,
  Medal,
  Menu,
  Moon,
  Plus,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sun,
  Trash2,
  Trophy,
  Users,
  X,
} from "lucide-react";
import {
  DEFAULT_ITU_CLUB,
  DEFAULT_POLICY,
  F1,
  effectiveRating,
  suggestedSemester,
  tournamentFormat,
  type ClubConfig,
  type Player,
  type PublicState,
  type SessionUser,
  type Tournament,
} from "../shared/types";
import {
  championship,
  playerLeaderboardMovements,
  standings,
} from "../shared/standings";
import {
  ClubContext,
  PALETTE_META,
  clubApiUrl,
  extractClubSlug,
} from "./lib/club";
import { csv, date, formatBadge, matchFormatLabel, signed } from "./lib/format";
import {
  Badge,
  ClubMark,
  Empty,
  GuestBadge,
  MedalRack,
  Rating,
  SearchBox,
  TournamentRow,
} from "./components/UiPrimitives";
import LandingPage from "./components/LandingPage";
import LoginForm from "./components/LoginForm";
import PlayerForm from "./components/PlayerForm";
import { RenameTournamentForm, TournamentForm } from "./components/TournamentForms";
import LateEntryForm from "./components/LateEntryForm";
import PlayerProfile from "./components/PlayerProfile";
import Projection from "./components/Projection";
import TournamentDesk from "./components/TournamentDesk";
import SettingsPage from "./components/SettingsPage";
import PlatformAdminModal from "./components/PlatformAdminModal";

type Page =
  | "home"
  | "tournaments"
  | "players"
  | "championship"
  | "settings"
  | "tournament"
  | "sandbox"
  | "projection";

type Modal = { title: string; content: ReactNode } | null;

const empty: PublicState = {
  semesters: [suggestedSemester()],
  activeSemester: suggestedSemester(),
  players: [],
  tournaments: [],
  policy: DEFAULT_POLICY,
  overrides: [],
  audit: [],
};

export default function App() {
  const clubSlug = extractClubSlug(window.location.pathname);
  const [dark, setDark] = useState(
    localStorage.getItem("unichess-theme") === "dark" ||
      localStorage.getItem("itu-theme") === "dark",
  );

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("unichess-theme", dark ? "dark" : "light");
    localStorage.setItem("itu-theme", dark ? "dark" : "light");
  }, [dark]);

  if (!clubSlug) {
    return (
      <LandingPage dark={dark} onToggleDark={() => setDark((d) => !d)} />
    );
  }

  return (
    <ClubApp
      key={clubSlug}
      clubSlug={clubSlug}
      dark={dark}
      onToggleDark={() => setDark((d) => !d)}
    />
  );
}

function ClubApp({
  clubSlug,
  dark,
  onToggleDark,
}: {
  clubSlug: string;
  dark: boolean;
  onToggleDark: () => void;
}) {
  const [club, setClub] = useState<ClubConfig>(
    clubSlug === "itu"
      ? DEFAULT_ITU_CLUB
      : { ...DEFAULT_ITU_CLUB, slug: clubSlug },
  );
  const [clubNotFound, setClubNotFound] = useState(false);
  const [state, setState] = useState<PublicState>(empty);
  const [revision, setRevision] = useState(0);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [workspace, setWorkspace] = useState<"club" | "sandbox" | "expired">(
    "club",
  );
  const [sandboxAvailable, setSandboxAvailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [disconnected, setDisconnected] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState<Modal>(null);
  const [toast, setToast] = useState<{
    message: string;
    error?: boolean;
  } | null>(null);
  const [route, setRoute] = useState(location.hash.slice(1) || "home");
  const [mobile, setMobile] = useState(false);
  const [semesterSelection, setSemester] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [filter, setFilter] = useState("all");
  const stateTag = useRef<string | null>(null);
  const loadSequence = useRef(0);

  const [page, id] = route.split("/") as [Page, string | undefined];
  const semester =
    page === "championship" &&
    semesterSelection &&
    state.semesters.includes(semesterSelection)
      ? semesterSelection
      : state.activeSemester;

  const notify = useCallback(
    (message: string, error = false) => setToast({ message, error }),
    [],
  );

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    setRefreshing(true);
    try {
      const response = await fetch(clubApiUrl(clubSlug, "/state"), {
        headers: stateTag.current ? { "If-None-Match": stateTag.current } : {},
        cache: "no-store",
        signal: AbortSignal.timeout(12_000),
      });
      if (response.status === 404) {
        if (sequence === loadSequence.current) {
          setClubNotFound(true);
          setLoading(false);
          setRefreshing(false);
        }
        return;
      }
      if (!response.ok && response.status !== 304) throw new Error();
      const data = response.status === 304 ? null : await response.json();
      if (sequence !== loadSequence.current) return;
      if (data) {
        stateTag.current = response.headers.get("ETag");
        if (data.club) setClub(data.club);
        setClubNotFound(false);
        setState(data.state);
        setRevision(data.revision);
        setUser(data.user);
        setWorkspace(data.workspace ?? "club");
        setSandboxAvailable(data.sandboxAvailable === true);
      }
      setLastChecked(new Date());
      setDisconnected(false);
    } catch {
      if (sequence !== loadSequence.current) return;
      setDisconnected(true);
      throw new Error("Sunucuya ulaşılamıyor. Tekrar deneyin.");
    } finally {
      if (sequence === loadSequence.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [clubSlug]);

  const refresh = useCallback(() => {
    void load().catch(() => {});
  }, [load]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 20_000);
    window.addEventListener("online", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", refresh);
    };
  }, [refresh]);

  useEffect(() => {
    const listener = () => {
      setRoute(location.hash.slice(1) || "home");
      setSearch("");
      setFilter("all");
      setMobile(false);
    };
    window.addEventListener("hashchange", listener);
    return () => window.removeEventListener("hashchange", listener);
  }, []);

  useEffect(() => {
    if (clubNotFound) return;
    const palette = club.palette ?? "brown";
    document.documentElement.dataset.palette = palette;
    localStorage.removeItem("itu-palette");
    const meta = PALETTE_META[palette] ?? PALETTE_META.brown;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute(
        "content",
        dark ? meta.darkThemeColor : meta.lightThemeColor,
      );
    document.title = `${club.shortName} · UniChess`;
  }, [club, dark, clubNotFound]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 6500);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!modal) return;
    const previous = document.activeElement as HTMLElement | null;
    const dialog = document.querySelector<HTMLDialogElement>("dialog");
    dialog?.showModal();
    return () => {
      dialog?.close();
      previous?.focus();
    };
  }, [modal]);

  if (clubNotFound) {
    return (
      <LandingPage
        dark={dark}
        onToggleDark={onToggleDark}
        notFoundSlug={clubSlug}
      />
    );
  }

  const go = (targetPage: string) => {
    location.hash = targetPage;
  };

  async function action(
    name: string,
    payload: object,
    success = "Kaydedildi",
    onError?: (message: string) => void,
  ) {
    setBusy(true);
    try {
      const response = await fetch(clubApiUrl(clubSlug, "/action"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision, workspace, action: name, payload }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 409 || response.status === 401) {
          await load().catch(() => {});
          if (
            response.status === 401 ||
            name !== "tournament.playerCreate" ||
            data.error?.startsWith("Çalışma alanı")
          )
            setModal(null);
        }
        throw new Error(
          data.details ? `${data.error} ${data.details}` : data.error,
        );
      }
      await load().catch(() => {});
      notify(success);
      return true;
    } catch (e) {
      const message =
        e instanceof TypeError
          ? "Bağlantı kurulamadı. Tekrar deneyin."
          : (e as Error).message;
      if (onError) onError(message);
      else notify(message, true);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function sandboxAction(kind: "enter" | "reset" | "exit") {
    if (busy) return;
    if (
      kind !== "enter" &&
      !confirm(
        kind === "reset"
          ? "Deneme alanındaki tüm değişiklikler silinsin ve kadro bugünkü hâline dönsün mü?"
          : "Deneme verileri silinip gerçek kulüp kayıtlarına dönülsün mü?",
      )
    )
      return;
    setBusy(true);
    try {
      const response = await fetch(clubApiUrl(clubSlug, `/sandbox/${kind}`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: true, revision }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 409) await load();
        throw new Error(data.error);
      }
      setModal(null);
      await load();
      go("home");
      notify(
        kind === "enter"
          ? "Deneme ortamı açıldı. Gerçek kayıtlar etkilenmez."
          : kind === "reset"
            ? "Deneme verileri tamamen temizlendi."
            : "Kulüp kayıtlarına dönüldü. Deneme verileri silindi.",
      );
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  function newTournament() {
    setModal({
      title: "Yeni turnuva",
      content: (
        <TournamentForm
          semesters={state.semesters}
          activeSemester={state.activeSemester}
          onSave={async (data) => {
            if (
              await action("tournament.create", data, "Turnuva oluşturuldu")
            ) {
              setModal(null);
              go("tournaments");
            }
          }}
        />
      ),
    });
  }

  function lateEntry(t: Tournament) {
    const add = async (payload: object) => {
      if (
        await action(
          "tournament.lateEntry",
          { tournamentId: t.id, ...payload },
          `Geç katılım kaydedildi · ${t.rounds.length + 1}. turda başlar`,
        )
      )
        setModal(null);
    };
    setModal({
      title: "Geç katılım ekle",
      content: (
        <LateEntryForm
          players={state.players.filter(
            (p) => !p.archivedAt && !t.entries.some((e) => e.playerId === p.id),
          )}
          nextRound={t.rounds.length + 1}
          onAdd={(playerIds) => add({ playerIds })}
          newPlayerForm={
            <PlayerForm onSave={(newPlayer) => add({ newPlayer })} />
          }
        />
      ),
    });
  }

  function createTournamentPlayer(
    t: Tournament,
    selectedIds: string[],
    onCommitted: () => void,
  ) {
    setModal({
      title: "Yeni oyuncu oluştur ve ekle",
      content: (
        <PlayerForm
          onSave={async (newPlayer) => {
            if (
              await action(
                "tournament.playerCreate",
                { tournamentId: t.id, playerIds: selectedIds, newPlayer },
                "Oyuncu kaydedildi ve turnuvaya eklendi",
              )
            ) {
              onCommitted();
              setModal(null);
            }
          }}
        />
      ),
    });
  }

  function archivePlayer(player: Player) {
    const rest = player.archivedAt ? "arşivden çıkarıldı" : "arşivlendi";
    return action(
      "player.archive",
      { id: player.id, archived: !player.archivedAt },
      `${player.name} ${rest}`,
    );
  }

  function deletePlayer(player: Player) {
    setModal({
      title: "Oyuncuyu sil",
      content: (
        <div>
          <p>
            <strong>{player.name}</strong> kayıtlı oyunculardan tamamen silinsin
            mi?
          </p>
          <p className="muted">
            Bu işlem geri alınamaz. Bir turnuvada oynamış ya da manuel rating
            düzeltmesi olan oyuncular silinemez; onları arşivleyin.
          </p>
          <div className="button-group">
            <button
              className="button danger"
              disabled={busy}
              onClick={async () => {
                if (
                  await action(
                    "player.delete",
                    { id: player.id },
                    `${player.name} silindi`,
                  )
                )
                  setModal(null);
              }}
            >
              <Trash2 size={16} />
              Kalıcı olarak sil
            </button>
            <button className="button secondary" onClick={() => setModal(null)}>
              Vazgeç
            </button>
          </div>
        </div>
      ),
    });
  }

  function playerForm(player?: Player) {
    setModal({
      title: player ? "Oyuncuyu düzenle" : "Yeni oyuncu",
      content: (
        <PlayerForm
          player={player}
          onSave={async (data) => {
            if (
              await action(player ? "player.update" : "player.create", {
                ...data,
                id: player?.id,
              })
            )
              setModal(null);
          }}
        />
      ),
    });
  }

  function renameTournament(t: Tournament) {
    setModal({
      title: "Turnuva adını değiştir",
      content: (
        <RenameTournamentForm
          currentName={t.name}
          onSave={async (name) => {
            if (
              await action(
                "tournament.rename",
                { tournamentId: t.id, name },
                "Turnuva adı güncellendi",
              )
            )
              setModal(null);
          }}
        />
      ),
    });
  }

  function resetTournament(t: Tournament) {
    setModal({
      title: "Turnuvayı resetle",
      content: (
        <div>
          <p>
            <strong>{t.name}</strong> turnuvası başlangıç durumuna sıfırlansın
            mı?
          </p>
          <p className="muted">
            Tüm oynanmış turlar, eşlendirmeler, sonuçlar
            {t.status === "finished" && t.countsRating
              ? ` ve bu turnuvadan hesaplanan ${club.ratingLabel} değişimleri`
              : ""}
            {t.status === "finished" && t.countsPoints
              ? " ile dönem puanları"
              : ""}{" "}
            temizlenecek. Kayıtlı oyuncu kadrosu ve turnuva ayarları korunur;
            diğer turnuvalar etkilenmez.
          </p>
          <div className="button-group">
            <button
              className="button danger"
              disabled={busy}
              onClick={async () => {
                if (
                  await action(
                    "tournament.reset",
                    { tournamentId: t.id, confirm: true },
                    `"${t.name}" başlangıç durumuna sıfırlandı`,
                  )
                )
                  setModal(null);
              }}
            >
              <RotateCcw size={16} />
              Turnuvayı resetle
            </button>
            <button className="button secondary" onClick={() => setModal(null)}>
              Vazgeç
            </button>
          </div>
        </div>
      ),
    });
  }

  function deleteTournament(t: Tournament) {
    setModal({
      title: "Turnuvayı sil",
      content: (
        <div>
          <p>
            <strong>{t.name}</strong> turnuvası kalıcı olarak silinsin mi?
          </p>
          <p className="muted">
            Bu işlem geri alınamaz. Bu turnuvadaki tüm eşlendirmeler, maç
            sonuçları
            {t.status === "finished" && t.countsRating
              ? ` ve bu turnuvadan hesaplanan ${club.ratingLabel} değişimleri`
              : ""}
            {t.status === "finished" && t.countsPoints
              ? " ile dönem puanları"
              : ""}{" "}
            kaldırılacak. Diğer turnuvaların maçları ve sonuçları etkilenmez.
          </p>
          <div className="button-group">
            <button
              className="button danger"
              disabled={busy}
              onClick={async () => {
                if (
                  await action(
                    "tournament.delete",
                    { tournamentId: t.id, confirm: true },
                    `"${t.name}" silindi`,
                  )
                ) {
                  setModal(null);
                  go("tournaments");
                }
              }}
            >
              <Trash2 size={16} />
              Turnuvayı kalıcı olarak sil
            </button>
            <button className="button secondary" onClick={() => setModal(null)}>
              Vazgeç
            </button>
          </div>
        </div>
      ),
    });
  }

  function profile(player: Player) {
    setModal({
      title: player.name,
      content: (
        <PlayerProfile
          player={player}
          state={state}
          owner={user?.role === "owner"}
          onEdit={() => playerForm(player)}
          onOpenPlayer={(pid) => {
            const target = state.players.find((x) => x.id === pid);
            if (target) profile(target);
          }}
          canEdit={!!user}
          onOverride={async (value, reason) => {
            if (
              await action("ratings.override", {
                playerId: player.id,
                value,
                reason,
              })
            )
              setModal(null);
          }}
        />
      ),
    });
  }

  function login() {
    setModal({
      title: "Yönetici girişi",
      content: (
        <LoginForm
          onSuccess={async (loggedUser) => {
            await load();
            setModal(null);
            notify("Hoş geldin, " + loggedUser.name);
          }}
        />
      ),
    });
  }

  function openPlatformAdmin() {
    setModal({
      title: "Platform üniversiteleri",
      content: (
        <PlatformAdminModal
          user={user}
          onUserChange={() => {
            void load();
          }}
          onClose={() => setModal(null)}
        />
      ),
    });
  }

  const tournaments = [...state.tournaments].sort(
    (a, b) =>
      b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
  );
  const live = tournaments.filter((t) => t.status === "live");
  const finished = tournaments.filter((t) => t.status === "finished");
  const semesters = state.semesters;
  const title =
    {
      home: "Kulüp özeti",
      tournaments: "Turnuvalar",
      tournament: "Turnuva masası",
      projection: "Projeksiyon",
      sandbox: "Deneme alanı",
      players: "Oyuncular",
      championship: "Dönem sıralaması",
      settings: "Kulüp ayarları",
    }[page] ?? "Kulüp özeti";
  const openPlayer = (playerId: string) => {
    const p = state.players.find((x) => x.id === playerId);
    if (p) profile(p);
  };
  const seasonTable = championship(state, semester);
  const playerMovements = playerLeaderboardMovements(state);
  const isCircularHeroLogo =
    club.logoUrl.includes("hacettepe") || club.logoUrl.includes("default-crest");

  return (
    <ClubContext.Provider value={club}>
      <div className={`app ${page === "projection" ? "projecting" : ""}`}>
        <aside className={`sidebar ${mobile ? "open" : ""}`}>
          <a
            href="#home"
            className={`brand ${club.brandPrefix.length > 4 ? "brand-long" : ""}`}
          >
            <div className="brand-icon">
              <ClubMark size={36} />
            </div>
            <div className="brand-text">
              <span className="brand-title">
                <span>{club.brandPrefix}</span> <b>{club.brandAccent}</b>
              </span>
              <small>{club.name}</small>
            </div>
          </a>
          <div className="nav-label">TURNUVA YÖNETİMİ</div>
          <nav>
            {(
              [
                ["home", LayoutDashboard, "Genel bakış"],
                ["tournaments", Trophy, "Turnuvalar"],
                ["players", Users, "Oyuncular"],
                ["championship", Medal, "Dönem sıralaması"],
              ] as const
            ).map(([key, Icon, label]) => (
              <a
                href={`#${key}`}
                key={key}
                className={
                  page === key ||
                  (key === "tournaments" && page === "tournament")
                    ? "active"
                    : ""
                }
              >
                <Icon size={19} />
                {label}
                {key === "tournaments" && live.length > 0 && (
                  <span className="nav-count" aria-hidden="true">
                    {live.length}
                  </span>
                )}
              </a>
            ))}
          </nav>
          <div className="sidebar-bottom">
            {user && (
              <a
                href="#settings"
                className={`settings-link ${page === "settings" ? "active" : ""}`}
              >
                <Settings size={18} />
                Kulüp ayarları
              </a>
            )}
            <div className="sidebar-footer">
              <span>{club.name}</span>
              <span className="version">UniChess</span>
            </div>
          </div>
        </aside>
        {mobile && (
          <button
            className="sidebar-scrim"
            aria-label="Menüyü kapat"
            onClick={() => setMobile(false)}
          />
        )}
        <main>
          <header className="topbar">
            <div className="breadcrumb">
              <button
                className="icon-button mobile-only"
                onClick={() => setMobile(!mobile)}
                aria-label="Menü"
              >
                <Menu size={22} />
              </button>
              <span>{club.shortName}</span>
              <ChevronRight size={14} />
              <strong>{title}</strong>
            </div>
            <div className="top-actions">
              {user && sandboxAvailable && workspace === "club" && (
                <button
                  className="button secondary small sandbox-launch"
                  aria-label="Deneme alanını aç"
                  title="Gerçek kayıtlardan ayrı bir deneme başlat"
                  disabled={busy}
                  onClick={() => sandboxAction("enter")}
                >
                  <FlaskConical size={16} />
                  <span>Deneme alanı</span>
                </button>
              )}
              <span
                className="season-chip"
                title="Yeni turnuvalar için aktif dönem"
              >
                <i />
                {state.activeSemester}
              </span>
              <button
                className="icon-button"
                aria-label={dark ? "Açık tema" : "Koyu tema"}
                onClick={onToggleDark}
              >
                {dark ? <Sun size={18} /> : <Moon size={18} />}
              </button>
              {user ? (
                <>
                  <span className="user-name">
                    <span className="avatar">{user.name[0]}</span>
                    {user.name}
                  </span>
                  <button
                    className="icon-button"
                    aria-label="Çıkış yap"
                    onClick={async () => {
                      await fetch(clubApiUrl(clubSlug, "/logout"), {
                        method: "POST",
                      });
                      await load();
                      go("home");
                    }}
                  >
                    <LogOut size={17} />
                  </button>
                </>
              ) : (
                <button className="button small secondary" onClick={login}>
                  <LogIn size={15} />
                  Yönetici girişi
                </button>
              )}
            </div>
          </header>
          {workspace !== "club" && (
            <div
              className="developer-banner"
              role="region"
              aria-label="Deneme ortamı"
            >
              <div>
                <strong>
                  {workspace === "expired"
                    ? "Deneme oturumu sona erdi"
                    : "DENEME ALANI · GERÇEK KAYITLARDAN AYRI"}
                </strong>
                <span>
                  {workspace === "expired"
                    ? "Deneme verileri korunmadı. Devam etmek için kulüp kayıtlarına dönün."
                    : "Bu alandaki oyuncular, sonuçlar ve ratingler gerçek kulüp kayıtlarına yazılmaz."}
                </span>
              </div>
              <div className="button-group">
                {workspace === "sandbox" && (
                  <button
                    className="button secondary small"
                    disabled={busy}
                    onClick={() => sandboxAction("reset")}
                  >
                    <RotateCcw size={14} />
                    Denemeyi sıfırla
                  </button>
                )}
                <button
                  className="button secondary small"
                  disabled={busy}
                  onClick={() => sandboxAction("exit")}
                >
                  Kulüp kayıtlarına dön
                </button>
              </div>
            </div>
          )}
          <div className="content" aria-busy={busy || loading}>
            {loading ? (
              <div className="loading">
                <ClubMark size={55} />
                <p>Yükleniyor…</p>
              </div>
            ) : !lastChecked && disconnected ? (
              <Empty
                title="Siteye bağlanılamadı"
                action={
                  <button
                    className="button"
                    disabled={refreshing}
                    onClick={refresh}
                  >
                    {refreshing ? "Bağlanıyor…" : "Tekrar dene"}
                  </button>
                }
              >
                Turnuva verileri henüz yüklenemedi.
              </Empty>
            ) : (
              <>
                {disconnected && page !== "projection" && (
                  <div className="connection-notice" role="status">
                    <span>
                      Bağlantı kesildi. Son görülen veriler gösteriliyor.
                    </span>
                    <button
                      className="button secondary small"
                      disabled={refreshing}
                      onClick={refresh}
                    >
                      {refreshing ? "Bağlanıyor…" : "Tekrar dene"}
                    </button>
                  </div>
                )}
                {page === "sandbox" && (
                  <section className="card padded sandbox-welcome">
                    <FlaskConical size={32} />
                    <h1>Deneme alanı</h1>
                    <p>
                      Turnuva oluşturmayı, eşlendirmeleri ve sonuç girişini
                      gerçek kulüp kayıtlarını değiştirmeden deneyebilirsiniz.
                    </p>
                    <ul>
                      <li>
                        Mevcut kulüp kadrosunun bir kopyası ve boş bir turnuva
                        alanı açılır. Aynı ortak hesapla farklı cihazlarda
                        yapılan denemeler birbirinden ayrıdır.
                      </li>
                      <li>
                        Oyuncu ekleyip silebilir, ratingleri değiştirebilirsin;
                        hepsi yalnız bu denemede kalır. Kadro, alana girdiğin
                        andaki hâlin kopyasıdır.
                      </li>
                      <li>
                        Denemeyi sıfırlayınca veya alandan çıkınca bu oyuncular,
                        turnuvalar, puanlar ve işlem kayıtları temizlenir; kadro
                        bugünkü gerçek hâline döner.
                      </li>
                      <li>
                        Sunucu yeniden başlarsa/uyursa ya da dört saatlik oturum
                        süresi dolarsa denemeler kaybolabilir; kalıcı çalışma
                        için kullanmayın.
                      </li>
                    </ul>
                    {!user ? (
                      <button className="button" onClick={login}>
                        <LogIn size={16} />
                        Denemek için yönetici girişi
                      </button>
                    ) : workspace === "sandbox" ? (
                      <a className="button" href="#home">
                        Denemeye devam et
                      </a>
                    ) : sandboxAvailable ? (
                      <button
                        className="button"
                        disabled={busy}
                        onClick={() => sandboxAction("enter")}
                      >
                        <FlaskConical size={16} />
                        Yeni deneme başlat
                      </button>
                    ) : (
                      <p className="form-error">
                        Deneme alanı bu sunucuda kapalı.
                      </p>
                    )}
                  </section>
                )}
                {page === "projection" && (
                  <Projection
                    tournament={state.tournaments.find((t) => t.id === id)}
                    sandbox={workspace !== "club"}
                    expired={workspace === "expired"}
                    disconnected={disconnected}
                    refreshing={refreshing}
                    lastChecked={lastChecked}
                    onRefresh={refresh}
                  />
                )}
                {page === "home" && (
                  <>
                    <div className="page-heading">
                      <div>
                        <h1>Genel bakış</h1>
                        <p>Turnuvalar, oyuncular ve dönem sıralaması.</p>
                      </div>
                      {user && (
                        <button className="button" onClick={newTournament}>
                          <Plus size={18} />
                          Yeni turnuva
                        </button>
                      )}
                    </div>
                    <section className="hero">
                      <div className="hero-copy">
                        <h2>{club.name}</h2>
                        <p>
                          {live[0]
                            ? `Devam eden turnuva: ${live[0].name}`
                            : "Haftalık turnuva sonuçları ve eşlendirmeler."}
                        </p>
                        <button
                          className="button cream"
                          onClick={() =>
                            go(
                              live[0]
                                ? `tournament/${live[0].id}`
                                : "tournaments",
                            )
                          }
                        >
                          {live.length
                            ? "Devam eden turnuvaya git"
                            : "Turnuvaları görüntüle"}
                          <ArrowUpRight size={18} />
                        </button>
                      </div>
                      <div className="hero-art" aria-hidden="true">
                        <img
                          className={`hero-club-logo ${isCircularHeroLogo ? "hero-club-logo-round" : ""}`}
                          src={club.logoUrl}
                          alt=""
                        />
                      </div>
                    </section>
                    <div className="stats-grid">
                      {[
                        [
                          Users,
                          state.players.length,
                          "Kayıtlı oyuncu",
                          "Oyuncu havuzu",
                        ],
                        [
                          Trophy,
                          finished.length,
                          "Tamamlanan turnuva",
                          "Turnuva arşivi",
                        ],
                        [
                          Flag,
                          live.length,
                          "Devam eden turnuva",
                          live.length ? "Sonuç girişi açık" : "Aktif turnuva yok",
                        ],
                        [
                          Medal,
                          seasonTable.length,
                          "Dönem sıralamasındaki oyuncu",
                          semester,
                        ],
                      ].map(([Icon, value, label, sub], i) => {
                        const I = Icon as typeof Users;
                        return (
                          <div className="stat" key={i}>
                            <div className={`stat-icon tone-${i}`}>
                              <I size={20} />
                            </div>
                            <strong>{String(value)}</strong>
                            <span>{String(label)}</span>
                            <small>{String(sub)}</small>
                          </div>
                        );
                      })}
                    </div>
                    <div className="home-columns">
                      <section>
                        <div className="section-heading">
                          <h2>Turnuva takvimi</h2>
                          <a href="#tournaments">
                            Tüm turnuvalar
                            <ArrowRight size={15} />
                          </a>
                        </div>
                        <div className="card tournament-list">
                          {!tournaments.length ? (
                            <Empty
                              title="Henüz turnuva yok"
                              action={
                                user ? (
                                  <button
                                    className="button secondary"
                                    onClick={newTournament}
                                  >
                                    <Plus size={16} />
                                    Turnuva oluştur
                                  </button>
                                ) : undefined
                              }
                            >
                              Turnuvalar yayınlandığında burada görebilirsin.
                            </Empty>
                          ) : (
                            tournaments
                              .slice(0, 4)
                              .map((t) => (
                                <TournamentRow
                                  key={t.id}
                                  t={t}
                                  onClick={() => go(`tournament/${t.id}`)}
                                />
                              ))
                          )}
                        </div>
                      </section>
                      <section>
                        <div className="section-heading">
                          <h2>Dönem podyumu</h2>
                          <a href="#championship">
                            Sıralama
                            <ArrowRight size={15} />
                          </a>
                        </div>
                        <div className="card season-preview">
                          <div className="season-label">
                            <Trophy size={17} />
                            {semester}
                          </div>
                          {seasonTable.length ? (
                            seasonTable.slice(0, 3).map((p, i) => (
                              <button
                                className="podium-row"
                                onClick={() => openPlayer(p.playerId)}
                                key={p.playerId}
                              >
                                <span className={`medal medal-${i + 1}`}>
                                  {i + 1}
                                </span>
                                <span>
                                  <strong>{p.name}</strong>
                                  <small>{p.events} turnuva</small>
                                </span>
                                <b>
                                  {p.points}
                                  <small> puan</small>
                                </b>
                              </button>
                            ))
                          ) : (
                            <Empty
                              icon={<Medal size={34} />}
                              title="Henüz dönem puanı yok"
                            >
                              Puanlı bir turnuva tamamlandığında sıralama oluşur.
                            </Empty>
                          )}
                          <div className="points-note">
                            İlk 10 kulüp oyuncusuna Grand Prix puanı verilir.
                          </div>
                        </div>
                      </section>
                    </div>
                    <div className="bottom-note">
                      <ShieldCheck size={16} />
                      <span>FIDE Dutch eşlendirme sistemi</span>
                      <span className="dot">·</span>
                      <span>Kulübe özel {club.ratingLabel}</span>
                    </div>
                  </>
                )}
                {page === "tournaments" && (
                  <>
                    <div className="page-heading">
                      <div>
                        <h1>Turnuvalar</h1>
                        <p>Devam eden ve tamamlanan turnuvalar.</p>
                      </div>
                      {user && (
                        <button className="button" onClick={newTournament}>
                          <Plus size={18} />
                          Yeni turnuva
                        </button>
                      )}
                    </div>
                    <div className="toolbar">
                      <div className="tabs">
                        {[
                          ["all", "Tümü"],
                          ["live", "Devam eden"],
                          ["draft", "Yaklaşan"],
                          ["finished", "Tamamlanan"],
                        ].map(([key, label]) => (
                          <button
                            className={filter === key ? "selected" : ""}
                            onClick={() => setFilter(key)}
                            key={key}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <SearchBox
                        value={search}
                        onChange={setSearch}
                        placeholder="Turnuva ara…"
                      />
                    </div>
                    <div className="tournament-grid">
                      {tournaments
                        .filter(
                          (t) =>
                            (filter === "all" || t.status === filter) &&
                            t.name
                              .toLocaleLowerCase("tr")
                              .includes(search.toLocaleLowerCase("tr")),
                        )
                        .map((t) => (
                          <button
                            className="card tournament-card"
                            key={t.id}
                            onClick={() => go(`tournament/${t.id}`)}
                          >
                            <div className="tournament-card-top">
                              <div className="event-icon">
                                <ClubMark size={32} />
                              </div>
                              <Badge status={t.status} />
                            </div>
                            <h2>{t.name}</h2>
                            <span className="muted">{date(t.date)}</span>
                            <div className="event-meta">
                              <span>
                                <Users size={15} />
                                {t.status === "draft" && t.knockout?.targetSize
                                  ? `${t.entries.length} / ${t.knockout.targetSize} oyuncu`
                                  : `${t.entries.length} oyuncu`}
                              </span>
                              <span>
                                <Flag size={15} />
                                {(tournamentFormat(t) === "knockout" &&
                                  t.status === "draft" &&
                                  !t.knockout?.targetSize &&
                                  t.entries.length < 2) ||
                                (tournamentFormat(t) === "round-robin" &&
                                  t.status === "draft" &&
                                  t.entries.length < 2)
                                  ? "Otomatik tur"
                                  : `${t.roundsPlanned} tur`}
                              </span>
                              <span>
                                <Clock3 size={15} />
                                {t.timeControl}
                              </span>
                            </div>
                            <div className="event-tags">
                              <span>{formatBadge(t)}</span>
                              {tournamentFormat(t) === "knockout" && (
                                <span>
                                  {matchFormatLabel(t.knockout?.matchFormat)}
                                </span>
                              )}
                              {t.countsPoints && <span>Dönem puanlı</span>}
                              {t.countsRating && <span>{club.ratingLabel}</span>}
                            </div>
                            {t.status === "finished" && (
                              <div className="winner">
                                <Crown size={16} />
                                {standings(t)[0]?.name}
                                <ArrowUpRight size={16} />
                              </div>
                            )}
                            {t.status !== "finished" && (
                              <div className="card-foot">
                                {t.status === "draft"
                                  ? "Turnuva hazırlığı"
                                  : `${t.rounds.at(-1)?.label ?? `${t.rounds.length}. tur`} · ${t.rounds.at(-1)?.games.filter((g) => g.board > 0 && g.result).length}/${t.rounds.at(-1)?.games.filter((g) => g.board > 0).length} sonuç`}
                                <ArrowUpRight size={17} />
                              </div>
                            )}
                          </button>
                        ))}
                    </div>
                    {!tournaments.length && (
                      <div className="card">
                        <Empty title="Takvim henüz boş">
                          İlk haftalık turnuvayı oluşturup oyuncularını ekleyerek
                          başlayabilirsin.
                        </Empty>
                      </div>
                    )}
                  </>
                )}
                {page === "players" && (
                  <>
                    <div className="page-heading">
                      <div>
                        <h1>
                          Oyuncular{" "}
                          <span className="count">
                            {state.players.filter((p) => !p.archivedAt).length}
                          </span>
                          {showArchived && (
                            <span className="count">
                              {state.players.filter((p) => p.archivedAt).length}{" "}
                              arşiv
                            </span>
                          )}
                        </h1>
                        <p>Kayıtlı oyuncular ve ratingleri.</p>
                      </div>
                      {user && (
                        <button className="button" onClick={() => playerForm()}>
                          <Plus size={18} />
                          Oyuncu ekle
                        </button>
                      )}
                    </div>
                    <div className="toolbar">
                      <SearchBox
                        value={search}
                        onChange={setSearch}
                        placeholder="Oyuncu adı ara…"
                      />
                      {!!state.players.some((p) => p.archivedAt) && (
                        <button
                          className="button secondary small"
                          aria-pressed={showArchived}
                          onClick={() => setShowArchived((v) => !v)}
                        >
                          <Archive size={15} />
                          {showArchived
                            ? "Arşivi gizle"
                            : `Arşivlenenler (${state.players.filter((p) => p.archivedAt).length})`}
                        </button>
                      )}
                      <button
                        className="button secondary small"
                        onClick={() =>
                          csv(`${club.slug}-oyuncular.csv`, [
                            ["Ad", "Misafir", club.ratingLabel, "Resmî rating", "Tür"],
                            ...state.players.map((p) => [
                              p.name,
                              p.guest ? (p.affiliation || "Misafir") : "",
                              p.itu,
                              p.official,
                              p.officialType,
                            ]),
                          ])
                        }
                      >
                        <Download size={15} />
                        CSV indir
                      </button>
                    </div>
                    <div className="card table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>Oyuncu</th>
                            <th>{club.ratingLabel} / Resmî</th>
                            <th>Oynanan maç</th>
                            <th>Son değişim</th>
                            <th />
                          </tr>
                        </thead>
                        <tbody>
                          {[...state.players]
                            .filter((p) => showArchived || !p.archivedAt)
                            .sort(
                              (a, b) =>
                                Number(!!a.archivedAt) -
                                  Number(!!b.archivedAt) ||
                                effectiveRating(b, state.policy.reference) -
                                  effectiveRating(a, state.policy.reference) ||
                                a.name.localeCompare(b.name, "tr"),
                            )
                            .filter((p) =>
                              p.name
                                .toLocaleLowerCase("tr")
                                .includes(search.toLocaleLowerCase("tr")),
                            )
                            .map((p, i) => {
                              const mv = playerMovements.get(p.id);
                              const ch = mv?.lastChange;
                              return (
                                <tr
                                  key={p.id}
                                  className={`clickable${p.archivedAt ? " archived-row" : ""}`}
                                  onClick={() => profile(p)}
                                >
                                  <td className="rank-cell muted">
                                    <span className="rank-num">
                                      {p.archivedAt ? "—" : (mv?.rank ?? i + 1)}
                                    </span>
                                    {!p.archivedAt &&
                                      mv &&
                                      mv.rankDelta !== null &&
                                      mv.rankDelta !== 0 && (
                                        <span
                                          className={`rank-move ${mv.rankDelta > 0 ? "up" : "down"}`}
                                          title={
                                            mv.rankDelta > 0
                                              ? `${mv.lastTournamentName}: ${mv.previousRank}. sıradan ${mv.rank}. sıraya yükseldi`
                                              : `${mv.lastTournamentName}: ${mv.previousRank}. sıradan ${mv.rank}. sıraya geriledi`
                                          }
                                          aria-label={
                                            mv.rankDelta > 0
                                              ? `${mv.rankDelta} sıra yükseldi`
                                              : `${Math.abs(mv.rankDelta)} sıra geriledi`
                                          }
                                        >
                                          <span
                                            className="rank-tri"
                                            aria-hidden="true"
                                          >
                                            {mv.rankDelta > 0 ? "▲" : "▼"}
                                          </span>
                                          {mv.rankDelta > 0
                                            ? `+${mv.rankDelta}`
                                            : mv.rankDelta}
                                        </span>
                                      )}
                                  </td>
                                  <td>
                                    <button className="player-link">
                                      <span
                                        className={`avatar color-${i % 4}`}
                                      >
                                        {p.name[0]}
                                      </span>
                                      {p.name}
                                      <GuestBadge
                                        guest={p.guest}
                                        affiliation={p.affiliation}
                                      />
                                    </button>
                                  </td>
                                  <td>
                                    <Rating
                                      itu={p.itu}
                                      official={p.official}
                                      kind={p.officialType}
                                    />
                                  </td>
                                  <td>{p.games}</td>
                                  <td>
                                    {p.archivedAt ? (
                                      <span className="pill muted-pill">
                                        Arşivde
                                      </span>
                                    ) : mv?.isInitialUnrated ? (
                                      <span
                                        className="pill"
                                        title={
                                          mv.lastTournamentName
                                            ? `${mv.lastTournamentName} · İlk ${club.ratingLabel}`
                                            : undefined
                                        }
                                      >
                                        İlk rating
                                      </span>
                                    ) : ch &&
                                      ch.delta !== null &&
                                      ch.after !== null ? (
                                      <span
                                        className={`elo-delta ${ch.delta > 0 ? "positive" : ch.delta < 0 ? "negative" : "muted"}`}
                                        title={
                                          mv?.lastTournamentName
                                            ? `${mv.lastTournamentName}: ${ch.before ?? p.official ?? "—"} → ${ch.after}`
                                            : undefined
                                        }
                                      >
                                        {ch.delta === 0
                                          ? "0"
                                          : signed(ch.delta)}
                                      </span>
                                    ) : (
                                      <span className="muted">—</span>
                                    )}
                                  </td>
                                  <td>
                                    <div className="row-actions">
                                      {user?.role === "owner" && (
                                        <>
                                          <button
                                            className="icon-button"
                                            title={
                                              p.archivedAt
                                                ? "Arşivden çıkar"
                                                : "Arşivle"
                                            }
                                            aria-label={
                                              p.archivedAt
                                                ? `${p.name} arşivden çıkar`
                                                : `${p.name} arşivle`
                                            }
                                            disabled={busy}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              archivePlayer(p);
                                            }}
                                          >
                                            {p.archivedAt ? (
                                              <ArchiveRestore size={16} />
                                            ) : (
                                              <Archive size={16} />
                                            )}
                                          </button>
                                          <button
                                            className="icon-button danger-icon"
                                            title="Kalıcı olarak sil"
                                            aria-label={`${p.name} sil`}
                                            disabled={busy}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              deletePlayer(p);
                                            }}
                                          >
                                            <Trash2 size={16} />
                                          </button>
                                        </>
                                      )}
                                      <ChevronRight size={16} />
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                      {!state.players.length && (
                        <Empty
                          icon={<Users size={40} />}
                          title="Henüz oyuncu yok"
                        >
                          Oyuncular sekmesinden isim ve varsa Elo/UKD
                          ekleyebilirsin. {club.ratingLabel} ilk turnuvadan
                          sonra hesaplanır.
                        </Empty>
                      )}
                    </div>
                    <p className="footnote">
                      {club.ratingLabel} öncelikli gösterilir. Resmî Elo/UKD
                      ayrı tutulur; kulüp sonuçları resmî ratingi değiştirmez.
                      Misafir oyuncular <b>M</b> rozeti ile gösterilir.
                    </p>
                  </>
                )}
                {page === "championship" && (
                  <>
                    <div className="page-heading">
                      <div>
                        <h1>Dönem sıralaması</h1>
                        <p>Seçilen dönemdeki Grand Prix puanları.</p>
                      </div>
                      <select
                        aria-label="Dönem seç"
                        value={semester}
                        onChange={(e) => setSemester(e.target.value)}
                      >
                        {semesters.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                    <div className="points-banner">
                      <Trophy size={25} />
                      <div>
                        <strong>{club.gpLabel}</strong>
                        <p>İlk 10 kulüp oyuncusuna puan · Dönemlik sıralama</p>
                      </div>
                      <div className="f1-points">
                        {F1.map((p, i) => (
                          <span key={i}>
                            <small>{i + 1}.</small>
                            <b>{p}</b>
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="card table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Sıra</th>
                            <th>Oyuncu</th>
                            <th>Dönem puanı</th>
                            <th>Turnuva</th>
                            <th>Madalyalar</th>
                            <th>{club.ratingLabel} / Resmî</th>
                          </tr>
                        </thead>
                        <tbody>
                          {seasonTable.map((row) => {
                            const p = state.players.find(
                              (x) => x.id === row.playerId,
                            )!;
                            return (
                              <tr
                                key={p.id}
                                className="clickable"
                                onClick={() => profile(p)}
                              >
                                <td>
                                  {row.rank <= 3 && !row.tied ? (
                                    <span className={`medal medal-${row.rank}`}>
                                      {row.rank}
                                    </span>
                                  ) : (
                                    `${row.rank}${row.tied ? "=" : ""}`
                                  )}
                                </td>
                                <td>
                                  <strong>{p.name}</strong>
                                </td>
                                <td>
                                  <b className="points-value">{row.points}</b>
                                </td>
                                <td>{row.events}</td>
                                <td className="medals-cell">
                                  <MedalRack
                                    golds={row.places.filter((x) => x === 1).length}
                                    silvers={row.places.filter((x) => x === 2).length}
                                    bronzes={row.places.filter((x) => x === 3).length}
                                  />
                                </td>
                                <td>
                                  <Rating
                                    itu={p.itu}
                                    official={p.official}
                                    kind={p.officialType}
                                  />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      {!seasonTable.length && (
                        <Empty
                          icon={<Trophy size={42} />}
                          title="Bu dönemde henüz puan yok"
                        >
                          Dönem puanlarına dahil bir turnuva tamamlandığında
                          sıralama burada oluşur.
                        </Empty>
                      )}
                    </div>
                    <p className="footnote">
                      Puan eşitliğinde birincilik, ardından ikincilik ve sonraki
                      derecelerin sayısı karşılaştırılır. Puansız etkinlikler ve
                      misafir oyuncular (M) dönem sıralamasına dahil edilmez.
                    </p>
                    <div className="section-heading">
                      <h2>Puan getiren turnuvalar</h2>
                    </div>
                    <div className="card">
                      {finished
                        .filter((t) => t.semester === semester && t.countsPoints)
                        .map((t) => (
                          <TournamentRow
                            key={t.id}
                            t={t}
                            onClick={() => go(`tournament/${t.id}`)}
                          />
                        ))}
                    </div>
                  </>
                )}
                {page === "tournament" &&
                  (() => {
                    const t = state.tournaments.find((x) => x.id === id);
                    return t ? (
                      <TournamentDesk
                        key={t.id}
                        t={t}
                        state={state}
                        user={user}
                        busy={busy}
                        disconnected={disconnected}
                        lastChecked={lastChecked}
                        sandbox={workspace !== "club"}
                        action={action}
                        openPlayer={openPlayer}
                        notify={notify}
                        onLateEntry={() => lateEntry(t)}
                        onRename={() => renameTournament(t)}
                        onReset={() => resetTournament(t)}
                        onDelete={() => deleteTournament(t)}
                        onNewPlayer={(ids, onCommitted) =>
                          createTournamentPlayer(t, ids, onCommitted)
                        }
                        onEdit={() =>
                          setModal({
                            title: "Turnuva ayarları",
                            content: (
                              <TournamentForm
                                semesters={state.semesters}
                                activeSemester={state.activeSemester}
                                tournament={t}
                                onSave={async (data) => {
                                  if (
                                    await action("tournament.update", {
                                      ...data,
                                      tournamentId: t.id,
                                    })
                                  )
                                    setModal(null);
                                }}
                              />
                            ),
                          })
                        }
                      />
                    ) : (
                      <Empty title="Turnuva bulunamadı">
                        Bağlantıyı kontrol edin veya turnuvalar sayfasına dönün.
                      </Empty>
                    );
                  })()}
                {page === "settings" &&
                  (user ? (
                    <SettingsPage
                      state={state}
                      user={user}
                      action={action}
                      revision={revision}
                      sandbox={workspace !== "club"}
                      onOpenPlatformAdmin={
                        user.isSuperadmin ? openPlatformAdmin : undefined
                      }
                    />
                  ) : (
                    <Empty
                      icon={<ShieldCheck size={40} />}
                      title="Yönetici alanı"
                      action={
                        <button className="button" onClick={login}>
                          Giriş yap
                        </button>
                      }
                    >
                      Kulüp ayarları için giriş yapmalısın.
                    </Empty>
                  ))}
              </>
            )}
            <footer className="main-footer">
              <span>
                <ClubMark size={17} /> {club.name}
              </span>
              <a
                href="https://github.com/atilyucesoy/uni-chess"
                target="_blank"
                rel="noreferrer"
              >
                GitHub · atilyucesoy/uni-chess
              </a>
            </footer>
          </div>
        </main>
        {modal && (
          <dialog
            className="modal"
            onCancel={() => setModal(null)}
            onClick={(e) => {
              if (e.target === e.currentTarget) setModal(null);
            }}
          >
            <div className="modal-header">
              <h2>{modal.title}</h2>
              <button
                className="icon-button"
                aria-label="Kapat"
                onClick={() => setModal(null)}
              >
                <X size={21} />
              </button>
            </div>
            <div className="modal-body">
              {modal.content}
              {toast?.error && (
                <p role="alert" className="form-error">
                  {toast.message}
                </p>
              )}
            </div>
          </dialog>
        )}
        {toast && (
          <div
            className={`toast ${toast.error ? "error" : ""}`}
            role={toast.error ? "alert" : "status"}
          >
            {toast.error ? (
              <AlertCircle size={20} />
            ) : (
              <CheckCircle2 size={20} />
            )}
            <span>{toast.message}</span>
            <button
              className="icon-button"
              aria-label="Bildirimi kapat"
              onClick={() => setToast(null)}
            >
              <X size={16} />
            </button>
          </div>
        )}
        {busy && (
          <div className="saving-indicator" role="status">
            Kaydediliyor…
          </div>
        )}
      </div>
    </ClubContext.Provider>
  );
}
