"use client";

import { useState } from "react";
import { Err } from "@/components/AuthGate";
import { Loading, useLoad } from "@/components/ui";
import { addReminder, deleteReminder, listProjects, listReminders, payReminder, type ReminderInput } from "@/lib/data";
import { bsLabel } from "@/lib/bs";
import { pretty, short, today } from "@/lib/dates";
import { tracked } from "@/lib/saving";
import type { PaymentReminder, Project } from "@/lib/types";
import { METHODS, Money, daysUntil } from "./shared";

export default function Bills() {
  const res = useLoad(async () => ({ list: await listReminders(), projects: await listProjects() }), []);
  if (!res.data) return <Loading error={res.error} />;
  const { list, projects } = res.data;
  const open = list.filter((r) => !r.paid_on);
  const done = list.filter((r) => r.paid_on).sort((a, b) => b.paid_on!.localeCompare(a.paid_on!)).slice(0, 20);
  return (
    <div className="space-y-4">
      <AddBill projects={projects} onDone={res.reload} />
      <h3 className="font-semibold">To pay</h3>
      <div className="card divide-y divide-line">
        {open.map((r) => <BillRow key={r.id} r={r} projects={projects} onChange={res.reload} />)}
        {open.length === 0 && <p className="p-6 text-center text-muted">Nothing due. Add rent, internet, supplier payments…</p>}
      </div>
      {done.length > 0 && (
        <>
          <h3 className="font-semibold">Recently paid</h3>
          <div className="card divide-y divide-line text-sm">
            {done.map((r) => (
              <div key={r.id} className="p-3 flex gap-2 text-muted">
                <span className="flex-1">{r.title}</span>
                <span>paid {short(r.paid_on!)}</span>
              </div>
            ))}
          </div>
        </>
      )}
      <p className="text-xs text-muted">Unpaid bills also appear on the Calendar for admins only. Paying one adds an expense to the money book; a monthly bill then schedules next month&apos;s.</p>
    </div>
  );
}

function AddBill({ projects, onDone }: { projects: Project[]; onDone: () => void }) {
  const empty: ReminderInput = { title: "", amount: null, party: "", category: "", project_id: null, due_date: today(), repeat_monthly: false, note: "" };
  const [f, setF] = useState<ReminderInput>(empty);
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (!f.title.trim()) return setErr("What is the payment for?");
    try {
      await addReminder({ ...f, title: f.title.trim(), category: f.category.trim() || f.title.trim() });
      setF(empty);
      onDone();
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
    }
  }

  if (!open) return <button className="btn w-full" onClick={() => setOpen(true)}>+ Add a bill or payment reminder</button>;
  return (
    <form onSubmit={submit} className="card p-4 space-y-2">
      <div className="grid sm:grid-cols-[1fr_10rem_11rem] gap-2">
        <input className="field" placeholder="What, e.g. Office rent, Internet, Motor supplier balance" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <input className="field text-right" type="number" min={0} step="0.01" placeholder="Amount (opt.)" value={f.amount ?? ""} onChange={(e) => setF({ ...f, amount: e.target.value ? Number(e.target.value) : null })} />
        <input className="field" type="date" value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} required />
      </div>
      <div className="grid sm:grid-cols-3 gap-2">
        <input className="field" placeholder="Pay to" value={f.party} onChange={(e) => setF({ ...f, party: e.target.value })} />
        <input className="field" placeholder="Category (default: title)" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} />
        <select className="field" value={f.project_id ?? ""} onChange={(e) => setF({ ...f, project_id: e.target.value || null })}>
          <option value="">Office / no project</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.repeat_monthly} onChange={(e) => setF({ ...f, repeat_monthly: e.target.checked })} /> Repeats every month (same English date)</label>
      <div className="flex gap-2">
        <button className="btn">Add</button>
        <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Close</button>
      </div>
      <Err msg={err} />
    </form>
  );
}

function BillRow({ r, projects, onChange }: { r: PaymentReminder; projects: Project[]; onChange: () => void }) {
  const [paying, setPaying] = useState(false);
  const [pay, setPay] = useState({ amount: r.amount ? String(r.amount) : "", method: "Bank transfer", date: today() });
  const [err, setErr] = useState("");
  const d = daysUntil(r.due_date, today());
  const p = projects.find((x) => x.id === r.project_id);

  async function confirmPay() {
    setErr("");
    const amt = Number(pay.amount);
    if (!(amt > 0)) return setErr("Amount?");
    try {
      await payReminder(r.id, amt, pay.date, pay.method);
      onChange();
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
    }
  }

  return (
    <div className="p-3 text-sm space-y-2">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-semibold">{r.title}</span>
        {r.repeat_monthly && <span className="text-xs text-muted">↻ monthly</span>}
        {r.party && <span className="text-muted">· {r.party}</span>}
        {p && <span className="text-xs rounded px-1.5" style={{ background: p.color, color: "#fff" }}>{p.name}</span>}
        <span className="ml-auto">{r.amount ? <Money n={r.amount} /> : <span className="text-muted">amount on payment</span>}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className={d < 0 ? "text-red-600 font-semibold" : d <= 3 ? "text-accent font-semibold" : "text-muted"}>
          Due {pretty(r.due_date)} · {bsLabel(r.due_date)} ({d < 0 ? `overdue ${-d} d` : d === 0 ? "today" : `in ${d} d`})
        </span>
        {!paying && <button className="btn-ghost !py-1 ml-auto" onClick={() => setPaying(true)}>Mark paid…</button>}
        {!paying && (
          <button className="text-xs text-red-600 hover:underline" onClick={async () => {
            if (!confirm(`Remove reminder “${r.title}”?`)) return;
            await tracked(deleteReminder(r.id));
            onChange();
          }}>Remove</button>
        )}
      </div>
      {paying && (
        <div className="flex flex-wrap items-center gap-1.5">
          <input className="field !w-28 !py-1 text-right" type="number" placeholder="Amount" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} />
          <select className="field !w-auto !py-1" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>
            {METHODS.map((x) => <option key={x}>{x}</option>)}
          </select>
          <input className="field !w-36 !py-1" type="date" value={pay.date} onChange={(e) => setPay({ ...pay, date: e.target.value })} />
          <button className="btn !py-1" onClick={confirmPay}>Confirm payment</button>
          <button className="btn-ghost !py-1" onClick={() => setPaying(false)}>Cancel</button>
          <Err msg={err} />
        </div>
      )}
    </div>
  );
}
