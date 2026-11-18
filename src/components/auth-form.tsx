"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth/client";
import { buttonClass } from "./button";

type Mode = "sign-in" | "sign-up";

const inputClass =
  "mt-1.5 block w-full rounded-md border border-line-strong bg-surface px-3 h-10 text-[15px] text-ink placeholder:text-ink-faint focus:border-ink focus:outline-none";

/** Maps auth errors to plain language without revealing whether an email exists on sign-in. */
function messageFor(mode: Mode, code: string | undefined, status: number | undefined): string {
  if (status === 429) return "Too many attempts. Wait a minute and try again.";
  if (mode === "sign-in") return "That email and password don’t match an account.";
  switch (code) {
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return "An account with this email already exists. Sign in instead.";
    case "PASSWORD_TOO_SHORT":
      return "Use at least 10 characters for your password.";
    case "PASSWORD_TOO_LONG":
      return "Use at most 128 characters for your password.";
    case "INVALID_EMAIL":
      return "Enter a valid email address.";
    default:
      return "We couldn’t create your account. Try again.";
  }
}

export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    setPending(true);
    try {
      const res =
        mode === "sign-up"
          ? await authClient.signUp.email({
              email,
              password,
              name: String(form.get("name") ?? "").trim() || email.split("@")[0],
            })
          : await authClient.signIn.email({ email, password });
      if (res.error) {
        setError(messageFor(mode, res.error.code, res.error.status));
        return;
      }
      router.replace("/buy-list");
      router.refresh();
    } catch {
      setError("We couldn’t reach the server. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  const isSignUp = mode === "sign-up";

  return (
    <form onSubmit={onSubmit} noValidate={false} className="space-y-5">
      {isSignUp && (
        <div>
          <label htmlFor="name" className="text-sm font-medium">
            Name <span className="font-normal text-ink-faint">(optional)</span>
          </label>
          <input id="name" name="name" autoComplete="name" maxLength={80} className={inputClass} />
        </div>
      )}
      <div>
        <label htmlFor="email" className="text-sm font-medium">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          maxLength={254}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="password" className="text-sm font-medium">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          minLength={isSignUp ? 10 : undefined}
          maxLength={128}
          autoComplete={isSignUp ? "new-password" : "current-password"}
          aria-describedby={isSignUp ? "password-hint" : undefined}
          className={inputClass}
        />
        {isSignUp && (
          <p id="password-hint" className="mt-1.5 text-sm text-ink-faint">
            At least 10 characters.
          </p>
        )}
      </div>

      <div aria-live="polite">
        {error && (
          <p role="alert" className="rounded-md bg-negative-bg px-3 py-2 text-sm text-negative">
            {error}
          </p>
        )}
      </div>

      <button type="submit" disabled={pending} className={buttonClass("primary", "w-full")}>
        {pending ? (isSignUp ? "Creating account…" : "Signing in…") : isSignUp ? "Create account" : "Sign in"}
      </button>

      <p className="text-sm text-ink-muted">
        {isSignUp ? (
          <>
            Already have an account?{" "}
            <Link href="/sign-in" className="font-medium text-ink underline underline-offset-2">
              Sign in
            </Link>
          </>
        ) : (
          <>
            New to Buynd?{" "}
            <Link href="/sign-up" className="font-medium text-ink underline underline-offset-2">
              Create an account
            </Link>
          </>
        )}
      </p>
    </form>
  );
}
