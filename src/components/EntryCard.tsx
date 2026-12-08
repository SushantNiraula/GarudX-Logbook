"use client";

import { useState } from "react";
import { deleteEntry, saveEntry } from "@/lib/data";
import { tracked } from "@/lib/saving";
import { PROOF_LABEL, STATUS_COLOR, STATUS_LABEL, type Entry, type EntryStatus, type ProofLabel, type Project } from "@/lib/types";
import Attachments from "./Attachments";
import { AutoInput, AutoText, Chips } from "./ui";

const STATUSES: EntryStatus[] = ["done", "in_progress", "blocked"];
const PROOFS: ProofLabel[] = ["M", "S", "L", "A"];

/** One piece of work: project + task, what was done, how, evidence, hours, status. */
export default function EntryCard({
  entry,
  projects,
  onChange,
  onDelete,
}: {
  entry: Entry;
  projects: Project[];
  onChange: (e: Entry) => void;
  onDelete: (id: string) => void;
}) {
  const [e, setE] = useState(entry);
  const [open, setOpen] = useState(!entry.what);

  function patch(p: Partial<Entry>) {
    const next = { ...e, ...p };
    setE(next);
    onChange(next);
    return tracked(saveEntry(e.id, p));
  }

  async function remove() {
    if (!confirm("Delete this entry and its attachments?")) return;
    await tracked(deleteEntry(e.id));
    onDelete(e.id);
  }

  const project = projects.find((p) => p.id === e.project_id);
  const usable = projects.filter((p) => p.status === "active" || p.id === e.project_id);

  return (
    <article className="card p-4 space-y-3" style={{ borderLeft: `4px solid ${project?.color ?? "var(--line)"}` }}>
      <div className="flex flex-wrap items-center gap-2">
        <select className="field !w-auto font-semibold" value={e.project_id ?? ""}
          onChange={(ev) => patch({ project_id: ev.target.value || null })}>
          <option value="">— project —</option>
          {usable.map((p) => (
            <option key={p.id} value={p.id}>{p.code ? `${p.code} · ` : ""}{p.name}</option>
          ))}
        </select>
        <div className="flex-1 min-w-[12rem]">
          <AutoInput value={e.task} placeholder="Task (e.g. Wing servo wiring, PID tuning)" onSave={(v) => patch({ task: v })} />
        </div>
        <label className="flex items-center gap-1.5 text-sm">
          <input className="field !w-20 text-right" type="number" min={0} max={24} step={0.25} inputMode="decimal"
            defaultValue={e.hours ?? ""} placeholder="0"
            onBlur={(ev) => {
              const v = ev.target.value === "" ? null : Math.min(24, Math.max(0, Number(ev.target.value)));
              if (v !== e.hours) void patch({ hours: v });
            }} />
          h
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {STATUSES.map((s) => (
          <button key={s} type="button" onClick={() => patch({ status: s })}
            className="chip" style={e.status === s ? { background: STATUS_COLOR[s], borderColor: STATUS_COLOR[s], color: "#fff" } : undefined}>
            {STATUS_LABEL[s]}
          </button>
        ))}
        <button type="button" className="link text-sm ml-auto" onClick={() => setOpen((o) => !o)}>
          {open ? "Collapse" : "Details"}
        </button>
      </div>

      {open ? (
        <div className="space-y-3">
          <AutoText label="What did you do?" value={e.what} placeholder="Concrete outcome. e.g. Wired 4 wing servos to Pixhawk AUX 1–4, checked direction." onSave={(v) => patch({ what: v })} />
          <AutoText label="How? (method, tools, settings)" value={e.how} placeholder="Steps, parameters, firmware version, tools used." onSave={(v) => patch({ how: v })} />
          <div className="grid sm:grid-cols-[1fr_auto] gap-3 items-end">
            <AutoText label="Result / evidence" value={e.proof} rows={1} placeholder="Number, log name, photo. e.g. Hover current 18.2 A" onSave={(v) => patch({ proof: v })} />
            <div>
              <span className="lbl">Evidence type</span>
              <Chips options={PROOFS} value={e.proof_label} allowNone labels={PROOF_LABEL} onChange={(v) => patch({ proof_label: v })} />
            </div>
          </div>
          {e.status === "blocked" && (
            <AutoText label="What is blocking you?" value={e.blockers} placeholder="Missing part, waiting on approval, failed test…" onSave={(v) => patch({ blockers: v })} />
          )}
          <AutoText label="Next step" value={e.next} rows={1} placeholder="The first thing to do next time." onSave={(v) => patch({ next: v })} />
          <Attachments owner={{ entry_id: e.id }} />
          <div className="flex justify-end">
            <button type="button" className="text-sm text-red-600 hover:underline" onClick={remove}>Delete entry</button>
          </div>
        </div>
      ) : (
        <button type="button" className="block text-left w-full text-sm" onClick={() => setOpen(true)}>
          {e.what ? <span className="line-clamp-2">{e.what}</span> : <span className="text-muted">No details yet</span>}
          {e.status === "blocked" && e.blockers && <span className="block text-red-600 mt-1">Blocked: {e.blockers}</span>}
        </button>
      )}
    </article>
  );
}
