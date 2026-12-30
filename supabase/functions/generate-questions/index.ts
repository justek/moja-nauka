// AI exercise generator. Runs server-side so the model API key never
// reaches the browser. Requires the OPENAI_API_KEY edge function secret.
// Only administrators may call it: the public (anon) key also passes the
// platform's JWT check, so the caller's role is verified here.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

interface IncomingBody {
  sourceContent?: unknown;
  subjectLabel?: unknown;
  grade?: unknown;
}

const SYSTEM_PROMPT = `Jesteś generator ćwiczeń edukacyjnych dla dzieci ze szkoły podstawowej (klasy 1-3) w Polsce.
Tworzysz fiszki i pytania zamknięte WYŁĄCZNIE na podstawie dostarczonego materiału.
ZASADY ABSOLUTNE:
1. Nigdy nie wymyślaj faktów, słówek ani odpowiedzi, których nie ma w materiale.
2. Dla KAŻDEJ pary słów typu "słowo - tłumaczenie" utwórz dokładnie jedną fiszkę (typ "flashcard": prompt = słowo, correct_answer = tłumaczenie). Nie pomijaj żadnej pary — jeśli w materiale jest 15 par, utwórz 15 fiszek.
3. Dodatkowo dla każdej pary utwórz jedno pytanie zamknięte (typ "mcq") z 3 błędnymi opcjami zaczerpniętymi z tłumaczeń innych par z tego samego materiału. Każde pytanie zamknięte ma dokładnie 4 opcje, z których dokładnie jedna jest poprawna.
4. Dla notatek (tekstów niebędących parami słów) twórz pytania zamknięte sprawdzające zrozumienie treści.
5. W polu source_ref podaj fragment materiału źródłowego, z którego pochodzi ćwiczenie.
6. Język polski w poleceniach, dostosowany do dziecka w klasie 1-3.
7. Odpowiadaj WYŁĄCZNIE poprawnym JSON-em: {"questions":[{"type":"flashcard"|"mcq","prompt":"...","options":["...","...","...","..."],"correct_answer":"...","source_ref":"...","explanation":"..."}]}. Dla fiszek options = [] i explanation = "".
8. W polu explanation każdego pytania zamkniętego napisz jedno krótkie, proste zdanie wyjaśniające dziecku, dlaczego odpowiedź jest poprawna - tylko na podstawie materiału.
9. Nie powtarzaj pytań: każde pytanie musi sprawdzać co innego.`;

/** Projects have a new-style key dictionary, a legacy key, or both. */
function publicKey(): string | undefined {
  const keys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}");
  return keys.default ?? Deno.env.get("SUPABASE_ANON_KEY");
}

