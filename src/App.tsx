import {
  useState,
  useEffect,
  useCallback,
  useId,
  useRef,
  cloneElement,
  isValidElement,
  type ReactNode,
  type ReactElement,
} from "react";
import {
  Trophy,
  Users,
  LayoutDashboard,
  Settings,
  Plus,
  ArrowUpRight,
  ChevronRight,
  ChevronLeft,
  Search,
  LogOut,
  LogIn,
  X,
  Check,
  Flag,
  Download,
  RotateCcw,
  Moon,
  Sun,
  Menu,
  ShieldCheck,
  CalendarDays,
  Clock3,
  Shuffle,
  Play,
  Maximize,
  FlaskConical,
  Medal,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Crown,
  Copy,
  Archive,
  ArchiveRestore,
  Trash2,
  Pencil,
} from "lucide-react";
import {
  DEFAULT_POLICY,
  F1,
  effectiveRating,
  tournamentFormat,
  type PublicState,
  type SessionUser,
  type Tournament,
  type TournamentFormat,
  type KnockoutStyle,
  type MatchFormat,
  type Player,
  type Result,
  suggestedSemester,
} from "../shared/types";
import { standings, championship } from "../shared/standings";
import { playerTournamentGameHistory } from "../shared/ratings";
import {
  KNOCKOUT_SIZES,
  activeKnockoutPlayers,
  bracketSectionLabel,
  bracketSizeFor,
  initialLegs,
  isKnockoutComplete,
  knockoutScoreText,
  needsGrandFinalReset,
  plannedRoundsFor,
  resolveKnockoutMatch,
} from "../shared/knockout";
import {
  MAX_ROUND_ROBIN_PLAYERS,
  roundRobinRoundsFor,
} from "../shared/round-robin";
import SemesterSettings from "./components/SemesterSettings";
import Projection from "./components/Projection";
import RatingPolicyForm from "./components/RatingPolicyForm";
import LateEntryForm from "./components/LateEntryForm";
import BracketView from "./components/BracketView";
import CrosstableView from "./components/CrosstableView";
import KnockoutResultEditor, {
  type KnockoutMatchDraft,
} from "./components/KnockoutResultEditor";

type Page =
  | "home"
  | "tournaments"
  | "players"
  | "championship"
  | "settings"
  | "tournament"
  | "sandbox"
  | "projection";
// Projection is a read-only route; it uses the same public data and polling.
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
const fmt = (n: number) =>
  n.toLocaleString("tr-TR", { maximumFractionDigits: 1 });
const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);
const date = (d: string) =>
  new Date(d.slice(0, 10) + "T12:00:00").toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
