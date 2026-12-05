"use client";

import { useState, useSyncExternalStore } from "react";
import { Lock, X } from "lucide-react";

const KEY = "devutils-encryption-notice-dismissed";
const subscribe = () => () => {};
const isDismissed = () => {
    try {
        return localStorage.getItem(KEY) === "1";
    } catch {
        return false;
    }
};

// One-time "what's new" banner announcing notes encryption. Dismissal is
// remembered per browser.
export function EncryptionNotice() {
    const dismissed = useSyncExternalStore(subscribe, isDismissed, () => true);
    const [closed, setClosed] = useState(false);
    if (dismissed || closed) return null;

    return (
        <div
            role="status"
            className="flex items-center gap-3 mb-3 px-3 py-2 rounded-lg border border-primary/40 bg-primary/10 text-sm text-foreground"
        >
            <span className="shrink-0 px-2 py-0.5 rounded-full bg-primary text-primary-foreground text-[10px] font-bold tracking-wider">
                NEW
            </span>
            <Lock className="w-4 h-4 text-primary shrink-0" />
            <p className="flex-1">
                <span className="font-semibold">Your notes are now encrypted.</span>{" "}
                <span className="text-foreground/70">
                    Notes and environment variables are stored encrypted in our database. Nothing changes in how you use them.
                </span>
            </p>
            <button
                onClick={() => {
                    try {
                        localStorage.setItem(KEY, "1");
                    } catch {
                        // storage unavailable — hide for this visit only
                    }
                    setClosed(true);
                }}
                aria-label="Dismiss"
                className="shrink-0 p-1 rounded hover:bg-foreground/10 transition-colors"
            >
                <X className="w-4 h-4" />
            </button>
        </div>
    );
}
