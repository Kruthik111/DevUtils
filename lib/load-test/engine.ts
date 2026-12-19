// JMeter-style thread group runner. Server only.
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import vm from "node:vm";
import { compilePlan, MAX_SAMPLES, RUN_LIMIT_MS, type Assertion, type Extractor, type Plan, type Sample } from "./plan.ts";

const DETAILS = 200; // keep request/response detail for the first N samples and first N failures
const BODY_SAMPLE = 2000;

type Vars = Map<string, string>;
type Response_ = { status: number; ms: number; text: string; headers: Headers };

// User-supplied patterns run under a time limit so a catastrophic regex can't hang the server.
const sandbox = vm.createContext(Object.create(null));
const regexScript = new vm.Script("(() => { const m = new RegExp(p).exec(t); return m && (m[1] ?? m[0]); })()");
function regexFind(pattern: string, text: string): string | undefined {
  sandbox.p = pattern;
  sandbox.t = text;
  try {
    return regexScript.runInContext(sandbox, { timeout: 100 }) ?? undefined;
  } catch {
    return undefined;
  }
}

// ponytail: plain `$.a.b[0].c` paths only; add a JSONPath library if filters/wildcards are needed.
export function jsonPath(text: string, path: string): string | undefined {
  try {
    let cur = JSON.parse(text);
    for (const key of path.replace(/^\$/, "").match(/[^.[\]'"]+/g) ?? []) {
      if (cur === null || typeof cur !== "object" || !Object.hasOwn(cur, key)) return undefined;
      cur = cur[key];
    }
    return typeof cur === "string" ? cur : JSON.stringify(cur);
  } catch {
    return undefined;
  }
}

/** Parses CSV with a header row; supports quoted cells, "" escapes and newlines in quotes. */
export function parseCsv(text: string): Vars[] {
  const rows: string[][] = [[]];
  for (const m of text.trim().matchAll(/(?:"((?:[^"]|"")*)"|([^,\r\n]*))(,|\r?\n|$)/g)) {
    rows[rows.length - 1].push(m[1] !== undefined ? m[1].replace(/""/g, '"') : m[2].trim());
    if (m[3] === "") break;
    if (m[3] !== ",") rows.push([]);
  }
  const [head, ...data] = rows;
  return data.filter((r) => r.some(Boolean)).map((r) => new Map(head.map((h, i) => [h, r[i] ?? ""])));
}

export function substitute(text: string, vars: Vars, ctx: { thread: number; iteration: number; counter: () => number }): string {
  return text.replace(/\$\{([\w.-]+)(?:\(([^)]*)\))?\}/g, (raw, name: string, args = "") => {
    const a = args.split(",").map((x: string) => x.trim());
    switch (name) {
      case "__UUID": return randomUUID();
      case "__time": return String(Date.now());
      case "__threadNum": return String(ctx.thread);
      case "__iteration": return String(ctx.iteration);
      case "__counter": return String(ctx.counter());
      case "__Random": {
        const [lo, hi] = [Number(a[0]) || 0, Number(a[1]) || 0];
        return String(Math.floor(lo + Math.random() * (hi - lo + 1)));
      }
      case "__RandomString": {
        const abc = "abcdefghijklmnopqrstuvwxyz0123456789";
        return Array.from({ length: Math.min(1000, Number(a[0]) || 8) }, () => abc[Math.floor(Math.random() * abc.length)]).join("");
      }
      default: return vars.get(name) ?? raw; // unknown names stay literal, as in JMeter
    }
  });
}

/** Returns the failure message, or undefined when the assertion holds. */
export function check(a: Assertion, r: Response_): string | undefined {
  switch (a.type) {
    case "status": {
      const ok = a.expected.split(",").some((e) => new RegExp(`^${e.trim().replace(/[^\dx]/gi, "").replace(/x/gi, "\\d")}$`).test(String(r.status)));
      return ok ? undefined : `Expected status ${a.expected}, got ${r.status}`;
    }
    case "contains": return r.text.includes(a.expected) ? undefined : `Body does not contain "${a.expected}"`;
    case "notContains": return r.text.includes(a.expected) ? `Body contains "${a.expected}"` : undefined;
    case "maxMs": return r.ms <= Number(a.expected) ? undefined : `Took longer than ${a.expected} ms`;
    case "jsonPath": {
      const got = jsonPath(r.text, a.path);
      if (got === undefined) return `${a.path} not found`;
      return !a.expected || got === a.expected ? undefined : `${a.path} expected "${a.expected}", got "${got.slice(0, 100)}"`;
    }
  }
}

