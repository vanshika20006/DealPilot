import type { LiveListing } from "./types";

export function normalizeHostedQuery(value: string): string | null {
  const query = value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  if (query.length < 3 || query.length > 140 || !/[\p{L}]/u.test(query)) return null;
  if (/https?:|www\.|@|\b\d{10,}\b|\b(?:password|api[ _-]?key|secret|token)\b/i.test(query))
    return null;
  if (!/^[\p{L}\p{N} .,'’()\-+&₹%:]+$/u.test(query.replaceAll("/", "-"))) return null;
  return query;
}

/** Deduplicate exact merchant/title/price snippets; exclude explicit incompatible storage,
 * keep unknown variant with honest warning, then sort by observed price. */
function storageTokens(text: string): string[] {
  return Array.from(text.matchAll(/\b(?:64|128|256|512|1024|2048)\s*GB\b|\b[12]\s*TB\b/gi), (m) =>
    m[0].replace(/\s/g, "").toUpperCase().replace("1024GB", "1TB").replace("2048GB", "2TB"),
  );
}
export function rankUnverifiedListings(listings: LiveListing[], query?: string): LiveListing[] {
  const requested = Array.from(new Set(storageTokens(query ?? "")));
  const seen = new Set<string>();
  const rows = listings.flatMap((listing) => {
    const storage = storageTokens(listing.variant ?? listing.title);
    if (requested.length === 1 && storage.length && !storage.includes(requested[0]!)) return [];
    const key = JSON.stringify([
      listing.merchant.toLowerCase().trim(),
      listing.title.toLowerCase().trim().replace(/\s+/g, " "),
      listing.price,
    ]);
    if (seen.has(key)) return [];
    seen.add(key);
    if (requested.length === 1 && !storage.length) {
      const note =
        "Requested storage unconfirmed: verify " + requested[0] + " with merchant before checkout.";
      return [
        {
          ...listing,
          notes: listing.notes.includes(note) ? listing.notes : [...listing.notes, note],
        },
      ];
    }
    return [listing];
  });
  const suspicious = (l: LiveListing) =>
    l.notes.some((n) => /anomal|accessory|refurbished|requested storage unconfirmed/i.test(n));
  return rows.sort(
    (a, b) =>
      Number(suspicious(a)) - Number(suspicious(b)) ||
      (a.price ?? Infinity) - (b.price ?? Infinity) ||
      a.title.localeCompare(b.title),
  );
}
