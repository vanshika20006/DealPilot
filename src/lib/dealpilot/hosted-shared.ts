import type { LiveListing } from "./types";

export function normalizeHostedQuery(value: string): string | null {
  const query = value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  if (query.length < 3 || query.length > 140 || !/[\p{L}]/u.test(query)) return null;
  if (/https?:|www\.|@|\b\d{10,}\b|\b(?:password|api[ _-]?key|secret|token)\b/i.test(query))
    return null;
  if (!/^[\p{L}\p{N} .,'’()\-\/+&₹%:]+$/u.test(query.replaceAll("/", "-"))) return null;
  return query;
}

/** Observed sticker price only; flagged anomalies and unknowns sort last. */
export function rankUnverifiedListings(listings: LiveListing[]): LiveListing[] {
  const suspicious = (l: LiveListing) =>
    l.notes.some((n) => /anomal|accessory|refurbished/i.test(n));
  return [...listings].sort(
    (a, b) =>
      Number(suspicious(a)) - Number(suspicious(b)) ||
      (a.price ?? Infinity) - (b.price ?? Infinity) ||
      a.title.localeCompare(b.title),
  );
}
