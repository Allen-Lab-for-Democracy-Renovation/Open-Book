"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AuthCard, buttonClass, inputClass } from "@/components/auth/AuthCard";
import { PASSWORD_MIN_LENGTH } from "@/lib/password-rules";

type Step =
  | { kind: "email" }
  | { kind: "password" }
  | { kind: "forgot" }
  | { kind: "setup"; role: "admin" | "staff"; reset: boolean }
  | { kind: "unknown" };

async function post(url: string, body: object) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { ok: res.ok, data: await res.json().catch(() => ({})) };
}

/**
 * One sign-in page for admins and staff. Step 1 asks for an email. If the
 * person has an account, step 2 asks for their password. If an admin has
 * added them but they haven't signed in yet, or reset their password, step 2
 * asks for the one-time code the admin gave them and a new password.
 */
export default function LoginPage() {
  const [step, setStep] = useState<Step>({ kind: "email" });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [department, setDepartment] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Move focus to the new heading when the step changes, so screen reader
  // and keyboard users know the page moved on.
  useEffect(() => {
    if (step.kind !== "email") headingRef.current?.focus();
  }, [step.kind]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  /** Asks the server where this email stands. From the forgot-password
   *  step, an account that hasn't been reset yet gets an explanation. */
  const lookUp = (fromForgot: boolean) =>
    run(async () => {
      const { ok, data } = await post("/api/auth/check", { email });
      if (!ok) return setError(data.error || "Couldn't check that email.");
      if (data.status === "setup") {
        setName(data.name || "");
        setDepartment(data.department || "");
        setStep({ kind: "setup", role: data.role, reset: data.reset });
      } else if (data.status === "password") {
        if (fromForgot) {
          setError(
            "Your password hasn't been reset yet. Ask your administrator to click Reset password next to your name, then try again."
          );
        } else setStep({ kind: "password" });
      } else setStep({ kind: "unknown" });
    });

  const checkEmail = (e: React.FormEvent) => {
    e.preventDefault();
    lookUp(false);
  };

  const signIn = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const { ok, data } = await post("/api/auth/login", { email, password });
      if (!ok) return setError(data.error || "Sign-in failed.");
      window.location.assign(data.redirect);
    });
  };

  const setUp = (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) return setError("Passwords don't match.");
    run(async () => {
      const { ok, data } = await post("/api/auth/setup", { email, code, name, password, department });
      if (!ok) return setError(data.error || "Couldn't set up your account.");
      window.location.assign(data.redirect);
    });
  };

  const startOver = () => {
    setStep({ kind: "email" });
    setPassword("");
    setConfirm("");
    setCode("");
    setError("");
  };

  const errorText = error && (
    <p role="alert" className="text-sm text-red-600">
      {error}
    </p>
  );

  const emailLine = (
    <p className="text-sm text-gray-600 text-center mt-1 mb-6">
      <span className="font-medium text-gray-900 break-all">{email}</span>{" "}
      <button type="button" onClick={startOver} className="text-blue-600 hover:underline">
        Change
      </button>
    </p>
  );

  return (
    <AuthCard>
      {step.kind === "email" && (
        <>
          <h1 className="text-2xl font-semibold tracking-tight text-center">Sign in to OpenBook</h1>
          <p className="text-gray-500 text-center mt-1 mb-6">For town admins and staff</p>
          <form onSubmit={checkEmail} className="space-y-4">
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1">
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
                required
              />
            </div>
            {errorText}
            <button type="submit" disabled={busy} className={buttonClass}>
              {busy ? "Checking..." : "Continue"}
            </button>
          </form>
          <p className="text-xs text-gray-500 text-center mt-6">
            Setting up a brand-new portal?{" "}
            <Link href="/admin/register" className="underline">
              Create the first admin account
            </Link>
          </p>
        </>
      )}

      {step.kind === "password" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold tracking-tight text-center outline-none">
            Welcome back
          </h1>
          {emailLine}
          <form onSubmit={signIn} className="space-y-4">
            <div>
              <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-1">
                Password
              </label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClass}
                required
              />
            </div>
            {errorText}
            <button type="submit" disabled={busy} className={buttonClass}>
              {busy ? "Signing in..." : "Sign in"}
            </button>
          </form>
          <p className="text-sm text-center mt-6">
            <button
              type="button"
              onClick={() => {
                setError("");
                setStep({ kind: "forgot" });
              }}
              className="text-blue-600 hover:underline"
            >
              Forgot password?
            </button>
          </p>
        </>
      )}

      {step.kind === "forgot" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold tracking-tight text-center outline-none">
            Forgot your password?
          </h1>
          {emailLine}
          <div className="space-y-4 text-sm text-gray-700">
            <p>
              Ask one of your town&apos;s OpenBook administrators to reset your password. They&apos;ll
              give you a <strong>reset code</strong>.
            </p>
            <p>Once you have it, continue here to enter the code and choose a new password.</p>
            {errorText}
            <button type="button" onClick={() => lookUp(true)} disabled={busy} className={buttonClass}>
              {busy ? "Checking..." : "I have my reset code"}
            </button>
            <button
              type="button"
              onClick={() => {
                setError("");
                setStep({ kind: "password" });
              }}
              className="w-full text-sm text-gray-600 hover:underline"
            >
              Back to sign in
            </button>
          </div>
        </>
      )}

      {step.kind === "setup" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold tracking-tight text-center outline-none">
            {step.reset ? "Choose a new password" : "Set up your account"}
          </h1>
          {emailLine}
          <form onSubmit={setUp} className="space-y-4">
            <div>
              <label htmlFor="code" className="block text-sm font-medium text-gray-700 mb-1">
                {step.reset ? "Reset code" : "Setup code"}
              </label>
              <input
                id="code"
                type="text"
                autoComplete="one-time-code"
                autoCapitalize="characters"
                spellCheck={false}
                aria-describedby="code-hint"
                placeholder="XXXX-XXXX"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className={`${inputClass} font-mono tracking-wider`}
                required
              />
              <p id="code-hint" className="text-xs text-gray-500 mt-1">
                Your OpenBook administrator gave you this code. Don&apos;t have it? Ask them for it.
              </p>
            </div>
            <div>
              <label htmlFor="name" className="block text-sm font-medium text-gray-700 mb-1">
                Your name
              </label>
              <input
                id="name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputClass}
                required
              />
            </div>
            {step.role === "staff" && (
              <div>
                <label htmlFor="department" className="block text-sm font-medium text-gray-700 mb-1">
                  Department
                </label>
                <input
                  id="department"
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="e.g., Public Works"
                  className={inputClass}
                />
              </div>
            )}
            <div>
              <label htmlFor="new-password" className="block text-sm font-medium text-gray-700 mb-1">
                Choose a password
              </label>
              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                minLength={PASSWORD_MIN_LENGTH}
                aria-describedby="password-hint"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClass}
                required
              />
              <p id="password-hint" className="text-xs text-gray-500 mt-1">
                At least {PASSWORD_MIN_LENGTH} characters. A short phrase works well.
              </p>
            </div>
            <div>
              <label htmlFor="confirm-password" className="block text-sm font-medium text-gray-700 mb-1">
                Confirm password
              </label>
              <input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                minLength={PASSWORD_MIN_LENGTH}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className={inputClass}
                required
              />
            </div>
            {errorText}
            <button type="submit" disabled={busy} className={buttonClass}>
              {busy ? "Saving..." : "Finish and sign in"}
            </button>
          </form>
        </>
      )}

      {step.kind === "unknown" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold tracking-tight text-center outline-none">
            Not on the list yet
          </h1>
          {emailLine}
          <p className="text-gray-600 text-center text-sm">
            This email hasn&apos;t been added to OpenBook. Ask one of your town&apos;s OpenBook
            administrators to add it on their Users page, then try again.
          </p>
        </>
      )}
    </AuthCard>
  );
}
