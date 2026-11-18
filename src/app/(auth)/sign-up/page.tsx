import type { Metadata } from "next";
import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = { title: "Create account" };

export default function SignUpPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Create your Buy List</h1>
      <p className="mt-2 mb-8 text-[15px] text-ink-muted">
        Your Buy List is private to your account.
      </p>
      <AuthForm mode="sign-up" />
    </>
  );
}
