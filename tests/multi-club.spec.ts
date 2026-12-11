import { test, expect } from "@playwright/test";

test("UniChess multi-club: landing page has no switcher, Hacettepe crimson theme, guest M badge, strict cross-club isolation", async ({
  page,
  browser,
}) => {
  // 1. Root '/' shows UniChess landing with NO university switcher / links.
  await page.goto("/");
  await expect(page.getByText("Kulübünüzün bağlantısıyla giriş yapın")).toBeVisible();
  await expect(page.locator('a[href="/itu"]')).toHaveCount(0);
  await expect(page.locator('a[href="/hacettepe"]')).toHaveCount(0);

  // 2. Superadmin signs in via Platform management modal and creates Hacettepe.
  await page.getByRole("button", { name: "Platform girişi" }).click();
  await page.getByLabel("Kullanıcı adı").fill("testowner");
  await page.getByLabel("Şifre").fill("test-password-12345");
  await page.getByRole("button", { name: "Platform yöneticisi girişi" }).click();
  await expect(page.getByText("Kayıtlı üniversiteler")).toBeVisible();

  await page.getByRole("button", { name: "Hacettepe şablonu" }).click();
  await page.getByLabel("Başlangıç şifresi (en az 12 karakter)").fill("hacettepe-owner-pass-2026");
  await page.getByRole("button", { name: "Üniversite kulübünü oluştur" }).click();
  await expect(page.getByText("Hacettepe Satranç Topluluğu oluşturuldu!")).toBeVisible();

  // 3. In a completely separate browser context, Hacettepe owner logs into /hacettepe.
  const hacContext = await browser.newContext({
    baseURL: "http://127.0.0.1:3099",
  });
  const hacPage = await hacContext.newPage();
  await hacPage.goto("/hacettepe");
  await expect(
    hacPage.getByRole("heading", { name: "Hacettepe Satranç Topluluğu" }),
  ).toBeVisible();
  await expect(hacPage.locator("html")).toHaveAttribute("data-palette", "crimson");

  // No switcher linking to /itu anywhere on /hacettepe
  await expect(hacPage.locator('a[href="/itu"]')).toHaveCount(0);

  // Sign in as Hacettepe owner
  await hacPage.getByRole("button", { name: "Yönetici girişi" }).click();
  await hacPage.getByLabel("Kullanıcı adı").fill("hacettepe_admin");
  await hacPage.getByLabel("Şifre").fill("hacettepe-owner-pass-2026");
  await hacPage.getByRole("button", { name: "Giriş yap", exact: true }).click();
  await expect(hacPage.getByText(/Hoş geldin/)).toBeVisible();

  // Add a guest player and verify 'M' badge + hover tooltip
  await hacPage.getByRole("link", { name: "Oyuncular", exact: true }).click();
  await hacPage.getByRole("button", { name: "Oyuncu ekle" }).click();
  await hacPage.getByLabel("Ad soyad").fill("Kerem Boğaziçi");
  await hacPage.getByRole("checkbox", { name: /Misafir oyuncu/ }).check();
  await hacPage.getByLabel(/Üniversite \/ Kurum/).fill("Boğaziçi");
  await hacPage.getByRole("button", { name: "Oyuncuyu kaydet" }).click();

  const mBadge = hacPage.locator(".guest-badge", { hasText: "M" });
  await expect(mBadge).toBeVisible();
  await expect(mBadge).toHaveAttribute("title", "Misafir oyuncu · Boğaziçi");

  // Verify Hacettepe owner can access Hacettepe settings (owner permissions)
  await hacPage.getByRole("link", { name: "Kulüp ayarları" }).click();
  await expect(
    hacPage.getByRole("heading", { name: "Hacettepe Elo politikası" }),
  ).toBeVisible();

  // 4. CRITICAL: Manually navigate to /itu with Hacettepe owner's browser session.
  // Must be completely unauthenticated (read-only) on /itu and rejected on write API!
  await hacPage.goto("/itu");
  await expect(
    hacPage.getByRole("heading", { name: "İTÜ Satranç Kulübü" }),
  ).toBeVisible();
  await expect(hacPage.locator("html")).toHaveAttribute("data-palette", "brown");
  await expect(
    hacPage.getByRole("button", { name: "Yönetici girişi" }),
  ).toBeVisible();

  const ituState = await (await hacPage.request.get("/api/clubs/itu/state")).json();
  expect(ituState.user).toBeNull();
  const forgedWrite = await hacPage.request.post("/api/clubs/itu/action", {
    data: {
      revision: ituState.revision,
      action: "player.create",
      payload: { name: "Yetkisiz Yazma", official: null, officialType: "ELO" },
    },
  });
  expect(forgedWrite.status()).toBe(401);

  // Also cannot access platform superadmin API
  const platformReq = await hacPage.request.get("/api/platform/clubs");
  expect(platformReq.status()).toBe(403);

  await hacContext.close();
});
