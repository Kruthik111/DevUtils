import type { Sample } from "./plan.ts";

const APDEX_T = 500; // ms; satisfied <= T, tolerating <= 3T (JMeter's dashboard defaults)

export interface Row {
  label: string; count: number; failed: number; errorPct: number;
  avg: number; min: number; max: number; stdDev: number;
  p50: number; p90: number; p95: number; p99: number;
  throughput: number; kbps: number; apdex: number;
}

/** Nearest-rank percentile of an ascending array. */
export const percentile = (sorted: number[], p: number) => sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)] ?? 0;

function span(samples: Sample[]) {
  let start = Infinity, end = -Infinity;
  for (const s of samples) {
    start = Math.min(start, s.ts);
    end = Math.max(end, s.ts + s.ms);
  }
  return { start, wallMs: Math.max(1, end - start) };
}

function row(label: string, samples: Sample[]): Row {
  const t = samples.map((s) => s.ms).sort((a, b) => a - b);
  const n = t.length;
  const avg = t.reduce((a, b) => a + b, 0) / n;
  const failed = samples.filter((s) => !s.ok).length;
  const secs = span(samples).wallMs / 1000;
  const score = samples.reduce((a, s) => a + (!s.ok ? 0 : s.ms <= APDEX_T ? 1 : s.ms <= APDEX_T * 3 ? 0.5 : 0), 0);
  return {
    label, count: n, failed, errorPct: (failed / n) * 100, avg, min: t[0], max: t[n - 1],
    stdDev: Math.sqrt(t.reduce((a, b) => a + (b - avg) ** 2, 0) / n),
    p50: percentile(t, 50), p90: percentile(t, 90), p95: percentile(t, 95), p99: percentile(t, 99),
    throughput: n / secs, kbps: samples.reduce((a, s) => a + s.bytes, 0) / 1024 / secs, apdex: score / n,
  };
}

/** One row per label plus a trailing TOTAL row. `samples` must not be empty. */
export function aggregate(samples: Sample[]): Row[] {
  const groups = new Map<string, Sample[]>();
  for (const s of samples) {
    const g = groups.get(s.label);
    if (g) g.push(s);
    else groups.set(s.label, [s]);
  }
  return [...[...groups].map(([label, g]) => row(label, g)), row("TOTAL", samples)];
}

export function errorSummary(samples: Sample[]) {
  const counts = new Map<string, { label: string; error: string; count: number }>();
  for (const s of samples) {
    if (s.ok) continue;
    const key = JSON.stringify([s.label, s.error]);
    const e = counts.get(key) ?? { label: s.label, error: s.error ?? "", count: 0 };
    e.count++;
    counts.set(key, e);
  }
  return [...counts.values()].sort((a, b) => b.count - a.count);
}

export const COLUMNS: [string, (r: Row) => string][] = [
  ["Label", (r) => r.label],
  ["# Samples", (r) => String(r.count)],
  ["Average", (r) => r.avg.toFixed(0)],
  ["Median", (r) => r.p50.toFixed(0)],
  ["90% Line", (r) => r.p90.toFixed(0)],
  ["95% Line", (r) => r.p95.toFixed(0)],
  ["99% Line", (r) => r.p99.toFixed(0)],
  ["Min", (r) => r.min.toFixed(0)],
  ["Max", (r) => r.max.toFixed(0)],
  ["Std. Dev.", (r) => r.stdDev.toFixed(1)],
  ["Error %", (r) => `${r.errorPct.toFixed(2)}%`],
  ["Throughput /s", (r) => r.throughput.toFixed(2)],
  ["Received KB/s", (r) => r.kbps.toFixed(2)],
  ["Apdex", (r) => r.apdex.toFixed(3)],
];

