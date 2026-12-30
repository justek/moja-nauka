// Text-to-Speech: service built on the browser Web Speech API (speechSynthesis)
// + React integration (context, settings, SpeakerButton, admin tester).
// English segments are played as server-generated native audio, because many
// devices ignore the requested voice and read English with Polish phonetics.
// The device English voice is only a fallback when that audio is unavailable.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ChevronDown, Gauge, Pause, Volume2, VolumeX, AlertCircle, RefreshCw } from 'lucide-react';
import type { Subject } from '@/lib/types';

// ─── Types & settings ───────────────────────────────────────────────────────

export type SpeechLang = 'pl-PL' | 'en-GB' | 'en-US';

export interface SpeechSegment {
  text: string;
  lang: SpeechLang;
}

// Common English words that appear in primary-school sentences but aren't
// vocabulary items. Used by looksEnglish() to detect fully-English text.
const COMMON_EN_WORDS = new Set([
  'i', 'you', 'he', 'she', 'it', 'we', 'they', 'me', 'him', 'her', 'us', 'them',
  'my', 'your', 'his', 'its', 'our', 'their',
  'a', 'an', 'the',
  'am', 'is', 'are', 'was', 'were', 'be', 'been',
  'have', 'has', 'had', 'do', 'does', 'did', 'will', 'can', 'cannot', "can't",
  'this', 'that', 'these', 'those',
  'and', 'or', 'but', 'not', 'no',
  'red', 'blue', 'green', 'yellow', 'black', 'white', 'orange', 'pink', 'big', 'small',
  'yes', 'no', 'hello', 'hi', 'bye',
  'what', 'who', 'where', 'when', 'why', 'how',
  'go', 'goes', 'going', 'went', 'see', 'sees', 'saw', 'say', 'says', 'said',
  'like', 'likes', 'want', 'wants', 'play', 'plays', 'get', 'gets',
]);

// Polish diacritical chars that almost never appear in English text.
const PL_DIACRITIC = /[ąćęłńóśźż]/i;

/**
 * Heuristic: does this text look like English rather than Polish?
 * Returns true if the text contains Polish diacritical chars → definitely Polish.
 * Otherwise checks if a majority of significant words are English-like.
 */
export function looksEnglish(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (PL_DIACRITIC.test(trimmed)) return false;
  const words = trimmed.split(/[^A-Za-z]+/).filter((w) => w.length > 0);
  if (words.length === 0) return false;
  let enScore = 0;
  for (const w of words) {
    const lw = w.toLowerCase();
    if (COMMON_EN_WORDS.has(lw)) enScore += 2;
    // ASCII-only words without diacritics — likely English in an English subject
    else if (/^[a-z]+$/i.test(w)) enScore += 1;
  }
  // If most words score as English, treat the whole text as English.
  return enScore >= words.length;
}

export interface TtsSettings {
  readInstructions: boolean;
  speakEnglish: boolean;
  autoRead: boolean;
  rate: 0.7 | 0.85 | 1.0;
  /** Manually selected English voice (stored as voiceURI). Empty = auto-select. */
  preferredEnVoiceURI: string;
}

export const DEFAULT_TTS_SETTINGS: TtsSettings = {
  readInstructions: true,
  speakEnglish: true,
  autoRead: false,
  rate: 1.0,
  preferredEnVoiceURI: '',
};

export const TTS_RATE_OPTIONS: Array<{ value: TtsSettings['rate']; label: string }> = [
  { value: 0.7, label: '0,7× wolniej' },
  { value: 0.85, label: '0,85×' },
  { value: 1.0, label: '1,0× normalnie' },
];

const SETTINGS_KEY = 'strefa_tts_settings';

export function loadStoredSettings(): TtsSettings | null {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TtsSettings>;
    return { ...DEFAULT_TTS_SETTINGS, ...parsed };
  } catch {
    return null;
  }
}

export function storeSettings(s: TtsSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* ignore quota / privacy errors */
  }
}

// ─── Language helpers ───────────────────────────────────────────────────────

/** Which speech language a flashcard/matching side uses for a given subject.
 * For the English subject, detects the language of the actual text rather than
 * blindly assuming front=English, back=Polish — some flashcards are reversed. */
export function langForSide(subject: Subject | undefined, side: 'front' | 'back'): SpeechLang {
  if (subject === 'jezyk_angielski') {
    return side === 'front' ? 'en-GB' : 'pl-PL';
  }
  return 'pl-PL';
}

/** Detect the speech language for a text, considering the subject context.
 * For the English subject, uses looksEnglish() to detect whether a flashcard
 * side or matching item is English or Polish, rather than assuming by side. */
export function detectLang(text: string, subject: Subject | undefined): SpeechLang {
  if (subject !== 'jezyk_angielski') return 'pl-PL';
  return looksEnglish(text) ? 'en-GB' : 'pl-PL';
}

/** Base (instruction) language for a subject — Polish for all current subjects. */
export function baseLangForSubject(subject?: Subject): SpeechLang {
  void subject;
  return 'pl-PL';
}

/**
 * Split mixed-language text into language-tagged speech segments.
 * Known English words (from the topic vocabulary) are spoken with an English
 * voice; everything else uses the base language. Words never get translated.
 */
