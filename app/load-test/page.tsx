"use client";

import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Copy, Download, FolderOpen, Play, Plus, Save, Square, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  compilePlan, defaultPlan, newSampler, parseSampler, sanitizePlan,
  ASSERTION_TYPES, EXTRACTOR_TYPES, MAX_DURATION_S, MAX_SAMPLERS, MAX_SAMPLES, MAX_THREADS, ON_ERROR,
  type Plan, type Sample, type Sampler,
} from "@/lib/load-test/plan";
import { aggregate, chartSvg, COLUMNS, errorSummary, timeline, toAggregateCsv, toHtml, toJtl } from "@/lib/load-test/report";

const field = "w-full min-w-0 rounded-lg border border-border bg-secondary/40 px-3 py-2 text-sm font-normal text-foreground outline-none focus:border-primary/60";
const mono = cn(field, "font-mono text-xs");
const card = "bg-background border border-border rounded-lg p-5 shadow-sm min-w-0";
const heading = "text-sm font-semibold text-foreground/90";
const ROWS_SHOWN = 200;

const ASSERTION_LABELS = { status: "Status is", contains: "Body contains", notContains: "Body lacks", maxMs: "Max time (ms)", jsonPath: "JSON path equals" };
const EXTRACTOR_LABELS = { json: "JSON path", regex: "Regex", header: "Header" };
const ON_ERROR_LABELS = { continue: "Continue", nextLoop: "Start next loop", stopThread: "Stop thread", stopTest: "Stop test" };

type NumberKey = { [K in keyof Plan]: Plan[K] extends number ? K : never }[keyof Plan];
const LOAD_FIELDS: { key: NumberKey; label: string; max: number; min?: number }[] = [
  { key: "threads", label: "Threads (users)", min: 1, max: MAX_THREADS },
  { key: "rampUp", label: "Ramp-up (s)", max: MAX_DURATION_S },
  { key: "loops", label: "Loops (0 = no limit)", max: MAX_SAMPLES },
  { key: "duration", label: `Duration (s, max ${MAX_DURATION_S})`, max: MAX_DURATION_S },
  { key: "thinkMs", label: "Think time (ms)", max: 60_000 },
  { key: "thinkJitterMs", label: "+ random up to (ms)", max: 60_000 },
  { key: "targetRps", label: "Max requests/s (0 = off)", max: 10_000 },
  { key: "timeoutMs", label: "Timeout (ms)", min: 1, max: 55_000 },
];

function download(content: string, type: string, filename: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block min-w-0 text-xs font-semibold text-foreground/60">
      <span className="mb-1.5 block">{label}</span>
      {children}
    </label>
  );
}

