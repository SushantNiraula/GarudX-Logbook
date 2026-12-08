"use client";

import { useState } from "react";
import { Err, useProfile } from "@/components/AuthGate";
import { AutoInput, Section } from "@/components/ui";
import { saveProfile } from "@/lib/data";
import { sb } from "@/lib/supabase";

export default function Account() {
  const me = useProfile();
  const [pw, setPw] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  async function changePw(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setErr("");
    if (pw.length < 12) return setErr("Use at least 12 characters.");
    const { error } = await sb().auth.updateUser({ password: pw });
    if (error) return setErr(error.message);
    setPw("");
    setMsg("Password changed.");
  }

  return (
    <div className="space-y-4 max-w-xl mx-auto">
      <h1 className="h1">Account</h1>
      <Section title="You">
        <div className="space-y-3">
          <AutoInput label="Name" value={me.full_name} onSave={(v) => saveProfile(me.id, { full_name: v })} />
          <div className="text-sm"><span className="lbl">Email</span>{me.email}</div>
          <div className="text-sm"><span className="lbl">Role</span>{me.role === "admin" ? "Admin (sees everyone's logs)" : "Member (your logs are visible to you and the admin)"}</div>
        </div>
      </Section>
      <Section title="Password">
        <form onSubmit={changePw} className="flex gap-2">
          <input className="field" type="password" autoComplete="new-password" placeholder="New password" value={pw} onChange={(e) => setPw(e.target.value)} />
          <button className="btn">Change</button>
        </form>
        <Err msg={err} />
        {msg && <p className="text-sm text-muted mt-2">{msg}</p>}
      </Section>
      <Section title="Two-factor login">
        <p className="text-sm">On. Codes come from your authenticator app. Lost your phone? Ask the admin; they can reset your account.</p>
      </Section>
      <div className="flex gap-2">
        <button className="btn-ghost" onClick={() => sb().auth.signOut({ scope: "local" })}>Sign out on this device</button>
        <button className="btn-ghost" onClick={() => sb().auth.signOut({ scope: "global" })}>Sign out everywhere</button>
      </div>
    </div>
  );
}
