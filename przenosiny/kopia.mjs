// Kopia treści ze starej bazy (adres i klucz z pliku .env). Tylko odczyt.
//   node przenosiny/kopia.mjs            – opublikowane tematy
//   node przenosiny/kopia.mjs --login    – także szkice (pyta o konto z /admin)
// Hasło służy wyłącznie do zalogowania i nie jest nigdzie zapisywane.
import { readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';

const here = new URL('./', import.meta.url);
const env = Object.fromEntries(
  readFileSync(new URL('../.env', here), 'utf8')
    .split('\n')
    .filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()])
);
const url = env.VITE_SUPABASE_URL;
const key = env.VITE_SUPABASE_ANON_KEY;
const TABLES = ['topics', 'knowledge_items', 'questions', 'learning_activities'];

async function login() {
  let muted = false;
  const output = new Writable({
    write(chunk, _enc, done) {
      if (!muted) process.stdout.write(chunk);
      done();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  const email = await rl.question('E-mail do /admin: ');
  process.stdout.write('Hasło (nie będzie widoczne): ');
  muted = true;
  const password = await rl.question('');
  rl.close();
  process.stdout.write('\n');
  const res = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email.trim(), password }),
  });
  if (!res.ok) throw new Error('Logowanie nie powiodło się. Sprawdź e-mail i hasło.');
  return (await res.json()).access_token;
}

async function readTable(table, token) {
  const rows = [];
  for (;;) {
    const res = await fetch(`${url}/rest/v1/${table}?select=*&order=id&limit=500&offset=${rows.length}`, {
      headers: { apikey: key, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    if (!res.ok) throw new Error(`Nie udało się odczytać tabeli ${table} (kod ${res.status}).`);
    const page = await res.json();
    rows.push(...page);
    if (page.length < 500) return rows;
  }
}

try {
  const withDrafts = process.argv.includes('--login');
  const token = withDrafts ? await login() : null;
  const tables = Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await readTable(t, token)])));
  const file = new URL('kopia-tresci.json', here);
  writeFileSync(file, JSON.stringify({ created_at: new Date().toISOString(), with_drafts: withDrafts, tables }, null, 2) + '\n');
  for (const t of TABLES) console.log(`${t}: ${tables[t].length}`);
  for (const t of tables.topics) console.log(`- ${t.title} (${t.is_published ? 'opublikowany' : 'szkic'})`);
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
