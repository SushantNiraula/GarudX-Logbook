"use client";

import { useState } from "react";
import AdminOnly from "@/components/AdminOnly";
import { Err, useProfile } from "@/components/AuthGate";
import { Loading, Section, useLoad } from "@/components/ui";
import { createInvite, listInvites, listProfiles, resetTwoFactor, revokeInvite, saveProfile } from "@/lib/data";
import { short } from "@/lib/dates";
import { tracked } from "@/lib/saving";
import { personName, type Invite, type Role } from "@/lib/types";

export default function Team() {
  return (
    <AdminOnly>
      <TeamPage />
    </AdminOnly>
  );
}

function inviteState(i: Invite): string {
  if (i.used_at) return `joined ${short(i.used_at.slice(0, 10))}`;
  if (i.revoked) return "cancelled";
  if (new Date(i.expires_at) < new Date()) return "expired";
  return `waiting · expires ${short(i.expires_at.slice(0, 10))}`;
}

function TeamPage() {
  const me = useProfile();
  const res = useLoad(async () => ({ people: await listProfiles(), invites: await listInvites() }), []);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("member");
  const [link, setLink] = useState<{ email: string; url: string } | null>(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);

  if (!res.data) return <Loading error={res.error} />;

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setCopied(false);
    try {
      const token = await createInvite(email.trim(), name.trim(), role);
      setLink({ email: email.trim(), url: `${window.location.origin}/join#${token}` });
      setEmail("");
      setName("");
      setRole("member");
      res.reload();
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
    }
  }

  const message = link
    ? `Hi, you're invited to the GarudX Logbook, where we log daily work. Open this link to create your account (valid 7 days, works once):\n${link.url}\nYou'll need an authenticator app (e.g. Google Authenticator) on your phone for two-factor login.`
    : "";

  return (
    <div className="space-y-4 max-w-4xl mx-auto">
      <h1 className="h1">Team</h1>

      <Section title="Invite someone">
        <form onSubmit={invite} className="flex flex-wrap gap-2">
          <input className="field flex-1 min-w-[14rem]" type="email" placeholder="their@email.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <input className="field flex-1 min-w-[10rem]" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <select className="field !w-auto" value={role} onChange={(e) => setRole(e.target.value as Role)}>
            <option value="member">Member</option>
            <option value="admin">Admin</option>
          </select>
          <button className="btn">Create invite link</button>
        </form>
        <Err msg={err} />
        {link && (
          <div className="mt-3 p-3 rounded-lg bg-accent-soft space-y-2">
            <p className="text-sm">Send this to <b>{link.email}</b> on WhatsApp, Viber or email. It is shown only once.</p>
            <textarea className="field text-sm" rows={4} readOnly value={message} onFocus={(e) => e.target.select()} />
            <div className="flex gap-2">
              <button className="btn-ghost" onClick={async () => { await navigator.clipboard.writeText(message); setCopied(true); }}>
                {copied ? "✓ Copied" : "Copy message"}
              </button>
              <a className="btn-ghost" href={`mailto:${link.email}?subject=${encodeURIComponent("Your GarudX Logbook invite")}&body=${encodeURIComponent(message)}`}>
                Open in email
              </a>
            </div>
          </div>
        )}
      </Section>

      <Section title="People">
        <div className="divide-y divide-line">
          {res.data.people.map((p) => (
            <div key={p.id} className={`flex flex-wrap items-center gap-2 py-2 ${p.active ? "" : "opacity-50"}`}>
              <div className="flex-1 min-w-[12rem]">
                <div className="font-medium">{personName(p)} {p.id === me.id && <span className="text-xs text-muted">(you)</span>}</div>
                <div className="text-xs text-muted">{p.email} · since {short(p.created_at.slice(0, 10))}</div>
              </div>
              <select className="field !w-auto text-sm" value={p.role} disabled={p.id === me.id}
                onChange={async (e) => { await tracked(saveProfile(p.id, { role: e.target.value as Role })); res.reload(); }}>
                <option value="member">Member</option>
                <option value="admin">Admin</option>
              </select>
              {p.id !== me.id && (
                <>
                  <button className="btn-ghost text-sm" onClick={async () => {
                    if (!confirm(`Reset two-factor login for ${personName(p)}? They will scan a new QR code at next sign-in.`)) return;
                    await tracked(resetTwoFactor(p.id));
                  }}>Reset 2FA</button>
                  <button className="btn-ghost text-sm" onClick={async () => {
                    if (p.active && !confirm(`Deactivate ${personName(p)}? They lose access at once; their logs stay.`)) return;
                    await tracked(saveProfile(p.id, { active: !p.active }));
                    res.reload();
                  }}>{p.active ? "Deactivate" : "Reactivate"}</button>
                </>
              )}
            </div>
          ))}
        </div>
      </Section>

      <Section title="Invites">
        <div className="divide-y divide-line text-sm">
          {res.data.invites.map((i) => (
            <div key={i.id} className="flex items-center gap-2 py-2">
              <span className="flex-1">{i.full_name ? `${i.full_name} · ` : ""}{i.email} <span className="text-muted">({i.role})</span></span>
              <span className="text-muted">{inviteState(i)}</span>
              {!i.used_at && !i.revoked && new Date(i.expires_at) > new Date() && (
                <button className="link" onClick={async () => { await tracked(revokeInvite(i.id)); res.reload(); }}>Cancel</button>
              )}
            </div>
          ))}
          {res.data.invites.length === 0 && <p className="text-muted">No invites yet.</p>}
        </div>
        <p className="text-xs text-muted mt-2">Lost a link? Create a new invite for the same email; the old one stops working.</p>
      </Section>
    </div>
  );
}
