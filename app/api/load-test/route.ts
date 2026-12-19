import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import { compilePlan, sanitizePlan } from "@/lib/load-test/plan";
import { runPlan } from "@/lib/load-test/engine";

export const runtime = "nodejs";
export const maxDuration = 60; // keep above RUN_LIMIT_MS

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const plan = sanitizePlan(await req.json().catch(() => null));
  try {
    compilePlan(plan);
  } catch (e) {
    return NextResponse.json({ message: (e as Error).message }, { status: 400 });
  }

  // NDJSON stream: one line per finished sample, final line says why the run ended.
  const abort = new AbortController();
  req.signal.addEventListener("abort", () => abort.abort());
  const stream = new ReadableStream({
    async start(controller) {
      const enc = new TextEncoder();
      const emit = (o: unknown) => {
        if (!abort.signal.aborted) controller.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      };
      try {
        emit({ done: await runPlan(plan, emit, abort.signal) });
      } catch (e) {
        emit({ fatal: e instanceof Error ? e.message : String(e) });
      }
      if (!abort.signal.aborted) controller.close();
    },
    cancel() {
      abort.abort(); // client pressed Stop or left: stop hitting the target
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-cache" },
  });
}
