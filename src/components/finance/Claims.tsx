"use client";

import { useState } from "react";
import Attachments from "@/components/Attachments";
import { Err } from "@/components/AuthGate";
import { Loading, useLoad } from "@/components/ui";
import { listClaims, listProfiles, listProjects, lunchRate, payClaims, pendingClaimCount, saveClaim, setLunchRate } from "@/lib/data";
import { short, today } from "@/lib/dates";
import { tracked } from "@/lib/saving";
import { CLAIM_STATUS_COLOR, CLAIM_STATUS_LABEL, personName, type Claim, type Profile, type Project } from "@/lib/types";
import { METHODS, Money, MonthPicker, monthRange, thisMonth } from "./shared";

export default function Claims({ onPendingChange }: { onPendingChange: (n: number) => void }) {
  const [ym, setYm] = useState(thisMonth(today()));
  const [show, setShow] = useState<"open" | "all">("open");
  const { from, to } = monthRange(ym);
  const res = useLoad(async () => {
    const [claims, people, projects, rate] = await Promise.all([listClaims(from, to), listProfiles(), listProjects(), lunchRate()]);
    return { claims, people, projects, rate };
  }, [ym]);
  if (!res.data) return <Loading error={res.error} />;
  const { claims, people, projects, rate } = res.data;
  const reload = () => {
    res.reload();
    pendingClaimCount().then(onPendingChange, () => {});
  };
  const byPerson = new Map<string, Claim[]>();
  for (const c of claims) byPerson.set(c.user_id, [...(byPerson.get(c.user_id) ?? []), c]);

  return (
    <div className="space-y-4">
      <RateBox rate={rate} onDone={res.reload} />
      <div className="card p-3 flex flex-wrap items-center gap-2">
        <MonthPicker value={ym} onChange={setYm} />
        <div className="flex gap-1 ml-auto">
          <button className={`chip ${show === "open" ? "chip-on" : ""}`} onClick={() => setShow("open")}>Needs action</button>
          <button className={`chip ${show === "all" ? "chip-on" : ""}`} onClick={() => setShow("all")}>All</button>
        </div>
      </div>
      {[...byPerson.entries()].map(([uid, list]) => (
        <PersonClaims key={uid} person={people.find((p) => p.id === uid)} list={list} show={show} projects={projects} onChange={reload} />
      ))}
      {byPerson.size === 0 && <p className="card p-6 text-center text-muted">No lunch or expense claims in this month.</p>}
    </div>
  );
}

function RateBox({ rate, onDone }: { rate: number; onDone: () => void }) {
  const [v, setV] = useState(rate ? String(rate) : "");
  return (
    <div className="card p-3 flex flex-wrap items-center gap-2 text-sm">
      <span className="font-semibold">🍱 Lunch allowance</span>
      <span className="text-muted">per day ticked on My day:</span>
      <span>Rs</span>
      <input className="field !w-24 !py-1 text-right" type="number" min={0} step="10" value={v} onChange={(e) => setV(e.target.value)} />
      <button className="btn-ghost !py-1" disabled={Number(v || 0) === rate} onClick={async () => { await tracked(setLunchRate(Number(v || 0))); onDone(); }}>Save</button>
      {!rate && <span className="text-red-600">Set this first: employees can&apos;t tick lunch until there is a rate.</span>}
      <span className="text-xs text-muted w-full">A new rate applies to days ticked after you save it; days already ticked keep their amount.</span>
    </div>
  );
}

