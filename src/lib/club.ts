import { createContext, useContext } from "react";
import {
  DEFAULT_BOGAZICI_CLUB,
  DEFAULT_HACETTEPE_CLUB,
  DEFAULT_ITU_CLUB,
  type ClubConfig,
  type ClubPalette,
} from "../../shared/types";

export const ClubContext = createContext<ClubConfig>(DEFAULT_ITU_CLUB);

export function useClub(): ClubConfig {
  return useContext(ClubContext);
}

export function extractClubSlug(pathname: string): string | null {
  const clean = pathname.replace(/^\/+|\/+$/g, "");
  if (!clean) return null;
  const first = clean.split("/")[0].toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,31}$/.test(first)) return null;
  return first;
}

export function clubApiUrl(slug: string, path: string): string {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  return `/api/clubs/${encodeURIComponent(slug)}${cleanPath}`;
}

export const PALETTE_META: Record<
  ClubPalette,
  { label: string; lightThemeColor: string; darkThemeColor: string; swatch: string }
> = {
  brown: {
    label: "Ceviz & Altın (İTÜ)",
    lightThemeColor: "#624a35",
    darkThemeColor: "#211d19",
    swatch: "#795b40",
  },
  crimson: {
    label: "Bordo & Kırmızı (Hacettepe)",
    lightThemeColor: "#781d29",
    darkThemeColor: "#1d1416",
    swatch: "#8f2333",
  },
  navy: {
    label: "Lacivert (Boğaziçi)",
    lightThemeColor: "#1d3557",
    darkThemeColor: "#121923",
    swatch: "#254570",
  },
  forest: {
    label: "Zümrüt Yeşili",
    lightThemeColor: "#1e4736",
    darkThemeColor: "#141d18",
    swatch: "#285d46",
  },
};

export const CLUB_LOGO_OPTIONS: Array<{ label: string; url: string }> = [
  { label: "İTÜ Satranç Arması", url: "/club-logo-gold.png" },
  { label: "Hacettepe Satranç Topluluğu", url: "/clubs/hacettepe-logo.png" },
  { label: "UniChess Standart Arma", url: "/clubs/default-crest.svg" },
];

export const CLUB_PRESETS: Record<string, ClubConfig> = {
  hacettepe: DEFAULT_HACETTEPE_CLUB,
  bogazici: DEFAULT_BOGAZICI_CLUB,
  itu: DEFAULT_ITU_CLUB,
};
