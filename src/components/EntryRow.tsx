"use client";

import { STATUS_COLOR, STATUS_LABEL, type Comment, type Entry } from "@/lib/types";
import Replies from "./Replies";
import Attachments from "./Attachments";

/** Read-only entry, as the admin sees it. */
export default function EntryRow({ e, who, replies, files = false }: { e: Entry; who?: string; replies?: Comment[]; files?: boolean }) {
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
      {e.proof && <p className="mt-0.5"><span className="font-semibold">Result:</span> {e.proof}</p>}
      {e.blockers && <p className="text-red-600 mt-0.5">Blocked: {e.blockers}</p>}
      {e.next && <p className="text-muted mt-0.5">Next: {e.next}</p>}
      {files && <div className="mt-1.5"><Attachments owner={{ entry_id: e.id }} canEdit={false} /></div>}
      {replies && <div className="mt-1.5 print:hidden"><Replies entryId={e.id} initial={replies} /></div>}
    </li>
  );
}