export function segmentMixed(
  text: string,
  englishVocab: ReadonlySet<string>,
  baseLang: SpeechLang,
): SpeechSegment[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  // If the entire text looks like English (no Polish diacritics, mostly
  // English/common words), speak it all with an English voice instead of
  // splitting word-by-word. This handles full sentences like "I have a ball."
  if (baseLang === 'pl-PL' && looksEnglish(trimmed)) {
    return [{ text: trimmed, lang: 'en-GB' }];
  }

  if (englishVocab.size === 0) return [{ text: trimmed, lang: baseLang }];

  const escaped = [...englishVocab]
    .filter((w) => w.trim().length > 0)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (escaped.length === 0) return [{ text: trimmed, lang: baseLang }];

  const pattern = new RegExp(`(?<![A-Za-z])(${escaped.join('|')})(?![A-Za-z])`, 'gi');
  const segments: SpeechSegment[] = [];
  let lastIdx = 0;
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(trimmed)) !== null) {
    const before = trimmed.slice(lastIdx, m.index);
    if (before) segments.push({ text: before, lang: baseLang });
    segments.push({ text: m[0], lang: 'en-GB' });
    lastIdx = m.index + m[0].length;
    if (m.index === pattern.lastIndex) pattern.lastIndex++;
  }
  const tail = trimmed.slice(lastIdx);
  if (tail) segments.push({ text: tail, lang: baseLang });
  return segments.length > 0 ? mergeAdjacent(segments) : [{ text: trimmed, lang: baseLang }];
}

/** Split a "front – back" pair statement into two language-tagged segments.
 * Each part is language-detected independently so reversed pairs work. */
export function segmentPairStatement(
  text: string,
  frontLang: SpeechLang,
  backLang: SpeechLang,
): SpeechSegment[] {
  const parts = text.split(/\s+[–-]\s+/);
  if (parts.length === 2) {
    return [
      { text: parts[0].trim(), lang: looksEnglish(parts[0]) ? 'en-GB' : frontLang },
      { text: parts[1].trim(), lang: looksEnglish(parts[1]) ? 'en-GB' : backLang },
    ].filter((s) => s.text.length > 0);
  }
  return [{ text: text.trim(), lang: looksEnglish(text) ? 'en-GB' : frontLang }];
}

function mergeAdjacent(segs: SpeechSegment[]): SpeechSegment[] {
  const out: SpeechSegment[] = [];
  for (const s of segs) {
    const last = out[out.length - 1];
    if (last && last.lang === s.lang) last.text += s.text;
    else out.push({ ...s });
  }
  return out;
}

// ─── Voice matching ─────────────────────────────────────────────────────────

export interface ResolvedVoice {
  voice: SpeechSynthesisVoice | null;
  lang: SpeechLang;
  fellBack: boolean;
}

const EN_GB_HINTS = ['en-GB', 'en_GB', 'Google UK English Female', 'Google UK English Male', 'Daniel', 'Martha', 'Serena'];
const EN_US_HINTS = ['en-US', 'en_US', 'Google US English', 'Samantha', 'Alex', 'Karen'];

/** Pick the best available voice for a language, preferring en-GB over en-US.
 * NEVER falls back to a Polish voice for English text — if no English voice
 * is available, returns voice=null so the caller can skip the segment and
 * warn the user instead of mispronouncing with a Polish voice.
 *
 * If preferredVoiceURI is set and matches an English voice, that voice is used
 * for ALL English segments regardless of en-GB vs en-US distinction. */
export function resolveVoice(
  voices: SpeechSynthesisVoice[],
  lang: SpeechLang,
  preferredEnVoiceURI?: string,
): ResolvedVoice {
  if (voices.length === 0) return { voice: null, lang, fellBack: true };

  const byLangPrefix = (prefix: string) => voices.filter((v) => v.lang.toLowerCase().startsWith(prefix.toLowerCase()));
  const byNameHints = (hints: string[]) =>
    voices.filter((v) => hints.some((h) => v.name.toLowerCase().includes(h.toLowerCase())));

  // If the admin manually selected an English voice, use it for all English segments.
  if (preferredEnVoiceURI && (lang === 'en-GB' || lang === 'en-US')) {
    const preferred = voices.find((v) => v.voiceURI === preferredEnVoiceURI);
    if (preferred) {
      return { voice: preferred, lang, fellBack: false };
    }
  }

  if (lang === 'en-GB') {
    let candidates = byLangPrefix('en-GB').length > 0 ? byLangPrefix('en-GB') : byNameHints(EN_GB_HINTS);
    if (candidates.length === 0) candidates = byLangPrefix('en-US');
    if (candidates.length === 0) candidates = byNameHints(EN_US_HINTS);
    if (candidates.length === 0) candidates = byLangPrefix('en');
    if (candidates.length === 0) return { voice: null, lang: 'en-GB', fellBack: true };
    const v = candidates[0];
    const fellBack = !v.lang.toLowerCase().startsWith('en-gb');
    return { voice: v, lang: fellBack ? 'en-US' : 'en-GB', fellBack };
  }
  if (lang === 'en-US') {
    let candidates = byLangPrefix('en-US').length > 0 ? byLangPrefix('en-US') : byNameHints(EN_US_HINTS);
    if (candidates.length === 0) candidates = byLangPrefix('en');
    // NEVER fall back to pl-PL for English — return null instead.
    if (candidates.length === 0) return { voice: null, lang: 'en-US', fellBack: true };
    const v = candidates[0];
    const fellBack = !v.lang.toLowerCase().startsWith('en-us');
    return { voice: v, lang: fellBack ? 'en-GB' : 'en-US', fellBack };
  }
  // pl-PL
  let candidates = byLangPrefix('pl');
  if (candidates.length === 0) candidates = voices.filter((v) => v.lang.toLowerCase().startsWith('pl'));
  if (candidates.length === 0) {
    return { voice: voices[0] ?? null, lang: 'pl-PL', fellBack: true };
  }
  return { voice: candidates[0], lang: 'pl-PL', fellBack: false };
}

// ─── Service ─────────────────────────────────────────────────────────────────

