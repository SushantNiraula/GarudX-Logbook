"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Err } from "@/components/AuthGate";
import { Chips, Loading, useLoad } from "@/components/ui";
import { createIssue, listProjects } from "@/lib/data";
import { today } from "@/lib/dates";
import { KIND_LABEL, type IssueKind, type Severity } from "@/lib/types";

const KINDS: IssueKind[] = ["issue", "incident", "near_miss"];
const SEVS: Severity[] = ["low", "medium", "high", "critical"];

export default function NewIssue() {
  const router = useRouter();
  const projects = useLoad(listProjects, []);
  const [f, setF] = useState({ title: "", kind: "issue" as IssueKind, severity: "medium" as Severity, project_id: "", occurred_on: today(), description: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  if (!projects.data) return <Loading error={projects.error} />;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const i = await createIssue({ ...f, project_id: f.project_id || null });
      router.replace(`/issues/${i.id}`);
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card p-5 space-y-4 max-w-2xl mx-auto">
      <h1 className="h1">Report an issue</h1>
      <label className="block"><span className="lbl">Short title</span>
        <input className="field" required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })}
          placeholder="e.g. ESC 3 overheated during hover test" />
      </label>
      <div><span className="lbl">Type</span>
        <Chips options={KINDS} labels={KIND_LABEL} value={f.kind} onChange={(v) => v && setF({ ...f, kind: v })} />
        <p className="text-xs text-muted mt-1">Incident: damage or injury happened. Near miss: it almost did. Issue: a problem to fix.</p>
      </div>
      <div><span className="lbl">Severity</span>
        <Chips options={SEVS} value={f.severity} onChange={(v) => v && setF({ ...f, severity: v })} />
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="block"><span className="lbl">Project</span>
          <select className="field" value={f.project_id} onChange={(e) => setF({ ...f, project_id: e.target.value })}>
            <option value="">—</option>
            {projects.data.filter((p) => p.status !== "done").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="block"><span className="lbl">When did it happen?</span>
          <input type="date" className="field" value={f.occurred_on} onChange={(e) => setF({ ...f, occurred_on: e.target.value })} />
        </label>
      </div>
      <label className="block"><span className="lbl">What happened?</span>
        <textarea className="field" rows={4} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })}
          placeholder="Facts only: what you saw, measured, and did right after." />
      </label>
      <p className="text-xs text-muted">You can add photos and logs on the next screen.</p>
      <button className="btn" disabled={busy}>Submit</button>
      <Err msg={err} />
    </form>
  );
}
