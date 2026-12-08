"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createEntry, saveTask } from "@/lib/data";
import { addDays, parse, short, today } from "@/lib/dates";
import { tracked } from "@/lib/saving";
import { TASK_STATUS_LABEL, type Task } from "@/lib/types";

export function dueLabel(t: Task): { text: string; tone: "late" | "soon" | "" } {
  if (!t.due_date) return { text: "No due date", tone: "" };
  if (t.status === "done" || t.status === "cancelled") return { text: `Due ${short(t.due_date)}`, tone: "" };
  const days = Math.round((parse(t.due_date).getTime() - parse(today()).getTime()) / 864e5);
  if (days < 0) return { text: `Overdue ${-days} d (${short(t.due_date)})`, tone: "late" };
  if (days === 0) return { text: "Due today", tone: "soon" };
  if (days === 1) return { text: "Due tomorrow", tone: "soon" };
  return { text: `Due ${short(t.due_date)}`, tone: days <= 3 ? "soon" : "" };
}

export function isOverdue(t: Task): boolean {
  return !!t.due_date && t.due_date < today() && (t.status === "open" || t.status === "in_progress");
}

/** A task as its assignee sees it: start, log work on it today, mark done. */
export default function TaskRow({ task, who, onChange, compact = false }: {
  task: Task; who?: string; onChange: () => void; compact?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const due = dueLabel(task);
  const closed = task.status === "done" || task.status === "cancelled";

  async function setStatus(status: Task["status"]) {
    setBusy(true);
    await tracked(saveTask(task.id, { status }));
    setBusy(false);
    onChange();
  }

  async function logWork() {
    setBusy(true);
    const row = await tracked(createEntry({ date: today(), project_id: task.project_id, task: task.title, task_id: task.id, status: "in_progress" }));
    if (row && task.status === "open") await tracked(saveTask(task.id, { status: "in_progress" }));
    setBusy(false);
    if (row) router.push(`/day/${today()}`);
  }

  return (
    <div className={`rounded-xl border border-line p-3 ${closed ? "opacity-60" : ""}`} style={{ borderLeft: `4px solid ${task.projects?.color ?? "var(--line)"}` }}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className={`font-semibold ${task.status === "done" ? "line-through" : ""}`}>{task.title}</span>
        {task.projects && <span className="text-xs text-muted">{task.projects.name}</span>}
        {who && <span className="text-xs font-semibold">→ {who}</span>}
        <span className={`text-xs ml-auto font-semibold ${due.tone === "late" ? "text-red-600" : due.tone === "soon" ? "text-accent" : "text-muted"}`}>{due.text}</span>
      </div>
      {!compact && task.details && <p className="text-sm text-muted whitespace-pre-wrap mt-1">{task.details}</p>}
      <div className="flex flex-wrap items-center gap-2 mt-2">
        <span className="chip text-xs">{TASK_STATUS_LABEL[task.status]}</span>
        {!closed && !who && (
          <>
            <button className="btn-ghost !py-1 text-sm" disabled={busy} onClick={logWork}>Log work today</button>
            {task.status === "open" && <button className="btn-ghost !py-1 text-sm" disabled={busy} onClick={() => setStatus("in_progress")}>Start</button>}
            <button className="btn !py-1 text-sm" disabled={busy} onClick={() => setStatus("done")}>✓ Done</button>
          </>
        )}
        {task.status === "done" && !who && (
          <button className="link text-sm" disabled={busy} onClick={() => setStatus("in_progress")}>Reopen</button>
        )}
        {task.done_at && <span className="text-xs text-muted">finished {short(task.done_at.slice(0, 10))}</span>}
      </div>
    </div>
  );
}

export const soonCutoff = () => addDays(today(), 3);
