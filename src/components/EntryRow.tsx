"use client";

import { STATUS_COLOR, STATUS_LABEL, type Entry } from "@/lib/types";

/** Read-only entry, as the admin sees it. */
export default function EntryRow({ e, who }: { e: Entry; who?: string }) {
  return (
    <li className="border-l-4 pl-3 text-sm" style={{ borderColor: e.projects?.color ?? "var(--line)" }}>
      {who && <div className="text-xs text-muted">{who}</div>}
      <div className="flex flex-wrap gap-x-2">
        <b>{e.projects?.name ?? "No project"}</b>
        <span>· {e.task || "untitled"}</span>
        {e.hours != null && <span className="text-muted">· {e.hours} h</span>}
        <span className="text-xs font-semibold" style={{ color: STATUS_COLOR[e.status] }}>{STATUS_LABEL[e.status]}</span>
      </div>
      {e.what && <p className="whitespace-pre-wrap mt-0.5">{e.what}</p>}
      {e.how && <p className="whitespace-pre-wrap text-muted mt-0.5"><span className="font-semibold">How:</span> {e.how}</p>}
      {e.proof && <p className="mt-0.5"><span className="font-semibold">Result:</span> {e.proof}{e.proof_label && <span className="text-muted"> [{e.proof_label}]</span>}</p>}
      {e.blockers && <p className="text-red-600 mt-0.5">Blocked: {e.blockers}</p>}
      {e.next && <p className="text-muted mt-0.5">Next: {e.next}</p>}
    </li>
  );
}