const csvCell = (v: string | number | boolean) => (/[",\r\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const csv = (rows: (string | number | boolean)[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";

export const toAggregateCsv = (samples: Sample[]) => csv([COLUMNS.map(([h]) => h), ...aggregate(samples).map((r) => COLUMNS.map(([, f]) => f(r)))]);

/** JMeter's CSV results format: opens in its listeners and in `jmeter -g results.jtl -o dashboard`. */
export const toJtl = (samples: Sample[]) => csv([
  ["timeStamp", "elapsed", "label", "responseCode", "responseMessage", "threadName", "dataType", "success", "failureMessage", "bytes", "sentBytes", "grpThreads", "allThreads", "URL", "Latency", "IdleTime", "Connect"],
  ...samples.map((s) => [
    s.ts, Math.round(s.ms), s.label, s.status || "Non HTTP response code", s.status ? s.statusText : s.error ?? "", `Thread Group 1-${s.thread}`, "text", s.ok, s.error ?? "",
    s.bytes, s.sentBytes, s.active, s.active, s.url, Math.round(s.latency), 0, 0, // Connect: fetch doesn't expose it
  ]),
]);

export interface Chart { title: string; unit: string; color: string; points: (number | null)[] }

/** Splits the run into equal time buckets. */
export function timeline(samples: Sample[]): { bucketMs: number; charts: Chart[] } {
  const { start, wallMs } = span(samples);
  const n = Math.min(50, Math.max(10, Math.floor(wallMs / 1000)));
  const bucketMs = wallMs / n;
  const buckets = Array.from({ length: n }, () => ({ n: 0, ms: 0, failed: 0, active: 0 }));
  for (const s of samples) {
    const b = buckets[Math.min(n - 1, Math.floor((s.ts + s.ms - start) / bucketMs))];
    b.n++;
    b.ms += s.ms;
    if (!s.ok) b.failed++;
    b.active = Math.max(b.active, s.active);
  }
  const rate = (x: number) => (x / bucketMs) * 1000;
  return {
    bucketMs,
    charts: [
      { title: "Average response time", unit: "ms", color: "var(--primary)", points: buckets.map((b) => (b.n ? b.ms / b.n : null)) },
      { title: "Throughput", unit: "/s", color: "var(--primary)", points: buckets.map((b) => rate(b.n)) },
      { title: "Errors", unit: "/s", color: "var(--danger)", points: buckets.map((b) => rate(b.failed)) },
      { title: "Active threads", unit: "", color: "var(--primary)", points: buckets.map((b) => (b.n ? b.active : null)) },
    ],
  };
}

const short = (n: number) => (n >= 100 || Number.isInteger(n) ? n.toFixed(0) : n.toFixed(1));

/** SVG line chart with a CSS-only hover readout, so the page and the downloaded report share it. */
export function chartSvg({ title, unit, color, points }: Chart, bucketMs: number): string {
  const W = 560, H = 170, L = 44, R = 12, T = 22, B = 22;
  const top = Math.max(1, ...points.map((p) => p ?? 0));
  const step = (W - L - R) / points.length;
  const x = (i: number) => L + step * (i + 0.5);
  const y = (v: number) => H - B - (v / top) * (H - T - B);
  const secs = (i: number) => `${short(((i + 1) * bucketMs) / 1000)}s`;
  const drawn = points.flatMap((p, i) => (p === null ? [] : [{ p, i }]));
  const grid = [0, 0.5, 1].map((f) => `<line x1="${L}" x2="${W - R}" y1="${y(top * f)}" y2="${y(top * f)}" stroke="var(--border)"/><text x="${L - 6}" y="${y(top * f) + 3}" text-anchor="end">${short(top * f)}</text>`).join("");
  const ticks = [0, Math.floor(points.length / 2), points.length - 1].map((i) => `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${secs(i)}</text>`).join("");
  const hits = drawn.map(({ p, i }) => `<g class="lt-hit"><rect x="${L + step * i}" y="0" width="${step}" height="${H - B}" fill="transparent"/><g class="lt-tip"><line x1="${x(i)}" x2="${x(i)}" y1="${T}" y2="${H - B}" stroke="var(--foreground)" stroke-opacity=".3"/><circle cx="${x(i)}" cy="${y(p)}" r="4" fill="${color}" stroke="var(--background)" stroke-width="2"/><text x="${Math.min(W - R - 45, Math.max(L + 45, x(i)))}" y="12" text-anchor="middle" font-weight="600">${short(p)}${unit && ` ${unit}`} at ${secs(i)}</text></g></g>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${title} over time, peak ${short(top)} ${unit}" font-size="10" fill="var(--foreground)"><style>.lt-tip{opacity:0;pointer-events:none}.lt-hit:hover .lt-tip{opacity:1}</style>${grid}${ticks}<polyline points="${drawn.map(({ p, i }) => `${x(i)},${y(p)}`).join(" ")}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>${hits}</svg>`;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const table = (head: string[], rows: string[][]) =>
  `<div class="scroll"><table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;

/** Self-contained HTML report. Leaves out request headers and bodies, which often carry credentials. */
export function toHtml(name: string, samples: Sample[], setup: [string, string][]): string {
  const rows = aggregate(samples);
  const total = rows[rows.length - 1];
  const { start, wallMs } = span(samples);
  const { bucketMs, charts } = timeline(samples);
  const errors = errorSummary(samples);
  const facts: [string, string][] = [["Started", new Date(start).toLocaleString()], ["Elapsed", `${(wallMs / 1000).toFixed(1)} s`], ...setup];
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(name)}</title>
<style>
:root{--background:#fff;--foreground:#1a1a1a;--primary:#1d4ed8;--danger:#dc2626;--border:#ddd}
body{font:14px system-ui,sans-serif;color:var(--foreground);background:var(--background);max-width:1150px;margin:0 auto;padding:32px 20px}
h1{font-size:24px;margin:0 0 4px}h2{font-size:16px;margin:32px 0 10px}h3{font-size:13px;margin:0 0 4px}
.big{font-size:16px;margin:0 0 20px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(400px,1fr));gap:24px}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:12px}th,td{padding:6px 8px;border-bottom:1px solid var(--border);text-align:right;white-space:nowrap}
th:first-child,td:first-child{text-align:left}.text td,.text th{text-align:left;white-space:normal;overflow-wrap:anywhere}
@media print{body{padding:0}.grid>div,tr{break-inside:avoid}}
</style></head><body>
<h1>${esc(name)}</h1>
<p class="big">${total.count} samples, ${total.errorPct.toFixed(2)}% errors, ${total.throughput.toFixed(2)} requests/s, 95% of requests within ${total.p95.toFixed(0)} ms</p>
<div class="text">${table(["Setting", "Value"], facts)}</div>
<h2>Aggregate report (times in ms)</h2>${table(COLUMNS.map(([h]) => h), rows.map((r) => COLUMNS.map(([, f]) => f(r))))}
<h2>Over time</h2><div class="grid">${charts.map((c) => `<div><h3>${c.title}${c.unit && ` (${c.unit})`}</h3>${chartSvg(c, bucketMs)}</div>`).join("")}</div>
<h2>Errors</h2><div class="text">${errors.length ? table(["Request", "Error", "Count"], errors.map((e) => [e.label, e.error, String(e.count)])) : "<p>No errors.</p>"}</div>
</body></html>`;
}
