import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { loadCv, loadSite } from "../src/lib/content";

const site = loadSite();
const expectedSectionIds = ["istruzione", "esperienze-lavorative", "progetti-formativi", "volontariato", "sport", "corsi", "competenze"];
const basePath = "/curriculum-vitae";

const mainPages = [
  { route: `${basePath}/`, lang: "it", heading: "Paolo Rossi", annexes: `${basePath}/annessi/`, location: "Merano e Trento, Italia", moreInfo: "Visita il sito per maggiori informazioni." },
  { route: `${basePath}/en/`, lang: "en", heading: "Paolo Rossi", annexes: `${basePath}/en/appendices/`, location: "Merano and Trento, Italy", moreInfo: "Visit the website for more information." },
  { route: `${basePath}/de/`, lang: "de", heading: "Paolo Rossi", annexes: `${basePath}/de/anhaenge/`, location: "Meran und Trient, Italien", moreInfo: "Besuchen Sie die Website, um weitere Informationen zu erhalten." }
] as const;

const annexPages = [
  { route: `${basePath}/annessi/`, lang: "it", heading: "Annessi" },
  { route: `${basePath}/en/appendices/`, lang: "en", heading: "Additional information" },
  { route: `${basePath}/de/anhaenge/`, lang: "de", heading: "Ergänzende Informationen" }
];

for (const pageCase of [...mainPages, ...annexPages]) {
  test(`${pageCase.route} renders with the correct language`, async ({ page }) => {
    const response = await page.goto(pageCase.route);
    expect(response?.ok()).toBeTruthy();
    await expect(page.locator("html")).toHaveAttribute("lang", pageCase.lang);
    await expect(page.getByRole("heading", { level: 1, name: pageCase.heading })).toBeVisible();
    await expect(page.locator("footer")).toContainText(/2026/);
  });
}