function SamplerEditor({ sampler, onChange }: { sampler: Sampler; onChange: (s: Sampler) => void }) {
  const set = (patch: Partial<Sampler>) => onChange({ ...sampler, ...patch });
  const setAssertion = (i: number, patch: object) => set({ assertions: sampler.assertions.map((a, j) => (j === i ? { ...a, ...patch } : a)) });
  const setExtractor = (i: number, patch: object) => set({ extractors: sampler.extractors.map((e, j) => (j === i ? { ...e, ...patch } : e)) });

  let preview = "", problem = "";
  if (sampler.curl.trim()) {
    try {
      const r = parseSampler(sampler);
      preview = `${r.method} ${r.url}`;
    } catch (e) {
      problem = (e as Error).message;
    }
  }

  return (
    <div className="mt-3 space-y-4">
      <Field label="Name">
        <input className={field} value={sampler.name} maxLength={100} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <Field label="curl command or URL">
        <textarea
          className={cn(mono, "h-36")}
          spellCheck={false}
          value={sampler.curl}
          onChange={(e) => set({ curl: e.target.value })}
          placeholder="curl 'https://api.example.com/things' -H 'Authorization: Bearer ${token}'"
        />
      </Field>
      {preview && <div className="font-mono text-xs text-foreground/60 break-all max-h-20 overflow-auto">{preview}</div>}
      {problem && <div className="text-xs text-danger">{problem}</div>}

      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-semibold text-foreground/60">
          Assertions
          <Button variant="ghost" size="sm" onClick={() => set({ assertions: [...sampler.assertions, { type: "status", path: "", expected: "200" }] })}>
            <Plus className="w-3.5 h-3.5" /> Add
          </Button>
        </div>
        {!sampler.assertions.length && <p className="text-xs text-foreground/50">Without a status assertion, 4xx and 5xx count as failures.</p>}
        {sampler.assertions.map((a, i) => (
          <div key={i} className="flex flex-wrap gap-2 sm:flex-nowrap">
            <select aria-label="Assertion type" className={cn(field, "px-2 text-xs")} value={a.type} onChange={(e) => setAssertion(i, { type: e.target.value })}>
              {ASSERTION_TYPES.map((t) => <option key={t} value={t}>{ASSERTION_LABELS[t]}</option>)}
            </select>
            {a.type === "jsonPath" && <input aria-label="JSON path" className={mono} placeholder="$.data.id" value={a.path} onChange={(e) => setAssertion(i, { path: e.target.value })} />}
            <input
              aria-label="Expected value"
              className={mono}
              placeholder={{ status: "200, 2xx", maxMs: "500", jsonPath: "blank = exists", contains: "text", notContains: "text" }[a.type]}
              value={a.expected}
              onChange={(e) => setAssertion(i, { expected: e.target.value })}
            />
            <Button variant="ghost" size="icon" className="shrink-0" aria-label="Remove assertion" onClick={() => set({ assertions: sampler.assertions.filter((_, j) => j !== i) })}>
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-semibold text-foreground/60">
          Save from response
          <Button variant="ghost" size="sm" onClick={() => set({ extractors: [...sampler.extractors, { type: "json", name: "", expr: "" }] })}>
            <Plus className="w-3.5 h-3.5" /> Add
          </Button>
        </div>
        {sampler.extractors.map((x, i) => (
          <div key={i} className="flex flex-wrap gap-2 sm:flex-nowrap">
            <input aria-label="Variable name" className={mono} placeholder="token" value={x.name} onChange={(e) => setExtractor(i, { name: e.target.value })} />
            <select aria-label="Extract using" className={cn(field, "px-2 text-xs")} value={x.type} onChange={(e) => setExtractor(i, { type: e.target.value })}>
              {EXTRACTOR_TYPES.map((t) => <option key={t} value={t}>{EXTRACTOR_LABELS[t]}</option>)}
            </select>
            <input
              aria-label="Expression"
              className={mono}
              placeholder={{ json: "$.data.token", regex: 'id="(\\d+)"', header: "x-request-id" }[x.type]}
              value={x.expr}
              onChange={(e) => setExtractor(i, { expr: e.target.value })}
            />
            <Button variant="ghost" size="icon" className="shrink-0" aria-label="Remove extractor" onClick={() => set({ extractors: sampler.extractors.filter((_, j) => j !== i) })}>
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}

function SampleDetail({ s }: { s: Sample }) {
  if (!s.detail) return <p className="p-3 text-foreground/50">Details are kept for the first 200 samples and first 200 failures.</p>;
  const { reqHeaders, reqBody, resHeaders, resBody } = s.detail;
  const lines = (h: Record<string, string>) => Object.entries(h).map(([k, v]) => `${k}: ${v}`).join("\n");
  return (
    <div className="grid gap-3 p-3 md:grid-cols-2">
      {[
        ["Request", `${s.method} ${s.url}\n${lines(reqHeaders)}\n\n${reqBody}`],
        ["Response", `${s.status} ${s.statusText}\n${lines(resHeaders)}\n\n${resBody}`],
      ].map(([title, text]) => (
        <div key={title} className="min-w-0">
          <div className="mb-1 font-sans font-semibold text-foreground/60">{title}</div>
          <pre className="max-h-72 overflow-auto rounded-lg border border-border bg-secondary/30 p-3 whitespace-pre-wrap break-all">{text.trim()}</pre>
        </div>
      ))}
    </div>
  );
}

function Report({ samples }: { samples: Sample[] }) {
  const [failedOnly, setFailedOnly] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const { rows, errors, time } = useMemo(() => ({ rows: aggregate(samples), errors: errorSummary(samples), time: timeline(samples) }), [samples]);
  const total = rows[rows.length - 1];
  const matching = failedOnly ? samples.filter((s) => !s.ok) : samples;

  return (
    <div className="space-y-7">
      <div className="grid grid-cols-2 sm:grid-cols-3 2xl:grid-cols-6 gap-2.5">
        {[
          ["Samples", String(total.count)],
          ["Errors", `${total.errorPct.toFixed(2)}%`],
          ["Throughput", `${total.throughput.toFixed(1)}/s`],
          ["Average", `${total.avg.toFixed(0)} ms`],
          ["95% within", `${total.p95.toFixed(0)} ms`],
          ["Apdex (500 ms)", total.apdex.toFixed(2)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border border-border bg-secondary/30 px-3 py-2.5">
            <div className="text-xs font-semibold text-foreground/50">{label}</div>
            <div className={cn("text-lg font-semibold", label === "Errors" && total.failed > 0 && "text-danger")}>{value}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-5 2xl:grid-cols-2">
        {time.charts.map((c) => (
          <div key={c.title} className="min-w-0">
            <div className="mb-1 text-xs font-semibold text-foreground/60">{c.title}{c.unit && ` (${c.unit})`}</div>
            {/* chartSvg only interpolates numbers and its own fixed titles */}
            <div dangerouslySetInnerHTML={{ __html: chartSvg(c, time.bucketMs) }} />
          </div>
        ))}
      </div>

      <section>
        <h2 className={cn(heading, "mb-2")}>Aggregate report <span className="font-normal text-foreground/50">(times in ms)</span></h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs whitespace-nowrap">
            <thead className="text-foreground/50">
              <tr>{COLUMNS.map(([h]) => <th key={h} className="py-1.5 pr-4 text-right font-medium first:text-left">{h}</th>)}</tr>
            </thead>
            <tbody className="tabular-nums">
              {rows.map((r, i) => (
                <tr key={i} className={cn("border-t border-border", r === total && "font-semibold")}>
                  {COLUMNS.map(([h, f]) => <td key={h} className="py-1.5 pr-4 text-right first:text-left">{f(r)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {errors.length > 0 && (
        <section>
          <h2 className={cn(heading, "mb-2")}>Errors</h2>
          <div className="max-h-60 overflow-auto">
            <table className="w-full text-xs">
              <tbody>
                {errors.map((e, i) => (
                  <tr key={i} className="border-t border-border">
                    <td className="py-1.5 pr-4">{e.label}</td>
                    <td className="py-1.5 pr-4 font-mono break-all text-danger">{e.error}</td>
                    <td className="py-1.5 text-right font-semibold">{e.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className={heading}>Results</h2>
          <label className="flex items-center gap-2 text-xs text-foreground/60">
            <input type="checkbox" checked={failedOnly} onChange={(e) => setFailedOnly(e.target.checked)} /> Failed only
          </label>
        </div>
        <div className="max-h-[32rem] overflow-auto">
          <table className="w-full text-xs">
            <thead className="text-foreground/50">
              <tr>{["#", "Request", "Thread", "Status", "Time", "Bytes"].map((h, i) => <th key={h} className={cn("py-1.5 pr-4 font-medium", i > 3 ? "text-right" : "text-left")}>{h}</th>)}</tr>
            </thead>
            <tbody className="font-mono">
              {matching.slice(0, ROWS_SHOWN).map((s) => (
                <Fragment key={s.i}>
                  <tr className="cursor-pointer border-t border-border hover:bg-foreground/5" onClick={() => setOpen(open === s.i ? null : s.i)}>
                    <td className="py-1.5 pr-4">{s.i + 1}</td>
                    <td className="py-1.5 pr-4"><button className="text-left" aria-expanded={open === s.i}>{s.label}</button></td>
                    <td className="py-1.5 pr-4">{s.thread}</td>
                    <td className={cn("py-1.5 pr-4 break-all", s.ok ? "text-success" : "text-danger")}>{s.ok ? s.status : s.error}</td>
                    <td className="py-1.5 pr-4 text-right whitespace-nowrap">{s.ms.toFixed(0)} ms</td>
                    <td className="py-1.5 pr-4 text-right">{s.bytes}</td>
                  </tr>
                  {open === s.i && <tr><td colSpan={6}><SampleDetail s={s} /></td></tr>}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        {matching.length > ROWS_SHOWN && <p className="mt-2 text-xs text-foreground/50">Showing the first {ROWS_SHOWN} of {matching.length}. Download the JTL file for all of them.</p>}
      </section>
    </div>
  );
}

export default function LoadTestPage() {
  const [plan, setPlan] = useState<Plan>(defaultPlan);
  const [selected, setSelected] = useState(0);
  const [running, setRunning] = useState(false);
  const [samples, setSamples] = useState<Sample[]>([]);
  const [ended, setEnded] = useState("");
  const [ranPlan, setRanPlan] = useState<Plan | null>(null); // what the results on screen came from
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  const set = (patch: Partial<Plan>) => setPlan((p) => ({ ...p, ...patch }));
  const sampler = plan.samplers[selected];
  const addSampler = (s: Sampler) => {
    set({ samplers: [...plan.samplers, s] });
    setSelected(plan.samplers.length);
  };

  async function run() {
    const clean = sanitizePlan(plan);
    try {
      compilePlan(clean);
    } catch (e) {
      return toast.error((e as Error).message);
    }
    setPlan(clean); // show the limits actually applied
    setRanPlan(clean);
    setRunning(true);
    setSamples([]);
    setEnded("");

    const incoming: Sample[] = [];
    const controller = new AbortController();
    abortRef.current = controller;
    // Repaint on a timer: thousands of samples can arrive per second.
    const paint = setInterval(() => setSamples((old) => (old.length === incoming.length ? old : [...incoming])), 400);
    let outcome = "connection lost, results are partial";

    try {
      const res = await fetch("/api/load-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(clean),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        outcome = "could not start";
        throw new Error((await res.json().catch(() => ({}))).message || "Run failed");
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const msg = JSON.parse(line);
          if (msg.fatal) throw new Error(msg.fatal);
          if (msg.done) outcome = msg.done;
          else incoming.push(msg);
        }
      }
    } catch (e) {
      if (controller.signal.aborted) outcome = "stopped";
      else toast.error((e as Error).message);
    } finally {
      clearInterval(paint);
      setSamples(incoming);
      setEnded(outcome);
      setRunning(false);
      abortRef.current = null;
    }
  }

  async function openPlan(file: File) {
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data?.samplers)) throw new Error();
      const opened = sanitizePlan(data);
      setPlan(opened.samplers.length ? opened : { ...opened, samplers: [newSampler(1)] });
      setSelected(0);
    } catch {
      toast.error("That file isn't a saved test plan");
    }
  }

  const slug = (p: Plan) => p.name.trim().replace(/[^\w-]+/g, "-").toLowerCase() || "load-test";
  const reports = ranPlan && samples.length > 0 && !running ? [
    { label: "HTML report", run: () => download(toHtml(ranPlan.name, samples, [
      ["Result", ended],
      ["Threads", String(ranPlan.threads)],
      ["Ramp-up", `${ranPlan.rampUp} s`],
      ["Loops", ranPlan.loops ? String(ranPlan.loops) : "No limit"],
      ["Duration", ranPlan.duration ? `${ranPlan.duration} s` : "Until loops finish"],
    ]), "text/html", `${slug(ranPlan)}-report.html`) },
    { label: "Aggregate CSV", run: () => download(toAggregateCsv(samples), "text/csv", `${slug(ranPlan)}-aggregate.csv`) },
    { label: "JMeter JTL", run: () => download(toJtl(samples), "text/csv", `${slug(ranPlan)}.jtl`) },
  ] : [];

  return (
    <div className="min-h-screen p-4 md:p-8 bg-background">
      <div className="max-w-[1800px] mx-auto grid grid-cols-1 lg:grid-cols-[minmax(380px,480px)_minmax(0,1fr)] gap-6 items-start">
        <div className="space-y-4 min-w-0">
          <div className={card}>
            <Field label="Test name">
              <input className={field} value={plan.name} maxLength={100} onChange={(e) => set({ name: e.target.value })} />
            </Field>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button className="flex-1" onClick={running ? () => abortRef.current?.abort() : run}>
                {running ? <Square className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                {running ? "Stop" : "Run test"}
              </Button>
              <Button variant="outline" title="Includes any tokens in your requests" onClick={() => download(JSON.stringify(plan, null, 2), "application/json", `${slug(plan)}-plan.json`)}>
                <Save className="w-4 h-4" /> Save plan
              </Button>
              <Button variant="outline" asChild>
                <label className="cursor-pointer focus-within:ring-2 focus-within:ring-primary/50">
                  <FolderOpen className="w-4 h-4" /> Open
                  <input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) openPlan(f); e.target.value = ""; }} />
                </label>
              </Button>
            </div>
          </div>

          <div className={card}>
            <div className="flex items-center justify-between">
              <h2 className={heading}>Requests</h2>
              <Button variant="ghost" size="sm" disabled={plan.samplers.length >= MAX_SAMPLERS} onClick={() => addSampler(newSampler(plan.samplers.length + 1))}>
                <Plus className="w-3.5 h-3.5" /> Add request
              </Button>
            </div>
            <p className="mb-3 text-xs text-foreground/50">Each thread sends these in order, once per loop.</p>
            <ul className="space-y-1">
              {plan.samplers.map((s, i) => (
                <li key={i} className={cn("flex items-center gap-2 rounded-lg border px-3 py-1", i === selected ? "border-primary/40 bg-primary/10" : "border-border")}>
                  <input type="checkbox" aria-label={`Enable ${s.name}`} checked={s.enabled} onChange={(e) => set({ samplers: plan.samplers.map((x, j) => (j === i ? { ...x, enabled: e.target.checked } : x)) })} />
                  <button className={cn("flex-1 min-w-0 truncate py-1.5 text-left text-sm", !s.enabled && "text-foreground/40 line-through")} aria-pressed={i === selected} onClick={() => setSelected(i)}>{s.name || "Untitled"}</button>
                  <Button variant="ghost" size="icon" aria-label={`Duplicate ${s.name}`} disabled={plan.samplers.length >= MAX_SAMPLERS} onClick={() => addSampler({ ...s, name: `${s.name} copy` })}>
                    <Copy className="w-3.5 h-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={`Delete ${s.name}`} disabled={plan.samplers.length === 1} onClick={() => { set({ samplers: plan.samplers.filter((_, j) => j !== i) }); setSelected(Math.max(0, selected >= i ? selected - 1 : selected)); }}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </li>
              ))}
            </ul>
            {sampler && <SamplerEditor key={selected} sampler={sampler} onChange={(s) => set({ samplers: plan.samplers.map((x, j) => (j === selected ? s : x)) })} />}
          </div>

          <div className={card}>
            <h2 className={cn(heading, "mb-3")}>Load</h2>
            <div className="grid grid-cols-2 gap-3 items-end">
              {LOAD_FIELDS.map(({ key, label, min = 0, max }) => (
                <Field key={key} label={label}>
                  <input type="number" min={min} max={max} className={field} value={Number.isNaN(plan[key]) ? "" : plan[key]} onChange={(e) => set({ [key]: e.target.valueAsNumber })} />
                </Field>
              ))}
              <Field label="When a request fails">
                <select className={field} value={plan.onError} onChange={(e) => set({ onError: e.target.value as Plan["onError"] })}>
                  {ON_ERROR.map((v) => <option key={v} value={v}>{ON_ERROR_LABELS[v]}</option>)}
                </select>
              </Field>
              <label className="flex items-center gap-2 py-2.5 text-xs font-semibold text-foreground/60">
                <input type="checkbox" checked={plan.cookies} onChange={(e) => set({ cookies: e.target.checked })} /> Keep cookies per thread
              </label>
            </div>
          </div>

          <div className={card}>
            <h2 className={heading}>Variables and data</h2>
            <p className="mt-1 mb-3 text-xs text-foreground/50">
              Use <code>{"${name}"}</code> anywhere in a request. Built in: <code className="break-words">{"${__UUID} ${__time} ${__threadNum} ${__iteration} ${__counter} ${__Random(1,100)} ${__RandomString(8)}"}</code>
            </p>
            <div className="space-y-3">
              <Field label="Variables (one name=value per line)">
                <textarea className={cn(mono, "h-20")} spellCheck={false} value={plan.variables} onChange={(e) => set({ variables: e.target.value })} placeholder="host=https://api.example.com" />
              </Field>
              <Field label="CSV data (first row is names; each loop takes the next row)">
                <textarea className={cn(mono, "h-24")} spellCheck={false} value={plan.csv} onChange={(e) => set({ csv: e.target.value })} placeholder={"username,password\nann,secret1\nbob,secret2"} />
              </Field>
              <input type="file" accept=".csv,text/csv" aria-label="Load CSV file" className="block w-full text-xs text-foreground/60" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) set({ csv: await f.text() }); }} />
            </div>
          </div>
        </div>

        <div className={card}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className={heading}>
              Report
              <span className="ml-2 font-normal text-foreground/50" role="status">{running ? "Running…" : ended && `Ended: ${ended}`}</span>
            </h2>
            <div className="flex flex-wrap gap-2">
              {reports.map((r) => (
                <Button key={r.label} variant="outline" size="sm" onClick={r.run}>
                  <Download className="w-3.5 h-3.5" /> {r.label}
                </Button>
              ))}
            </div>
          </div>
          {samples.length ? <Report samples={samples} /> : <p className="text-sm text-foreground/50">{running ? "Waiting for the first response…" : "Run a test to see results."}</p>}
        </div>
      </div>
    </div>
  );
}
