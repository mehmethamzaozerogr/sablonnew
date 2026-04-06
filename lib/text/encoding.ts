const MOJIBAKE_REPLACEMENTS = [
  ["Ãƒâ€¡", "Ç"],
  ["ÃƒÂ‡", "Ç"],
  ["Ãƒâ€“", "Ö"],
  ["ÃƒÅ“", "Ü"],
  ["ÃƒÂ§", "ç"],
  ["ÃƒÂ¶", "ö"],
  ["ÃƒÂ¼", "ü"],
  ["Ã„Â°", "İ"],
  ["Ã„Â±", "ı"],
  ["Ã„Åž", "Ğ"],
  ["Ã„Å¸", "ğ"],
  ["Ã…Åž", "Ş"],
  ["Ã…Å¸", "ş"],
  ["Ã‡", "Ç"],
  ["Ã§", "ç"],
  ["Ã–", "Ö"],
  ["Ã¶", "ö"],
  ["Ãœ", "Ü"],
  ["Ã¼", "ü"],
  ["Ä°", "İ"],
  ["Ä±", "ı"],
  ["Äž", "Ğ"],
  ["ÄŸ", "ğ"],
  ["Åž", "Ş"],
  ["ÅŸ", "ş"],
  ["Ã¢â€ â€™", "→"],
  ["Ã¢â‚¬â€", "—"],
  ["â†’", "→"],
  ["â€¦", "…"],
  ["â€”", "—"],
  ["â€“", "–"],
  ["â€˜", "‘"],
  ["â€™", "’"],
  ["â€œ", "“"],
  ["â€", "”"],
  ["Â·", "·"],
  ["â”€", "─"],
  ["Â", ""],
] as const;

const LIKELY_MOJIBAKE_PATTERN = /Ã.|Ä.|Å.|â.|Â·|Ã¢/u;

export function hasLikelyMojibake(value: string) {
  return LIKELY_MOJIBAKE_PATTERN.test(value);
}

export function normalizeMojibakeText(value: string) {
  let normalized = value.normalize("NFC");

  for (let index = 0; index < 4; index += 1) {
    let next = normalized;

    for (const [source, target] of MOJIBAKE_REPLACEMENTS) {
      next = next.replaceAll(source, target);
    }

    if (next === normalized) {
      break;
    }

    normalized = next.normalize("NFC");
  }

  return normalized;
}

export function normalizeTextTree<T>(value: T): T {
  if (typeof value === "string") {
    return normalizeMojibakeText(value) as T;
  }

  if (Array.isArray(value)) {
    return value.map((item) => normalizeTextTree(item)) as T;
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, nestedValue]) => [key, normalizeTextTree(nestedValue)]),
    ) as T;
  }

  return value;
}
