"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Err, Frame } from "@/components/AuthGate";
import { inviteInfo } from "@/lib/data";
import { sb } from "@/lib/supabase";

/** Invite link landing page: /join#<token>. The token stays in the URL fragment, so it never reaches server logs. */
export default function Join() {
  const [token, setToken] = useState("");
  const [info, setInfo] = useState<{ email: string; full_name: string; usable: boolean } | null | undefined>(undefined);
  const [name, setName] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = (window.location.hash.slice(1) || new URLSearchParams(window.location.search).get("token") || "").trim();
    const run = async () => {
      setToken(t);
      if (!t) return setInfo(null);
      try {
        const i = await inviteInfo(t);
        setInfo(i);
        if (i) setName(i.full_name);
      } catch {
        setInfo(null);
      }
    };
    void run();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (pw.length < 12) return setErr("Use at least 12 characters.");
    if (pw !== pw2) return setErr("The two passwords differ.");
    if (!info) return;
    setBusy(true);
    try {
      await sb().auth.signOut({ scope: "local" });
      const { data, error } = await sb().auth.signUp({
        email: info.email,
        password: pw,
        options: { emailRedirectTo: window.location.origin, data: { full_name: name.trim(), invite_token: token } },
      });
      if (error) throw new Error(/database error/i.test(error.message) ? "This invite link is invalid, used or expired. Ask the admin for a new one." : error.message);
      if (data.session) window.location.replace("/");
      else setMsg(`Account created. Open the confirmation email sent to ${info.email}, then sign in.`);
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Frame>
      {info === undefined && <p className="text-muted">Checking invite…</p>}
      {info === null && <p className="text-sm">This invite link is not valid. Ask the GarudX admin to send a new one.</p>}
      {info && !info.usable && <p className="text-sm">This invite was already used or has expired. If you already made your account, <Link className="link" href="/">sign in</Link>. Otherwise ask the admin for a new link.</p>}
      {info?.usable && !msg && (
        <form onSubmit={submit} className="space-y-3">
          <p className="text-sm">You were invited to the GarudX team log. Set up your account.</p>
          <label className="block"><span className="lbl">Email</span><input className="field opacity-70" value={info.email} readOnly autoComplete="username" /></label>
          <label className="block"><span className="lbl">Your name</span><input className="field" value={name} onChange={(e) => setName(e.target.value)} required /></label>
          <label className="block"><span className="lbl">Password (12+ characters)</span>
            <input className="field" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required /></label>
          <label className="block"><span className="lbl">Password again</span>
            <input className="field" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required /></label>
          <button className="btn w-full" disabled={busy}>Create my account</button>
          <p className="text-xs text-muted">Next you will set up two-factor login with an authenticator app on your phone.</p>
          <Err msg={err} />
        </form>
      )}
      {msg && <p className="text-sm">{msg}</p>}
    </Frame>
  );
}
