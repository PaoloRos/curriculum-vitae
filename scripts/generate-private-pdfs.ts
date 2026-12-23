import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { loadSite, type Locale } from "../src/lib/content.ts";
import { inspectPdf } from "./pdf-inspect.ts";
import { dist, renderPdfs, type BeforePrint } from "./pdf-renderer.ts";
import { loadPrivateContact, privateContactFile, privateDir, privateEmail, privatePdfDir } from "./private-contact.ts";

const telephoneLabel: Record<Locale, string> = {
  it: "Telefono",
  en: "Phone",
  de: "Telefon"
};

const email = privateEmail(process.argv.slice(2), loadSite().email);
const contact = loadPrivateContact();
if (!contact) {
  throw new Error(
    `Missing ${path.relative(process.cwd(), privateContactFile)}. `
    + "Copy private.example.yml to that path and write your number in it."
  );
}

// Refuse to run unless Git is guaranteed to ignore both the number and the output.
for (const target of [privateContactFile, privatePdfDir]) {
  try {
    execFileSync("git", ["check-ignore", "--quiet", path.relative(process.cwd(), target)], { stdio: "ignore" });
  } catch {
    throw new Error(`${path.relative(process.cwd(), target)} is not ignored by Git: add /private/ to .gitignore first`);
  }
}
if (!path.relative(dist, privatePdfDir).startsWith("..")) {
  throw new Error("Private PDFs must never be written inside dist/");
}

// Printable width of an A4 page with the 9 mm side margins of @page in global.css.
const printableWidth = Math.floor(((210 - 2 * 9) * 96) / 25.4);

const addPrivateContacts: BeforePrint = async (page, locale) => {
  await page.setViewportSize({ width: printableWidth, height: 1123 });
  const overflowing = await page.evaluate(({ email, label, telephone, href }) => {
    const emailRow = document.querySelector(".identity-card .identity-email");
    if (!emailRow?.parentElement) throw new Error("Email row not found in the identity card");
    const emailLink = emailRow.querySelector<HTMLAnchorElement>(".print-email");
    const emailText = emailLink?.querySelector("span");
    if (!emailLink || !emailText) throw new Error("Printable email link not found");
    emailLink.href = `mailto:${email}`;
    emailText.textContent = email;

    const row = document.createElement("div");
    row.className = "identity-telephone";
    const term = document.createElement("dt");
    term.textContent = label;
    const description = document.createElement("dd");
    const link = document.createElement("a");
    link.href = href;
    link.textContent = telephone;
    description.append(link);
    row.append(term, description);
    emailRow.after(row);

    // Every item must share the first row and show its label and value on one line within its column.
    const items = [...emailRow.parentElement.children];
    const rowTop = items[0].getBoundingClientRect().top;
    return items.filter((item) => {
      const box = item.getBoundingClientRect();
      if (box.top !== rowTop || box.right > window.innerWidth + 0.5) return true;
      return [...item.children].some((child) => {
        const range = document.createRange();
        range.selectNodeContents(child);
        // A wrapped value is about twice as tall as its tallest fragment (text or icon).
        const tallest = Math.max(...[...range.getClientRects()].map((rect) => rect.height));
        const bounds = range.getBoundingClientRect();
        return bounds.height > 1.5 * tallest || bounds.right > box.right + 0.5;
      });
    }).map((item) => item.querySelector("dt")?.textContent ?? "?");
  }, { email, label: telephoneLabel[locale], telephone: contact.telephone, href: contact.telephoneHref });
  if (overflowing.length > 0) {
    throw new Error(`${locale}: identity card items no longer fit on one row: ${overflowing.join(", ")}`);
  }
};

// Building directly in dist/ would remove the existing public downloads.
const siteDir = path.resolve("tmp", "private-site");
execFileSync("npm", ["run", "build:site", "--", "--outDir", siteDir], { stdio: "inherit" });

// Keep the previous set intact if an address is too wide or a PDF fails validation.
const staging = fs.mkdtempSync(path.join(privateDir, ".pdf-"));
try {
  const files = await renderPdfs(staging, addPrivateContacts, siteDir);
  const occurrences = new RegExp(contact.leakPattern.source, "g");
  for (const file of files) {
    const name = path.basename(file);
    const { numPages, text, linkTargets } = await inspectPdf(file);
    if (numPages > 2) throw new Error(`${name} has ${numPages} pages; expected at most 2`);
    const count = text.match(occurrences)?.length ?? 0;
    if (count !== 1) throw new Error(`${name} shows the telephone number ${count} times; expected exactly once`);
    if (!linkTargets.includes(contact.telephoneHref)) throw new Error(`${name} does not contain a clickable telephone link`);
    const emailLinks = linkTargets.filter((target) => target.startsWith("mailto:"));
    if (text.split(email).length !== 2 || !emailLinks.length || emailLinks.some((target) => target !== `mailto:${email}`)) {
      throw new Error(`${name} must show the selected email once with a matching mailto link`);
    }
    console.log(`✓ ${name}: ${numPages} page(s), telephone and email shown once and clickable`);
  }
  fs.mkdirSync(privatePdfDir, { recursive: true });
  for (const file of files) fs.renameSync(file, path.join(privatePdfDir, path.basename(file)));
} finally {
  fs.rmSync(staging, { recursive: true, force: true });
}

console.log(`\nPrivate PDFs are in ${path.relative(process.cwd(), privatePdfDir)}/ — do not publish them.`);
