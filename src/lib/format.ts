import {
  tournamentFormat,
  type KnockoutStyle,
  type MatchFormat,
  type Result,
  type Tournament,
} from "../../shared/types";
import { bracketSizeFor, plannedRoundsFor } from "../../shared/knockout";
import {
  MAX_ROUND_ROBIN_PLAYERS,
  roundRobinRoundsFor,
} from "../../shared/round-robin";

export const fmt = (n: number) =>
  n.toLocaleString("tr-TR", { maximumFractionDigits: 1 });

export const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

export const date = (d: string) =>
  new Date(d.slice(0, 10) + "T12:00:00").toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

export const labels = {
  draft: "Hazırlanıyor",
  live: "Devam ediyor",
  finished: "Tamamlandı",
};

export function formatBadge(t: Tournament) {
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

export function matchFormatLabel(mf?: MatchFormat) {
  return mf === "single-game" ? "1 Oyun + Armageddon" : "2 Oyun + Armageddon";
}

export function roundRobinPreviewText(
  playerCount: number,
  doubleRound: boolean,
) {
  if (playerCount < 2) return "En az 2 oyuncu seçin.";
  if (playerCount > MAX_ROUND_ROBIN_PLAYERS)
    return `En fazla ${MAX_ROUND_ROBIN_PLAYERS} oyuncu seçilebilir`;
  const rounds = roundRobinRoundsFor(playerCount, doubleRound);
  const byeNote = playerCount % 2 === 1 ? " · her tur 1 serbest" : "";
  return `${rounds} tur · ${doubleRound ? "Çift devre" : "Tek devre"}${byeNote}`;
}

export function knockoutPreviewText(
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

export function resultLabel(r: Result | null) {
  return (
    (
      {
        "1-0": "1 – 0",
        "0-1": "0 – 1",
        "1/2": "½ – ½",
        "+-": "+ – −",
        "-+": "− – +",
        "--": "− – −",
        bye: "Serbest (1)",
        absent: "Oynanmadı (0)",
      } as Record<string, string>
    )[r ?? ""] ?? "Bekliyor"
  );
}

export function auditLabel(action: string) {
  return (
    (
      {
        "club.config": "Kulüp kimliği güncellendi",
        "semester.create": "Yeni dönem oluşturuldu",
        "semester.activate": "Aktif dönem değiştirildi",
        "player.create": "Oyuncu eklendi",
        "player.update": "Oyuncu güncellendi",
        "player.archive": "Oyuncu arşiv durumu güncellendi",
        "player.delete": "Oyuncu silindi",
        "tournament.create": "Turnuva oluşturuldu",
        "tournament.update": "Turnuva güncellendi",
        "tournament.rename": "Turnuva adı değiştirildi",
        "tournament.reset": "Turnuva sıfırlandı",
        "tournament.delete": "Turnuva silindi",
        "tournament.entries": "Katılımcı listesi kaydedildi",
        "tournament.playerCreate": "Yeni oyuncu turnuvaya eklendi",
        "tournament.lateEntry": "Geç katılım eklendi",
        "round.generate": "Tur eşlendirildi",
        "round.result": "Sonuç girildi",
        "round.results": "Tur sonuçları kaydedildi",
        "round.knockoutMatch": "Eleme maçı güncellendi",
        "round.undo": "Son tur geri alındı",
        "tournament.withdraw": "Oyuncu çekildi/döndü",
        "tournament.lot": "Eşitlik kurası çekildi",
        "tournament.finalize": "Turnuva tamamlandı",
        "tournament.reopen": "Turnuva yeniden açıldı",
        "policy.save": "Rating politikası güncellendi",
        "ratings.override": "Manuel rating düzeltildi",
        "ratings.recalculate": "Ratingler yeniden hesaplandı",
        "manager.create": "Yönetici eklendi",
        "manager.remove": "Yönetici kaldırıldı",
        "manager.password": "Şifre güncellendi",
      } as Record<string, string>
    )[action] ?? action
  );
}

export function csv(name: string, rows: (string | number | null)[][]) {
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
