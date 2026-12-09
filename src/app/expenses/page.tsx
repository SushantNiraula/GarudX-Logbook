"use client";

import { useEffect, useState } from "react";
import Attachments from "@/components/Attachments";
import { Err } from "@/components/AuthGate";
import { Loading, useLoad } from "@/components/ui";
import { MonthPicker, Money, monthRange, thisMonth } from "@/components/finance/shared";
import { addClaim, deleteClaim, listClaims, listProjects, saveClaim } from "@/lib/data";
import { uid } from "@/lib/supabase";
import { short, today } from "@/lib/dates";
import { tracked } from "@/lib/saving";
import { CLAIM_STATUS_COLOR, CLAIM_STATUS_LABEL, type Claim, type Project } from "@/lib/types";

/** My lunch days and out-of-pocket expenses, and their status with the admins. */
export default function ExpensesPage() {
  const [ym, setYm] = useState(thisMonth(today()));
  const [me, setMe] = useState("");
  const [preset, setPreset] = useState("");
  const { from, to } = monthRange(ym);

  useEffect(() => {
    const t = setTimeout(() => {
      const d = new URLSearchParams(window.location.search).get("date");
      if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) setPreset(d);
      uid().then(setMe, () => {});
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const res = useLoad(async () => ({ claims: await listClaims(from, to), projects: await listProjects() }), [ym]);
  if (!res.data || !me) return <Loading error={res.error} />;
  const mine = res.data.claims.filter((c) => c.user_id === me);
  const lunch = mine.filter((c) => c.kind === "lunch" && c.status !== "rejected");
  const exp = mine.filter((c) => c.kind === "expense" && c.status !== "rejected");
  const owed = mine.filter((c) => c.status === "submitted" || c.status === "approved").reduce((s, c) => s + Number(c.amount), 0);

  return (
    <div className="space-y-4 max-w-2xl mx-auto">
      <div>
        <h1 className="h1">My expenses</h1>
        <p className="text-sm text-muted">Lunch days (tick them on My day) and anything you paid from your own pocket for work. Only you and the admins see these.</p>
      </div>
      <NewExpense key={preset} date={preset || today()} projects={res.data.projects} onDone={res.reload} />
      <div className="card p-3 flex flex-wrap items-center gap-3 text-sm">
        <MonthPicker value={ym} onChange={setYm} />
        <span>🍱 {lunch.length} days · <Money n={lunch.reduce((s, c) => s + Number(c.amount), 0)} /></span>
        <span>🧾 <Money n={exp.reduce((s, c) => s + Number(c.amount), 0)} /></span>
        <span className="ml-auto">Still to receive: <b><Money n={owed} /></b></span>
      </div>
      <div className="card divide-y divide-line">
        {mine.map((c) => <MyClaim key={c.id} c={c} projects={res.data!.projects} onChange={res.reload} />)}
        {mine.length === 0 && <p className="p-6 text-center text-muted">Nothing this month.</p>}
      </div>
    </div>
  );
}

function NewExpense({ date, projects, onDone }: { date: string; projects: Project[]; onDone: () => void }) {
  const [f, setF] = useState({ date, amount: "", description: "", project_id: "" });
  const [open, setOpen] = useState(date !== today());
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState<Claim | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    const amount = Number(f.amount);
    if (!(amount > 0)) return setErr("Enter the amount you paid.");
    if (!f.description.trim()) return setErr("Say what it was for.");
    try {
      const c = await addClaim({ date: f.date, kind: "expense", amount, description: f.description.trim(), project_id: f.project_id || null });
      setSaved(c);
      setF({ ...f, amount: "", description: "" });
      onDone();
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
    }
  }

  if (!open) return <button className="btn w-full" onClick={() => setOpen(true)}>+ Add an expense I paid</button>;
  return (
    <form onSubmit={submit} className="card p-4 space-y-2">
      <div className="grid sm:grid-cols-[10rem_9rem_1fr] gap-2">
        <input type="date" className="field" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required />
        <input type="number" className="field text-right" min={1} step="1" inputMode="decimal" placeholder="Rs" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
        <input className="field" placeholder="What for, e.g. Taxi to test field, M3 screws" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
      </div>
      <select className="field" value={f.project_id} onChange={(e) => setF({ ...f, project_id: e.target.value })}>
        <option value="">Office / no project</option>
        {projects.filter((p) => p.status === "active").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <div className="flex gap-2">
        <button className="btn">Submit to admin</button>
        <button type="button" className="btn-ghost" onClick={() => { setOpen(false); setSaved(null); }}>Close</button>
      </div>
      <Err msg={err} />
      {saved && (
        <div className="rounded-lg bg-accent-soft p-3 text-sm space-y-2">
          <div>Submitted <Money n={saved.amount} /> for “{saved.description}”. Add a photo of the bill if you have one:</div>
          <Attachments key={saved.id} owner={{ claim_id: saved.id }} />
        </div>
      )}
    </form>
  );
}

function MyClaim({ c, projects, onChange }: { c: Claim; projects: Project[]; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const p = projects.find((x) => x.id === c.project_id);
  const editable = c.status === "submitted";
  return (
    <div className="p-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-2">
        <span className="w-16 text-muted">{short(c.date)}</span>
        <button className="flex-1 text-left min-w-[8rem]" onClick={() => setOpen((o) => !o)}>
          {c.kind === "lunch" ? "🍱 Lunch" : `🧾 ${c.description}`}
          {p && <span className="ml-1 text-xs text-muted">· {p.name}</span>}
        </button>
        <Money n={c.amount} />
        <span className="text-xs font-semibold w-16 text-right" style={{ color: CLAIM_STATUS_COLOR[c.status] }}>{CLAIM_STATUS_LABEL[c.status]}</span>
      </div>
      {c.admin_note && <div className="pl-0 sm:pl-[4.5rem] text-xs text-red-600">Admin: {c.admin_note}</div>}
      {c.paid_on && <div className="pl-0 sm:pl-[4.5rem] text-xs text-muted">Paid on {short(c.paid_on)}</div>}
      {open && (
        <div className="pl-0 sm:pl-[4.5rem] mt-2 space-y-2">
          {c.kind === "expense" && <Attachments owner={{ claim_id: c.id }} canEdit={editable} />}
          {editable && c.kind === "expense" && (
            <button className="link text-xs" onClick={async () => {
              const v = prompt("Correct amount (Rs):", String(c.amount));
              if (!v || !(Number(v) > 0)) return;
              await tracked(saveClaim(c.id, { amount: Number(v) }));
              onChange();
            }}>Change amount</button>
          )}
          {editable && (
            <button className="text-xs text-red-600 hover:underline ml-3" onClick={async () => {
              if (!confirm("Withdraw this claim?")) return;
              await tracked(deleteClaim(c.id));
              onChange();
            }}>Withdraw</button>
          )}
          {!editable && <p className="text-xs text-muted">Reviewed by an admin, so it can&apos;t be changed. Message an admin if something is wrong.</p>}
        </div>
      )}
    </div>
  );
}
