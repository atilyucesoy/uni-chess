import { randomUUID, randomInt } from "node:crypto";
import { z } from "zod";
import {
  tournamentSeedRating,
  tournamentFormat,
  type State,
  type Tournament,
  type Result,
  type MatchLeg,
  type TiebreakResult,
} from "../shared/types.js";
import { standings } from "../shared/standings.js";
import { rebuildRatings, type RatingBaseline } from "../shared/ratings.js";
import {
  activeKnockoutPlayers,
  bracketSizeFor,
  expectedLegsCount,
  isKnockoutComplete,
  isPowerOfTwo,
  needsGrandFinalReset,
  pairKnockout,
  plannedRoundsFor,
  resolveKnockoutMatch,
} from "../shared/knockout.js";
import {
  MAX_ROUND_ROBIN_PLAYERS,
  pairRoundRobin,
  roundRobinRoundsFor,
} from "../shared/round-robin.js";
import { pair } from "./engine.js";
function seedOrder(t: Tournament) {
  t.entries.sort(
    (a, b) =>
      b.seed - a.seed ||
      a.name.localeCompare(b.name, "tr") ||
      a.playerId.localeCompare(b.playerId),
  );
  t.entries.forEach((e, i) => {
    e.number = i + 1;
  });
}
const text = z.string().trim().min(1).max(120);
const rating = z.number().int().min(100).max(3500);
export const policySchema = z.object({
  reference: rating,
  initialMethod: z.enum(["performance", "seed"]),
  provisionalGames: z.number().int().min(0).max(200),
  provisionalK: z.number().int().min(1).max(100),
  establishedK: z.number().int().min(1).max(100),
  initialPerformanceCapEnabled: z.boolean().default(false),
  initialPerformanceCap: rating.default(1900),
});
const playerSchema = z
  .object({
    name: text,
    official: rating.nullable(),
    officialType: z.enum(["ELO", "UKD"]),
    guest: z.boolean().optional(),
    affiliation: z.string().trim().max(40).optional(),
  })
  .transform((val) => {
    const guest = val.guest === true;
    const affiliation =
      guest && val.affiliation ? val.affiliation : undefined;
    return {
      name: val.name,
      official: val.official,
      officialType: val.officialType,
      ...(guest ? { guest: true as const } : {}),
      ...(affiliation ? { affiliation } : {}),
    };
  });
const knockoutInputSchema = z.object({
  style: z.enum(["single", "double"]),
  matchFormat: z.enum(["single-game", "two-game"]),
  thirdPlaceMatch: z.boolean().default(true),
  targetSize: z
    .number()
    .int()
    .min(2)
    .max(256)
    .refine(isPowerOfTwo, "Oyuncu sayısı 2’nin kuvveti olmalı (4, 8, 16, 32, 64, 128, 256).")
    .optional(),
});
const roundRobinInputSchema = z.object({
  doubleRound: z.boolean().default(false),
});
const tournamentSchema = z
  .object({
    name: text,
    date: z.iso.date(),
    semester: text.optional(),
    format: z.enum(["swiss", "knockout", "round-robin"]).default("swiss"),
    roundsPlanned: z.number().int().min(1).max(64).optional(),
    knockout: knockoutInputSchema.optional(),
    roundRobin: roundRobinInputSchema.optional(),
    timeControl: text,
    variant: z.literal("standard").default("standard"),
    countsPoints: z.boolean(),
    countsRating: z.boolean(),
  })
  .superRefine((val, ctx) => {
    if (val.format === "swiss") {
      if (
        val.roundsPlanned === undefined ||
        val.roundsPlanned < 1 ||
        val.roundsPlanned > 15
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["roundsPlanned"],
          message: "İsviçre sistemi için tur sayısı 1 ile 15 arasında olmalı.",
        });
      }
    } else if (val.format === "knockout" && !val.knockout) {
      ctx.addIssue({
        code: "custom",
        path: ["knockout"],
        message: "Eleme turnuvası ayarları gerekli.",
      });
    }
  });
