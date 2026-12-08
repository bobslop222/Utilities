/**
 * Keyword- und Ausschluss-Abgleich. Wird bei jeder Abfrage neu berechnet,
 * damit Änderungen in den Einstellungen sofort für alle Jobs gelten.
 */

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Begriff als ganzes Wort (Unicode-fähig), Groß-/Kleinschreibung egal. */
function termRegex(term: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}])${escape(term.trim())}(?![\\p{L}\\p{N}])`, "iu");
}

export interface Matcher {
  keywords: { label: string; patterns: RegExp[] }[];
  excludes: { label: string; pattern: RegExp }[];
}

export function buildMatcher(keywords: string[], excludeTerms: string[]): Matcher {
  return {
    keywords: keywords
      .map((k) => k.split("|").map((p) => p.trim()).filter(Boolean))
      .filter((parts) => parts.length > 0)
      .map((parts) => ({ label: parts[0], patterns: parts.map(termRegex) })),
    excludes: excludeTerms.filter((t) => t.trim()).map((t) => ({ label: t.trim(), pattern: termRegex(t) })),
  };
}

export function matchKeywords(m: Matcher, text: string): string[] {
  return m.keywords.filter((k) => k.patterns.some((p) => p.test(text))).map((k) => k.label);
}

/** Ausschlussbegriffe werden nur im Titel gesucht (Beschreibungen erwähnen oft "Senior-Kollegen" o. Ä.). */
export function matchExcludes(m: Matcher, title: string): string[] {
  return m.excludes.filter((e) => e.pattern.test(title)).map((e) => e.label);
}