/** Ask the database, with the caller's own token, whether they are an admin. */
async function isAdmin(req: Request): Promise<boolean> {
  const authorization = req.headers.get("Authorization");
  const url = Deno.env.get("SUPABASE_URL");
  const apikey = publicKey();
  if (!authorization || !url || !apikey) return false;
  const res = await fetch(`${url}/rest/v1/rpc/is_admin`, {
    method: "POST",
    headers: { Authorization: authorization, apikey, "Content-Type": "application/json" },
    body: "{}",
  });
  return res.ok && (await res.json()) === true;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    if (!(await isAdmin(req))) {
      return json({ error: "Generowanie ćwiczeń wymaga zalogowania na konto administratora." }, 403);
    }

    const apiKey = Deno.env.get("OPENAI_API_KEY");
    if (!apiKey) {
      return json(
        { error: "Serwer AI nie jest skonfigurowany. Dodaj klucz API w ustawieniach funkcji." },
        503
      );
    }

    let body: IncomingBody;
    try {
      body = await req.json();
    } catch {
      return json({ error: "Nieprawidłowe żądanie." }, 400);
    }

    const sourceContent = typeof body.sourceContent === "string" ? body.sourceContent.trim() : "";
    const subjectLabel = typeof body.subjectLabel === "string" ? body.subjectLabel : "";
    const grade = typeof body.grade === "number" && body.grade >= 1 && body.grade <= 3 ? body.grade : 1;

    if (sourceContent.length < 10) {
      return json({ error: "Materiał jest zbyt krótki, aby generować ćwiczenia." }, 400);
    }
    if (sourceContent.length > 20000) {
      return json({ error: "Materiał jest zbyt długi (maksymalnie 20 000 znaków)." }, 400);
    }

    const userPrompt = `Przedmiot: ${subjectLabel}. Klasa: ${grade}.
Materiał źródłowy:
"""
${sourceContent}
"""`;

    const aiResponse = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userPrompt },
        ],
        temperature: 0.3,
        response_format: { type: "json_object" },
      }),
    });

    if (!aiResponse.ok) {
      const detail = await aiResponse.text().catch(() => "");
      console.error("OpenAI error", aiResponse.status, detail.slice(0, 500));
      let error = "Dostawca AI odrzucił żądanie. Spróbuj ponownie za chwilę.";
      if (aiResponse.status === 401) {
        error = "Klucz API jest nieprawidłowy. Sprawdź wartość OPENAI_API_KEY w ustawieniach sekretów i wklej pełny klucz zaczynający się od „sk-”.";
      } else if (aiResponse.status === 429) {
        error = detail.includes("insufficient_quota")
          ? "Konto OpenAI nie ma środków lub wyczerpał się limit. Uzupełnij płatność na platform.openai.com (Billing) i spróbuj ponownie."
          : "Dostawca AI chwilowo ogranicza żądania. Odczekaj chwilę i spróbuj ponownie.";
      } else if (aiResponse.status === 403) {
        error = "Klucz API nie ma dostępu do modelu. Sprawdź w panelu OpenAI, czy konto ma aktywną płatność.";
      }
      return json({ error }, 502);
    }

    const payload = await aiResponse.json();
    const content = payload?.choices?.[0]?.message?.content;
    if (typeof content !== "string") {
      return json({ error: "AI nie zwróciło treści ćwiczeń. Spróbuj ponownie." }, 502);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      return json({ error: "AI zwróciło nieprawidłowy format danych. Spróbuj ponownie." }, 502);
    }

    const questions = sanitizeQuestions(parsed, sourceContent);
    return json({ questions }, 200);
  } catch (err) {
    console.error("generate-questions failed", err);
    return json({ error: "Nieznany błąd serwera AI. Spróbuj ponownie." }, 500);
  }
});

function sanitizeQuestions(parsed: unknown, source: string): unknown[] {
  if (!parsed || typeof parsed !== "object") return [];
  const list = (parsed as { questions?: unknown }).questions;
  if (!Array.isArray(list)) return [];
  const sourceLower = source.toLowerCase();

  const out: unknown[] = [];
  const seen = new Set<string>();
  for (const q of list) {
    if (!q || typeof q !== "object") continue;
    const obj = q as Record<string, unknown>;
    const type = obj.type === "flashcard" || obj.type === "mcq" ? obj.type : null;
    const prompt = typeof obj.prompt === "string" ? obj.prompt.trim() : "";
    const correct = typeof obj.correct_answer === "string" ? obj.correct_answer.trim() : "";
    if (!type || !prompt || !correct) continue;

    const key = JSON.stringify([type, prompt.toLowerCase(), correct.toLowerCase()]);
    if (seen.has(key)) continue;

    let options: string[] = [];
    if (type === "mcq") {
      if (!Array.isArray(obj.options)) continue;
      options = obj.options
        .filter((o): o is string => typeof o === "string" && o.trim().length > 0)
        .map((o) => o.trim());
      if (options.length !== 4) continue;
      const unique = new Set(options.map((o) => o.toLowerCase()));
      if (unique.size !== 4 || !options.some((o) => o.toLowerCase() === correct.toLowerCase())) continue;
    }

    const ref = typeof obj.source_ref === "string" ? obj.source_ref.trim() : "";
    const sourceRef = ref && sourceLower.includes(ref.toLowerCase().slice(0, 60)) ? ref : null;

    const explanation = typeof obj.explanation === "string" ? obj.explanation.trim().slice(0, 300) : "";

    seen.add(key);
    out.push({ type, prompt, options, correct_answer: correct, source_ref: sourceRef, explanation });
  }
  return out.slice(0, 60);
}

function json(data: unknown, status: number): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