type StateListener = (speaking: boolean) => void;

/** New publishable keys go only in `apikey`; legacy JWT keys also as a bearer token. */
export function publicKeyHeaders(key: string): Record<string, string> {
  return key.startsWith('eyJ') ? { apikey: key, Authorization: `Bearer ${key}` } : { apikey: key };
}

const SPEAK_ENGLISH_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/speak-english`;
const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';

export interface UtteranceLogEntry {
  text: string;
  requestedLang: SpeechLang;
  actualLang: string;
  voiceName: string;
  voiceLang: string;
  voiceURI: string;
  timestamp: number;
}

export class TextToSpeechService {
  private supported: boolean;
  private voices: SpeechSynthesisVoice[] = [];
  private voicesReady = false;
  private listeners = new Set<StateListener>();
  private fallbackWarnings = new Set<SpeechLang>();
  private settings: TtsSettings;
  private utteranceLog: UtteranceLogEntry[] = [];
  private logListeners = new Set<() => void>();
  private generation = 0;
  private playing = false;
  private abortCurrent: (() => void) | null = null;
  private audio: HTMLAudioElement | null = typeof Audio !== 'undefined' ? new Audio() : null;
  private audioUnlocked = false;
  private audioCache = new Map<string, Promise<string | null>>();

  constructor() {
    this.supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
    this.settings = { ...DEFAULT_TTS_SETTINGS };
    if (this.supported) {
      this.refreshVoices();
      window.speechSynthesis.addEventListener('voiceschanged', this.handleVoicesChanged);
    }
  }

  isSupported(): boolean {
    return this.supported;
  }

  getSettings(): TtsSettings {
    return { ...this.settings };
  }

  setSettings(patch: Partial<TtsSettings>): void {
    this.settings = { ...this.settings, ...patch };
  }

  getVoices(): SpeechSynthesisVoice[] {
    return this.voices;
  }

  /** Re-poll voices from the browser (used by the diagnostics refresh button). */
  refreshVoicesPublic(): void {
    this.refreshVoices();
  }

  areVoicesReady(): boolean {
    return this.voicesReady;
  }

  consumeFallbackWarnings(): SpeechLang[] {
    const out = [...this.fallbackWarnings];
    this.fallbackWarnings.clear();
    return out;
  }

  onStateChange(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(speaking: boolean) {
    for (const l of this.listeners) l(speaking);
  }

  private handleVoicesChanged = () => this.refreshVoices();

  private refreshVoices() {
    if (!this.supported) return;
    const v = window.speechSynthesis.getVoices();
    if (v.length > 0) {
      this.voices = v;
      this.voicesReady = true;
    }
  }

  /** Wait for voices to be loaded. Resolves immediately if already ready. */
  private waitForVoices(timeoutMs = 1500): Promise<void> {
    if (this.voicesReady) return Promise.resolve();
    return new Promise((resolve) => {
      const check = () => {
        // Re-poll getVoices() — Chrome sometimes populates only on second call.
        this.refreshVoices();
        if (this.voicesReady) {
          resolve();
          return;
        }
        window.speechSynthesis.getVoices(); // poke the browser
      };
      check();
      const timer = setTimeout(() => {
        this.refreshVoices();
        resolve(); // resolve even if still empty — speak() will handle null voices
      }, timeoutMs);
      const handler = () => {
        this.refreshVoices();
        if (this.voicesReady) {
          clearTimeout(timer);
          window.speechSynthesis.removeEventListener('voiceschanged', handler);
          resolve();
        }
      };
      window.speechSynthesis.addEventListener('voiceschanged', handler);
    });
  }

  /** True if a voice exists for the given language. */
  hasVoiceForLang(lang: SpeechLang): boolean {
    if (lang === 'pl-PL') return this.voices.some((v) => v.lang.toLowerCase().startsWith('pl'));
    return this.voices.some((v) => v.lang.toLowerCase().startsWith('en'));
  }

  getUtteranceLog(): UtteranceLogEntry[] {
    return [...this.utteranceLog];
  }

  clearUtteranceLog(): void {
    this.utteranceLog = [];
    for (const l of this.logListeners) l();
  }

  onLogChange(listener: () => void): () => void {
    this.logListeners.add(listener);
    return () => this.logListeners.delete(listener);
  }

  isSpeaking(): boolean {
    return this.playing;
  }

  cancel(): void {
    if (!this.supported) return;
    this.stopPlayback();
    this.emit(false);
  }

  private stopPlayback(): void {
    this.generation++;
    this.playing = false;
    window.speechSynthesis.cancel();
    if (this.audio) this.audio.pause();
    const abort = this.abortCurrent;
    this.abortCurrent = null;
    abort?.();
  }

  speak(segments: SpeechSegment[], opts?: { rate?: number }): void {
    if (!this.supported) return;
    this.stopPlayback();
    const rate = opts?.rate ?? this.settings.rate;
    const filtered = (this.settings.speakEnglish
      ? segments
      : segments.filter((s) => !s.lang.startsWith('en'))
    ).filter((s) => s.text.trim());
    if (filtered.length === 0) return;

    // Must run inside the click so mobile browsers allow later audio playback.
    this.unlockAudio();
    for (const s of filtered) if (s.lang.startsWith('en')) void this.fetchEnglishAudio(s.text);

    const gen = this.generation;
    this.playing = true;
    this.emit(true);
    this.waitForVoices()
      .then(() => this.playSequence(filtered, rate, gen))
      .finally(() => {
        if (gen === this.generation) {
          this.playing = false;
          this.emit(false);
        }
      });
  }

  private async playSequence(segments: SpeechSegment[], rate: number, gen: number): Promise<void> {
    for (const seg of segments) {
      if (gen !== this.generation) return;
      if (seg.lang.startsWith('en')) {
        const url = await this.fetchEnglishAudio(seg.text);
        if (gen !== this.generation) return;
        if (url) {
          this.logUtterance({
            text: seg.text,
            requestedLang: seg.lang,
            actualLang: 'en-GB',
            voiceName: 'Lektor online (angielski)',
            voiceLang: 'en-GB',
            voiceURI: 'online',
            timestamp: Date.now(),
          });
          if (await this.playAudio(url, rate)) continue;
          if (gen !== this.generation) return;
        }
      }
      await this.speakWithDevice(seg, rate);
    }
  }

  private unlockAudio(): void {
    if (this.audioUnlocked || !this.audio) return;
    this.audioUnlocked = true;
    this.audio.src = SILENT_WAV;
    this.audio.play().catch((e: unknown) => {
      if (e instanceof DOMException && e.name === 'NotAllowedError') this.audioUnlocked = false;
    });
  }

  private fetchEnglishAudio(text: string): Promise<string | null> {
    const key = text.trim().toLowerCase();
    const cached = this.audioCache.get(key);
    if (cached) return cached;
    const p = fetch(SPEAK_ENGLISH_URL, {
      method: 'POST',
      headers: { ...publicKeyHeaders(import.meta.env.VITE_SUPABASE_ANON_KEY), 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: text.trim() }),
    })
      .then(async (res) => {
        const type = res.headers.get('content-type') ?? '';
        if (!res.ok || !type.startsWith('audio/')) return null;
        return URL.createObjectURL(await res.blob());
      })
      .catch(() => null);
    this.audioCache.set(key, p);
    p.then((url) => {
      if (!url) this.audioCache.delete(key);
    });
    return p;
  }

  /** Resolves true when the clip played to the end, false if it could not play. */
  private playAudio(url: string, rate: number): Promise<boolean> {
    const a = this.audio;
    if (!a) return Promise.resolve(false);
    return new Promise((resolve) => {
      const done = (ok: boolean) => {
        a.onended = null;
        a.onerror = null;
        this.abortCurrent = null;
        resolve(ok);
      };
      this.abortCurrent = () => done(true);
      a.onended = () => done(true);
      a.onerror = () => done(false);
      a.src = url;
      a.playbackRate = Math.min(2, Math.max(0.5, rate));
      a.play().catch(() => done(false));
    });
  }

  private speakWithDevice(seg: SpeechSegment, rate: number): Promise<void> {
    const resolved = resolveVoice(this.voices, seg.lang, this.settings.preferredEnVoiceURI);

    // Never let the browser read English with its default (Polish) voice.
    if (!resolved.voice && seg.lang.startsWith('en')) {
      this.fallbackWarnings.add(seg.lang);
      console.warn(`[TTS] No English voice for "${seg.text}" (lang=${seg.lang}). Skipping.`);
      return Promise.resolve();
    }
    if (resolved.fellBack) this.fallbackWarnings.add(seg.lang);

    const u = new SpeechSynthesisUtterance(seg.text);
    u.lang = resolved.lang;
    if (resolved.voice) u.voice = resolved.voice;
    u.rate = rate;

    this.logUtterance({
      text: seg.text,
      requestedLang: seg.lang,
      actualLang: resolved.lang,
      voiceName: resolved.voice?.name ?? '(default)',
      voiceLang: resolved.voice?.lang ?? '(none)',
      voiceURI: resolved.voice?.voiceURI ?? '(none)',
      timestamp: Date.now(),
    });

    return new Promise((resolve) => {
      const done = () => {
        this.abortCurrent = null;
        resolve();
      };
      this.abortCurrent = done;
      u.onend = done;
      u.onerror = done;
      window.speechSynthesis.speak(u);
    });
  }

  private logUtterance(entry: UtteranceLogEntry): void {
    this.utteranceLog.push(entry);
    if (this.utteranceLog.length > 20) this.utteranceLog.shift();
    for (const l of this.logListeners) l();
    console.info(`[TTS] speak: text="${entry.text}" lang=${entry.requestedLang} -> voice=${entry.voiceName} (${entry.voiceLang})`);
  }

  speakText(text: string, lang: SpeechLang, opts?: { rate?: number }): void {
    this.speak([{ text, lang }], opts);
  }

  /** Resolve the voice that WOULD be used for a language, without speaking. */
  previewVoiceFor(lang: SpeechLang): { voice: SpeechSynthesisVoice | null; lang: SpeechLang } {
    const resolved = resolveVoice(this.voices, lang, this.settings.preferredEnVoiceURI);
    return { voice: resolved.voice, lang: resolved.lang };
  }

  /** Get English and Polish voice lists for diagnostics. */
  getEnglishVoices(): SpeechSynthesisVoice[] {
    return this.voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  }
  getPolishVoices(): SpeechSynthesisVoice[] {
    return this.voices.filter((v) => v.lang.toLowerCase().startsWith('pl'));
  }

  dispose(): void {
    if (!this.supported) return;
    window.speechSynthesis.removeEventListener('voiceschanged', this.handleVoicesChanged);
    this.stopPlayback();
    this.listeners.clear();
  }
}

let _service: TextToSpeechService | null = null;

export function getTtsService(): TextToSpeechService {
  if (!_service) _service = new TextToSpeechService();
  return _service;
}

// ─── React integration ──────────────────────────────────────────────────────

interface TtsContextValue {
  service: TextToSpeechService;
  supported: boolean;
  speaking: boolean;
  settings: TtsSettings;
  updateSettings: (patch: Partial<TtsSettings>) => void;
  speak: (segments: SpeechSegment[], opts?: { rate?: number }) => void;
  speakText: (text: string, lang: SpeechLang, opts?: { rate?: number }) => void;
  stop: () => void;
  consumeFallbackWarnings: () => SpeechLang[];
  hasEnglishVoice: () => boolean;
}

const TtsContext = createContext<TtsContextValue | null>(null);

export function TtsProvider({ children }: { children: React.ReactNode }) {
  const service = useMemo(() => getTtsService(), []);
  const supported = service.isSupported();
  const [speaking, setSpeaking] = useState(false);
  const [settings, setSettings] = useState<TtsSettings>(() => {
    if (!supported) return { ...DEFAULT_TTS_SETTINGS };
    return loadStoredSettings() ?? { ...DEFAULT_TTS_SETTINGS };
  });

  useEffect(() => {
    if (supported) service.setSettings(settings);
  }, [service, settings, supported]);

  useEffect(() => {
    if (!supported) return;
    const off = service.onStateChange(setSpeaking);
    return () => {
      off();
    };
  }, [service, supported]);

  // Stop speech when the provider unmounts (e.g. closing the student preview).
  useEffect(() => {
    return () => {
      if (supported) service.cancel();
    };
  }, [service, supported]);

  const updateSettings = useCallback(
    (patch: Partial<TtsSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        storeSettings(next);
        if (supported) service.setSettings(next);
        return next;
      });
    },
    [service, supported],
  );

  const speak = useCallback<TtsContextValue['speak']>(
    (segments, opts) => {
      if (!supported) return;
      service.speak(segments, opts);
    },
    [service, supported],
  );

  const speakText = useCallback<TtsContextValue['speakText']>(
    (text, lang, opts) => {
      if (!supported) return;
      service.speakText(text, lang, opts);
    },
    [service, supported],
  );

  const stop = useCallback(() => {
    if (supported) service.cancel();
  }, [service, supported]);

  const consumeFallbackWarnings = useCallback<TtsContextValue['consumeFallbackWarnings']>(
    () => service.consumeFallbackWarnings(),
    [service],
  );

  const hasEnglishVoice = useCallback<TtsContextValue['hasEnglishVoice']>(() => {
    return service.hasVoiceForLang('en-GB');
  }, [service]);

  const value: TtsContextValue = {
    service,
    supported,
    speaking,
    settings,
    updateSettings,
    speak,
    speakText,
    stop,
    consumeFallbackWarnings,
    hasEnglishVoice,
  };

  return <TtsContext.Provider value={value}>{children}</TtsContext.Provider>;
}

export function useTts(): TtsContextValue {
  const ctx = useContext(TtsContext);
  if (!ctx) throw new Error('useTts must be used within <TtsProvider>');
  return ctx;
}

// ─── UI helpers ──────────────────────────────────────────────────────────────

/**
 * Accessible speaker button. Speaks the given segments when pressed, or stops
 * speech if this exact utterance is currently active. Replays on every press.
 */
export function SpeakerButton({
  segments,
  lang,
  text,
  label = 'Odsłuchaj',
  className = '',
  size = 'md',
  disabled = false,
}: {
  segments?: SpeechSegment[];
  lang?: SpeechLang;
  text?: string;
  label?: string;
  className?: string;
  size?: 'sm' | 'md';
  disabled?: boolean;
}) {
  const { supported, speak, speakText, stop, speaking } = useTts();
  const segRef = useRef<string>('');
  const mySegments = useMemo(() => {
    if (segments) return segments;
    if (text && lang) return [{ text, lang }] as SpeechSegment[];
    return [];
  }, [segments, text, lang]);

  const key = mySegments.map((s) => `${s.lang}:${s.text}`).join('|');
  segRef.current = key;

  const isMine = speaking && activeKeyRef.current === key;

  if (!supported) return null;

  const handleClick = () => {
    if (isMine) {
      stop();
      activeKeyRef.current = '';
      return;
    }
    activeKeyRef.current = key;
    if (mySegments.length > 1) speak(mySegments);
    else if (mySegments.length === 1) speakText(mySegments[0].text, mySegments[0].lang);
  };

  const sizeCls = size === 'sm' ? 'h-8 w-8' : 'h-11 w-11';
  const iconCls = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4';

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`inline-flex ${sizeCls} items-center justify-center rounded-full border transition ${
        isMine
          ? 'border-brand-500 bg-brand-50 text-brand-700'
          : 'border-stone-200 bg-white text-stone-500 hover:border-brand-300 hover:text-brand-700'
      } disabled:opacity-30 ${className}`}
    >
      {isMine ? <Pause className={iconCls} /> : <Volume2 className={iconCls} />}
    </button>
  );
}

// Track which utterance is currently active so individual SpeakerButtons can
// toggle between play/pause. Module-level (shared across all buttons) — this is
// fine because only one utterance is ever active at a time (service cancels).
const activeKeyRef = { current: '' };

/** A small "stop all speech" control for headers / toolbars. */
export function StopButton({ label = 'Zatrzymaj czytanie', className = '' }: { label?: string; className?: string }) {
  const { supported, stop, speaking } = useTts();
  if (!supported || !speaking) return null;
  return (
    <button
      type="button"
      onClick={stop}
      className={`inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-600 transition hover:bg-stone-50 ${className}`}
    >
      <VolumeX className="h-3.5 w-3.5" /> {label}
    </button>
  );
}

/** Convenience: build a Polish-only segment list for a plain Polish string. */
export function plSegments(text: string): SpeechSegment[] {
  return text.trim() ? [{ text: text.trim(), lang: 'pl-PL' }] : [];
}

/** Build an English segment list. */
export function enSegments(text: string): SpeechSegment[] {
  return text.trim() ? [{ text: text.trim(), lang: 'en-GB' }] : [];
}

/** Subject-aware: which subject is the English subject? */
export function isEnglishSubject(subject: Subject | undefined): boolean {
  return subject === 'jezyk_angielski';
}

// Keep the active key in sync when speech ends from elsewhere.
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  window.speechSynthesis.addEventListener?.('end', () => {
    activeKeyRef.current = '';
  });
}

// ─── Audio settings panel ───────────────────────────────────────────────────

/** Collapsible student audio-settings panel with the four required controls. */
export function AudioSettingsPanel({ compact = false }: { compact?: boolean }) {
  const { supported, settings, updateSettings } = useTts();
  const [open, setOpen] = useState(false);
  if (!supported) {
    return (
      <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4 text-sm text-stone-500">
        Twoja przeglądarka nie obsługuje czytania na głos. Ćwiczenia działają normalnie bez dźwięku.
      </div>
    );
  }
  return (
    <div className="rounded-2xl border border-brand-200 bg-brand-50/40 p-4">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <span className="flex items-center gap-2 text-sm font-bold text-stone-800">
          <Volume2 className="h-4 w-4 text-brand-600" /> Ustawienia czytania na głos
        </span>
        <ChevronDown className={`h-4 w-4 text-stone-500 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className={`mt-4 ${compact ? '' : 'space-y-4'}`}>
          <ToggleRow
            label="Czytaj polecenia"
            description="Odczytuj polecenia i pytania na głos"
            checked={settings.readInstructions}
            onChange={(v) => updateSettings({ readInstructions: v })}
          />
          <ToggleRow
            label="Wymawiaj angielskie słowa"
            description="Używaj angielskiej wymowy dla słówek"
            checked={settings.speakEnglish}
            onChange={(v) => updateSettings({ speakEnglish: v })}
          />
          <ToggleRow
            label="Automatyczne czytanie"
            description="Czytaj polecenia i fiszki automatycznie"
            checked={settings.autoRead}
            onChange={(v) => updateSettings({ autoRead: v })}
          />
          <div className="pt-1">
            <label className="flex items-center gap-2 text-sm font-semibold text-stone-700">
              <Gauge className="h-4 w-4 text-stone-500" /> Szybkość czytania
            </label>
            <div className="mt-2 flex flex-wrap gap-2">
              {TTS_RATE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => updateSettings({ rate: opt.value })}
                  className={`min-h-[40px] rounded-xl border px-3 text-sm font-semibold transition ${
                    settings.rate === opt.value
                      ? 'border-brand-500 bg-brand-600 text-white'
                      : 'border-stone-200 bg-white text-stone-600 hover:border-brand-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-1">
      <span>
        <span className="block text-sm font-semibold text-stone-800">{label}</span>
        <span className="block text-xs text-stone-500">{description}</span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition ${checked ? 'bg-brand-600' : 'bg-stone-300'}`}
      >
        <span
          className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition ${checked ? 'left-6' : 'left-1'}`}
        />
      </button>
    </label>
  );
}

// ─── Admin: pronunciation tester + language override ─────────────────────────

const ADMIN_LANG_OPTIONS: Array<{ value: SpeechLang; label: string }> = [
  { value: 'pl-PL', label: 'Polski' },
  { value: 'en-GB', label: 'Angielski (UK)' },
  { value: 'en-US', label: 'Angielski (US)' },
];

/**
 * Admin control: a "Testuj wymowę" button next to a language dropdown so the
 * admin can override the detected language of a text field and preview how the
 * TTS will pronounce it. Uses the exact same TTS service as the student views.
 */
export function PronunciationTester({
  text,
  defaultLang = 'pl-PL',
  label = 'Testuj wymowę',
  onLangChange,
}: {
  text: string;
  defaultLang?: SpeechLang;
  label?: string;
  onLangChange?: (lang: SpeechLang) => void;
}) {
  const { supported, speakText, stop } = useTts();
  const [lang, setLang] = useState<SpeechLang>(defaultLang);
  if (!supported) return null;
  return (
    <div className="flex items-center gap-2">
      <select
        value={lang}
        onChange={(e) => {
          const next = e.target.value as SpeechLang;
          setLang(next);
          onLangChange?.(next);
        }}
        aria-label="Język wymowy"
        className="min-h-[36px] rounded-lg border border-stone-300 bg-white px-2 text-xs font-semibold text-stone-700 focus:border-brand-500 focus:outline-none"
      >
        {ADMIN_LANG_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => {
          if (!text.trim()) return;
          stop();
          speakText(text, lang);
        }}
        disabled={!text.trim()}
        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-brand-300 bg-white px-2.5 text-xs font-semibold text-brand-700 transition hover:bg-brand-50 disabled:opacity-40"
      >
        <Volume2 className="h-3.5 w-3.5" /> {label}
      </button>
    </div>
  );
}

// ─── Admin: voice diagnostics panel ──────────────────────────────────────────

const ENGLISH_TEST_WORDS = ['kite', 'bike', 'five', 'cake', 'name'];

/**
 * Admin diagnostics panel: shows which voices are available, which voice will
 * be selected for English, lets the admin manually choose an English voice and
 * test it, and shows a live log of actual utterance details (text, lang,
 * voice.name, voice.lang) so pronunciation issues can be diagnosed.
 */
export function VoiceDiagnosticsPanel() {
  const { supported, service, speakText, stop, hasEnglishVoice, settings, updateSettings } = useTts();
  const [tick, setTick] = useState(0);
  const [lastTestWord, setLastTestWord] = useState<string | null>(null);
  const [logTick, setLogTick] = useState(0);

  // Re-render when voices load asynchronously.
  useEffect(() => {
    if (!supported) return;
    const handler = () => setTick((t) => t + 1);
    window.speechSynthesis.addEventListener('voiceschanged', handler);
    const timer = setTimeout(() => setTick((t) => t + 1), 1500);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', handler);
      clearTimeout(timer);
    };
  }, [supported]);

  // Re-render when utterance log changes.
  useEffect(() => {
    if (!supported) return;
    const off = service.onLogChange(() => setLogTick((t) => t + 1));
    return off;
  }, [supported, service]);

  if (!supported) {
    return (
      <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4 text-sm text-stone-500">
        Ta przeglądarka nie obsługuje czytania na głos (Web Speech API).
      </div>
    );
  }

  void tick;
  void logTick;
  const enVoices = service.getEnglishVoices();
  const plVoices = service.getPolishVoices();
  const enPreview = service.previewVoiceFor('en-GB');
  const plPreview = service.previewVoiceFor('pl-PL');
  const voicesReady = service.areVoicesReady();
  const logEntries = service.getUtteranceLog();
  const preferredURI = settings.preferredEnVoiceURI;

  const testWord = (word: string) => {
    stop();
    setLastTestWord(word);
    speakText(word, 'en-GB');
  };

  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <h3 className="mb-1 flex items-center gap-2 text-base font-bold text-stone-800">
        <Volume2 className="h-5 w-5 text-brand-600" /> Diagnostyka wymowy
      </h3>
      <p className="mb-4 text-sm text-stone-600">
        Sprawdź, czy przeglądarka używa angielskiego lektora dla angielskich słów. Wybierz głos ręcznie, jeśli automatyczny wybór jest błędny.
      </p>

      {/* Status indicators */}
      <div className="mb-4 space-y-2">
        <div className="flex items-center gap-2 text-sm">
          <span className="font-semibold text-stone-700">Status głosów:</span>
          {voicesReady ? (
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
              Wczytano ({service.getVoices().length} głosów)
            </span>
          ) : (
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
              Oczekiwanie na głosy…
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              service.refreshVoicesPublic?.();
              setTick((t) => t + 1);
            }}
            className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-stone-300 px-2.5 text-xs font-semibold text-stone-600 transition hover:bg-stone-50"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Odśwież
          </button>
        </div>
      </div>

      {/* Manual English voice selector */}
      <div className="mb-4 rounded-xl border-2 border-brand-200 bg-brand-50/40 p-4">
        <p className="mb-2 text-sm font-bold text-stone-800">Ręczny wybór angielskiego głosu</p>
        <p className="mb-3 text-xs text-stone-600">
          Wybierz konkretny angielski głos z listy. Wybór jest zapisywany i używany we wszystkich ćwiczeniach. Jeśli lista jest pusta, urządzenie nie ma zainstalowanego angielskiego głosu.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={preferredURI}
            onChange={(e) => {
              updateSettings({ preferredEnVoiceURI: e.target.value });
              setTick((t) => t + 1);
            }}
            disabled={enVoices.length === 0}
            className="min-h-[44px] flex-1 rounded-xl border border-stone-300 bg-white px-3 text-sm font-semibold text-stone-800 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200 disabled:opacity-40"
          >
            <option value="">Automatyczny wybór (en-GB preferowany)</option>
            {enVoices.map((v) => (
              <option key={v.voiceURI} value={v.voiceURI}>
                {v.name} ({v.lang})
              </option>
            ))}
          </select>
          {preferredURI && (
            <button
              type="button"
              onClick={() => {
                updateSettings({ preferredEnVoiceURI: '' });
                setTick((t) => t + 1);
              }}
              className="min-h-[44px] rounded-xl border border-stone-300 px-3 text-xs font-semibold text-stone-600 transition hover:bg-stone-50"
            >
              Reset
            </button>
          )}
        </div>
        {enVoices.length === 0 && (
          <p className="mt-2 flex items-start gap-1.5 text-xs font-semibold text-red-600">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            Brak angielskich głosów na tym urządzeniu. Angielskie słowa nie będą odczytywane.
          </p>
        )}
      </div>

      {/* Selected voice info */}
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <div className={`rounded-xl border p-3 ${enPreview.voice ? 'border-emerald-200 bg-emerald-50/50' : 'border-red-200 bg-red-50/50'}`}>
          <p className="text-xs font-bold uppercase tracking-wide text-stone-500">Wybrany głos (angielski)</p>
          <p className="mt-1 text-sm font-semibold text-stone-800">
            {enPreview.voice ? enPreview.voice.name : 'Brak'}
          </p>
          <p className="text-xs text-stone-600">
            Język: <span className="font-mono font-semibold">{enPreview.voice ? enPreview.voice.lang : '—'}</span>
          </p>
          <p className="text-xs text-stone-600">
            voiceURI: <span className="font-mono">{enPreview.voice ? enPreview.voice.voiceURI.slice(0, 40) : '—'}</span>
          </p>
          {!enPreview.voice && (
            <p className="mt-1.5 flex items-start gap-1.5 text-xs font-semibold text-red-600">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Brak dostępnego angielskiego lektora na tym urządzeniu.
            </p>
          )}
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/50 p-3">
          <p className="text-xs font-bold uppercase tracking-wide text-stone-500">Wybrany głos (polski)</p>
          <p className="mt-1 text-sm font-semibold text-stone-800">
            {plPreview.voice ? plPreview.voice.name : 'Brak'}
          </p>
          <p className="text-xs text-stone-600">
            Język: <span className="font-mono font-semibold">{plPreview.voice ? plPreview.voice.lang : '—'}</span>
          </p>
        </div>
      </div>

      {/* Test buttons */}
      <div className="mb-4">
        <p className="mb-2 text-sm font-semibold text-stone-700">Testuj angielską wymowę:</p>
        <div className="flex flex-wrap gap-2">
          {ENGLISH_TEST_WORDS.map((word) => (
            <button
              key={word}
              type="button"
              onClick={() => testWord(word)}
              disabled={!enPreview.voice}
              className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold transition disabled:opacity-40 ${
                lastTestWord === word
                  ? 'border-brand-500 bg-brand-50 text-brand-700'
                  : 'border-brand-300 bg-white text-brand-700 hover:bg-brand-50'
              }`}
            >
              <Volume2 className="h-4 w-4" /> {word}
            </button>
          ))}
        </div>
        {lastTestWord && enPreview.voice && (
          <p className="mt-2 text-xs text-stone-500">
            Ostatnie słowo: <span className="font-semibold">{lastTestWord}</span> —
            głos: <span className="font-semibold">{enPreview.voice.name}</span> ({enPreview.voice.lang})
          </p>
        )}
        {!hasEnglishVoice() && (
          <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
            Na tym urządzeniu nie ma angielskiego głosu. Angielskie słowa są czytane przez lektora online
            (wymaga internetu) - głos urządzenia służy tylko jako zapas.
          </p>
        )}
      </div>

      {/* Utterance log — shows what was ACTUALLY spoken */}
      <div className="mb-4">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-semibold text-stone-700">Dziennik ostatnich wypowiedzi</p>
          {logEntries.length > 0 && (
            <button
              type="button"
              onClick={() => service.clearUtteranceLog()}
              className="min-h-[36px] rounded-lg px-2.5 text-xs font-semibold text-stone-500 transition hover:bg-stone-100"
            >
              Wyczyść
            </button>
          )}
        </div>
        {logEntries.length === 0 ? (
          <p className="rounded-lg bg-stone-50 px-3 py-2 text-xs text-stone-500">
            Brak wypowiedzi. Kliknij przycisk testu lub głośnik w ćwiczeniu, aby zobaczyć szczegóły.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-stone-200">
            <table className="w-full text-xs">
              <thead className="bg-stone-50 text-stone-500">
                <tr>
                  <th className="px-2 py-1.5 text-left font-semibold">Tekst</th>
                  <th className="px-2 py-1.5 text-left font-semibold">Żądany</th>
                  <th className="px-2 py-1.5 text-left font-semibold">Głos</th>
                  <th className="px-2 py-1.5 text-left font-semibold">Język głosu</th>
                </tr>
              </thead>
              <tbody>
                {logEntries.slice(-10).reverse().map((e, i) => (
                  <tr key={i} className="border-t border-stone-100">
                    <td className="px-2 py-1.5 font-semibold text-stone-800">{e.text.slice(0, 30)}</td>
                    <td className="px-2 py-1.5 font-mono text-stone-600">{e.requestedLang}</td>
                    <td className="px-2 py-1.5 text-stone-700">{e.voiceName}</td>
                    <td className="px-2 py-1.5">
                      <span className={`font-mono font-semibold ${e.voiceLang.startsWith('en') ? 'text-emerald-600' : 'text-red-600'}`}>
                        {e.voiceLang}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Available voice lists */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-stone-500">
            Dostępne głosy angielskie ({enVoices.length})
          </p>
          {enVoices.length === 0 ? (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">Brak głosów angielskich.</p>
          ) : (
            <ul className="max-h-40 space-y-1 overflow-y-auto">
              {enVoices.map((v) => (
                <li
                  key={v.voiceURI}
                  className={`rounded-lg px-3 py-1.5 text-xs ${preferredURI === v.voiceURI ? 'bg-brand-50 ring-1 ring-brand-300' : 'bg-stone-50'}`}
                >
                  <span className="font-semibold text-stone-700">{v.name}</span>
                  <span className="ml-2 font-mono text-stone-500">{v.lang}</span>
                  {preferredURI === v.voiceURI && <span className="ml-2 font-semibold text-brand-600">wybrany</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-stone-500">
            Dostępne głosy polskie ({plVoices.length})
          </p>
          {plVoices.length === 0 ? (
            <p className="rounded-lg bg-stone-50 px-3 py-2 text-xs text-stone-500">Brak głosów polskich.</p>
          ) : (
            <ul className="max-h-40 space-y-1 overflow-y-auto">
              {plVoices.map((v) => (
                <li key={v.voiceURI} className="rounded-lg bg-stone-50 px-3 py-1.5 text-xs">
                  <span className="font-semibold text-stone-700">{v.name}</span>
                  <span className="ml-2 font-mono text-stone-500">{v.lang}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Student-facing banner: shows a warning when English speech was attempted but
 * no English voice was available. Renders nothing when TTS is unsupported or
 * when there are no pending fallback warnings.
 */
export function FallbackWarningBanner() {
  const { supported, consumeFallbackWarnings } = useTts();
  const [warning, setWarning] = useState<string | null>(null);

  useEffect(() => {
    if (!supported) return;
    const interval = setInterval(() => {
      const langs = consumeFallbackWarnings();
      if (langs.some((l) => l.startsWith('en'))) {
        setWarning('Nie udało się odtworzyć angielskiego lektora. Sprawdź połączenie z internetem.');
      }
    }, 800);
    return () => clearInterval(interval);
  }, [supported, consumeFallbackWarnings]);

  if (!supported) return null;
  if (warning) {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{warning}</span>
        <button type="button" onClick={() => setWarning(null)} className="ml-auto shrink-0 rounded p-0.5 hover:bg-black/5">
          ×
        </button>
      </div>
    );
  }
  return null;
}
