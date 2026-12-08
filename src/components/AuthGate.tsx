"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { sb } from "@/lib/supabase";
import { myProfile } from "@/lib/data";
import type { Profile } from "@/lib/types";

type Stage = "loading" | "signin" | "enroll" | "verify" | "recovery" | "inactive" | "ready";

const ProfileCtx = createContext<{ profile: Profile; refresh: () => void } | null>(null);

export function useProfile(): Profile {
  const c = useContext(ProfileCtx);
  if (!c) throw new Error("useProfile outside AuthGate");
  return c.profile;
}

export function useIsAdmin(): boolean {
  return useProfile().role === "admin";
}

/**
 * Everything behind this gate needs password + authenticator (aal2) and an active profile.
 * The database enforces the same rules; this gate is for usability.
 */
export default function AuthGate({ children }: { children: ReactNode }) {
  const [stage, setStage] = useState<Stage>("loading");
  const [profile, setProfile] = useState<Profile | null>(null);

  const evaluate = useCallback(async () => {
    const { data: s } = await sb().auth.getSession();
    if (!s.session) return setStage("signin");
    const { data: aal } = await sb().auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.currentLevel !== "aal2") {
      const { data: f } = await sb().auth.mfa.listFactors();
      const verified = (f?.totp ?? []).filter((x) => x.status === "verified");
      return setStage(verified.length ? "verify" : "enroll");
    }
    try {
      const p = await myProfile();
      if (!p || !p.active) return setStage("inactive");
      setProfile(p);
      setStage("ready");
    } catch {
      setStage("inactive");
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(evaluate, 0);
    const { data: sub } = sb().auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setStage("recovery");
      else if (event === "SIGNED_OUT") setStage("signin");
      else if (event === "SIGNED_IN" || event === "MFA_CHALLENGE_VERIFIED") setTimeout(evaluate, 0);
    });
    return () => {
      clearTimeout(t);
      sub.subscription.unsubscribe();
    };
  }, [evaluate]);

  if (stage === "ready" && profile) {
    return <ProfileCtx.Provider value={{ profile, refresh: evaluate }}>{children}</ProfileCtx.Provider>;
  }
  return (
    <Frame>
      {stage === "loading" && <p className="text-muted">Checking session…</p>}
      {stage === "signin" && <SignIn />}
      {stage === "enroll" && <Enroll onDone={evaluate} />}
      {stage === "verify" && <Verify onDone={evaluate} />}
      {stage === "recovery" && <NewPassword onDone={evaluate} />}
      {stage === "inactive" && (
        <p className="text-sm">This account is not active. Ask the GarudX admin to reactivate it.</p>
      )}
      {(stage === "enroll" || stage === "verify" || stage === "inactive") && (
        <button className="btn-ghost mt-4 w-full" onClick={() => sb().auth.signOut()}>
          Sign out
        </button>
      )}
    </Frame>
  );
}

export function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh flex items-center justify-center p-6">
      <div className="w-full max-w-sm card p-6">
        <div className="mb-5">
          <div className="text-accent font-bold text-2xl tracking-tight">GarudX Logbook</div>
          <div className="text-muted text-sm">Team daily log · invited members only</div>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Err({ msg }: { msg: string }) {
  return msg ? <p className="text-sm text-red-600 dark:text-red-400 mt-2">{msg}</p> : null;
}

