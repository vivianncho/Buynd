import type { Metadata } from "next";
import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <>
      <h1 className="mb-8 text-2xl font-semibold tracking-tight">Sign in</h1>
      <AuthForm mode="sign-in" />
    </>
  );
}