function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function active(t: Tournament) {
  requireThat(
    t.status !== "finished",
    "Tamamlanan turnuva önce yeniden açılmalı.",
  );
}
function completed(t: Tournament) {
  return (
    t.rounds.length > 0 &&
    t.rounds.every((r) => r.games.every((g) => g.result !== null))
  );
}
function nextEventTime(state: State) {
  const previous = Math.max(
    0,
    ...state.tournaments.map((t) =>
      t.finalizedAt ? Date.parse(t.finalizedAt) : 0,
    ),
    ...state.overrides.map((o) => Date.parse(o.at)),
  );
  return new Date(Math.max(Date.now(), previous + 1)).toISOString();
}
export async function applyAction(
  state: State,
  action: string,
  payload: unknown,
  owner: boolean,
  ratingBaseline?: RatingBaseline,
) {
  const p = payload as Record<string, unknown>;
  if (action === "semester.create") {
    requireThat(owner, "Dönemleri yalnız kulüp yöneticisi oluşturabilir.");
    const input = z
      .object({ name: text, makeActive: z.boolean().default(false) })
      .parse(p);
    requireThat(
      !state.semesters.some(
        (s) => s.toLocaleLowerCase("tr") === input.name.toLocaleLowerCase("tr"),
      ),
      "Bu dönem zaten kayıtlı.",
    );
    state.semesters.push(input.name);
    if (input.makeActive) state.activeSemester = input.name;
    return;
  }
  if (action === "semester.activate") {
    requireThat(owner, "Aktif dönemi yalnız kulüp yöneticisi değiştirebilir.");
    const name = text.parse(p.name);
    requireThat(state.semesters.includes(name), "Dönem bulunamadı.");
    state.activeSemester = name;
    return;
  }
  if (action === "player.create" || action === "player.update") {
    const input = playerSchema.parse(p);
    if (action === "player.create") {
      requireThat(
        !state.players.some(
          (x) =>
            x.name.toLocaleLowerCase("tr") ===
            input.name.toLocaleLowerCase("tr"),
        ),
        "Bu isim zaten kayıtlı. Aynı isimli başka biri varsa ayırt edici bir ek kullanın.",
      );
      state.players.push({
        ...input,
        id: randomUUID(),
        itu: null,
        games: 0,
        createdAt: new Date().toISOString(),
      });
    } else {
      const player = state.players.find((x) => x.id === p.id);
      requireThat(player, "Oyuncu bulunamadı.");
      requireThat(
        !state.players.some(
          (x) =>
            x.id !== player.id &&
            x.name.toLocaleLowerCase("tr") ===
              input.name.toLocaleLowerCase("tr"),
        ),
        "Bu isim zaten kayıtlı.",
      );
      Object.assign(player, {
        name: input.name,
        official: input.official,
        officialType: input.officialType,
        guest: input.guest,
        affiliation: input.affiliation,
      });
    }
    return;
  }
  if (action === "player.archive") {
    requireThat(
      owner,
      "Oyuncu arşivini yalnız kulüp yöneticisi değiştirebilir.",
    );
    const input = z
      .object({ id: z.string().min(1).max(80), archived: z.boolean() })
      .parse(p);
    const player = state.players.find((x) => x.id === input.id);
    requireThat(player, "Oyuncu bulunamadı.");
    player.archivedAt = input.archived ? new Date().toISOString() : undefined;
    return;
  }
  if (action === "player.delete") {
    requireThat(owner, "Oyuncu kaydını yalnız kulüp yöneticisi silebilir.");
    const input = z.object({ id: z.string().min(1).max(80) }).parse(p);
    const player = state.players.find((x) => x.id === input.id);
    requireThat(player, "Oyuncu bulunamadı.");
    // Ratings are replayed from tournament history, so a player who appears in
    // any event can never be removed without corrupting that history.
    const events = state.tournaments.filter((t) =>
      t.entries.some((e) => e.playerId === player.id),
    );
    requireThat(
      !events.length,
      `Bu oyuncu ${events
        .map((t) => `"${t.name}"`)
        .join(
          ", ",
        )} turnuvasında yer alıyor. Geçmiş bozulmasın diye silinemez; arşivleyin.`,
    );
    requireThat(
      !state.overrides.some((o) => o.playerId === player.id),
      "Bu oyuncunun manuel rating düzeltmesi var. Silmek yerine arşivleyin.",
    );
    state.players.splice(state.players.indexOf(player), 1);
    return;
  }
  if (action === "policy.save") {
    requireThat(owner, "Bu işlem kulüp yöneticisine açık.");
    state.policy = policySchema.parse({ ...state.policy, ...p });
    return;
  }
  if (action === "ratings.recalculate") {
    requireThat(
      owner && p.confirm === true,
      "Geçmişi yeniden hesaplamak için onay gerekli.",
    );
    requireThat(
      !state.tournaments.some((t) => t.status === "live" && t.countsRating),
      "Önce Elo’ya dahil devam eden turnuvayı bitirin.",
    );
    rebuildRatings(state, state.policy, ratingBaseline);
    return;
  }
  if (action === "ratings.override") {
    requireThat(owner, "Bu işlem kulüp yöneticisine açık.");
    const input = z
      .object({ playerId: z.string(), value: rating, reason: text })
      .parse(p);
    requireThat(
      state.players.some((x) => x.id === input.playerId),
      "Oyuncu bulunamadı.",
    );
    requireThat(
      !state.tournaments.some((t) => t.status === "live" && t.countsRating),
      "Devam eden Elo turnuvası varken düzeltme yapılamaz.",
    );
    state.overrides.push({
      ...input,
      id: randomUUID(),
      at: nextEventTime(state),
    });
    rebuildRatings(state, undefined, ratingBaseline);
    return;
  }
  if (action === "tournament.create") {
    const input = tournamentSchema.parse(p);
    const semester = input.semester ?? state.activeSemester;
    requireThat(
      state.semesters.includes(semester),
      "Önce bu dönemi Kulüp ayarları'ndan oluşturun.",
    );
    const isKnockout = input.format === "knockout";
    const isRoundRobin = input.format === "round-robin";
    const targetSize = isKnockout ? input.knockout!.targetSize : undefined;
    state.tournaments.push({
      name: input.name,
      date: input.date,
      semester,
      format: input.format,
      roundsPlanned: isKnockout
        ? targetSize
          ? plannedRoundsFor(targetSize, input.knockout!.style)
          : 1
        : isRoundRobin
          ? 1
          : input.roundsPlanned!,
      knockout: isKnockout
        ? {
            style: input.knockout!.style,
            matchFormat: input.knockout!.matchFormat,
            thirdPlaceMatch:
              input.knockout!.style === "single"
                ? input.knockout!.thirdPlaceMatch
                : false,
            ...(targetSize ? { targetSize } : {}),
            bracketSize: 0,
          }
        : undefined,
      roundRobin: isRoundRobin
        ? { doubleRound: input.roundRobin?.doubleRound ?? false }
        : undefined,
      timeControl: input.timeControl,
      variant: input.variant,
      countsPoints: input.countsPoints,
      countsRating: input.countsRating,
      id: randomUUID(),
      status: "draft",
      entries: [],
      rounds: [],
      policy: { ...state.policy },
      initialColor: randomInt(2) ? "w" : "b",
      finalizedAt: null,
      ratingChanges: [],
      lotOrder: [],
      createdAt: new Date().toISOString(),
    });
    return;
  }
  const t = state.tournaments.find((t) => t.id === p.tournamentId);
  requireThat(t, "Turnuva bulunamadı.");
  if (action === "tournament.playerCreate") {
    requireThat(
      t.status === "draft" && t.rounds.length === 0,
      "İlk tur eşlendirildikten sonra geç katılımı kullanın.",
    );
    const format = tournamentFormat(t);
    const isKnockout = format === "knockout";
    const isRoundRobin = format === "round-robin";
    const maxEntries = isKnockout
      ? (t.knockout?.targetSize ?? 256)
      : isRoundRobin
        ? MAX_ROUND_ROBIN_PLAYERS
        : 200;
    const input = z
      .object({
        newPlayer: playerSchema,
        playerIds: z.array(z.string()).max(255),
      })
      .parse(p);
    requireThat(
      input.playerIds.length + 1 <= maxEntries,
      isKnockout && t.knockout?.targetSize
        ? `Bu kupa en fazla ${t.knockout.targetSize} oyuncu içerebilir. Daha fazla oyuncu için Turnuva ayarları'ndan kapasiteyi büyütün.`
        : isRoundRobin
          ? `Döner turnuva en fazla ${MAX_ROUND_ROBIN_PLAYERS} oyuncu içerebilir.`
          : "Turnuva en fazla 200 oyuncu içerebilir.",
    );
    requireThat(
      new Set(input.playerIds).size === input.playerIds.length,
      "Aynı oyuncu iki kez eklenemez.",
    );
    requireThat(
      !state.players.some(
        (player) =>
          player.name.toLocaleLowerCase("tr") ===
          input.newPlayer.name.toLocaleLowerCase("tr"),
      ),
      "Bu isim zaten kayıtlı. Kayıtlı oyuncuyu seçin veya arşivden geri alın.",
    );
    const registered = new Set(t.entries.map((e) => e.playerId));
    const selected = input.playerIds.map((id) => {
      const player = state.players.find((p) => p.id === id);
      requireThat(player, "Oyuncu bulunamadı.");
      requireThat(
        !player.archivedAt || registered.has(id),
        "Arşivli oyuncular yeni bir kadroya eklenemez. Önce arşivden geri alın.",
      );
      return player;
    });
    const player = {
      ...input.newPlayer,
      id: randomUUID(),
      itu: null,
      games: 0,
      createdAt: new Date().toISOString(),
    };
    const entries = [...selected, player].map((p) => ({
      playerId: p.id,
      name: p.name,
      official: p.official,
      officialType: p.officialType,
      itu: t.countsRating ? p.itu : null,
      seed: tournamentSeedRating(p, state.policy.reference, t.countsRating),
      number: 0,
      withdrawn: false,
      joinedRound: 1,
      ...(p.guest ? { guest: true } : {}),
      ...(p.affiliation ? { affiliation: p.affiliation } : {}),
    }));
    // Registry + participant list are saved together by the outer CAS. A failure
    // above cannot leave an orphan profile or discard the user's unsaved picks.
    state.players.push(player);
    t.entries = entries;
    if (tournamentFormat(t) === "knockout" && t.knockout) {
      t.roundsPlanned =
        t.entries.length >= 2
          ? plannedRoundsFor(t.entries.length, t.knockout.style)
          : t.knockout.targetSize
            ? plannedRoundsFor(t.knockout.targetSize, t.knockout.style)
            : 1;
    } else if (tournamentFormat(t) === "round-robin") {
      t.roundsPlanned = roundRobinRoundsFor(
        t.entries.length,
        t.roundRobin?.doubleRound ?? false,
      );
    }
    return;
  }
  if (action === "tournament.lateEntry") {
    requireThat(
      tournamentFormat(t) === "swiss",
      "Geç katılım yalnız İsviçre sistemi turnuvalarda kullanılabilir.",
    );
    requireThat(
      t.status === "live",
      "Geç katılım yalnız devam eden turnuvaya eklenebilir.",
    );
    requireThat(
      t.rounds.length < t.roundsPlanned,
      "Son tur eşlendirildi; katılınabilecek tur kalmadı.",
    );
    const input = z
      .object({
        playerIds: z.array(z.string()).max(200).default([]),
        newPlayer: playerSchema.optional(),
      })
      .parse(p);
    requireThat(
      input.playerIds.length > 0 || input.newPlayer,
      "En az bir oyuncu seçin veya yeni oyuncu ekleyin.",
    );
    requireThat(
      new Set(input.playerIds).size === input.playerIds.length,
      "Aynı oyuncu iki kez eklenemez.",
    );
    requireThat(
      t.entries.length + input.playerIds.length + (input.newPlayer ? 1 : 0) <=
        200,
      "Turnuva en fazla 200 oyuncu içerebilir.",
    );
    const players = input.playerIds.map((id) => {
      const player = state.players.find((p) => p.id === id);
      requireThat(player, "Oyuncu bulunamadı.");
      requireThat(
        !player.archivedAt,
        "Arşivli oyuncular geç katılıma eklenemez. Önce arşivden geri alın.",
      );
      requireThat(
        !t.entries.some((e) => e.playerId === id),
        "Seçilen oyuncu zaten bu turnuvada kayıtlı.",
      );
      return player;
    });
    // Validate everything before mutating either registry. Creating a new player
    // and admitting them is one revision-checked transaction.
    if (input.newPlayer) {
      requireThat(
        !state.players.some(
          (p) =>
            p.name.toLocaleLowerCase("tr") ===
            input.newPlayer!.name.toLocaleLowerCase("tr"),
        ),
        "Bu isim zaten kayıtlı; kayıtlı oyunculardan seçin.",
      );
      const player = {
        ...input.newPlayer,
        id: randomUUID(),
        itu: null,
        games: 0,
        createdAt: new Date().toISOString(),
      };
      players.push(player);
      state.players.push(player);
    }
    const joinedRound = t.rounds.length + 1;
    for (const player of players)
      t.entries.push({
        playerId: player.id,
        name: player.name,
        official: player.official,
        officialType: player.officialType,
        itu: t.countsRating ? player.itu : null,
        seed: tournamentSeedRating(player, t.policy.reference, t.countsRating),
        number: 0,
        withdrawn: false,
        joinedRound,
        ...(player.guest ? { guest: true } : {}),
        ...(player.affiliation ? { affiliation: player.affiliation } : {}),
      });
    // FIDE C.04.2 2.4–2.5: appropriate provisional TPNs for late entries.
    // Games reference stable player UUIDs; published boards, colours, results and
    // saved original TRFs are never rewritten when the TPN order changes.
    seedOrder(t);
    t.lotOrder = [];
    return;
  }
  if (action === "tournament.rename") {
    const input = z.object({ name: text }).parse(p);
    t.name = input.name;
    return;
  }
  if (action === "tournament.reset") {
    requireThat(p.confirm === true, "Turnuvayı sıfırlamak için onay gerekli.");
    requireThat(
      t.status !== "draft" || t.rounds.length > 0,
      "Turnuva zaten başlangıç durumunda.",
    );
    const affectsRatings = t.status === "finished" && t.countsRating;
    if (affectsRatings) {
      requireThat(
        !state.tournaments.some(
          (x) => x.id !== t.id && x.status === "live" && x.countsRating,
        ),
        "Önce devam eden Elo turnuvasını bitirin.",
      );
    }
    t.rounds = [];
    t.status = "draft";
    t.finalizedAt = null;
    t.ratingChanges = [];
    t.lotOrder = [];
    t.entries.forEach((e) => {
      e.withdrawn = false;
      e.joinedRound = 1;
      e.number = 0;
    });
    if (tournamentFormat(t) === "knockout" && t.knockout) {
      t.knockout.bracketSize = 0;
      t.roundsPlanned =
        t.entries.length >= 2
          ? plannedRoundsFor(t.entries.length, t.knockout.style)
          : t.knockout.targetSize
            ? plannedRoundsFor(t.knockout.targetSize, t.knockout.style)
            : 1;
    } else if (tournamentFormat(t) === "round-robin") {
      t.roundsPlanned = roundRobinRoundsFor(
        t.entries.length,
        t.roundRobin?.doubleRound ?? false,
      );
    }
    if (affectsRatings) {
      rebuildRatings(state, undefined, ratingBaseline);
    }
    return;
  }
  if (action === "tournament.delete") {
    requireThat(p.confirm === true, "Turnuvayı silmek için onay gerekli.");
    const affectsRatings = t.status === "finished" && t.countsRating;
    if (affectsRatings) {
      requireThat(
        !state.tournaments.some(
          (x) => x.id !== t.id && x.status === "live" && x.countsRating,
        ),
        "Önce devam eden Elo turnuvasını bitirin.",
      );
    }
    const idx = state.tournaments.indexOf(t);
    state.tournaments.splice(idx, 1);
    if (affectsRatings) {
      rebuildRatings(state, undefined, ratingBaseline);
    }
    return;
  }
  if (action === "tournament.update") {
    requireThat(
      t.status === "draft",
      "Ayarlar yalnız turnuva başlamadan değişir.",
    );
    const input = tournamentSchema.parse(p);
    const semester = input.semester ?? t.semester;
    requireThat(state.semesters.includes(semester), "Dönem bulunamadı.");
    const isKnockout = input.format === "knockout";
    const isRoundRobin = input.format === "round-robin";
    if (isKnockout) {
      const targetSize = input.knockout!.targetSize;
      if (targetSize !== undefined) {
        requireThat(
          t.entries.length <= targetSize,
          `Kayıtlı ${t.entries.length} oyuncu seçilen ${targetSize} kişilik kapasiteden fazla.`,
        );
      }
      t.knockout = {
        style: input.knockout!.style,
        matchFormat: input.knockout!.matchFormat,
        thirdPlaceMatch:
          input.knockout!.style === "single"
            ? input.knockout!.thirdPlaceMatch
            : false,
        ...(targetSize ? { targetSize } : {}),
        bracketSize: 0,
      };
      t.roundRobin = undefined;
      t.roundsPlanned =
        t.entries.length >= 2
          ? plannedRoundsFor(t.entries.length, t.knockout.style)
          : targetSize
            ? plannedRoundsFor(targetSize, t.knockout.style)
            : 1;
    } else if (isRoundRobin) {
      requireThat(
        t.entries.length <= MAX_ROUND_ROBIN_PLAYERS,
        `Döner turnuva en fazla ${MAX_ROUND_ROBIN_PLAYERS} oyuncu içerebilir.`,
      );
      t.knockout = undefined;
      t.roundRobin = { doubleRound: input.roundRobin?.doubleRound ?? false };
      t.roundsPlanned = roundRobinRoundsFor(
        t.entries.length,
        t.roundRobin.doubleRound,
      );
    } else {
      requireThat(
        t.entries.length <= 200,
        "İsviçre sistemi turnuvası en fazla 200 oyuncu içerebilir.",
      );
      t.knockout = undefined;
      t.roundRobin = undefined;
      t.roundsPlanned = input.roundsPlanned!;
    }
    t.name = input.name;
    t.date = input.date;
    t.semester = semester;
    t.format = input.format;
    t.timeControl = input.timeControl;
    t.variant = input.variant;
    t.countsPoints = input.countsPoints;
    t.countsRating = input.countsRating;
    for (const e of t.entries) {
      const player = state.players.find((x) => x.id === e.playerId);
      if (player) {
        e.itu = t.countsRating ? player.itu : null;
        e.seed = tournamentSeedRating(
          player,
          state.policy.reference,
          t.countsRating,
        );
      }
    }
    return;
  }
  if (action === "tournament.entries") {
    requireThat(
      t.status === "draft",
      "Oyuncular yalnız turnuva başlamadan eklenebilir.",
    );
    const format = tournamentFormat(t);
    const isKnockout = format === "knockout";
    const isRoundRobin = format === "round-robin";
    const maxEntries = isKnockout
      ? (t.knockout?.targetSize ?? 256)
      : isRoundRobin
        ? MAX_ROUND_ROBIN_PLAYERS
        : 200;
    const ids = z.array(z.string()).max(256).parse(p.playerIds);
    requireThat(
      ids.length <= maxEntries,
      isKnockout && t.knockout?.targetSize
        ? `Bu kupa en fazla ${t.knockout.targetSize} oyuncu içerebilir. Daha fazla oyuncu için Turnuva ayarları'ndan kapasiteyi büyütün.`
        : isRoundRobin
          ? `Döner turnuva en fazla ${MAX_ROUND_ROBIN_PLAYERS} oyuncu içerebilir.`
          : "Turnuva en fazla 200 oyuncu içerebilir.",
    );
    requireThat(
      new Set(ids).size === ids.length,
      "Aynı oyuncu iki kez eklenemez.",
    );
    const registered = new Set(t.entries.map((e) => e.playerId));
    t.entries = ids.map((id) => {
      const player = state.players.find((x) => x.id === id);
      requireThat(player, "Oyuncu bulunamadı.");
      requireThat(
        !player.archivedAt || registered.has(id),
        "Arşivli oyuncular yeni bir kadroya eklenemez. Önce arşivden geri alın.",
      );
      return {
        playerId: id,
        name: player.name,
        official: player.official,
        officialType: player.officialType,
        itu: t.countsRating ? player.itu : null,
        seed: tournamentSeedRating(player, state.policy.reference, t.countsRating),
        number: 0,
        withdrawn: false,
        joinedRound: 1,
        ...(player.guest ? { guest: true } : {}),
        ...(player.affiliation ? { affiliation: player.affiliation } : {}),
      };
    });
    if (isKnockout && t.knockout) {
      t.roundsPlanned =
        t.entries.length >= 2
          ? plannedRoundsFor(t.entries.length, t.knockout.style)
          : t.knockout.targetSize
            ? plannedRoundsFor(t.knockout.targetSize, t.knockout.style)
            : 1;
    } else if (isRoundRobin) {
      t.roundsPlanned = roundRobinRoundsFor(
        t.entries.length,
        t.roundRobin?.doubleRound ?? false,
      );
    }
    return;
  }
  if (action === "round.generate") {
    active(t);
    const format = tournamentFormat(t);
    const isKnockout = format === "knockout";
    const isRoundRobin = format === "round-robin";
    const triggeringReset =
      isKnockout && t.status === "live" && completed(t) && needsGrandFinalReset(t);
    requireThat(
      !t.rounds.length || completed(t),
      "Önce tüm tur sonuçlarını girin.",
    );
    if (!triggeringReset) {
      requireThat(
        t.status === "draft" || t.rounds.length < t.roundsPlanned,
        "Planlanan tüm turlar oynandı.",
      );
      if (isKnockout && t.status === "live") {
        requireThat(
          !isKnockoutComplete(t),
          "Turnuvanın tüm maçları tamamlandı.",
        );
      }
    }
    if (t.status === "draft") {
      requireThat(t.entries.length >= 2, "En az iki oyuncu gerekli.");
      if (isRoundRobin) {
        requireThat(
          t.entries.length <= MAX_ROUND_ROBIN_PLAYERS,
          `Döner turnuva en fazla ${MAX_ROUND_ROBIN_PLAYERS} oyuncu içerebilir.`,
        );
      }
      requireThat(
        !t.countsRating ||
          !state.tournaments.some(
            (x) => x.id !== t.id && x.status === "live" && x.countsRating,
          ),
        "Aynı anda yalnız bir Elo turnuvası devam edebilir.",
      );
      t.policy = { ...state.policy };
      // Refresh once at start, never mid-tournament.
      // Rated events prioritize İTÜ Elo; unrated events ignore İTÜ Elo and seed by official rating only.
      for (const e of t.entries) {
        const player = state.players.find((x) => x.id === e.playerId)!;
        Object.assign(e, {
          name: player.name,
          itu: t.countsRating ? player.itu : null,
          official: player.official,
          officialType: player.officialType,
          guest: player.guest,
          affiliation: player.affiliation,
          seed: tournamentSeedRating(
            player,
            t.policy.reference,
            t.countsRating,
          ),
        });
      }
      seedOrder(t);
      if (isKnockout && t.knockout) {
        t.knockout.bracketSize = bracketSizeFor(t.entries.length);
        t.roundsPlanned = plannedRoundsFor(t.entries.length, t.knockout.style);
      } else if (isRoundRobin) {
        t.roundsPlanned = roundRobinRoundsFor(
          t.entries.length,
          t.roundRobin?.doubleRound ?? false,
        );
      }
      t.status = "live";
    } else if (triggeringReset) {
      t.roundsPlanned = t.rounds.length + 1;
    }
    if (format === "swiss") {
      requireThat(
        t.entries.filter(
          (x) => !x.withdrawn && (x.joinedRound ?? 1) <= t.rounds.length + 1,
        ).length >= 2,
        "En az iki aktif oyuncu gerekli.",
      );
      const pairing = await pair(t);
      t.rounds.push({ number: t.rounds.length + 1, ...pairing });
    } else if (isRoundRobin) {
      const pairing = pairRoundRobin(t);
      t.rounds.push({ number: t.rounds.length + 1, ...pairing });
    } else {
      const pairing = pairKnockout(t);
      t.rounds.push({ number: t.rounds.length + 1, ...pairing });
    }
    t.lotOrder = [];
    return;
  }
  if (action === "round.results.save") {
    active(t);
    const result = z.enum(["1-0", "0-1", "1/2", "+-", "-+", "--"]).nullable();
    const legSchema = z.object({
      white: z.string(),
      black: z.string(),
      result,
    });
    const tiebreakSchema = z
      .object({
        winner: z.string(),
        kind: z.enum(["armageddon", "tiebreak"]).default("armageddon"),
      })
      .nullable();
    const input = z
      .object({
        round: z.number().int(),
        changes: z
          .array(
            z.object({
              board: z.number().int().positive(),
              white: z.string(),
              black: z.string(),
              previous: result,
              result,
              legs: z.array(legSchema).min(1).max(2).optional(),
              previousLegs: z.array(legSchema).min(1).max(2).optional(),
              tiebreak: tiebreakSchema.optional(),
              previousTiebreak: tiebreakSchema.optional(),
            }),
          )
          .min(1)
          .max(150),
      })
      .parse(p);
    requireThat(
      input.round === t.rounds.length,
      "Sonuçlar yalnız güncel tur için kaydedilebilir.",
    );
    const isKnockout = tournamentFormat(t) === "knockout";
    const seen = new Set<number>();
    const updates = input.changes.map((change) => {
      requireThat(!seen.has(change.board), "Bir masa iki kez gönderildi.");
      seen.add(change.board);
      const game = t.rounds.at(-1)?.games.find((g) => g.board === change.board);
      requireThat(
        game && game.white === change.white && game.black === change.black,
        `Masa ${change.board} eşlendirmesi değişti. Güncel turu kontrol edin.`,
      );
      if (isKnockout && t.knockout) {
        const expectedLegs = expectedLegsCount(t.knockout.matchFormat);
        const legs: MatchLeg[] =
          change.legs ??
          (expectedLegs === 1
            ? [{ white: game.white, black: game.black, result: change.result }]
            : []);
        requireThat(
          legs.length === expectedLegs,
          `Masa ${change.board} için ${expectedLegs} oyun sonucu gerekli.`,
        );
        requireThat(
          legs[0].white === game.white && legs[0].black === game.black,
          `Masa ${change.board} 1. oyun renkleri eşleşmiyor.`,
        );
        if (expectedLegs === 2) {
          requireThat(
            legs[1].white === game.black && legs[1].black === game.white,
            `Masa ${change.board} 2. oyun renkleri eşleşmiyor.`,
          );
        }
        const tiebreak: TiebreakResult | null = change.tiebreak ?? null;
        if (tiebreak) {
          requireThat(
            tiebreak.winner === game.white || tiebreak.winner === game.black,
            `Masa ${change.board} Armageddon kazananı geçersiz.`,
          );
        }
        if (change.previousLegs !== undefined) {
          const currentSnap = JSON.stringify({
            legs: game.legs ?? null,
            tiebreak: game.tiebreak ?? null,
          });
          const prevSnap = JSON.stringify({
            legs: change.previousLegs,
            tiebreak: change.previousTiebreak ?? null,
          });
          const nextSnap = JSON.stringify({
            legs,
            tiebreak,
          });
          requireThat(
            currentSnap === prevSnap || currentSnap === nextSnap,
            `Masa ${change.board} sonucu başka bir yönetici tarafından değiştirildi. Güncel sonucu kontrol edin.`,
          );
        } else {
          requireThat(
            game.result === change.previous || game.result === change.result,
            `Masa ${change.board} sonucu başka bir yönetici tarafından değiştirildi. Güncel sonucu kontrol edin.`,
          );
        }
        const summary = resolveKnockoutMatch(
          game.white,
          game.black,
          t.knockout.matchFormat,
          legs,
          tiebreak,
        );
        return {
          game,
          result: summary.result,
          legs,
          tiebreak: summary.needsTiebreak ? tiebreak : null,
        };
      }
      requireThat(
        game.result === change.previous || game.result === change.result,
        `Masa ${change.board} sonucu başka bir yönetici tarafından değiştirildi. Güncel sonucu kontrol edin.`,
      );
      return {
        game,
        result: change.result,
        legs: undefined,
        tiebreak: undefined,
      };
    });
    for (const update of updates) {
      update.game.result = update.result;
      if (isKnockout) {
        update.game.legs = update.legs;
        update.game.tiebreak = update.tiebreak ?? null;
      }
    }
    t.lotOrder = [];
    return;
  }
  if (action === "round.result") {
    active(t);
    const input = z
      .object({
        round: z.number().int(),
        board: z.number().int(),
        result: z.enum(["1-0", "0-1", "1/2", "+-", "-+", "--"]).nullable(),
      })
      .parse(p);
    requireThat(
      input.round === t.rounds.length,
      "Eski sonuçları düzeltmek için sonraki turları geri alın.",
    );
    const game = t.rounds
      .at(-1)
      ?.games.find((g) => g.board === input.board && g.black);
    requireThat(game, "Maç bulunamadı.");
    if (tournamentFormat(t) === "knockout" && t.knockout) {
      requireThat(
        t.knockout.matchFormat === "single-game",
        "2 oyunlu eleme maçları için oyun sonuçlarını kaydedin.",
      );
      game.legs = [
        { white: game.white, black: game.black!, result: input.result },
      ];
      game.tiebreak = null;
      const summary = resolveKnockoutMatch(
        game.white,
        game.black!,
        "single-game",
        game.legs,
        null,
      );
      game.result = summary.result;
    } else {
      game.result = input.result as Result | null;
    }
    t.lotOrder = [];
    return;
  }
  if (action === "round.undo") {
    active(t);
    requireThat(
      p.confirm === true && t.rounds.length,
      "Son turu silmek için onay gerekli.",
    );
    const popped = t.rounds.pop();
    t.lotOrder = [];
    if (
      tournamentFormat(t) === "knockout" &&
      t.knockout &&
      popped?.games.some((g) => g.bracket === "reset")
    ) {
      t.roundsPlanned = Math.max(1, t.roundsPlanned - 1);
    }
    t.entries.forEach((e) => {
      if (e.joinedRound)
        e.joinedRound = Math.min(e.joinedRound, t.rounds.length + 1);
    });
    if (!t.rounds.length) {
      t.status = "draft";
      t.entries.forEach((e) => {
        e.withdrawn = false;
      });
      if (tournamentFormat(t) === "knockout" && t.knockout) {
        t.knockout.bracketSize = 0;
        t.roundsPlanned =
          t.entries.length >= 2
            ? plannedRoundsFor(t.entries.length, t.knockout.style)
            : t.knockout.targetSize
              ? plannedRoundsFor(t.knockout.targetSize, t.knockout.style)
              : 1;
      } else if (tournamentFormat(t) === "round-robin") {
        t.roundsPlanned = roundRobinRoundsFor(
          t.entries.length,
          t.roundRobin?.doubleRound ?? false,
        );
      }
    }
    return;
  }
  if (action === "player.withdraw") {
    requireThat(
      t.status === "live" && completed(t),
      "Çekilme/dönüş yalnız turlar arasında yapılabilir.",
    );
    const e = t.entries.find((e) => e.playerId === p.playerId);
    requireThat(e, "Oyuncu bulunamadı.");
    if (tournamentFormat(t) === "knockout") {
      requireThat(
        activeKnockoutPlayers(t).has(e.playerId),
        "Elendiği için bu oyuncunun çekilme durumu değiştirilemez.",
      );
    }
    e.withdrawn = z.boolean().parse(p.withdrawn);
    return;
  }
  if (action === "tournament.lots") {
    active(t);
    requireThat(
      tournamentFormat(t) !== "knockout",
      "Kupa (eleme) turnuvalarında sıralama kurası kullanılmaz.",
    );
    requireThat(
      completed(t) && t.rounds.length === t.roundsPlanned,
      "Kura yalnız son tur bittikten sonra çekilir.",
    );
    requireThat(p.confirm === true, "Kura onayı gerekli.");
    requireThat(
      standings(t).some((r) => r.tied),
      "Çözülecek tam eşitlik yok; kayıtlı kura tekrarlanamaz.",
    );
    const ids = t.entries.map((e) => e.playerId);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    t.lotOrder = ids;
    return;
  }
  if (action === "tournament.finalize") {
    requireThat(
      t.status === "live",
      "Turnuva zaten tamamlandı veya başlamadı.",
    );
    if (tournamentFormat(t) === "knockout") {
      requireThat(
        completed(t) && isKnockoutComplete(t),
        "Tüm eleme turları ve final maçı tamamlanmalı.",
      );
    } else {
      requireThat(
        completed(t) && t.rounds.length === t.roundsPlanned,
        "Planlanan tüm turlar ve sonuçlar tamamlanmalı.",
      );
      requireThat(
        !standings(t).some((r) => r.tied),
        "Tam eşitlik var. Önce son sıralama kurasını çekin.",
      );
    }
    t.status = "finished";
    t.finalizedAt = nextEventTime(state);
    if (t.countsRating) rebuildRatings(state, undefined, ratingBaseline);
    return;
  }
  if (action === "tournament.reopen") {
    requireThat(
      owner && p.confirm === true && t.status === "finished",
      "Yeniden açmak için yönetici onayı gerekli.",
    );
    requireThat(
      !state.tournaments.some((x) => x.status === "live" && x.countsRating),
      "Önce devam eden Elo turnuvasını bitirin.",
    );
    requireThat(
      !t.countsRating ||
        !state.tournaments.some(
          (x) =>
            x.countsRating && x.finalizedAt && x.finalizedAt > t.finalizedAt!,
        ),
      "Sonraki Elo turnuvaları varken eski turnuva açılamaz. En yeniden geriye doğru açın.",
    );
    t.status = "live";
    t.finalizedAt = null;
    t.ratingChanges = [];
    if (t.countsRating) rebuildRatings(state, undefined, ratingBaseline);
    return;
  }
  throw new Error("Bilinmeyen işlem.");
}
