"use client";

import { useEffect, useState } from "react";
import { useProfile } from "./AuthGate";
import { addComment, deleteComment, listComments, teamNames } from "@/lib/data";
import { tracked } from "@/lib/saving";
import type { Comment } from "@/lib/types";

function ago(ts: string): string {
  const m = Math.round((Date.now() - new Date(ts).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 60 * 24) return `${Math.round(m / 60)} h ago`;
  return new Date(ts).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** Short thread under one log entry, between its owner and the admins. */
export default function Replies({ entryId, initial, startOpen = false }: { entryId: string; initial?: Comment[]; startOpen?: boolean }) {
  const me = useProfile();
  const [list, setList] = useState<Comment[] | null>(initial ?? null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [text, setText] = useState("");
  const [open, setOpen] = useState(startOpen);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    teamNames().then((n) => live && setNames(n), () => {});
    if (!initial) listComments([entryId]).then((c) => live && setList(c), () => live && setList([]));
    return () => {
      live = false;
    };
  }, [entryId, initial]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    const c = await tracked(addComment(entryId, body));
    if (c) {
      setList((x) => [...(x ?? []), c]);
      setText("");
    }
    setBusy(false);
  }

  const items = list ?? [];
  const showForm = open || items.length > 0;

  return (
    <div className="space-y-1.5">
      {items.map((c) => (
        <div key={c.id} className={`text-sm rounded-lg px-2.5 py-1.5 ${c.author_id === me.id ? "bg-paper border border-line" : "bg-accent-soft"}`}>
          <span className="font-semibold">{c.author_id === me.id ? "You" : (names[c.author_id] ?? "Teammate")}</span>
          <span className="text-xs text-muted"> · {ago(c.created_at)}</span>
          {(c.author_id === me.id || me.role === "admin") && (
            <button className="text-xs text-muted hover:text-red-600 ml-2" onClick={async () => {
              if (!confirm("Delete this reply?")) return;
              await tracked(deleteComment(c.id));
              setList((x) => (x ?? []).filter((y) => y.id !== c.id));
            }}>delete</button>
          )}
          <div className="whitespace-pre-wrap">{c.body}</div>
        </div>
      ))}
      {showForm ? (
        <form onSubmit={send} className="flex gap-2">
          <input className="field text-sm !py-1.5" placeholder={me.role === "admin" ? "Reply: help, decision, next step…" : "Reply…"} value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn-ghost !py-1 text-sm" disabled={busy || !text.trim()}>Send</button>
        </form>
      ) : (
        <button className="link text-sm" onClick={() => setOpen(true)}>💬 Reply</button>
      )}
    </div>
  );
}
