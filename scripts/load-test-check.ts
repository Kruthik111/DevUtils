// Self-check for lib/load-test:  node --experimental-strip-types scripts/load-test-check.ts
import assert from "node:assert";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { sanitizePlan, type Plan, type Sample } from "../lib/load-test/plan.ts";
import { check, jsonPath, parseCsv, runPlan, substitute } from "../lib/load-test/engine.ts";
import { aggregate, percentile, toHtml, toJtl } from "../lib/load-test/report.ts";

const hits: { url: string; auth?: string; cookie?: string; body: string; at: number }[] = [];
const server = createServer(async (req, res) => {
  let body = "";
  for await (const c of req) body += c;
  hits.push({ url: req.url!, auth: req.headers.authorization, cookie: req.headers.cookie, body, at: Date.now() });
  if (req.url === "/login") return res.setHeader("Set-Cookie", "sid=abc; Path=/").end(JSON.stringify({ data: [{ token: `tok-${body}` }] }));
  if (req.url === "/fail") return res.writeHead(500).end("boom");
  if (req.url === "/evil") return res.end("a".repeat(40) + "!");
  if (req.url === "/slow") return void setTimeout(() => res.end("late"), 1500);
  res.end("héllo");
}).listen(0);
await new Promise((r) => server.once("listening", r));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

const run = async (p: object, signal = new AbortController().signal, limit?: number) => {
  hits.length = 0;
  const out: Sample[] = [];
  const t0 = Date.now();
  const reason = await runPlan(sanitizePlan({ rampUp: 0, variables: `host=${base}`, ...p }), (s) => out.push(s), signal, limit);
  return { out, reason, ms: Date.now() - t0 };
};

// helpers
const vars = new Map([["a", "1"]]);
const ctx = { thread: 3, iteration: 2, counter: () => 9 };
assert.equal(substitute("${a}-${__threadNum}-${__counter()}-${nope}", vars, ctx), "1-3-9-${nope}");
assert.match(substitute("${__Random(5,6)}", vars, ctx), /^[56]$/);
assert.equal(jsonPath('{"a":[{"b":0}]}', "$.a[0].b"), "0");
assert.equal(jsonPath("{}", "$.constructor"), undefined);
assert.deepEqual(parseCsv('user,q\nann,"x, ""y"""\nbob,\n').map((m) => [...m.values()]), [["ann", 'x, "y"'], ["bob", ""]]);
assert.equal(percentile([1, 2, 3, 4], 50), 2);
const res = { status: 201, ms: 5, text: "", headers: new Headers() };
assert.equal(check({ type: "status", path: "", expected: "404, 2xx" }, res), undefined);
assert(check({ type: "status", path: "", expected: "" }, res));

// correlation, cookies and CSV across two samplers
const flow: Partial<Plan> = {
  threads: 2, loops: 2, csv: "user\nann\nbob",
  samplers: [
    { name: "Login", enabled: true, curl: "curl -d '${user}' ${host}/login", assertions: [], extractors: [{ type: "json", name: "token", expr: "$.data[0].token" }] },
    { name: "Me", enabled: true, curl: "curl -H 'Authorization: ${token}' ${host}/me", assertions: [{ type: "contains", path: "", expected: "héllo" }], extractors: [] },
    { name: "Off", enabled: false, curl: "", assertions: [], extractors: [] },
  ],
};
let r = await run(flow);
assert.equal(r.reason, "completed");
assert.equal(r.out.length, 8);
assert(r.out.every((s) => s.ok), JSON.stringify(r.out.find((s) => !s.ok)));
assert.deepEqual(hits.filter((h) => h.url === "/me").map((h) => h.auth).sort(), ["tok-ann", "tok-ann", "tok-bob", "tok-bob"]);
assert(hits.filter((h) => h.url === "/me").every((h) => h.cookie === "sid=abc"));
assert.equal(r.out.find((s) => s.label === "Me")!.bytes, 6);

// reports
const agg = aggregate(r.out);
assert.deepEqual(agg.map((a) => [a.label, a.count]), [["Login", 4], ["Me", 4], ["TOTAL", 8]]);
assert.equal(toJtl(r.out).trim().split("\n").length, 9);
assert(!toHtml("<script>", r.out, []).includes("<script>"));

// failures, on-error actions
const one = (curl: string, extra = {}) => [{ name: "R", curl, ...extra }];
r = await run({ threads: 1, loops: 5, onError: "stopTest", samplers: one("${host}/fail") });
assert.deepEqual([r.out.length, r.reason, r.out[0].error], [1, "stopped on error", "HTTP 500"]);
r = await run({ threads: 1, loops: 1, samplers: one("${host}/fail", { assertions: [{ type: "status", expected: "500" }] }) });
assert(r.out[0].ok);
r = await run({ threads: 1, loops: 1, timeoutMs: 100, samplers: one("${host}/slow") });
assert.match(r.out[0].error!, /Timed out/);
r = await run({ threads: 1, loops: 1, samplers: one("http://127.0.0.1:1/") });
assert(r.out[0].status === 0 && r.out[0].error !== "fetch failed");

// a catastrophic regex must not hang the process
r = await run({ threads: 1, loops: 1, samplers: one("${host}/evil", { extractors: [{ type: "regex", name: "x", expr: "^(a+)+$" }] }) });
assert(r.ms < 1500 && r.out[0].error === "Could not extract x");

// pacing, ramp-up, duration, stop, hard limit
r = await run({ threads: 5, loops: 2, targetRps: 20, samplers: one("${host}/") });
assert(r.ms >= 400 && r.ms < 900, `paced run took ${r.ms}`);
r = await run({ threads: 4, loops: 1, rampUp: 0.4, samplers: one("${host}/") });
assert(hits[3].at - hits[0].at >= 250);
r = await run({ threads: 2, loops: 0, duration: 0.5, thinkMs: 20, samplers: one("${host}/") });
assert(r.reason === "duration reached" && r.ms < 900 && r.out.length > 10);
r = await run({ threads: 3, loops: 0, samplers: one("${host}/slow") }, AbortSignal.timeout(200));
assert(r.reason === "stopped" && r.ms < 600 && r.out.length === 0);
r = await run({ threads: 1, loops: 0, samplers: one("${host}/slow") }, undefined, 200);
assert(r.reason === "time limit" && /time limit/.test(r.out[0].error!));

await assert.rejects(run({ samplers: one("ftp://x") }), /http/);
server.close();
server.closeAllConnections();
console.log("load-test checks passed");
