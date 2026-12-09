"use client";

import { useState } from "react";
import Attachments from "@/components/Attachments";
import { Err } from "@/components/AuthGate";
import { Loading, useLoad } from "@/components/ui";
import { addLedger, deleteLedger, download, ledgerVocab, listLedger, listProjects, saveLedger, toCsv, type LedgerInput } from "@/lib/data";
import { bsLabel } from "@/lib/bs";
import { short, today } from "@/lib/dates";
import { tracked } from "@/lib/saving";
import type { LedgerRow, Project } from "@/lib/types";
import { METHODS, Money, MonthPicker, monthRange, thisMonth } from "./shared";

const SOURCE_LABEL = { manual: "", salary: "salary", claims: "staff claim", reminder: "bill" };

export default function MoneyBook() {
  const [ym, setYm] = useState(thisMonth(today()));
  const [kind, setKind] = useState<"" | "income" | "expense">("");
  const [project, setProject] = useState("");
  const [q, setQ] = useState("");
  const { from, to } = monthRange(ym);
  const res = useLoad(async () => {
    const [rows, projects, vocab] = await Promise.all([listLedger(from, to), listProjects(), ledgerVocab()]);
    return { rows, projects, vocab };
  }, [ym]);
  if (!res.data) return <Loading error={res.error} />;
  const { rows, projects, vocab } = res.data;
  const shown = rows.filter((r) =>
    (!kind || r.kind === kind) &&
    (!project || (project === "none" ? !r.project_id : r.project_id === project)) &&
    (!q || `${r.category} ${r.party} ${r.note}`.toLowerCase().includes(q.toLowerCase())));
  const inT = shown.filter((r) => r.kind === "income").reduce((s, r) => s + Number(r.amount), 0);
  const outT = shown.filter((r) => r.kind === "expense").reduce((s, r) => s + Number(r.amount), 0);
  const pname = (id: string | null) => (id ? (projects.find((p) => p.id === id)?.name ?? "") : "");

  return (
    <div className="space-y-4">
      <AddEntry projects={projects} vocab={vocab} onDone={res.reload} />

      <div className="card p-3 flex flex-wrap items-center gap-2">
        <MonthPicker value={ym} onChange={setYm} />
        <select className="field !w-auto !py-1" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
          <option value="">Income + expenses</option>
          <option value="income">Income only</option>
          <option value="expense">Expenses only</option>
        </select>
        <select className="field !w-auto !py-1" value={project} onChange={(e) => setProject(e.target.value)}>
          <option value="">All projects</option>
          <option value="none">Office / no project</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <input className="field !w-40 !py-1" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn-ghost !py-1 ml-auto" onClick={() => download(`garudx-money-${ym}.csv`, toCsv(shown.map((r) => ({
          date: r.date, bs_date: bsLabel(r.date), type: r.kind, amount_npr: r.amount, category: r.category, project: pname(r.project_id),
          paid_to_or_from: r.party, method: r.method, note: r.note, source: r.source,
        }))))}>CSV</button>
      </div>

      <div className="flex flex-wrap gap-4 text-sm px-1">
        <span>In: <b><Money n={inT} kind="income" /></b></span>
        <span>Out: <b><Money n={outT} kind="expense" /></b></span>
        <span>Net: <b><Money n={inT - outT} /></b></span>
        <span className="text-muted">{shown.length} entries</span>
      </div>

      <div className="card divide-y divide-line">
        {shown.map((r) => <Row key={r.id} r={r} projects={projects} vocab={vocab} onChange={res.reload} />)}
        {shown.length === 0 && <p className="p-6 text-center text-muted">Nothing recorded for this month.</p>}
      </div>
    </div>
  );
}

type Vocab = { categories: string[]; methods: string[]; parties: string[] };

function Fields({ f, setF, projects, vocab }: { f: LedgerInput; setF: (x: LedgerInput) => void; projects: Project[]; vocab: Vocab }) {
  const methods = [...new Set([...METHODS, ...vocab.methods])];
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <div className="flex rounded-lg border border-line overflow-hidden text-sm">
          <button type="button" className={`px-3 py-1.5 ${f.kind === "expense" ? "bg-red-600 text-white" : ""}`} onClick={() => setF({ ...f, kind: "expense" })}>Expense</button>
          <button type="button" className={`px-3 py-1.5 ${f.kind === "income" ? "bg-green-600 text-white" : ""}`} onClick={() => setF({ ...f, kind: "income" })}>Income</button>
        </div>
        <input type="date" className="field !w-40" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required />
        <input type="number" className="field !w-40 text-right" min={0.01} step="0.01" inputMode="decimal" placeholder="Amount (NPR)"
          value={f.amount || ""} onChange={(e) => setF({ ...f, amount: Number(e.target.value) })} required />
      </div>
      <div className="grid sm:grid-cols-3 gap-2">
        <input className="field" list="fin-cats" placeholder={f.kind === "income" ? "Category, e.g. Client payment, Grant" : "Category, e.g. Office rent, Components, Travel"}
          value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} />
        <datalist id="fin-cats">{vocab.categories.map((c) => <option key={c} value={c} />)}</datalist>
        <select className="field" value={f.project_id ?? ""} onChange={(e) => setF({ ...f, project_id: e.target.value || null })}>
          <option value="">Office / no project</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <input className="field" list="fin-parties" placeholder={f.kind === "income" ? "Received from" : "Paid to"} value={f.party} onChange={(e) => setF({ ...f, party: e.target.value })} />
        <datalist id="fin-parties">{vocab.parties.map((c) => <option key={c} value={c} />)}</datalist>
      </div>
      <div className="grid sm:grid-cols-[12rem_1fr] gap-2">
        <input className="field" list="fin-methods" placeholder="Method" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })} />
        <datalist id="fin-methods">{methods.map((c) => <option key={c} value={c} />)}</datalist>
        <input className="field" placeholder="Note (bill no., what for)" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
      </div>
    </>
  );
}

