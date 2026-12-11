import {
  cloneElement,
  isValidElement,
  useId,
  type ReactElement,
  type ReactNode,
} from "react";
import { ChevronRight, Search } from "lucide-react";
import { tournamentFormat, type Tournament } from "../../shared/types";
import { useClub } from "../lib/club";
import { fmt, formatBadge, labels } from "../lib/format";

export function ClubMark({
  size = 28,
  src,
}: {
  size?: number;
  src?: string;
}) {
  const club = useClub();
  const logoSrc = src ?? club.logoUrl;
  const isCircularCrest = logoSrc.includes("hacettepe") || logoSrc.includes("default-crest");
  return (
    <img
      className={`club-mark ${isCircularCrest ? "club-mark-round" : ""}`}
      src={logoSrc}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
    />
  );
}

export function Badge({ status }: { status: Tournament["status"] }) {
  return (
    <span className={`badge ${status}`}>
      <i />
      {labels[status]}
    </span>
  );
}

export function GuestBadge({
  guest,
  affiliation,
}: {
  guest?: boolean;
  affiliation?: string;
}) {
  if (!guest) return null;
  const label = affiliation
    ? `Misafir oyuncu · ${affiliation}`
    : "Misafir oyuncu";
  return (
    <span
      className="guest-badge"
      title={label}
      aria-label={label}
      data-tooltip={label}
    >
      M
    </span>
  );
}

export function Rating({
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

export function Empty({
  icon,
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
      {icon ?? <ClubMark size={46} />}
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}

export function Field({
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

export function SearchBox({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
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

export function TournamentRow({
  t,
  onClick,
}: {
  t: Tournament;
  onClick: () => void;
}) {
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