function PersonClaims({ person, list, show, projects, onChange }: {
  person?: Profile; list: Claim[]; show: "open" | "all"; projects: Project[]; onChange: () => void;
}) {
  const [method, setMethod] = useState("Cash");
  const [err, setErr] = useState("");
  const name = personName(person);
  const lunch = list.filter((c) => c.kind === "lunch" && c.status !== "rejected");
  const waiting = list.filter((c) => c.status === "submitted");
  const approved = list.filter((c) => c.status === "approved");
  const approvedTotal = approved.reduce((s, c) => s + Number(c.amount), 0);
  const shown = show === "open" ? list.filter((c) => c.status === "submitted" || c.status === "approved") : list;
  if (show === "open" && shown.length === 0) return null;

  async function approveAll() {
    await tracked(Promise.all(waiting.map((c) => saveClaim(c.id, { status: "approved" }))));
    onChange();
  }
  async function pay() {
    setErr("");
    if (!confirm(`Pay ${name} Rs ${approvedTotal} for ${approved.length} approved claim(s)? This adds one expense to the money book.`)) return;
    try {
      await payClaims(approved.map((c) => c.id), today(), method, name);
      onChange();
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
    }
  }

  return (
    <section className="card p-4 space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="font-semibold">{name}</h3>
        <span className="text-sm text-muted">🍱 {lunch.length} lunch day{lunch.length === 1 ? "" : "s"} · <Money n={lunch.reduce((s, c) => s + Number(c.amount), 0)} /></span>
        <span className="text-sm text-muted">🧾 expenses <Money n={list.filter((c) => c.kind === "expense" && c.status !== "rejected").reduce((s, c) => s + Number(c.amount), 0)} /></span>
      </div>
      <div className="divide-y divide-line">
        {shown.map((c) => <ClaimRow key={c.id} c={c} projects={projects} onChange={onChange} />)}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {waiting.length > 0 && <button className="btn-ghost !py-1" onClick={approveAll}>Approve all {waiting.length} waiting</button>}
        {approved.length > 0 && (
          <>
            <select className="field !w-auto !py-1 ml-auto" value={method} onChange={(e) => setMethod(e.target.value)}>
              {METHODS.map((x) => <option key={x}>{x}</option>)}
            </select>
            <button className="btn !py-1" onClick={pay}>Pay <Money n={approvedTotal} /> ({approved.length})</button>
          </>
        )}
      </div>
      <Err msg={err} />
    </section>
  );
}

function ClaimRow({ c, projects, onChange }: { c: Claim; projects: Project[]; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const p = projects.find((x) => x.id === c.project_id);
  return (
    <div className="py-2 text-sm">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="w-16 text-muted">{short(c.date)}</span>
        <button className="flex-1 text-left min-w-[8rem]" onClick={() => setOpen((o) => !o)}>
          {c.kind === "lunch" ? "🍱 Lunch" : `🧾 ${c.description || "Expense"}`}
          {p && <span className="ml-1 text-xs rounded px-1.5" style={{ background: p.color, color: "#fff" }}>{p.name}</span>}
        </button>
        <Money n={c.amount} />
        <span className="text-xs font-semibold w-16 text-right" style={{ color: CLAIM_STATUS_COLOR[c.status] }}>{CLAIM_STATUS_LABEL[c.status]}</span>
        {c.status === "submitted" && (
          <>
            <button className="link text-xs" onClick={() => void tracked(saveClaim(c.id, { status: "approved" })).then(onChange)}>Approve</button>
            <button className="text-xs text-red-600 hover:underline" onClick={() => {
              const note = prompt("Reason for rejecting (the employee sees this):", "") ?? null;
              if (note === null) return;
              void tracked(saveClaim(c.id, { status: "rejected", admin_note: note })).then(onChange);
            }}>Reject</button>
          </>
        )}
        {(c.status === "approved" || c.status === "rejected") && (
          <button className="text-xs text-muted hover:underline" onClick={() => void tracked(saveClaim(c.id, { status: "submitted", admin_note: "" })).then(onChange)}>Undo</button>
        )}
      </div>
      {(open || c.kind === "expense") && c.kind === "expense" && (
        <div className="pl-0 sm:pl-[4.5rem] mt-1"><Attachments owner={{ claim_id: c.id }} canEdit={false} /></div>
      )}
      {c.admin_note && <div className="pl-0 sm:pl-[4.5rem] text-xs text-muted">Note: {c.admin_note}</div>}
    </div>
  );
}
