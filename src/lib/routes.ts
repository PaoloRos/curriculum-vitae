import type { Locale } from "./content";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

export function withBase(pathname: string): string {
  const absolutePath = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `${basePath}${absolutePath}`;
}

export type PageKind = "cv" | "annexes" | "email";

export const routes: Record<Locale, Record<PageKind | "pdf", string>> = {
  it: { cv: withBase("/"), annexes: withBase("/annessi/"), email: withBase("/email/"), pdf: withBase("/downloads/Paolo-Rossi-CV-it.pdf") },
  en: { cv: withBase("/en/"), annexes: withBase("/en/appendices/"), email: withBase("/en/email/"), pdf: withBase("/downloads/Paolo-Rossi-CV-en.pdf") },
  de: { cv: withBase("/de/"), annexes: withBase("/de/anhaenge/"), email: withBase("/de/email/"), pdf: withBase("/downloads/Paolo-Rossi-CV-de.pdf") }
};
