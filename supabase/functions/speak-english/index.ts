// Native English pronunciation for learners. Device voices often ignore the
// requested language and read English with Polish phonetics, so English words
// are synthesised server-side instead. Requires the OPENAI_API_KEY secret.
//
// Students have no accounts, so this endpoint is public. Costs are bounded by
// reusing finished recordings and by a daily limit on new ones; past the limit
// the app falls back to the device's own voice.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const MAX_LEN = 300;
const MAX_NEW_PER_DAY = 300;
const MODEL = "gpt-4o-mini-tts";
const VOICE = "coral";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
// Projects have a new-style key dictionary, a legacy key, or both. New secret
// keys are not JWTs and may only be sent in the `apikey` header.
const serviceKey: string =
  JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default ??
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const serviceHeaders: Record<string, string> = serviceKey.startsWith("eyJ")
  ? { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }
  : { apikey: serviceKey };

async function recordingUrl(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${MODEL}|${VOICE}|${text.toLowerCase()}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const name = Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${supabaseUrl}/storage/v1/object/tts-cache/${name}.mp3`;
}

/** False when today's limit is used up or the counter cannot be reached. */
async function claimSlot(): Promise<boolean> {
  const res = await fetch(`${supabaseUrl}/rest/v1/rpc/claim_tts_slot`, {
    method: "POST",
    headers: { ...serviceHeaders, "Content-Type": "application/json" },
    body: JSON.stringify({ p_limit: MAX_NEW_PER_DAY }),
  });
  if (!res.ok) {
    console.error("claim_tts_slot failed", res.status, await res.text());
    return false;
  }
  return (await res.json()) === true;
}

function mp3(audio: ArrayBuffer): Response {
  return new Response(audio, {
    status: 200,
    headers: {
      ...corsHeaders,
      "Content-Type": "audio/mpeg",
      "Cache-Control": "public, max-age=604800",
    },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

    const apiKey = Deno.env.get("OPENAI_API_KEY");
    if (!apiKey) return json({ error: "TTS not configured" }, 503);

    let body: { text?: unknown };
    try {
      body = await req.json();
    } catch {
      return json({ error: "Invalid JSON" }, 400);
    }
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (!text || text.length > MAX_LEN) return json({ error: "Invalid text" }, 400);

    const url = await recordingUrl(text);
    const cached = await fetch(url, { headers: serviceHeaders });
    if (cached.ok) return mp3(await cached.arrayBuffer());
    await cached.body?.cancel();

    if (!(await claimSlot())) return json({ error: "Daily limit reached" }, 429);

    const upstream = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        voice: VOICE,
        input: text,
        instructions:
          "You are an English teacher for young children. Read the text exactly as written in clear, natural British English, slightly slowly. Never use a Polish accent.",
        response_format: "mp3",
      }),
    });

    if (!upstream.ok) {
      console.error("OpenAI TTS failed", upstream.status, await upstream.text());
      return json({ error: "TTS failed" }, 502);
    }

    const audio = await upstream.arrayBuffer();
    const stored = await fetch(url, {
      method: "POST",
      headers: { ...serviceHeaders, "Content-Type": "audio/mpeg", "x-upsert": "true" },
      body: audio,
    });
    if (!stored.ok) console.error("Saving recording failed", stored.status, await stored.text());
    return mp3(audio);
  } catch (err) {
    console.error(err);
    return json({ error: "Internal error" }, 500);
  }
});

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
