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

// Tried in order: a separator with spaces on both sides ("ball - piłka") wins
// over a tab, then over a dash with a space on one side only ("doll- lalka",
// "watch –zegarek"). Dashes inside words ("T-shirt") and negative numbers
// ("bywa -5 stopni") are not separators.
const PAIR_PATTERNS = [
  /^(.+?)\s+[-–—=:]\s+(.+)$/,
  /^(.+?)\t(.+)$/,
  /^(.*?[\p{L}\p{N})!?.])(?:[-–—]\s+|\s+[-–—](?![\d\s]))(.+)$/u,
];

function parsePair(line: string): ParsedItem | null {
  for (const pattern of PAIR_PATTERNS) {
    const m = line.match(pattern);
    const front = m?.[1].trim();
    const back = m?.[2].trim();
    if (front && back) return { front, back };
  }
  return null;
}

/**
 * Split source material into structured pairs and unstructured notes.
 * Pairs use " - ", " – ", " = ", " : " or tab separators (a dash may miss the
 * space on one side); every other
 * non-empty line stays in `notes` so AI never sees dropped context.
 */
export function parseMaterial(raw: string): ParseResult {
  const items: ParsedItem[] = [];
  const noteLines: string[] = [];

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const pair = parsePair(line);
    if (pair) items.push(pair);
    else noteLines.push(line);
  }

  return { items, notes: noteLines.join('\n') };
}

export interface ItemSyncPlan {
  /** Rows to write: new pairs without an id, changed pairs with their id. */
  insert: (ParsedItem & { position: number })[];
  update: (ParsedItem & { id: string; position: number })[];
  removeIds: string[];
}

/** Compare stored word pairs with the material so the stored list mirrors it. */
export function planItemSync(
  existing: (ParsedItem & { id: string; position: number })[],
  parsed: ParsedItem[]
): ItemSyncPlan {
  const key = (s: string) => s.trim().toLowerCase();
  const stored = new Map<string, (typeof existing)[number]>();
  const removeIds: string[] = [];
  for (const item of existing) {
    if (stored.has(key(item.front))) removeIds.push(item.id);
    else stored.set(key(item.front), item);
  }

  const plan: ItemSyncPlan = { insert: [], update: [], removeIds };
  const seen = new Set<string>();
  for (const { front, back } of parsed) {
    if (seen.has(key(front))) continue;
    const position = seen.size;
    seen.add(key(front));
    const old = stored.get(key(front));
    if (!old) plan.insert.push({ front, back, position });
    else if (old.front !== front || old.back !== back || old.position !== position) {
      plan.update.push({ id: old.id, front, back, position });
    }
  }
  for (const [k, item] of stored) if (!seen.has(k)) removeIds.push(item.id);
  return plan;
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