const labels = {
  draft: "Hazırlanıyor",
  live: "Devam ediyor",
  finished: "Tamamlandı",
};
function formatBadge(t: Tournament) {
  const fmtKind = tournamentFormat(t);
  if (fmtKind === "round-robin") {
    return t.roundRobin?.doubleRound
      ? "Döner · Çift Devre"
      : "Döner · Tek Devre";
  }
  if (fmtKind !== "knockout") return "İsviçre sistemi";
  return t.knockout?.style === "double"
    ? "Kupa · Çift Elemeli"
    : "Kupa · Tek Elemeli";
}
function matchFormatLabel(mf?: MatchFormat) {
  return mf === "single-game" ? "1 Oyun + Armageddon" : "2 Oyun + Armageddon";
}
function roundRobinPreviewText(playerCount: number, doubleRound: boolean) {
  if (playerCount < 2) return "En az 2 oyuncu seçin.";
  if (playerCount > MAX_ROUND_ROBIN_PLAYERS)
    return `En fazla ${MAX_ROUND_ROBIN_PLAYERS} oyuncu seçilebilir`;
  const rounds = roundRobinRoundsFor(playerCount, doubleRound);
  const byeNote = playerCount % 2 === 1 ? " · her tur 1 serbest" : "";
  return `${rounds} tur · ${doubleRound ? "Çift devre" : "Tek devre"}${byeNote}`;
}
function knockoutPreviewText(
  playerCount: number,
  style: KnockoutStyle,
  targetSize?: number,
) {
  const resetNote = style === "double" ? " (+ rövanş)" : "";
  if (playerCount < 2) {
    if (targetSize) {
      return `${targetSize}’lük ağaç · ${plannedRoundsFor(targetSize, style)} tur${resetNote}`;
    }
    return "En az 2 oyuncu seçin.";
  }
  if (targetSize && playerCount > targetSize) {
    return `En fazla ${targetSize} oyuncu seçilebilir`;
  }
  const size = bracketSizeFor(playerCount);
  const byes = size - playerCount;
  const rounds = plannedRoundsFor(playerCount, style);
  const byeNote = byes > 0 ? ` · ${byes} bay` : " · tam kadro";
  if (targetSize && size < targetSize) {
    return `Hedef ${targetSize} · mevcut kadro ${size}’lük ağaç${byes > 0 ? ` (${byes} bay)` : ""} · ${rounds} tur${resetNote}`;
  }
  return `${size}’lük ağaç${byeNote} · ${rounds} tur${resetNote}`;
}
function ClubMark({ size = 28 }: { size?: number }) {
  return (
    <img
      className="club-mark"
      src="/club-logo-gold.png"
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
    />
  );
}
function Badge({ status }: { status: Tournament["status"] }) {
  return (
    <span className={`badge ${status}`}>
      <i />
      {labels[status]}
    </span>
  );
}
function Rating({
  itu,
  official,
  kind = "ELO",
  officialOnly = false,
}: {
  itu: number | null;
  official: number | null;
  kind?: string;
  officialOnly?: boolean;
}) {
  if (officialOnly) {
    return (
      <span className="ratings">
        <strong>
          {official === null ? (
            <span className="unrated">—</span>
          ) : (
            <>
              {fmt(official)} <small>{kind}</small>
            </>
          )}
        </strong>
      </span>
    );
  }
  return (
    <span className="ratings">
      <strong>
        {itu === null ? <span className="unrated">—</span> : fmt(itu)}
      </strong>
      <span>
        {official === null ? "—" : fmt(official)} <small>{kind}</small>
      </span>
    </span>
  );
}
function Empty({
  icon = <ClubMark size={46} />,
  title,
  children,
  action,
}: {
  icon?: ReactNode;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      {icon}
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}
function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  const hintId = useId();
  return (
    <label className="field">
      <span>{label}</span>
      {isValidElement(children)
        ? cloneElement(
            children as ReactElement<{
              "aria-label"?: string;
              "aria-describedby"?: string;
            }>,
            {
              "aria-label": label,
              "aria-describedby": hint ? hintId : undefined,
            },
          )
        : children}
      {hint && <small id={hintId}>{hint}</small>}
    </label>
  );
}
function csv(name: string, rows: (string | number | null)[][]) {
  const text =
    "\uFEFF" +
    rows
      .map((row) =>
        row
          .map((value) => {
            let s = String(value ?? "");
            if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
            return `"${s.replaceAll('"', '""')}"`;
          })
          .join(";"),
      )
      .join("\r\n");
  const url = URL.createObjectURL(
    new Blob([text], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
export default function App() {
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
  const [dark, setDark] = useState(
    localStorage.getItem("itu-theme") === "dark",
  );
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
      const response = await fetch("/api/state", {
        headers: stateTag.current ? { "If-None-Match": stateTag.current } : {},
        cache: "no-store",
        signal: AbortSignal.timeout(12_000),
      });
      if (!response.ok && response.status !== 304) throw new Error();
      const data = response.status === 304 ? null : await response.json();
      if (sequence !== loadSequence.current) return;
      if (data) {
        stateTag.current = response.headers.get("ETag");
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
  }, []);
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
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("itu-theme", dark ? "dark" : "light");
  }, [dark]);
  useEffect(() => {
    document.documentElement.dataset.palette = "brown";
    localStorage.removeItem("itu-palette");
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", dark ? "#211d19" : "#624a35");
  }, [dark]);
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
  const go = (page: string) => {
    location.hash = page;
  };
  async function action(
    name: string,
    payload: object,
    success = "Kaydedildi",
    onError?: (message: string) => void,
  ) {
    setBusy(true);
    try {
      const response = await fetch("/api/action", {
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
      const response = await fetch(`/api/sandbox/${kind}`, {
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
              ? " ve bu turnuvadan hesaplanan İTÜ Elo değişimleri"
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
              ? " ve bu turnuvadan hesaplanan İTÜ Elo değişimleri"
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
        <Login
          onLogin={async (username, password) => {
            const res = await fetch("/api/login", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ username, password }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            await load();
            setModal(null);
            notify("Hoş geldin, " + data.user.name);
          }}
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
    const p = state.players.find((p) => p.id === playerId);
    if (p) profile(p);
  };
  return (
    <div className={`app ${page === "projection" ? "projecting" : ""}`}>
      <aside className={`sidebar ${mobile ? "open" : ""}`}>
        <a href="#home" className="brand">
          <div className="brand-icon">
            <ClubMark size={35} />
          </div>
          <div>
            İTÜ <b>SATRANÇ</b>
            <small>İstanbul Teknik Üniversitesi</small>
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
                page === key || (key === "tournaments" && page === "tournament")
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
            <span>İTÜ Satranç Kulübü</span>
            <span className="version">v0.1</span>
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
            <span>İTÜ Satranç</span>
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
              onClick={() => setDark(!dark)}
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
                    await fetch("/api/logout", { method: "POST" });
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
                    Turnuva oluşturmayı, eşlendirmeleri ve sonuç girişini gerçek
                    kulüp kayıtlarını değiştirmeden deneyebilirsiniz.
                  </p>
                  <ul>
                    <li>
                      Mevcut kulüp kadrosunun bir kopyası ve boş bir turnuva
                      alanı açılır. Aynı ortak hesapla farklı cihazlarda yapılan
                      denemeler birbirinden ayrıdır.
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
                      süresi dolarsa denemeler kaybolabilir; kalıcı çalışma için
                      kullanmayın.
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
                      <h2>İTÜ Satranç Kulübü</h2>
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
                        className="hero-club-logo"
                        src="/club-logo-gold.png"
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
                        championship(state, semester).length,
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
                        {championship(state, semester).length ? (
                          championship(state, semester)
                            .slice(0, 3)
                            .map((p, i) => (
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
                          İlk 10 oyuncuya Grand Prix puanı verilir.
                        </div>
                      </div>
                    </section>
                  </div>
                  <div className="bottom-note">
                    <ShieldCheck size={16} />
                    <span>FIDE Dutch eşlendirme sistemi</span>
                    <span className="dot">·</span>
                    <span>Kulübe özel İTÜ Elo</span>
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
                            {t.countsRating && <span>İTÜ Elo</span>}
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
                        csv("itu-oyuncular.csv", [
                          ["Ad", "İTÜ Elo", "Resmî rating", "Tür"],
                          ...state.players.map((p) => [
                            p.name,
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
                          <th>İTÜ Elo / Resmî</th>
                          <th>Oynanan maç</th>
                          <th>Durum</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {[...state.players]
                          .filter((p) => showArchived || !p.archivedAt)
                          .sort(
                            (a, b) =>
                              Number(!!a.archivedAt) - Number(!!b.archivedAt) ||
                              effectiveRating(b, state.policy.reference) -
                                effectiveRating(a, state.policy.reference) ||
                              a.name.localeCompare(b.name, "tr"),
                          )
                          .filter((p) =>
                            p.name
                              .toLocaleLowerCase("tr")
                              .includes(search.toLocaleLowerCase("tr")),
                          )
                          .map((p, i) => (
                            <tr
                              key={p.id}
                              className={`clickable${p.archivedAt ? " archived-row" : ""}`}
                              onClick={() => profile(p)}
                            >
                              <td className="muted">{i + 1}</td>
                              <td>
                                <button className="player-link">
                                  <span className={`avatar color-${i % 4}`}>
                                    {p.name[0]}
                                  </span>
                                  {p.name}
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
                                ) : (
                                  <span className="pill">
                                    {p.itu === null
                                      ? "Henüz derecesiz"
                                      : p.games < state.policy.provisionalGames
                                        ? "Geçici rating"
                                        : "Kulüp oyuncusu"}
                                  </span>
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
                          ))}
                      </tbody>
                    </table>
                    {!state.players.length && (
                      <Empty
                        icon={<Users size={40} />}
                        title="Henüz oyuncu yok"
                      >
                        Oyuncular sekmesinden isim ve varsa Elo/UKD
                        ekleyebilirsin. İTÜ Elo ilk turnuvadan sonra hesaplanır.
                      </Empty>
                    )}
                  </div>
                  <p className="footnote">
                    İTÜ Elo öncelikli gösterilir. Resmî Elo/UKD ayrı tutulur;
                    kulüp sonuçları resmî ratingi değiştirmez.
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
                      <strong>İTÜ Grand Prix</strong>
                      <p>İlk 10 oyuncuya puan · Dönemlik sıralama</p>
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
                          <th>Birincilik</th>
                          <th>İTÜ Elo / Resmî</th>
                        </tr>
                      </thead>
                      <tbody>
                        {championship(state, semester).map((row) => {
                          const p = state.players.find(
                            (p) => p.id === row.playerId,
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
                              <td>{row.wins || "—"}</td>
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
                    {!championship(state, semester).length && (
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
                    derecelerin sayısı karşılaştırılır. Puansız etkinlikler
                    dönem sıralamasına dahil edilmez.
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
                  const t = state.tournaments.find((t) => t.id === id);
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
              <ClubMark size={17} /> İTÜ Satranç Kulübü
            </span>
            <a
              href="https://github.com/atilyucesoy/itu-chess"
              target="_blank"
              rel="noreferrer"
            >
              GitHub · atilyucesoy/itu-chess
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
          {toast.error ? <AlertCircle size={20} /> : <CheckCircle2 size={20} />}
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
  );
}

function SearchBox({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <label className="search-box">
      <Search size={17} />
      <input
        aria-label={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </label>
  );
}
function TournamentRow({ t, onClick }: { t: Tournament; onClick: () => void }) {
  return (
    <button className="tournament-row" onClick={onClick}>
      <div className="date-box">
        <strong>{new Date(t.date + "T12:00:00").getDate()}</strong>
        <small>
          {new Date(t.date + "T12:00:00").toLocaleDateString("tr-TR", {
            month: "short",
          })}
        </small>
      </div>
      <div className="tournament-row-main">
        <strong>{t.name}</strong>
        <span>
          {t.entries.length} oyuncu <i>·</i>{" "}
          {tournamentFormat(t) !== "swiss"
            ? formatBadge(t)
            : `${t.roundsPlanned} tur`}{" "}
          <i>·</i> {t.timeControl}
        </span>
      </div>
      <Badge status={t.status} />
      <ChevronRight size={17} />
    </button>
  );
}
function PlayerForm({
  player,
  onSave,
}: {
  player?: Player;
  onSave: (data: object) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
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
      <div className="info-box">
        <ShieldCheck size={19} />
        <p>
          İTÜ Elo otomatik hesaplanır. İlk turnuvada resmî rating, sonraki
          turnuvalarda İTÜ Elo kullanılır.
        </p>
      </div>
      <button disabled={saving} className="button full" type="submit">
        <Check size={17} />
        {saving ? "Kaydediliyor…" : "Oyuncuyu kaydet"}
      </button>
    </form>
  );
}
function RenameTournamentForm({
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
function TournamentForm({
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
              ? "Örn. İTÜ Kupası 2026"
              : format === "round-robin"
                ? "Örn. İTÜ Döner Turnuva"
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
            defaultValue={t?.timeControl ?? (format === "knockout" ? "10+5" : "3+2")}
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
          <small>İlk 10 oyuncuya Grand Prix puanı ver.</small>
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
          <strong>İTÜ Elo’ya dahil</strong>
          <small>
            Oynanan maçlarla kulüp ratinglerini güncelle ve eşlendirmede İTÜ Elo
            kullan. Kapalıysa yalnız resmî Elo/UKD kullanılır.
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
function Login({
  onLogin,
}: {
  onLogin: (u: string, p: string) => Promise<void>;
}) {
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        setError("");
        const d = new FormData(e.currentTarget);
        try {
          await onLogin(String(d.get("username")), String(d.get("password")));
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setSaving(false);
        }
      }}
    >
      <p className="form-intro">
        Bu haftanın turnuvasını yönetmek için kulüp hesabınla giriş yap.
      </p>
      <Field label="Kullanıcı adı">
        <input name="username" autoComplete="username" required autoFocus />
      </Field>
      <Field label="Şifre">
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </Field>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button className="button full" disabled={saving}>
        {saving ? "Giriş yapılıyor…" : "Giriş yap"}
        <ArrowRight size={17} />
      </button>
      <p className="footnote">
        Oyuncuların ve izleyicilerin hesap açması gerekmez.
      </p>
    </form>
  );
}

type Action = (
  name: string,
  payload: object,
  success?: string,
  onError?: (message: string) => void,
) => Promise<boolean>;
function TournamentDesk({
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
  action: Action;
  openPlayer: (id: string) => void;
  notify: (s: string, e?: boolean) => void;
  onLateEntry: () => void;
  onRename: () => void;
  onReset: () => void;
  onDelete: () => void;
  onNewPlayer: (ids: string[], onCommitted: () => void) => void;
  onEdit: () => void;
}) {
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
              {rows.slice(0, 3).map((r, i) => (
                <button onClick={() => openPlayer(r.playerId)} key={r.playerId}>
                  <span className={`medal medal-${i + 1}`}>
                    {r.rank}
                    {r.tied ? "=" : ""}
                  </span>
                  <strong>{r.name}</strong>
                  <small>
                    {isKnockout
                      ? (r.stageLabel ?? `${r.rank}. sıra`)
                      : `${fmt(r.score)} puan`}
                  </small>
                </button>
              ))}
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
            { length: Math.max(t.roundsPlanned, resetPending ? t.rounds.length + 1 : 0) },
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
                        : "Turnuva tamamlansın mı? Dönem puanları ve varsa İTÜ Elo güncellenecek.",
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
                `itu-siralama-${t.date}.csv`,
                isKnockout
                  ? [
                      [
                        "Sıra",
                        "Ad",
                        "İTÜ Elo",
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
                          "İTÜ Elo",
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
                          "İTÜ Elo",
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
                                {isKnockout && entry(g.white).number > 0 && (
                                  <span className="seed-tag">
                                    #{entry(g.white).number}
                                  </span>
                                )}{" "}
                                {name(g.white)}
                              </button>
                              <Rating
                                itu={entry(g.white).itu}
                                official={entry(g.white).official}
                                kind={entry(g.white).officialType}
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
                              {g.black ? (
                                <>
                                  <button
                                    className="player-name"
                                    onClick={() => openPlayer(g.black!)}
                                  >
                                    {isKnockout && entry(g.black).number > 0 && (
                                      <span className="seed-tag">
                                        #{entry(g.black).number}
                                      </span>
                                    )}{" "}
                                    {name(g.black)}
                                  </button>
                                  <Rating
                                    itu={entry(g.black).itu}
                                    official={entry(g.black).official}
                                    kind={entry(g.black).officialType}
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
                  <th>{t.countsRating ? "İTÜ Elo / Resmî" : "Resmî rating"}</th>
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
                    <th>İTÜ Elo değişimi</th>
                  )}
                  {t.status === "finished" && t.countsPoints && <th>GP</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const change = t.ratingChanges.find(
                    (c) => c.playerId === r.playerId,
                  );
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
                        <td>
                          <strong>
                            {isKnockout && r.tied
                              ? (() => {
                                  const start = r.rank - 1;
                                  const groupSize = rows.filter(
                                    (x) => x.rank === r.rank,
                                  ).length;
                                  let sum = 0;
                                  for (let k = start; k < start + groupSize; k++)
                                    sum += F1[k] ?? 0;
                                  const val =
                                    Math.round((sum / groupSize) * 10) / 10;
                                  return val > 0 ? fmt(val) : "—";
                                })()
                              : (F1[i] ?? "—")}
                          </strong>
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
                  <th>{t.countsRating ? "İTÜ Elo / Resmî" : "Resmî rating"}</th>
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
                  return (
                    <tr key={e.playerId}>
                      <td>{e.number || "—"}</td>
                      <td>
                        <button
                          className="player-name"
                          onClick={() => openPlayer(e.playerId)}
                        >
                          {e.name}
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
                  ? "İTÜ Elo → resmî Elo/UKD → geçici referans"
                  : "Yalnız resmî Elo/UKD (İTÜ Elo kullanılmaz)"}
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
              <dt>İTÜ Elo</dt>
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
                href={`/api/tournaments/${t.id}/trf`}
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
function resultLabel(r: Result | null) {
  return r === "1-0"
    ? "1 – 0"
    : r === "0-1"
      ? "0 – 1"
      : r === "1/2"
        ? "½ – ½"
        : r === "+-"
          ? "+ – −"
          : r === "-+"
            ? "− – +"
            : r === "--"
              ? "− – −"
              : r === "bye"
                ? "1"
                : "· · ·";
}
function ParticipantPicker({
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
                <strong>{p.name}</strong>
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

function PlayerProfile({
  player: p,
  state,
  owner,
  canEdit,
  onEdit,
  onOpenPlayer,
  onOverride,
}: {
  player: Player;
  state: PublicState;
  owner: boolean;
  canEdit: boolean;
  onEdit: () => void;
  onOpenPlayer: (id: string) => void;
  onOverride: (v: number, r: string) => Promise<void>;
}) {
  const events = state.tournaments
    .filter(
      (t) =>
        t.status === "finished" && t.entries.some((e) => e.playerId === p.id),
    )
    .sort((a, b) => a.finalizedAt!.localeCompare(b.finalizedAt!));
  const gameHistory = playerTournamentGameHistory(state, p.id);
  const changes = events.flatMap((t) => {
    const c = t.ratingChanges.find((c) => c.playerId === p.id);
    return c?.after === null || !c ? [] : [{ date: t.date, rating: c.after! }];
  });
  const values = changes.map((c) => c.rating);
  const min = Math.min(...values) - 50,
    max = Math.max(...values) + 50;
  const chartW = 500;
  const chartH = 148;
  const padX = 32;
  const topY = 34;
  const bottomY = 114;
  const chartPoints = changes.map((c, i) => {
    const x =
      changes.length > 1
        ? padX + (i * (chartW - padX * 2)) / (changes.length - 1)
        : chartW / 2;
    const y = bottomY - ((c.rating - min) / (max - min)) * (bottomY - topY);
    return { ...c, x, y };
  });
  const chartNodes = chartPoints.reduce<
    Array<(typeof chartPoints)[number] & { labelY: number }>
  >((acc, pt, i) => {
    const prev = chartPoints[i - 1];
    const next = chartPoints[i + 1];
    const isValley = Boolean(prev && next && pt.y > prev.y && pt.y > next.y);
    let placeBelow = isValley;
    const prevNode = acc[i - 1];
    if (prevNode) {
      const candY = placeBelow ? pt.y + 18 : pt.y - 11;
      if (
        Math.abs(pt.x - prevNode.x) < 42 &&
        Math.abs(candY - prevNode.labelY) < 15
      ) {
        placeBelow = !placeBelow;
      }
    }
    const rawLabelY = placeBelow ? pt.y + 18 : pt.y - 11;
    const labelY = Math.max(15, Math.min(chartH - 6, rawLabelY));
    acc.push({ ...pt, labelY });
    return acc;
  }, []);
  const [saving, setSaving] = useState(false);
  const signedDelta = (d: number) =>
    d > 0 ? `+${fmt(d)}` : d < 0 ? `−${fmt(Math.abs(d))}` : "0";
  return (
    <div>
      <div className="profile-summary">
        <span className="avatar large">{p.name[0]}</span>
        <div>
          <Rating itu={p.itu} official={p.official} kind={p.officialType} />
          <p>
            {p.games} maç · {events.length} turnuva
            {p.itu !== null && p.games < state.policy.provisionalGames
              ? " · Geçici rating"
              : ""}
          </p>
        </div>
        {canEdit && (
          <button className="button secondary small" onClick={onEdit}>
            Düzenle
          </button>
        )}
      </div>
      {changes.length > 1 && (
        <div className="rating-chart">
          <span className="eyebrow">İTÜ ELO DEĞİŞİMİ</span>
          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            role="img"
            aria-label="Turnuvalara göre İTÜ Elo değişim grafiği"
          >
            <path
              d={`M ${chartNodes.map((pt) => `${pt.x},${pt.y}`).join(" L ")}`}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="3"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {chartNodes.map((pt, i) => (
              <g key={i} className="rating-chart-node">
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r="4.5"
                  fill="var(--accent)"
                  stroke="var(--hover)"
                  strokeWidth="2"
                />
                <text
                  x={pt.x}
                  y={pt.labelY}
                  textAnchor="middle"
                  className="rating-chart-value"
                >
                  {pt.rating}
                </text>
                <title>
                  {pt.date}: {pt.rating}
                </title>
              </g>
            ))}
          </svg>
          <div className="chart-labels">
            <span>{changes[0].date}</span>
            <span>{changes.at(-1)!.date}</span>
          </div>
        </div>
      )}
      <h3>Turnuva geçmişi</h3>
      {!events.length && (
        <p className="muted">Henüz tamamlanmış turnuvası yok.</p>
      )}
      {[...events].reverse().map((t) => {
        const r = standings(t).find((r) => r.playerId === p.id)!;
        const c = t.ratingChanges.find((c) => c.playerId === p.id);
        const games = gameHistory.get(t.id) ?? [];
        return (
          <div className="profile-event-block" key={t.id}>
            <div className="profile-event">
              <span
                className={
                  r.rank <= 3 && !r.tied ? `medal medal-${r.rank}` : "place"
                }
              >
                {r.rank}.{r.tied ? "=" : ""}
              </span>
              <div>
                <strong>{t.name}</strong>
                <small>
                  {date(t.date)} ·{" "}
                  {tournamentFormat(t) === "knockout"
                    ? (r.stageLabel ?? `${r.rank}. sıra`)
                    : `${fmt(r.score)} puan`}
                </small>
              </div>
              <b>
                {c?.after ?? "—"}
                {c?.delta !== null && c?.delta !== undefined && (
                  <small className={c.delta >= 0 ? "positive" : "negative"}>
                    {signed(c.delta)}
                  </small>
                )}
              </b>
            </div>
            {games.length > 0 && (
              <ul className="profile-games" aria-label={`${t.name} maçları`}>
                {games.map((g, gi) => (
                  <li key={`${g.round}-${g.legIndex ?? 0}-${gi}`}>
                    <span className="pg-round">
                      T{g.round}
                      {g.legIndex ? `.${g.legIndex}` : ""}
                    </span>
                    <span className="pg-color">
                      {g.color === "w" ? (
                        <i className="piece-dot white-piece" title="Beyaz" />
                      ) : g.color === "b" ? (
                        <i className="piece-dot black-piece" title="Siyah" />
                      ) : (
                        <span className="pg-color-empty">—</span>
                      )}
                    </span>
                    <span className="pg-opp">
                      {g.opponentId ? (
                        <button
                          type="button"
                          className="pg-opp-btn"
                          onClick={() => onOpenPlayer(g.opponentId!)}
                        >
                          {g.opponentName}
                        </button>
                      ) : (
                        <span className="muted">{g.opponentName}</span>
                      )}
                      {g.opponentRating !== null && (
                        <small className="pg-opp-rating">
                          {g.opponentRating}
                        </small>
                      )}
                    </span>
                    <span
                      className={`pg-score ${g.score === 1 ? "win" : g.score === 0.5 ? "draw" : "loss"}`}
                    >
                      {g.scoreText}
                      {g.armageddon && (
                        <small
                          className="pg-arm"
                          title={
                            g.armageddon === "win"
                              ? "Armageddon galibiyeti"
                              : "Armageddon mağlubiyeti"
                          }
                        >
                          Arm {g.armageddon === "win" ? "+" : "−"}
                        </small>
                      )}
                    </span>
                    <span className="pg-delta">
                      {g.eloDelta !== null ? (
                        <small
                          className={
                            g.eloDelta > 0
                              ? "positive"
                              : g.eloDelta < 0
                                ? "negative"
                                : "muted"
                          }
                        >
                          {signedDelta(g.eloDelta)}
                        </small>
                      ) : g.initialPerformance ? (
                        <small className="muted">ilk</small>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
      {owner && (
        <details className="advanced">
          <summary>Manuel İTÜ Elo düzeltmesi</summary>
          <p className="footnote">
            Resmî ratingi değiştirmez. Yeni değer gerekçesiyle geçmişe
            kaydedilir.
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSaving(true);
              const d = new FormData(e.currentTarget);
              await onOverride(Number(d.get("value")), String(d.get("reason")));
              setSaving(false);
            }}
          >
            <Field label="Yeni İTÜ Elo">
              <input
                name="value"
                type="number"
                required
                min={100}
                max={3500}
                defaultValue={p.itu ?? 1500}
              />
            </Field>
            <Field label="Gerekçe">
              <input name="reason" required maxLength={120} />
            </Field>
            <button className="button secondary" disabled={saving}>
              Düzeltmeyi kaydet
            </button>
          </form>
        </details>
      )}
    </div>
  );
}
function SettingsPage({
  state,
  user,
  action,
  revision,
  sandbox,
}: {
  state: PublicState;
  user: SessionUser;
  action: Action;
  revision: number;
  sandbox: boolean;
}) {
  const [managers, setManagers] = useState<SessionUser[]>([]);
  const [saving, setSaving] = useState(false);
  const owner = user.role === "owner";
  useEffect(() => {
    if (owner && !sandbox)
      fetch("/api/managers")
        .then((r) => (r.ok ? r.json() : []))
        .then(setManagers)
        .catch(() => {});
  }, [owner, revision, sandbox]);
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
          <p>Rating politikası, yönetici hesapları ve verilerin.</p>
        </div>
      </div>
      <div className="settings-grid">
        <div className="settings-stack">
          <SemesterSettings state={state} owner={owner} action={action} />
          <section className="card padded">
            <h2>İTÜ Elo politikası</h2>
            <p className="muted">
              Kulüp içinde karar verdikçe değiştirilebilir.
            </p>
            <RatingPolicyForm
              key={JSON.stringify(state.policy)}
              policy={state.policy}
              owner={owner}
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
                Resmî ratingi olan oyuncu bu değerden başlar. Daha sonra yalnız
                İTÜ Elo kullanılır. Elo beklentisi: 1 / (1 + 10^((rakip −
                oyuncu) / 400)). Değişim: K × (sonuç − beklenti).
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
          <section className="card padded">
            <h2>{sandbox ? "Deneme verileri" : "Veriler ve yedekleme"}</h2>
            <p className="muted">
              {sandbox
                ? "Deneme alanı kalıcı veritabanına yazılmaz. Üstteki sıfırlama düğmesi tüm deneme verilerini temizler."
                : "Her turnuva sonrası yedek almanı öneririz."}
            </p>
            {owner && !sandbox && (
              <a className="button secondary" href="/api/backup">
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
                        "TÜM geçmiş İTÜ ratingleri mevcut politikayla yeniden hesaplansın mı? Önce yedek almanız önerilir.",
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
function auditLabel(action: string) {
  return (
    (
      {
        "player.create": "Oyuncu eklendi",
        "player.update": "Oyuncu düzenlendi",
        "tournament.create": "Turnuva oluşturuldu",
        "tournament.rename": "Turnuva adı değiştirildi",
        "tournament.reset": "Turnuva sıfırlandı",
        "tournament.delete": "Turnuva silindi",
        "tournament.entries": "Katılımcılar kaydedildi",
        "tournament.playerCreate": "Oyuncu oluşturulup turnuvaya eklendi",
        "tournament.lateEntry": "Geç katılım eklendi",
        "round.generate": "Tur eşlendirildi",
        "round.result": "Maç sonucu kaydedildi",
        "round.results.save": "Tur sonuçları kaydedildi",
        "tournament.finalize": "Turnuva tamamlandı",
        "tournament.reopen": "Turnuva yeniden açıldı",
        "round.undo": "Son tur geri alındı",
        "tournament.lots": "Eşitlik kurası çekildi",
        "policy.save": "Rating politikası değiştirildi",
        "ratings.recalculate": "Rating geçmişi yeniden hesaplandı",
        "ratings.override": "Manuel rating düzeltildi",
      } as Record<string, string>
    )[action] ?? action
  );
}
