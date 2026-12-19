"use client";

import { Suspense, useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Chrome, Lock, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useAuth } from "@/components/providers/auth-provider";

export default function SignInPage() {
  return (
    <Suspense fallback={null}>
      <SignInContent />
    </Suspense>
  );
}

function SignInContent() {
  const [isLoading, setIsLoading] = useState(false);
  const { authState, signIn } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const authError = searchParams.get("error");
  const errorMessage = authError
    ? "Sign-in failed because Google isn't configured for this site. Please contact your admin or try again later."
    : null;

  useEffect(() => {
    // If already authenticated, redirect to notes
    if (authState.isAuthenticated) {
      router.push("/notes");
    }
  }, [authState.isAuthenticated, router]);

  const handleGoogleSignIn = () => {
    if (!process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID) {
      toast.error("Google sign-in isn't configured. Add your NEXT_PUBLIC_GOOGLE_CLIENT_ID to .env.local.");
      return;
    }

    setIsLoading(true);
    signIn("google", { callbackUrl: "/notes" }).catch(() => {
      toast.error("Google sign-in failed. Please try again.");
      setIsLoading(false);
    });
  };

  // Don't show sign-in if already authenticated
  if (authState.isAuthenticated) {
    return null;
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex">
      {/* Left Section - Branding */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden bg-linear-to-br from-secondary to-accent">
        {/* Animated background gradient orbs */}
        <div className="absolute inset-0 overflow-hidden">
          <div
            className="absolute top-1/4 left-1/4 w-96 h-96 bg-primary/30 rounded-full blur-3xl"
          />
          <div
            className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-primary/20 rounded-full blur-3xl"
          />
        </div>

        <div className="relative z-10 flex flex-col items-center justify-center px-12 text-center">
          <div
            className="mb-6"
          >
            <span
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary/10 border border-primary/30 text-primary text-sm font-medium mb-8"
            >
              <Sparkles className="w-4 h-4 text-primary" />
              Developer Tools Reimagined
            </span>
          </div>

          <h1
            className="text-5xl md:text-6xl lg:text-7xl font-semibold mb-6 leading-tight"
          >
            <span className="text-foreground">DevUtils</span>
          </h1>

          <p
            className="text-xl md:text-2xl text-foreground/70 max-w-md"
          >
            Centralize frequently used developer commands, snippets, links, and notes into a single, searchable clipboard vault with instant copy and click-to-copy access.
          </p>

          <div
            className="mt-8 inline-flex items-center gap-3 px-4 py-3 rounded-lg border border-primary/40 bg-primary/10"
          >
            <span className="px-2 py-0.5 rounded-full bg-primary text-primary-foreground text-xs font-semibold ">
              NEW
            </span>
            <Lock className="w-4 h-4 text-primary shrink-0" />
            <span className="text-sm md:text-base font-medium text-foreground">
              Your notes are now stored encrypted
            </span>
          </div>
        </div>
      </div>

      {/* Right Section - Sign In */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-4 md:p-8 bg-background relative overflow-hidden">
        {/* Gradient background in corners - right section only */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute inset-0 bg-size-[40px_40px] bg-[linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)]" />
          <div className="absolute inset-0 mask-[radial-gradient(ellipse_60%_50%_at_50%_50%,#000_70%,transparent_100%)] bg-primary/5" />
          {/* Top-right corner gradient */}
          <div
            className="absolute top-0 right-0 w-96 h-96 bg-primary/20 rounded-full blur-3xl"
          />
          {/* Bottom-left corner gradient (of right section) */}
          <div
            className="absolute bottom-0 left-0 w-96 h-96 bg-primary/20 rounded-full blur-3xl"
          />
        </div>
        <div className="w-full max-w-md relative z-10">
          {/* Mobile Logo */}
          <div className="lg:hidden text-center mb-8">
            <h1 className="text-3xl font-semibold text-foreground mb-2">DevUtils</h1>
            <p className="text-foreground/60 text-sm">
              Developer Tools Reimagined
            </p>
          </div>

          {/* Sign In Card */}
          <div
            className="bg-secondary border-2 border-border rounded-xl p-8 md:p-10 space-y-6"
          >
            <div className="text-center space-y-2">
              <h2 className="text-2xl font-semibold text-foreground">Welcome Back</h2>
              <p className="text-foreground/60 text-sm">
                Sign in to access your developer tools
              </p>
            </div>

            {errorMessage && (
              <div className="rounded-lg border border-danger/40 bg-danger/10 text-danger text-sm p-3">
                {errorMessage}
              </div>
            )}

            {/* Google Sign In Button */}
            <button
              onClick={handleGoogleSignIn}
              disabled={isLoading}
              className={cn(
                "w-full flex items-center justify-center gap-3 px-6 py-4 rounded-lg",
                "bg-primary text-primary-foreground font-semibold",
                "hover:opacity-90 transition-all duration-200",
                " active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed",
                ""
              )}
            >
              {isLoading ? (
                <>
                  <div className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                <>
                  <Chrome className="w-5 h-5" />
                  <span>Sign in with Google</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