function blank(): LedgerInput {
  return { date: today(), kind: "expense", amount: 0, category: "", project_id: null, party: "", method: "", note: "" };
}

function AddEntry({ projects, vocab, onDone }: { projects: Project[]; vocab: Vocab; onDone: () => void }) {
  const [f, setF] = useState<LedgerInput>(blank());
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<LedgerRow | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (!(f.amount > 0)) return setErr("Enter an amount above zero.");
    setBusy(true);
    try {
      const row = await addLedger({ ...f, category: f.category.trim(), party: f.party.trim(), method: f.method.trim(), note: f.note.trim() });
      setLast(row);
      setF({ ...blank(), kind: f.kind, date: f.date, method: f.method });
      onDone();
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
    } finally {
      setBusy(false);
    }
  }

  if (!open) return <button className="btn w-full" onClick={() => setOpen(true)}>+ Add income or expense</button>;
  return (
    <form onSubmit={submit} className="card p-4 space-y-3">
      <Fields f={f} setF={setF} projects={projects} vocab={vocab} />
      <div className="flex gap-2">
        <button className="btn" disabled={busy}>Save</button>
        <button type="button" className="btn-ghost" onClick={() => { setOpen(false); setLast(null); }}>Close</button>
      </div>
      <Err msg={err} />
      {last && (
        <div className="rounded-lg bg-accent-soft p-3 text-sm space-y-2">
          <div>Saved: {last.kind} <Money n={last.amount} /> {last.category && `· ${last.category}`}. Attach the bill or receipt:</div>
          <Attachments key={last.id} owner={{ ledger_id: last.id }} />
        </div>
      )}
    </form>
  );
}

function Row({ r, projects, vocab, onChange }: { r: LedgerRow; projects: Project[]; vocab: Vocab; onChange: () => void }) {
  const [edit, setEdit] = useState(false);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<LedgerInput>({ date: r.date, kind: r.kind, amount: Number(r.amount), category: r.category, project_id: r.project_id, party: r.party, method: r.method, note: r.note });
  const p = projects.find((x) => x.id === r.project_id);

  if (edit) {
    return (
      <div className="p-3 space-y-2 bg-paper">
        <Fields f={f} setF={setF} projects={projects} vocab={vocab} />
        <div className="flex gap-2">
          <button className="btn" onClick={async () => { await tracked(saveLedger(r.id, f)); setEdit(false); onChange(); }}>Save</button>
          <button className="btn-ghost" onClick={() => setEdit(false)}>Cancel</button>
          <button className="ml-auto text-sm text-red-600 hover:underline" onClick={async () => {
            if (!confirm("Delete this entry and its receipts?")) return;
            await tracked(deleteLedger(r.id));
            onChange();
          }}>Delete</button>
        </div>
        {r.source !== "manual" && <p className="text-xs text-muted">This line was created by a {SOURCE_LABEL[r.source]} payment. Deleting it does not undo the payment record.</p>}
      </div>
    );
  }
  return (
    <div className="p-3 text-sm">
      <button className="w-full text-left flex flex-wrap items-baseline gap-x-3 gap-y-0.5" onClick={() => setOpen((o) => !o)}>
        <span className="text-muted w-20 shrink-0">{short(r.date)}</span>
        <span className="font-medium flex-1 min-w-[8rem]">
          {r.category || <span className="text-muted">Uncategorised</span>}
          {r.party && <span className="text-muted font-normal"> · {r.party}</span>}
          {p && <span className="ml-1 text-xs rounded px-1.5" style={{ background: p.color, color: "#fff" }}>{p.name}</span>}
          {r.source !== "manual" && <span className="ml-1 text-xs text-muted">({SOURCE_LABEL[r.source]})</span>}
        </span>
        <span className="font-semibold"><Money n={r.kind === "income" ? r.amount : -r.amount} kind={r.kind} /></span>
      </button>
      {open && (
        <div className="mt-2 pl-0 sm:pl-[5.75rem] space-y-2">
          <div className="text-muted">{bsLabel(r.date)}{r.method && ` · ${r.method}`}{r.note && ` · ${r.note}`}</div>
          <Attachments owner={{ ledger_id: r.id }} />
          <button className="link" onClick={() => setEdit(true)}>Edit</button>
        </div>
      )}
    </div>
  );
}
