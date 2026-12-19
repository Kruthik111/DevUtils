import { parseCurl, type ParsedCurl } from "../curl.ts";

// Caps protect the server the test runs on. RUN_LIMIT_MS must stay below the
// route's maxDuration (60s); raise both when self-hosting without a time limit.
export const MAX_THREADS = 100;
export const MAX_SAMPLES = 10_000;
export const MAX_SAMPLERS = 20;
export const MAX_DURATION_S = 50;
export const RUN_LIMIT_MS = 55_000;

export const ASSERTION_TYPES = ["status", "contains", "notContains", "maxMs", "jsonPath"] as const;
export const EXTRACTOR_TYPES = ["json", "regex", "header"] as const;
export const ON_ERROR = ["continue", "nextLoop", "stopThread", "stopTest"] as const;

/** `path` is only used by jsonPath. */
export interface Assertion { type: (typeof ASSERTION_TYPES)[number]; path: string; expected: string }
export interface Extractor { type: (typeof EXTRACTOR_TYPES)[number]; name: string; expr: string }
export interface Sampler { name: string; enabled: boolean; curl: string; assertions: Assertion[]; extractors: Extractor[] }

export interface Plan {
  name: string;
  threads: number;
  rampUp: number; // seconds
  loops: number; // 0 = until duration ends
  duration: number; // seconds, 0 = until loops end
  thinkMs: number;
  thinkJitterMs: number;
  targetRps: number; // 0 = unlimited
  timeoutMs: number;
  onError: (typeof ON_ERROR)[number];
  cookies: boolean;
  variables: string; // key=value lines
  csv: string; // header row + data rows
  samplers: Sampler[];
}

export interface Sample {
  i: number;
  ts: number; // epoch ms at start
  ms: number;
  latency: number; // time to response headers
  label: string;
  method: string;
  url: string;
  status: number; // 0 = no HTTP response
  statusText: string;
  ok: boolean;
  error?: string;
  bytes: number;
  sentBytes: number;
  thread: number;
  active: number;
  detail?: { reqHeaders: Record<string, string>; reqBody: string; resHeaders: Record<string, string>; resBody: string };
}

export const newSampler = (n: number): Sampler => ({ name: `Request ${n}`, enabled: true, curl: "", assertions: [], extractors: [] });

export const defaultPlan = (): Plan => ({
  name: "Load test", threads: 10, rampUp: 1, loops: 5, duration: 0, thinkMs: 0, thinkJitterMs: 0, targetRps: 0,
  timeoutMs: 10_000, onError: "continue", cookies: true, variables: "", csv: "", samplers: [newSampler(1)],
});

const num = (v: unknown, min: number, max: number, def: number) => {
  const n = typeof v === "number" && Number.isFinite(v) ? v : def;
  return Math.min(max, Math.max(min, n));
};
const str = (v: unknown, max = 1_000_000) => (typeof v === "string" ? v.slice(0, max) : "");
const oneOf = <T extends string>(v: unknown, all: readonly T[]): T => (all.includes(v as T) ? (v as T) : all[0]);
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);

/** Coerces untrusted JSON (request body or an opened plan file) into a valid, capped plan. */
export function sanitizePlan(input: unknown): Plan {
  const p = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const d = defaultPlan();
  return {
    name: str(p.name, 100) || d.name,
    threads: Math.floor(num(p.threads, 1, MAX_THREADS, d.threads)),
    rampUp: num(p.rampUp, 0, MAX_DURATION_S, d.rampUp),
    loops: Math.floor(num(p.loops, 0, MAX_SAMPLES, d.loops)),
    duration: num(p.duration, 0, MAX_DURATION_S, d.duration),
    thinkMs: num(p.thinkMs, 0, 60_000, 0),
    thinkJitterMs: num(p.thinkJitterMs, 0, 60_000, 0),
    targetRps: num(p.targetRps, 0, 10_000, 0),
    timeoutMs: num(p.timeoutMs, 1, RUN_LIMIT_MS, d.timeoutMs),
    onError: oneOf(p.onError, ON_ERROR),
    cookies: p.cookies !== false,
    variables: str(p.variables),
    csv: str(p.csv),
    samplers: list(p.samplers).slice(0, MAX_SAMPLERS).map((s, i) => ({
      name: str(s.name, 100) || `Request ${i + 1}`,
      enabled: s.enabled !== false,
      curl: str(s.curl),
      assertions: list(s.assertions).slice(0, 20).map((a) => ({ type: oneOf(a.type, ASSERTION_TYPES), path: str(a.path, 500), expected: str(a.expected, 5000) })),
      extractors: list(s.extractors).slice(0, 20).map((e) => ({ type: oneOf(e.type, EXTRACTOR_TYPES), name: str(e.name, 100), expr: str(e.expr, 500) })),
    })),
  };
}

/** A curl command or a bare URL. Throws with a user-facing message if unusable. */
export function parseSampler(s: Sampler): ParsedCurl {
  const req = parseCurl(s.curl);
  if (!/^(https?:\/\/|\$\{)/i.test(req.url)) throw new Error(`"${s.name}" needs a curl command or an http(s) URL`);
  return req;
}

/** Enabled samplers with their parsed requests. Throws if the plan can't run. */
export function compilePlan(plan: Plan) {
  const enabled = plan.samplers.filter((s) => s.enabled);
  if (!enabled.length) throw new Error("Enable at least one request");
  return enabled.map((s) => ({ ...s, request: parseSampler(s) }));
}