function SignIn() {
  const [mode, setMode] = useState<"in" | "admin" | "reset">("in");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [name, setName] = useState("");
  const [msg, setMsg] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setInfo("");
    setBusy(true);
    try {
      if (mode === "in") {
        const { error } = await sb().auth.signInWithPassword({ email, password: pw });
        if (error) throw error;
      } else if (mode === "admin") {
        if (pw.length < 12) throw new Error("Use at least 12 characters.");
        const { data, error } = await sb().auth.signUp({
          email,
          password: pw,
          options: { emailRedirectTo: window.location.origin, data: { full_name: name } },
        });
        if (error) throw new Error(/database error|invitation/i.test(error.message) ? "Only the configured admin email can do first-time setup." : error.message);
        if (!data.session) setInfo("Check your email for the confirmation link, then sign in here.");
      } else {
        const { error } = await sb().auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
        if (error) throw error;
        setInfo("If that email has an account, a reset link is on its way.");
      }
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      {mode === "admin" && (
        <input className="field" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} />
      )}
      <input className="field" type="email" autoComplete="username" placeholder="Email" value={email}
        onChange={(e) => setEmail(e.target.value)} required />
      {mode !== "reset" && (
        <input className="field" type="password" placeholder="Password" value={pw}
          autoComplete={mode === "admin" ? "new-password" : "current-password"}
          onChange={(e) => setPw(e.target.value)} required />
      )}
      <button className="btn w-full" disabled={busy}>
        {mode === "in" ? "Sign in" : mode === "admin" ? "Create the admin account" : "Send reset link"}
      </button>
      <Err msg={msg} />
      {info && <p className="text-sm text-muted">{info}</p>}
      <div className="flex justify-between text-sm pt-1">
        {mode !== "in" ? (
          <button type="button" className="link" onClick={() => setMode("in")}>Back to sign in</button>
        ) : (
          <button type="button" className="link" onClick={() => setMode("reset")}>Forgot password</button>
        )}
        {mode === "in" && (
          <button type="button" className="link" onClick={() => setMode("admin")}>Admin first-time setup</button>
        )}
      </div>
      {mode === "in" && <p className="text-xs text-muted pt-2">New team member? Open the invite link your admin sent you.</p>}
    </form>
  );
}

function Enroll({ onDone }: { onDone: () => void }) {
  const [qr, setQr] = useState("");
  const [secret, setSecret] = useState("");
  const [factorId, setFactorId] = useState("");
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    let live = true;
    (async () => {
      const { data: f } = await sb().auth.mfa.listFactors();
      for (const x of f?.all ?? []) if (x.status === "unverified") await sb().auth.mfa.unenroll({ factorId: x.id });
      const { data, error } = await sb().auth.mfa.enroll({ factorType: "totp", friendlyName: `Authenticator ${Date.now()}` });
      if (!live) return;
      if (error) return setMsg(error.message);
      setFactorId(data.id);
      setQr(data.totp.qr_code);
      setSecret(data.totp.secret);
    })();
    return () => {
      live = false;
    };
  }, []);

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    const { data: ch, error: e1 } = await sb().auth.mfa.challenge({ factorId });
    if (e1) return setMsg(e1.message);
    const { error } = await sb().auth.mfa.verify({ factorId, challengeId: ch.id, code: code.trim() });
    if (error) return setMsg(error.message);
    onDone();
  }

  return (
    <form onSubmit={verify} className="space-y-3">
      <p className="text-sm">
        One last step: two-factor login. Install an authenticator app (Google Authenticator, Microsoft Authenticator, Aegis, 2FAS),
        scan this code, and type the 6 digits it shows.
      </p>
      {qr ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={qr} alt="Authenticator QR code" className="w-48 h-48 mx-auto bg-white rounded-lg p-2" />
      ) : (
        <p className="text-muted">Preparing…</p>
      )}
      {secret && <p className="text-xs text-muted break-all">Or enter this key: <span className="font-mono">{secret}</span></p>}
      <input className="field text-center tracking-[0.3em] font-mono" inputMode="numeric" maxLength={6}
        placeholder="123456" value={code} onChange={(e) => setCode(e.target.value)} required />
      <button className="btn w-full" disabled={!factorId}>Turn on 2FA</button>
      <Err msg={msg} />
    </form>
  );
}

function Verify({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    const { data: f } = await sb().auth.mfa.listFactors();
    const factor = (f?.totp ?? []).find((x) => x.status === "verified");
    if (!factor) return setMsg("No authenticator found.");
    const { error } = await sb().auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.trim() });
    if (error) return setMsg(error.message);
    onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="text-sm">Enter the 6-digit code from your authenticator app.</p>
      <input className="field text-center tracking-[0.3em] font-mono" inputMode="numeric" maxLength={6}
        autoFocus placeholder="123456" value={code} onChange={(e) => setCode(e.target.value)} required />
      <button className="btn w-full">Verify</button>
      <Err msg={msg} />
    </form>
  );
}

function NewPassword({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState("");
  const [msg, setMsg] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 12) return setMsg("Use at least 12 characters.");
    const { error } = await sb().auth.updateUser({ password: pw });
    if (error) return setMsg(error.message);
    onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="text-sm">Choose a new password.</p>
      <input className="field" type="password" autoComplete="new-password" value={pw}
        onChange={(e) => setPw(e.target.value)} required />
      <button className="btn w-full">Save password</button>
      <Err msg={msg} />
    </form>
  );
}
