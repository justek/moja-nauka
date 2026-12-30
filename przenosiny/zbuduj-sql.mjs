// Składa nowa-baza.sql: struktura z supabase/migrations (bez danych
// przykładowych) + treści z kopia-tresci.json. Niczego nigdzie nie wysyła.
//   node przenosiny/zbuduj-sql.mjs
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const here = new URL('./', import.meta.url);
const dir = new URL('../supabase/migrations/', here);
const { tables } = JSON.parse(readFileSync(new URL('kopia-tresci.json', here), 'utf8'));
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();

const SEED = '-- Seed demo data';
const structure = files.map((f, i) => {
  let sql = readFileSync(new URL(f, dir), 'utf8');
  if (i === 0) {
    if (!sql.includes(SEED)) throw new Error('Nie znaleziono początku danych przykładowych.');
    sql = sql.slice(0, sql.indexOf(SEED));
  }
  return `-- ===== ${f}\n${sql.trim()}\n`;
});

const order = ['topics', 'knowledge_items', 'questions', 'learning_activities'];
const data = order.map((t) => {
  const json = JSON.stringify(tables[t]);
  if (json.includes('$kopia$')) throw new Error('Niedozwolony znacznik w treści.');
  return `INSERT INTO public.${t} SELECT * FROM jsonb_populate_recordset(NULL::public.${t}, $kopia$${json}$kopia$::jsonb);\n`;
});

const history = files
  .map((f) => f.match(/^(\d+)_(.*)\.sql$/))
  .map(([, version, name]) => `('${version}', '${name}')`)
  .join(',\n  ');

const out = `-- Nowa baza dla Strefy Nauki. Wklej całość do SQL Editor w NOWYM, pustym projekcie.
BEGIN;

DO $$ BEGIN
  IF to_regclass('public.topics') IS NOT NULL THEN
    RAISE EXCEPTION 'Ta baza zawiera już tabele aplikacji. Skrypt jest tylko dla nowego, pustego projektu.';
  END IF;
END $$;

${structure.join('\n')}
-- ===== Treści
${data.join('')}
-- ===== Historia migracji, żeby narzędzia Supabase nie uruchamiały ich ponownie
CREATE SCHEMA IF NOT EXISTS supabase_migrations;
CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (version text NOT NULL PRIMARY KEY);
ALTER TABLE supabase_migrations.schema_migrations ADD COLUMN IF NOT EXISTS statements text[];
ALTER TABLE supabase_migrations.schema_migrations ADD COLUMN IF NOT EXISTS name text;
INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES
  ${history};

COMMIT;

-- Oczekiwany wynik: ${order.map((t) => tables[t].length).join(', ')}
SELECT
${order.map((t) => `  (SELECT count(*) FROM public.${t}) AS ${t}`).join(',\n')};
`;
writeFileSync(new URL('nowa-baza.sql', here), out);
console.log(`nowa-baza.sql: ${Math.round(out.length / 1024)} kB, ${files.length} migracji`);
