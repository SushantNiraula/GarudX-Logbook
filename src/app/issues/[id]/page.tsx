"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useState } from "react";
import Attachments from "@/components/Attachments";
import { useIsAdmin } from "@/components/AuthGate";
import { AutoInput, AutoText, Chips, Loading, useLoad } from "@/components/ui";
import { deleteIssue, listProfiles, listProjects, loadIssue, saveIssue } from "@/lib/data";
import { today } from "@/lib/dates";
import { tracked } from "@/lib/saving";
import { ISSUE_STATUS_LABEL, KIND_LABEL, SEVERITY_COLOR, personName, type Issue, type IssueKind, type IssueStatus, type Severity } from "@/lib/types";

const KINDS: IssueKind[] = ["issue", "incident", "near_miss"];
const SEVS: Severity[] = ["low", "medium", "high", "critical"];
const STATUSES: IssueStatus[] = ["open", "investigating", "resolved", "closed"];

export default function IssuePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const admin = useIsAdmin();
  const res = useLoad(async () => ({
    issue: await loadIssue(id),
    projects: await listProjects(),
    people: admin ? await listProfiles() : [],
  }), [id]);
  if (!res.data) return <Loading error={res.error} />;
  if (!res.data.issue) return <Loading error="Issue not found, or you don't have access to it." />;
  return <IssueView initial={res.data.issue} projects={res.data.projects} people={res.data.people} admin={admin} />;
}

function IssueView({ initial, projects, people, admin }: {
  initial: Issue; projects: { id: string; name: string }[]; people: { id: string; full_name: string; email: string; active: boolean }[]; admin: boolean;
}) {
  const router = useRouter();
  const [i, setI] = useState(initial);
  const patch = (p: Partial<Issue>) => {
    setI((x) => ({ ...x, ...p }));
    return tracked(saveIssue(i.id, p));
  };

  return (
    <div className="space-y-4 max-w-3xl mx-auto">
      <Link href="/issues" className="link text-sm">← Issues</Link>
      <div className="card p-5 space-y-4" style={{ borderTop: `4px solid ${SEVERITY_COLOR[i.severity]}` }}>
        <div className="text-sm text-muted">
          #{i.no} · reported by {personName(i.reporter)} · {new Date(i.created_at).toLocaleString()}
        </div>
        <AutoInput className="!text-lg font-semibold" value={i.title} onSave={(v) => patch({ title: v })} />
        <div className="grid sm:grid-cols-2 gap-4">
          <div><span className="lbl">Type</span><Chips options={KINDS} labels={KIND_LABEL} value={i.kind} onChange={(v) => v && patch({ kind: v })} /></div>
          <div><span className="lbl">Severity</span><Chips options={SEVS} value={i.severity} onChange={(v) => v && patch({ severity: v })} /></div>
          <label className="block"><span className="lbl">Project</span>
            <select className="field" value={i.project_id ?? ""} onChange={(e) => patch({ project_id: e.target.value || null })}>
              <option value="">—</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="block"><span className="lbl">Happened on</span>
            <input type="date" className="field" value={i.occurred_on} onChange={(e) => e.target.value && patch({ occurred_on: e.target.value })} />
          </label>
        </div>
        <AutoText label="What happened" value={i.description} rows={3} onSave={(v) => patch({ description: v })} />
        <AutoText label="Cause (when known)" value={i.cause} placeholder="Root cause, not the symptom." onSave={(v) => patch({ cause: v })} />
        <AutoText label="Corrective action" value={i.corrective_action} placeholder="What was changed so it does not happen again." onSave={(v) => patch({ corrective_action: v })} />
        <div className="grid sm:grid-cols-2 gap-4 items-end">
          <div>
            <span className="lbl">Status</span>
            <Chips options={STATUSES} labels={ISSUE_STATUS_LABEL} value={i.status}
              onChange={(v) => v && patch({ status: v, closed_on: v === "resolved" || v === "closed" ? (i.closed_on ?? today()) : null })} />
          </div>
          {admin ? (
            <label className="block"><span className="lbl">Owner (who fixes it)</span>
              <select className="field" value={i.owner_id ?? ""} onChange={(e) => patch({ owner_id: e.target.value || null })}>
                <option value="">Unassigned</option>
                {people.filter((p) => p.active || p.id === i.owner_id).map((p) => <option key={p.id} value={p.id}>{personName(p)}</option>)}
              </select>
            </label>
          ) : (
            <div className="text-sm"><span className="lbl">Owner</span>{i.owner_id ? personName(i.owner) : "Unassigned"}</div>
          )}
        </div>
        <div><span className="lbl">Photos, logs, files</span><Attachments owner={{ issue_id: i.id }} /></div>
        {admin && (
          <div className="flex justify-end">
            <button className="text-sm text-red-600 hover:underline" onClick={async () => {
              if (!confirm("Delete this issue permanently? Prefer setting it to Closed.")) return;
              await tracked(deleteIssue(i.id));
              router.replace("/issues");
            }}>Delete issue</button>
          </div>
        )}
      </div>
    </div>
  );
}
