// Client-safe parsing of raw material text and CSV/TSV files.
// Pure functions only — no Supabase, no React.

export interface ParsedItem {
  front: string;
  back: string;
}

export interface ParseResult {
  items: ParsedItem[];
  notes: string;
}

function isLikelyVocabularyRow(line: string): boolean {
  // e.g. "ball - piłka", "ball – piłka", "ball = piłka", "ball: piłka"
  const sep = line.search(/\s[-–—=:]\s|\t/);
  if (sep < 0) return false;
  const front = line.slice(0, sep).trim();
  const back = line.slice(sep + 1).trim();
  return front.length > 0 && back.length > 0;
}

/**
 * Split source material into structured pairs and unstructured notes.
 * Pairs use " - ", " – ", " = ", " : " or tab separators; every other
 * non-empty line stays in `notes` so AI never sees dropped context.
 */
export function parseMaterial(raw: string): ParseResult {
  const items: ParsedItem[] = [];
  const noteLines: string[] = [];

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const sepMatch = line.match(/^(.+?)\s+[-–—=:]\s+(.+)$|^(.+?)\t(.+)$/);
    if (sepMatch && isLikelyVocabularyRow(line)) {
      const front = (sepMatch[1] ?? sepMatch[3]).trim();
      const back = (sepMatch[2] ?? sepMatch[4]).trim();
      if (front && back) {
        items.push({ front, back });
        continue;
      }
    }
    noteLines.push(line);
  }

  return { items, notes: noteLines.join('\n') };
}

/**
 * Parse uploaded CSV/TSV text. Each row must have at least two columns:
 * front and back. A header row (front/back, EN/PL, słówko/znaczenie…) is skipped.
 */
export function parseDelimited(raw: string): { items: ParsedItem[]; errors: string[] } {
  const errors: string[] = [];
  const items: ParsedItem[] = [];
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const delimiter = raw.includes('\t') ? '\t' : ',';

  lines.forEach((line, index) => {
    const cols = line.split(delimiter).map((c) => c.trim().replace(/^"|"$/g, ''));
    if (cols.length < 2) {
      errors.push(`Wiersz ${index + 1}: oczekiwano 2 kolumn, znaleziono ${cols.length}.`);
      return;
    }
    const [front, back] = cols;
    if (index === 0 && /^(słówko|slowko|front|znaczenie|back|pl|en|tłumaczenie|tlumaczenie)$/i.test(front)) {
      return;
    }
    if (!front || !back) {
      errors.push(`Wiersz ${index + 1}: pusta pierwsza lub druga kolumna.`);
      return;
    }
    items.push({ front, back });
  });

  return { items, errors };
}
