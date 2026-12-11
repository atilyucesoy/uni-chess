export type ClubPalette = "brown" | "crimson" | "navy" | "forest";
export interface ClubAccessPolicy {
  visibility: "public" | "email-verified";
  allowedEmailDomains?: string[];
}
export interface ClubConfig {
  slug: string;
  name: string;
  shortName: string;
  brandPrefix: string;
  brandAccent: string;
  ratingLabel: string;
  gpLabel: string;
  logoUrl: string;
  palette: ClubPalette;
  accessPolicy?: ClubAccessPolicy;
}
export interface MemberIdentity {
  id: string;
  email: string;
  clubSlug: string;
  verifiedAt: string;
}
export const DEFAULT_ITU_CLUB: ClubConfig = {
  slug: "itu",
  name: "İTÜ Satranç Kulübü",
  shortName: "İTÜ Satranç",
  brandPrefix: "İTÜ",
  brandAccent: "SATRANÇ",
  ratingLabel: "İTÜ Elo",
  gpLabel: "İTÜ Grand Prix",
  logoUrl: "/club-logo-gold.png",
  palette: "brown",
  accessPolicy: { visibility: "public" },
};
export const DEFAULT_HACETTEPE_CLUB: ClubConfig = {
  slug: "hacettepe",
  name: "Hacettepe Satranç Topluluğu",
  shortName: "Hacettepe Satranç",
  brandPrefix: "HACETTEPE",
  brandAccent: "SATRANÇ",
  ratingLabel: "Hacettepe Elo",
  gpLabel: "Hacettepe Grand Prix",
  logoUrl: "/clubs/hacettepe-logo.png",
  palette: "crimson",
  accessPolicy: { visibility: "public" },
};
export const DEFAULT_BOGAZICI_CLUB: ClubConfig = {
  slug: "bogazici",
  name: "Boğaziçi Satranç Kulübü",
  shortName: "Boğaziçi Satranç",
  brandPrefix: "BOĞAZİÇİ",
  brandAccent: "SATRANÇ",
  ratingLabel: "Boğaziçi Elo",
  gpLabel: "Boğaziçi Grand Prix",
  logoUrl: "/clubs/default-crest.svg",
  palette: "navy",
  accessPolicy: { visibility: "public" },
};
export function defaultClubConfig(
  slug: string,
  overrides: Partial<ClubConfig> = {},
): ClubConfig {
  const cleanSlug = slug.trim().toLowerCase();
  if (cleanSlug === "itu") return { ...DEFAULT_ITU_CLUB, ...overrides, slug: "itu" };
  if (cleanSlug === "hacettepe")
    return { ...DEFAULT_HACETTEPE_CLUB, ...overrides, slug: "hacettepe" };
  if (cleanSlug === "bogazici")
    return { ...DEFAULT_BOGAZICI_CLUB, ...overrides, slug: "bogazici" };
  const label = cleanSlug
    .split("-")
    .map((part) => (part ? part[0].toLocaleUpperCase("tr") + part.slice(1) : ""))
    .join(" ");
  return {
    slug: cleanSlug,
    name: `${label} Satranç Kulübü`,
    shortName: `${label} Satranç`,
    brandPrefix: label.toLocaleUpperCase("tr"),
    brandAccent: "SATRANÇ",
    ratingLabel: `${label} Elo`,
    gpLabel: `${label} Grand Prix`,
    logoUrl: "/clubs/default-crest.svg",
    palette: "forest",
    accessPolicy: { visibility: "public" },
    ...overrides,
  };
}
export interface Policy {
  reference: number;
  initialMethod: "performance" | "seed";
  provisionalGames: number;
  provisionalK: number;
  establishedK: number;
  // Missing on legacy event snapshots = disabled, preserving past calculations.
  initialPerformanceCapEnabled?: boolean;
  initialPerformanceCap?: number;
}
export const DEFAULT_POLICY: Policy = {
  reference: 1500,
  initialMethod: "performance",
  provisionalGames: 30,
  provisionalK: 40,
  establishedK: 20,
  initialPerformanceCapEnabled: false,
  initialPerformanceCap: 1900,
};
export const F1 = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
export type Result =
  "1-0" | "0-1" | "1/2" | "+-" | "-+" | "--" | "bye" | "absent";