function extract(e: Extractor, r: Response_): string | undefined {
  if (e.type === "json") return jsonPath(r.text, e.expr);
  if (e.type === "regex") return regexFind(e.expr, r.text);
  try {
    return r.headers.get(e.expr) ?? undefined;
  } catch {
    return undefined; // not a valid header name
  }
}

/**
 * Runs the plan, calling `emit` per finished sample, and resolves with why it ended.
 * Aborting `signal` stops everything at once and drops in-flight requests.
 */
export async function runPlan(plan: Plan, emit: (s: Sample) => void, signal: AbortSignal, limitMs = RUN_LIMIT_MS): Promise<string> {
  const samplers = compilePlan(plan);
  const stop = new AbortController(); // start nothing new, wake sleepers
  const kill = new AbortController(); // also cut in-flight requests
  let reason = "completed";
  const finish = (why: string, hard = false) => {
    if (!stop.signal.aborted) {
      reason = why;
      stop.abort();
    }
    if (hard) kill.abort();
  };
  const onAbort = () => finish("stopped", true);
  if (signal.aborted) onAbort();
  signal.addEventListener("abort", onAbort);
  const timers = [setTimeout(() => finish("time limit", true), limitMs)];
  if (plan.duration) timers.push(setTimeout(() => finish("duration reached"), plan.duration * 1000));

  const sleep = (ms: number) => (ms > 0 ? delay(ms, undefined, { signal: stop.signal }).catch(() => {}) : undefined);
  const stopped = () => stop.signal.aborted;

  let started = 0, failures = 0, active = 0, counter = 0, csvAt = 0, nextSlot = 0;
  const count = () => ++counter;

  const userVars: Vars = new Map();
  for (const line of plan.variables.split("\n")) {
    const at = line.indexOf("=");
    if (at > 0) userVars.set(line.slice(0, at).trim(), substitute(line.slice(at + 1).trim(), userVars, { thread: 0, iteration: 0, counter: count }));
  }
  const rows = parseCsv(plan.csv);

  async function fire(s: (typeof samplers)[number], vars: Vars, jar: Map<string, Vars>, thread: number, iteration: number): Promise<Sample> {
    const sub = (t: string) => substitute(t, vars, { thread, iteration, counter: count });
    const { method } = s.request;
    const i = started++;
    const url = sub(s.request.url);
    const body = ["GET", "HEAD"].includes(method) || s.request.body === null ? undefined : sub(s.request.body);
    const headers = new Map<string, string>();
    for (const [k, v] of Object.entries(s.request.headers)) headers.set(k.toLowerCase(), sub(v));
    headers.delete("content-length"); // stale once variables are substituted
    if (body !== undefined && !headers.has("content-type")) headers.set("content-type", "application/x-www-form-urlencoded"); // curl's default

    const out: Sample = {
      i, ts: Date.now(), ms: 0, latency: 0, label: s.name, method, url, status: 0, statusText: "", ok: false,
      bytes: 0, sentBytes: body ? Buffer.byteLength(body) : 0, thread, active,
    };
    let resHeaders: Record<string, string> = {};
    let text = "";
    const timeout = AbortSignal.timeout(plan.timeoutMs);
    const t0 = performance.now();
    try {
      if (!/^https?:\/\//i.test(url)) throw new Error("URL must be http(s) after variables are filled in");
      const stored = jar.get(new URL(url).host);
      if (plan.cookies && stored?.size) {
        const sent = (headers.get("cookie") ?? "").split(";").map((c) => c.trim()).filter((c) => c && !stored.has(c.split("=")[0]));
        headers.set("cookie", [...sent, ...[...stored].map(([k, v]) => `${k}=${v}`)].join("; "));
      }
      const res = await fetch(url, { method, headers: [...headers], body, redirect: "follow", cache: "no-store", signal: AbortSignal.any([timeout, kill.signal]) });
      out.latency = performance.now() - t0;
      out.status = res.status;
      out.statusText = res.statusText;
      const buf = await res.arrayBuffer();
      out.ms = performance.now() - t0;
      out.bytes = buf.byteLength;
      text = new TextDecoder().decode(buf);
      resHeaders = Object.fromEntries(res.headers);

      // ponytail: cookies are kept per host (no domain/path rules) and only from the final
      // response of a redirect chain; use a cookie-jar library if that matters.
      if (plan.cookies) {
        const host = new URL(res.url || url).host;
        const store = jar.get(host) ?? new Map<string, string>();
        for (const c of res.headers.getSetCookie()) {
          const pair = c.split(";")[0];
          const at = pair.indexOf("=");
          if (at < 1) continue;
          if (/;\s*max-age=(0|-\d+)\s*(;|$)/i.test(c)) store.delete(pair.slice(0, at).trim());
          else store.set(pair.slice(0, at).trim(), pair.slice(at + 1).trim());
        }
        jar.set(host, store);
      }

      const r: Response_ = { status: res.status, ms: out.ms, text, headers: res.headers };
      const problems = s.assertions.map((a) => check({ ...a, expected: sub(a.expected) }, r));
      // An explicit status assertion replaces the default "4xx/5xx is a failure" rule.
      if (!s.assertions.some((a) => a.type === "status") && res.status >= 400) problems.unshift(`HTTP ${res.status}`);
      for (const e of s.extractors) {
        if (!e.name) continue;
        const value = extract(e, r);
        if (value === undefined) problems.push(`Could not extract ${e.name}`);
        else vars.set(e.name, value);
      }
      out.error = problems.filter(Boolean).join("; ") || undefined;
      out.ok = !out.error;
    } catch (e) {
      out.ms = performance.now() - t0;
      const err = e as Error & { cause?: { code?: string; message?: string } };
      out.error = kill.signal.aborted ? "Cut off by the run time limit"
        : timeout.aborted ? `Timed out after ${plan.timeoutMs} ms`
        : err.cause?.code || err.cause?.message || err.message || String(e);
    }
    if (!out.ok) failures++;
    if (i < DETAILS || (!out.ok && failures <= DETAILS)) {
      out.detail = { reqHeaders: Object.fromEntries(headers), reqBody: (body ?? "").slice(0, BODY_SAMPLE), resHeaders, resBody: text.slice(0, BODY_SAMPLE) };
    }
    return out;
  }

  async function worker(t: number) {
    await sleep((plan.rampUp * 1000 * t) / plan.threads);
    if (stopped()) return;
    active++;
    const vars: Vars = new Map(userVars);
    const jar = new Map<string, Vars>();
    try {
      for (let iteration = 1; !stopped() && (plan.loops === 0 || iteration <= plan.loops); iteration++) {
        if (rows.length) for (const [k, v] of rows[csvAt++ % rows.length]) vars.set(k, v);
        for (const s of samplers) {
          await sleep(plan.thinkMs + Math.random() * plan.thinkJitterMs);
          if (plan.targetRps) {
            const now = Date.now();
            const at = Math.max(now, nextSlot);
            nextSlot = at + 1000 / plan.targetRps;
            await sleep(at - now);
          }
          if (started >= MAX_SAMPLES) finish("sample limit");
          if (stopped()) return;
          const sample = await fire(s, vars, jar, t + 1, iteration);
          if (signal.aborted) return;
          emit(sample);
          if (sample.ok || plan.onError === "continue") continue;
          if (plan.onError === "stopTest") finish("stopped on error");
          if (plan.onError !== "nextLoop") return;
          break;
        }
      }
    } finally {
      active--;
    }
  }

  try {
    await Promise.all(Array.from({ length: plan.threads }, (_, t) => worker(t)));
  } finally {
    timers.forEach(clearTimeout);
    signal.removeEventListener("abort", onAbort);
  }
  return reason;
}