for (const pageCase of mainPages) {
  const { labels } = loadCv(pageCase.lang);
  const emailPage = `${pageCase.route}email/`;

  test(`${pageCase.lang} curriculum has complete navigation and no serious accessibility issues`, async ({ page }) => {
    await page.goto(pageCase.route);
    await expect(page.locator(".section-index a")).toHaveCount(7);
    await expect(page.locator(".cv-section")).toHaveCount(7);
    expect(await page.locator(".cv-section").evaluateAll((sections) => sections.map((section) => section.id))).toEqual(expectedSectionIds);
    expect(await page.locator(".section-index a").evaluateAll((links) => links.map((link) => link.getAttribute("href")))).toEqual(expectedSectionIds.map((id) => `#${id}`));
    await expect(page.locator(".tagline")).toHaveCount(0);
    await expect(page.getByText(pageCase.location, { exact: true })).toBeVisible();
    await expect(page.locator(`a[href="${pageCase.annexes}"]`).first()).toBeVisible();
    await expect(page.locator(".print-site-link")).toHaveText(pageCase.moreInfo);
    expect(await page.locator("body").evaluate((body) => getComputedStyle(body).fontFamily)).toContain("ui-sans-serif");
    const portrait = page.locator(`img[src="${basePath}/photo-paolo-rossi.jpg"]`);
    await expect(portrait).toHaveCount(1);
    expect(await portrait.evaluate((image) => image instanceof HTMLImageElement ? image.naturalWidth : 0)).toBeGreaterThan(0);

    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.filter((violation) => ["serious", "critical"].includes(violation.impact ?? ""))).toEqual([]);
  });

  for (const width of [320, 768, 1440]) {
    test(`${pageCase.lang} curriculum does not overflow at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(pageCase.route);
      const dimensions = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        detailsBottom: document.querySelector(".identity-details")!.getBoundingClientRect().bottom,
        contactsTop: document.querySelector(".identity-contacts")!.getBoundingClientRect().top
      }));
      expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);
      expect(dimensions.detailsBottom).toBeLessThan(dimensions.contactsTop);
    });
  }

  test(`${pageCase.lang} shows the three public contacts with their icons`, async ({ page }) => {
    await page.goto(pageCase.route);
    await expect(page.locator(".identity-details dt")).toHaveCount(4);
    const contacts = page.locator(".identity-contacts");
    await expect(contacts.getByRole("link")).toHaveCount(3);
    const email = contacts.getByRole("link", { name: labels.view_email });
    await expect(email).toHaveAttribute("href", emailPage);
    await expect(email.locator(`img[src="${basePath}/mail.svg"]`)).toBeVisible();
    await expect(contacts.getByText(site.email)).toBeHidden();
    const github = contacts.getByRole("link", { name: /GitHub/ });
    await expect(github).toHaveAttribute("href", site.github_url);
    await expect(github).toHaveText(site.github_username);
    await expect(github.locator(`img[src="${basePath}/github-mark.png"]`)).toBeVisible();
    const linkedin = contacts.getByRole("link", { name: /LinkedIn/ });
    await expect(linkedin).toHaveAttribute("href", site.linkedin_url);
    await expect(linkedin).toContainText(pageCase.heading);
    await expect(linkedin.locator(`img[src="${basePath}/linkedin-mark.svg"]`)).toBeVisible();
    for (const link of [github, linkedin]) {
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
    await expect(page.locator('a[href^="tel:"]')).toHaveCount(0);
    await expect(page.locator('.print-footer a[href="https://paoloros.github.io/curriculum-vitae/"]')).toHaveCount(1);

    await page.emulateMedia({ media: "print" });
    const printedEmail = contacts.getByRole("link", { name: site.email });
    await expect(printedEmail).toBeVisible();
    await expect(printedEmail).toHaveAttribute("href", `mailto:${site.email}`);
    await expect(printedEmail).toHaveCSS("white-space", "nowrap");
    await expect(contacts.getByRole("link")).toHaveCount(3);
    await expect(page.getByText(labels.email_note)).toHaveCount(0);
  });

  test(`${pageCase.lang} email icon opens a localized page and returns to contacts`, async ({ page }) => {
    await page.goto(pageCase.route);
    const icon = page.getByRole("link", { name: labels.view_email });
    await icon.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(emailPage);
    await expect(page.locator("html")).toHaveAttribute("lang", pageCase.lang);
    await expect(page.getByRole("heading", { name: labels.email_title, level: 1 })).toBeVisible();
    await expect(page.getByText(labels.email_note)).toBeVisible();
    await expect(page.getByRole("link", { name: site.email })).toHaveAttribute("href", `mailto:${site.email}`);
    await expect(page.locator('a[href^="tel:"]')).toHaveCount(0);
    for (const target of mainPages) {
      await expect(page.locator(`.language-switcher a[lang="${target.lang}"]`)).toHaveAttribute("href", `${target.route}email/`);
    }
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.filter((violation) => ["serious", "critical"].includes(violation.impact ?? ""))).toEqual([]);
    for (const width of [320, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    await page.getByRole("link", { name: labels.back_to_cv }).click();
    await expect(page).toHaveURL(`${pageCase.route}#contacts`);
  });

  test(`${pageCase.lang} MASSMa project links to the post, photos and certificates`, async ({ page }) => {
    await page.goto(pageCase.route);
    const project = page.locator("#progetti-formativi .entry").filter({ hasText: "ECIU MASSMa" });
    await expect(project.getByRole("link", { name: /LinkedIn/ })).toHaveAttribute("href", "https://lnkd.in/p/dU3nrGGB");
    const target = `${pageCase.annexes}#eciu-massma`;
    await project.locator(`a[href="${target}"]`).click();
    await expect(page).toHaveURL(target);
    const annex = page.locator("#eciu-massma");
    await expect(annex.locator(".annex-number")).toHaveText("08");
    await expect(annex.locator('a[href^="https://engage.eciu.eu/learning-opportunity/"]')).toHaveCount(3);
    const photos = annex.getByRole("img");
    await expect(photos).toHaveCount(2);
    for (const photo of await photos.all()) {
      await photo.scrollIntoViewIfNeeded();
      await expect(photo).toHaveAccessibleName(/.+/);
      await expect.poll(() => photo.evaluate((img) => img instanceof HTMLImageElement && img.naturalWidth > 0)).toBe(true);
    }
    const downloads = annex.locator("a[download]");
    await expect(downloads).toHaveCount(2);
    for (const filename of ["massma-module.pdf", "massma-toulouse.pdf"]) {
      const link = annex.locator(`a[download][href="${basePath}/massma/${filename}"]`);
      const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
      expect(download.suggestedFilename()).toBe(filename);
      expect(await download.failure()).toBeNull();
    }
    for (const width of [320, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.filter((violation) => ["serious", "critical"].includes(violation.impact ?? ""))).toEqual([]);
  });
}

test("language switcher preserves page context", async ({ page }) => {
  await page.goto(`${basePath}/annessi/`);
  await page.getByRole("navigation", { name: "Lingua" }).getByText("DE").click();
  await expect(page).toHaveURL(/\/de\/anhaenge\/$/);
  await page.getByRole("navigation", { name: "Sprache" }).getByText("EN").click();
  await expect(page).toHaveURL(/\/en\/appendices\/$/);
});

test("keyboard users reach the skip link first", async ({ page }) => {
  await page.goto(`${basePath}/`);
  await page.keyboard.press("Tab");
  await expect(page.locator(".skip-link")).toBeFocused();
});

test("annex pages do not display a subtitle", async ({ page }) => {
  await page.goto(`${basePath}/annessi/`);
  await expect(page.locator(".annex-hero > p:not(.eyebrow)")).toHaveCount(0);
  await expect(page.locator(".annex")).toHaveCount(7);
  await expect(page.locator("#corsi-vvff")).toHaveCount(0);
});
