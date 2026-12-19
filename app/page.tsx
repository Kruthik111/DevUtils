"use client";

import Link from "next/link";
import { Lock } from "lucide-react";
import { useSession } from "next-auth/react";
import { navGroups } from "@/components/layout/sidebar";

export default function Home() {
  const { status } = useSession();
  const groups = navGroups
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.adminOnly) }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="max-w-5xl mx-auto py-8">
      <h1 className="text-2xl font-semibold text-foreground">Developer tools, in one place</h1>
      <p className="mt-2 text-foreground/60">
        Free tools that run in your browser. Sign in to save notes and API requests.
      </p>

      {groups.map((group) => (
        <section key={group.label} className="mt-8">
          <h2 className="text-sm font-medium text-foreground/50 mb-3">{group.label}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {group.items.map((item) => {
              const Icon = item.icon;
              const locked = item.authRequired && status === "unauthenticated";
              return (
                <Link
                  key={item.id}
                  href={locked ? "/signin" : item.href}
                  className="flex items-start gap-3 p-4 rounded-xl border border-border bg-secondary hover:border-primary/50 transition-colors"
                >
                  <Icon className="w-5 h-5 mt-0.5 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 font-medium text-foreground">
                      {item.label}
                      {locked && <Lock className="w-3.5 h-3.5 text-foreground/40" aria-label="Sign in required" />}
                    </span>
                    <span className="block text-sm text-foreground/60">{item.description}</span>
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
