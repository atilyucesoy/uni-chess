import { test, expect } from "@playwright/test";

test("Kupa (Eleme): Tek Elemeli 2 Oyun + Armageddon, BracketView, Projection, GP/Elo isolation, and Çift Elemeli Reset", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.request.post("/api/login", {
    data: { username: "testowner", password: "test-password-12345" },
  });

  // Seed 4 dedicated players for deterministic seeding
  const names = [
    "Kaan Kupa",
    "Zeynep Kupa",
    "Mert Kupa",
    "Elif Kupa",
  ];
  const createdIds: string[] = [];
  for (let i = 0; i < names.length; i++) {
    const snap = await (await page.request.get("/api/state")).json();
    const res = await page.request.post("/api/action", {
      data: {
        revision: snap.revision,
        action: "player.create",
        payload: {
          name: names[i],
          official: 2050 - i * 100,
          officialType: "ELO",
        },
      },
    });
    expect(res.ok()).toBeTruthy();
    const after = await (await page.request.get("/api/state")).json();
    createdIds.push(
      after.state.players.find((p: { name: string }) => p.name === names[i]).id,
    );
  }

  await page.goto("/itu#tournaments");
  await page.getByRole("button", { name: "Yeni turnuva", exact: true }).click();

  // Switch to Kupa (Eleme) and verify GP & ITU Elo default to unchecked + power-of-2 capacity defaults to 64
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: /Kupa \(Eleme\)/ }).click();
  await expect(dialog.getByLabel("Eleme türü")).toHaveValue("single");
  await expect(dialog.getByLabel("Oyuncu sayısı")).toHaveValue("64");
  await expect(dialog.getByText("6 tur · 64’lik ağaç")).toBeVisible();
  await dialog.getByLabel("Oyuncu sayısı").selectOption("128");
  await expect(dialog.getByText("7 tur · 128’lik ağaç")).toBeVisible();
  await dialog.getByLabel("Oyuncu sayısı").selectOption("64");
  await expect(dialog.getByLabel("Maç formatı")).toHaveValue("two-game");
  await expect(dialog.getByLabel(/Dönem puanlarına dahil/)).not.toBeChecked();
  await expect(dialog.getByLabel(/İTÜ Elo’ya dahil/)).not.toBeChecked();
  await expect(dialog.getByLabel(/Üçüncülük maçı/)).toBeChecked();

  await dialog.getByLabel("Turnuva adı").fill("İTÜ Kupası 2026");
  await page.screenshot({ path: "test-results/knockout-form.png" });
  await dialog.getByLabel("Oyuncu sayısı").selectOption("4");
  await expect(dialog.getByText("2 tur · 4’lik ağaç")).toBeVisible();
  await dialog
    .getByRole("button", { name: "Turnuva oluştur", exact: true })
    .click();

  await page.getByRole("button", { name: /İTÜ Kupası 2026/ }).click();
  await expect(page.getByText("Kupa · Tek Elemeli")).toBeVisible();
  await expect(page.getByText("2 Oyun + Armageddon")).toBeVisible();

  // Pick our 4 players by search so test is independent of earlier specs
  await page.getByPlaceholder("Oyuncu ara…").fill("Kupa");
  await page.getByRole("button", { name: "Görünenleri seç" }).click();
  await expect(page.getByText("4’lük ağaç · tam kadro · 2 tur")).toBeVisible();
  await expect(page.getByText("4 / 4 seçili")).toBeVisible();
  await page.getByRole("button", { name: "4 oyuncuyu kaydet" }).click();

  // Generate Round 1 (Yarı Final)
  await page.getByRole("button", { name: "1. turu eşlendir" }).click();
  await expect(
    page.getByRole("heading", { name: /1\. tur · Yarı Final/ }),
  ).toBeVisible();

  // Board 1: 1-0 + 0-1 -> 1-1 -> Armageddon selector MUST appear!
  await page.getByLabel("Masa 1 1. oyun sonucu").selectOption("1-0");
  await page.getByLabel("Masa 1 2. oyun sonucu").selectOption("0-1");
  const armSelect = page.getByLabel("Masa 1 Armageddon kazananı");
  await expect(armSelect).toBeVisible();
  const firstWinnerVal = await armSelect
    .locator("option")
    .nth(1)
    .getAttribute("value");
  await armSelect.selectOption(firstWinnerVal!);

  // Board 2: 1-0 + 1/2 -> 1.5 - 0.5 (no Armageddon)
  await page.getByLabel("Masa 2 1. oyun sonucu").selectOption("1-0");
  await page.getByLabel("Masa 2 2. oyun sonucu").selectOption("1/2");
  await expect(page.getByLabel("Masa 2 Armageddon kazananı")).toHaveCount(0);

  await page.screenshot({ path: "test-results/knockout-pairings.png" });
  await page.getByRole("button", { name: "Sonuçları kaydet", exact: true }).click();
  await expect(page.getByText("Tur sonuçları kaydedildi")).toBeVisible();

  // Generate Round 2 (Final ve 3.'lük Maçı)
  await page.getByRole("button", { name: "2. turu eşlendir" }).click();
  await expect(
    page.getByRole("heading", { name: /2\. tur · Final ve 3\.’lük Maçı/ }),
  ).toBeVisible();

  for (const board of [1, 2]) {
    await page.getByLabel(`Masa ${board} 1. oyun sonucu`).selectOption("1-0");
    await page.getByLabel(`Masa ${board} 2. oyun sonucu`).selectOption("1-0");
  }
  await page.getByRole("button", { name: "Sonuçları kaydet", exact: true }).click();

  // Finalize tournament
  page.on("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Turnuvayı tamamla", exact: true }).click();
  await expect(page.getByText("TURNUVANIN PODYUMU")).toBeVisible();

  // Inspect Bracket Tree tab & screenshot (verify compact toggle & round jump bar removed, projection link hidden outside Pairings)
  await page.getByRole("button", { name: "Turnuva ağacı", exact: true }).click();
  await expect(page.getByText("Turnuva Şampiyonu")).toBeVisible();
  await expect(page.getByText("3.’lük Maçı").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Sıkı görünüm|Geniş görünüm/ })).toHaveCount(0);
  await expect(page.getByText("Tura git:")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Tam ekran eşlendirmeler" })).toHaveCount(0);
  await page.screenshot({ path: "test-results/knockout-bracket.png" });

  // Test player path highlighting in bracket
  await page.getByLabel("Ağaçta oyuncu ara").fill("Kaan");
  await expect(page.locator(".bracket-card.card-hit").first()).toBeVisible();

  // Check Standings tab shows knockout stages and hides projection link
  await page.getByRole("button", { name: "Sıralama", exact: true }).click();
  await expect(page.getByText("Şampiyon").first()).toBeVisible();
  await expect(page.getByText("Finalist").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Tam ekran eşlendirmeler" })).toHaveCount(0);

  // Verify GP & ITU Elo untouched for our 4 players
  const afterKo = await (await page.request.get("/api/state")).json();
  for (const pid of createdIds) {
    const p = afterKo.state.players.find((x: { id: string }) => x.id === pid);
    expect(p.itu).toBeNull();
    expect(p.games).toBe(0);
  }

  // Switch to Pairings tab where Tam ekran eşlendirmeler sits beside Tur seç
  await page.getByRole("button", { name: "Eşlendirmeler", exact: true }).click();
  await page.getByRole("link", { name: "Tam ekran eşlendirmeler" }).click();
  await expect(page.locator(".projection")).toBeVisible();
  await expect(page.locator(".projection-title")).toContainText(
    "Final ve 3.’lük Maçı",
  );
  await expect(page.getByText("2 – 0").first()).toBeVisible();

  // Now verify Çift Elemeli + Grand Final Reset via UI!
  await page.goto("/itu#tournaments");
  await page.getByRole("button", { name: "Yeni turnuva", exact: true }).click();
  await dialog.getByRole("radio", { name: /Kupa \(Eleme\)/ }).click();
  await dialog.getByLabel("Eleme türü").selectOption("double");
  await dialog.getByLabel("Maç formatı").selectOption("single-game");
  await dialog.getByLabel("Turnuva adı").fill("İTÜ Çift Eleme Test");
  await dialog
    .getByRole("button", { name: "Turnuva oluştur", exact: true })
    .click();

  await page.getByRole("button", { name: /İTÜ Çift Eleme Test/ }).click();
  await expect(page.getByText("Kupa · Çift Elemeli")).toBeVisible();
  await expect(page.getByText("1 Oyun + Armageddon")).toBeVisible();

  await page.getByPlaceholder("Oyuncu ara…").fill("Kupa");
  await page.getByRole("button", { name: "Görünenleri seç" }).click();
  await page.getByRole("button", { name: "4 oyuncuyu kaydet" }).click();

  // Play Waves 1..3 (WB R1 -> WB Final + LB R1 -> LB Final)
  for (let wave = 1; wave <= 3; wave++) {
    await page.getByRole("button", { name: `${wave}. turu eşlendir` }).click();
    await expect(
      page.getByRole("heading", { name: new RegExp(`^${wave}\\. tur`) }),
    ).toBeVisible();
    const selects = page.locator("select.result-select");
    await expect(selects.first()).toBeVisible();
    const count = await selects.count();
    for (let i = 0; i < count; i++) {
      await selects.nth(i).selectOption("1-0");
    }
    await page.getByRole("button", { name: "Sonuçları kaydet", exact: true }).click();
    await expect(page.getByText("Tur sonuçları kaydedildi")).toBeVisible();
  }

  // Wave 4: Grand Final — have the LB Champion (Black/White depending on color draw) win!
  await page.getByRole("button", { name: "4. turu eşlendir" }).click();
  await expect(page.getByRole("heading", { name: /4\. tur · Büyük Final/ })).toBeVisible();

  // Find who is LB Champ via API so we deterministically trigger Grand Final Reset!
  const beforeGf = await (await page.request.get("/api/state")).json();
  const deTourney = beforeGf.state.tournaments.find(
    (x: { name: string }) => x.name === "İTÜ Çift Eleme Test",
  );
  const gfGame = deTourney.rounds[3].games[0];
  const wbFinalGame = deTourney.rounds[1].games.find(
    (g: { bracket: string }) => g.bracket === "winners",
  );
  const wbChampId = wbFinalGame.result === "1-0" ? wbFinalGame.white : wbFinalGame.black;
  const lbWinsOption = gfGame.white === wbChampId ? "0-1" : "1-0";

  await page.getByLabel("Masa 1 sonucu").selectOption(lbWinsOption);
  await page.getByRole("button", { name: "Sonuçları kaydet", exact: true }).click();

  // Button MUST now prompt for Final Rövanşı (Reset)!
  await expect(
    page.getByRole("button", { name: "Final rövanşını eşlendir" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Final rövanşını eşlendir" }).click();
  await expect(
    page.getByRole("heading", { name: /5\. tur · Büyük Final \(Rövanş\)/ }),
  ).toBeVisible();

  await page.getByLabel("Masa 1 sonucu").selectOption("1-0");
  await page.getByRole("button", { name: "Sonuçları kaydet", exact: true }).click();
  await page.getByRole("button", { name: "Turnuvayı tamamla", exact: true }).click();
  await expect(page.getByText("TURNUVANIN PODYUMU")).toBeVisible();

  await page.getByRole("button", { name: "Turnuva ağacı", exact: true }).click();
  await expect(page.getByText("Final Rövanşı").first()).toBeVisible();
  await page.screenshot({ path: "test-results/knockout-double-reset.png" });

  expect(errors).toEqual([]);
});
