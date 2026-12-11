import { test, expect } from "@playwright/test";

test("Round-Robin crosstable & fixture, player profile per-game Elo breakdown, rename & delete (admin/YK only, spectators blocked)", async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.request.post("/api/login", {
    data: { username: "testowner", password: "test-password-12345" },
  });

  // Clear any leftover live rated tournament from earlier specs so we can start a rated Round-Robin
  const initSnap = await (await page.request.get("/api/state")).json();
  for (const liveRated of initSnap.state.tournaments.filter(
    (t: { status: string; countsRating: boolean }) =>
      t.status === "live" && t.countsRating,
  )) {
    const cur = await (await page.request.get("/api/state")).json();
    await page.request.post("/api/action", {
      data: {
        revision: cur.revision,
        action: "tournament.delete",
        payload: { tournamentId: liveRated.id, confirm: true },
      },
    });
  }

  // Seed 4 dedicated players for our Round-Robin test
  const names = ["Batu Döner", "Ceren Döner", "Emre Döner", "Selin Döner"];
  for (let i = 0; i < names.length; i++) {
    const snap = await (await page.request.get("/api/state")).json();
    const res = await page.request.post("/api/action", {
      data: {
        revision: snap.revision,
        action: "player.create",
        payload: {
          name: names[i],
          official: 1950 - i * 80,
          officialType: "ELO",
        },
      },
    });
    expect(res.ok()).toBeTruthy();
  }

  await page.goto("/itu#tournaments");
  await page.getByRole("button", { name: "Yeni turnuva", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: /Döner \(Round-Robin\)/ }).click();
  await dialog.getByLabel("Devre türü").selectOption("single");
  await dialog.getByLabel("Turnuva adı").fill("İTÜ Döner Deneme");
  await dialog
    .getByRole("button", { name: "Turnuva oluştur", exact: true })
    .click();

  await page.getByRole("button", { name: /İTÜ Döner Deneme/ }).click();
  await expect(page.getByText("Döner · Tek Devre")).toBeVisible();

  // Pick our 4 players
  await page.getByPlaceholder("Oyuncu ara…").fill("Döner");
  await page.getByRole("button", { name: "Görünenleri seç" }).click();
  await expect(page.getByText("3 tur · Tek devre")).toBeVisible();
  await page.getByRole("button", { name: "4 oyuncuyu kaydet" }).click();

  // Play all 3 rounds
  for (let r = 1; r <= 3; r++) {
    await page.getByRole("button", { name: `${r}. turu eşlendir` }).click();
    await expect(
      page.getByRole("heading", { name: new RegExp(`^${r}\\. tur`) }),
    ).toBeVisible();
    await page.getByLabel("Masa 1 sonucu").selectOption("1-0");
    await page.getByLabel("Masa 2 sonucu").selectOption(r === 2 ? "1/2" : "0-1");
    await page
      .getByRole("button", { name: "Sonuçları kaydet", exact: true })
      .click();
    await expect(page.getByText("Tur sonuçları kaydedildi")).toBeVisible();
  }

  // Finalize (draw lots if needed)
  page.on("dialog", (d) => d.accept());
  const lots = page.getByRole("button", { name: "Eşitlik kurasını çek" });
  if (await lots.isVisible()) await lots.click();
  await page
    .getByRole("button", { name: "Turnuvayı tamamla", exact: true })
    .click();
  await expect(page.getByText("TURNUVANIN PODYUMU")).toBeVisible();

  // Open Crosstable tab & capture screenshot
  await page.getByRole("button", { name: "Çapraz tablo", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Çapraz tablo" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Tur çizelgesi (Fikstür)" }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/round-robin-crosstable.png",
    fullPage: true,
  });

  // Verify bottom admin-strip is removed and top "Düzenle" menu contains İsim değiştir, Turnuvayı resetle, Turnuvayı sil
  await expect(page.locator(".admin-strip")).toHaveCount(0);
  await page.getByRole("button", { name: "Düzenle", exact: true }).click();
  await expect(
    page.getByRole("menuitem", { name: "İsim değiştir" }),
  ).toBeVisible();
  await expect(
    page.getByRole("menuitem", { name: "Turnuvayı resetle" }),
  ).toBeVisible();
  await expect(
    page.getByRole("menuitem", { name: "Turnuvayı sil" }),
  ).toBeVisible();
  await page.screenshot({ path: "test-results/tournament-edit-menu.png" });

  // Rename finished tournament via Düzenle menu!
  await page.getByRole("menuitem", { name: "İsim değiştir" }).click();
  const renameDialog = page.getByRole("dialog");
  await renameDialog.getByLabel("Yeni turnuva adı").fill("İTÜ Bahar Döner 2026");
  await renameDialog.getByRole("button", { name: "Adı kaydet" }).click();
  await expect(
    page.getByRole("heading", { name: "İTÜ Bahar Döner 2026", exact: true }),
  ).toBeVisible();

  // Open a player profile from the crosstable and verify per-game opponents + Elo deltas!
  await page.getByRole("button", { name: /Batu Döner/ }).first().click();
  const profileDialog = page.getByRole("dialog");
  await expect(profileDialog.getByText("İTÜ Bahar Döner 2026")).toBeVisible();
  const gameItems = profileDialog.locator(".profile-games li");
  await expect(gameItems).toHaveCount(3);
  await expect(profileDialog.locator(".pg-delta small").first()).toBeVisible();
  await page.screenshot({ path: "test-results/player-profile-games.png" });
  await profileDialog.getByRole("button", { name: "Kapat" }).click();

  // Verify logged-out spectator CANNOT see Düzenle menu and gets 401 on API!
  const spectatorPage = await context.newPage();
  const tournamentUrl = page.url();
  await spectatorPage.request.post("/api/logout");
  await spectatorPage.goto(tournamentUrl);
  await expect(
    spectatorPage.getByRole("heading", { name: "İTÜ Bahar Döner 2026" }),
  ).toBeVisible();
  await expect(
    spectatorPage.getByRole("button", { name: "Düzenle", exact: true }),
  ).toHaveCount(0);
  const unauthDel = await spectatorPage.request.post("/api/action", {
    data: {
      revision: 0,
      action: "tournament.delete",
      payload: { tournamentId: "x", confirm: true },
    },
  });
  expect(unauthDel.status()).toBe(401);
  await spectatorPage.close();

  // Log back in as owner -> first test "Turnuvayı resetle" (reverts to draft & clears Elo, keeps roster!)
  await page.request.post("/api/login", {
    data: { username: "testowner", password: "test-password-12345" },
  });
  await page.reload();
  await page.getByRole("button", { name: "Düzenle", exact: true }).click();
  await page.getByRole("menuitem", { name: "Turnuvayı resetle" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Turnuvayı resetle" })
    .click();
  await expect(page.getByText("sıfırlandı")).toBeVisible();

  const afterReset = await (await page.request.get("/api/state")).json();
  const resetT = afterReset.state.tournaments.find(
    (t: { name: string }) => t.name === "İTÜ Bahar Döner 2026",
  );
  expect(resetT.status).toBe("draft");
  expect(resetT.rounds.length).toBe(0);
  expect(resetT.entries.length).toBe(4);
  const batuAfterReset = afterReset.state.players.find(
    (p: { name: string }) => p.name === "Batu Döner",
  );
  expect(batuAfterReset.itu).toBeNull();
  expect(batuAfterReset.games).toBe(0);

  // Now delete the tournament via Düzenle -> Turnuvayı sil
  await page.getByRole("button", { name: "Düzenle", exact: true }).click();
  await page.getByRole("menuitem", { name: "Turnuvayı sil" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Turnuvayı kalıcı olarak sil" })
    .click();
  await expect(page.getByText("silindi")).toBeVisible();

  const afterDel = await (await page.request.get("/api/state")).json();
  expect(
    afterDel.state.tournaments.some(
      (t: { name: string }) => t.name === "İTÜ Bahar Döner 2026",
    ),
  ).toBeFalsy();

  expect(errors).toEqual([]);
});
