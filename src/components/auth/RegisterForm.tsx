"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { PASSWORD_MIN_LENGTH } from "@/lib/validation";
import { FormMessage, sendJson, SubmitButton, TextField } from "./form";
import { GoogleButton } from "./GoogleButton";

/** `google`: show "Continue with Google" (only once its keys are set up). */
export function RegisterForm({ google = false }: { google?: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (form.get("password") !== form.get("confirmPassword")) {
      setError("Passwords do not match.");
      return;
    }
    setPending(true);
    setError(null);
    const result = await sendJson("/api/auth/register", {
      name: form.get("name"),
      email: form.get("email"),
      password: form.get("password"),
    });
    if (!result.ok) {
      setError(result.error);
      setPending(false);
      return;
    }
    // First drop the pages prepared while signed out, then open the signed-in one.
    router.refresh();
    router.push("/onboarding");
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {error && <FormMessage tone="error">{error}</FormMessage>}
      {google && <GoogleButton />}
      <TextField label="Name" name="name" autoComplete="name" required maxLength={100} />
      <TextField label="Email" name="email" type="email" autoComplete="email" required />
      <TextField
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        minLength={PASSWORD_MIN_LENGTH}
        placeholder={`At least ${PASSWORD_MIN_LENGTH} characters`}
      />
      <TextField
        label="Confirm password"
        name="confirmPassword"
        type="password"
        autoComplete="new-password"
        required
        minLength={PASSWORD_MIN_LENGTH}
      />
      <SubmitButton pending={pending}>Create account</SubmitButton>
      <p className="text-center text-xs text-foreground/55">
        By creating an account you agree to how we handle your data in our{" "}
        <Link href="/privacy" className="font-medium text-foreground/75 underline underline-offset-2 hover:text-brand">
          privacy policy
        </Link>
        .
      </p>
      <p className="text-center text-sm text-foreground/60">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-foreground hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