export type LegResult = Exclude<Result, "bye" | "absent">;
export type TournamentFormat = "swiss" | "knockout" | "round-robin";
export type KnockoutStyle = "single" | "double";
export type MatchFormat = "single-game" | "two-game";
export type BracketSection = "winners" | "losers" | "final" | "reset" | "third";
export interface RoundRobinConfig {
  doubleRound: boolean;
}
export interface KnockoutConfig {
  style: KnockoutStyle;
  matchFormat: MatchFormat;
  thirdPlaceMatch: boolean;
  // Organizer-chosen power-of-2 player capacity (e.g. 16, 32, 64, 128).
  targetSize?: number;
  // Smallest power of 2 >= entries.length, locked when Round 1 starts (0 while draft).
  bracketSize: number;
}
export interface MatchLeg {
  white: string;
  black: string;
  result: LegResult | null;
}
export interface TiebreakResult {
  winner: string;
  kind: "armageddon" | "tiebreak";
}
export interface Player {
  id: string;
  name: string;
  official: number | null;
  officialType: "ELO" | "UKD";
  itu: number | null;
  games: number;
  createdAt: string;
  // Archived players stay in every historical record and profile, but are no
  // longer offered when picking participants. Absent = active.
  archivedAt?: string;
  // Guest players earn club Elo normally but are automatically excluded from
  // semester Grand Prix standings.
  guest?: boolean;
  affiliation?: string;
}
export interface Entry {
  playerId: string;
  name: string;
  official: number | null;
  officialType: "ELO" | "UKD";
  itu: number | null;
  seed: number;
  number: number;
  withdrawn: boolean;
  // First round this participant may be paired in; absent on legacy entries = 1.
  joinedRound?: number;
  guest?: boolean;
  affiliation?: string;
}
export interface Game {
  board: number;
  white: string;
  black: string | null;
  result: Result | null;
  // Knockout-only optional metadata (absent on Swiss games).
  matchId?: string;
  bracket?: BracketSection;
  slotA?: number;
  slotB?: number;
  legs?: MatchLeg[];
  tiebreak?: TiebreakResult | null;
}
export interface Round {
  number: number;
  label?: string;
  games: Game[];
  trf: string;
  engine: string;
}
export interface RatingChange {
  playerId: string;
  before: number | null;
  after: number | null;
  delta: number | null;
  games: number;
}
export interface Tournament {
  id: string;
  name: string;
  date: string;
  semester: string;
  roundsPlanned: number;
  timeControl: string;
  // Retained only for backwards-compatible historical backups.
  variant?: string;
  // Missing on legacy tournaments = "swiss".
  format?: TournamentFormat;
  knockout?: KnockoutConfig;
  roundRobin?: RoundRobinConfig;
  countsPoints: boolean;
  countsRating: boolean;
  status: "draft" | "live" | "finished";
  entries: Entry[];
  rounds: Round[];
  policy: Policy;
  initialColor: "w" | "b";
  finalizedAt: string | null;
  ratingChanges: RatingChange[];
  // Manual lot order only resolves otherwise identical standings, never engine seeding.
  lotOrder: string[];
  createdAt: string;
}
export interface Standing {
  playerId: string;
  name: string;
  number: number;
  score: number;
  bh: number;
  bhCut: number;
  sb: number;
  rank: number;
  tied: boolean;
  itu: number | null;
  official: number | null;
  officialType: "ELO" | "UKD";
  // Knockout-only optional display fields.
  stageLabel?: string;
  eliminated?: boolean;
  matchWins?: number;
  matchLosses?: number;
  guest?: boolean;
  affiliation?: string;
}
export interface Audit {
  at: string;
  by: string;
  action: string;
}
export interface Override {
  id: string;
  playerId: string;
  value: number;
  at: string;
  reason: string;
}
export interface PublicState {
  semesters: string[];
  activeSemester: string;
  players: Player[];
  tournaments: Tournament[];
  policy: Policy;
  overrides: Override[];
  audit: Audit[];
}
export interface Manager {
  id: string;
  username: string;
  name: string;
  role: "owner" | "organizer";
  passwordHash: string;
  isSuperadmin?: boolean;
}
export interface State extends PublicState {
  managers: Manager[];
}
export interface Snapshot {
  revision: number;
  state: State;
}
export interface ClubSnapshot extends Snapshot {
  club: ClubConfig;
}
export interface SessionUser {
  id: string;
  name: string;
  username: string;
  role: "owner" | "organizer";
  clubSlug?: string;
  isSuperadmin?: boolean;
}
export function emptyState(): State {
  const semester = suggestedSemester();
  return {
    semesters: [semester],
    activeSemester: semester,
    players: [],
    tournaments: [],
    policy: { ...DEFAULT_POLICY },
    overrides: [],
    audit: [],
    managers: [],
  };
}
// One-time suggestion for a fresh installation, not an automatic rollover rule.
export function suggestedSemester(now = new Date()) {
  const year = now.getFullYear();
  return now.getMonth() >= 7
    ? `${year}–${year + 1} Güz`
    : `${year - 1}–${year} Bahar`;
}
export function effectiveRating(
  p: Pick<Player, "itu" | "official">,
  reference: number,
) {
  return p.itu ?? p.official ?? reference;
}
// When a tournament does not include İTÜ Elo (countsRating === false), ignore
// İTÜ Elo completely and seed strictly by the player's official rating (unrated = 0).
export function tournamentSeedRating(
  p: Pick<Player, "itu" | "official">,
  reference: number,
  countsRating: boolean,
) {
  if (!countsRating) return p.official ?? 0;
  return effectiveRating(p, reference);
}
export function scoreOf(result: Result | null, white: boolean): number {
  if (result === "bye") return white ? 1 : 0;
  if (result === "1/2") return 0.5;
  if (result === "1-0" || result === "+-") return white ? 1 : 0;
  if (result === "0-1" || result === "-+") return white ? 0 : 1;
  return 0;
}
export function tournamentFormat(
  t: Pick<Tournament, "format">,
): TournamentFormat {
  return t.format ?? "swiss";
}
export function played(result: Result | null) {
  return result === "1-0" || result === "0-1" || result === "1/2";
}
