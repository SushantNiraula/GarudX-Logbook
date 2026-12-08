"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useProfile } from "./AuthGate";
import { markRepliesSeen, newReplies, teamNames } from "@/lib/data";
import { pretty } from "@/lib/dates";

type Row = Awaited<ReturnType<typeof newReplies>>[number];

/** "Adarsh replied on …" card. Cleared with one tap; replies stay on the entries. */
export default function NewReplies() {
  const me = useProfile();
  const [rows, setRows] = useState<Row[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});

  useEffect(() => {
    let live = true;
    Promise.all([newReplies(me.replies_seen_at), teamNames()]).then(([r, n]) => {
      if (!live) return;
      setRows(r);
      setNames(n);
    }, () => {});
    return () => {
      live = false;
    };
  }, [me.replies_seen_at]);

  if (!rows.length) return null;
  return (
    <section className="card p-3 space-y-2 border-accent">
      <div className="flex items-center gap-2">
        <span className="h-2.5 w-2.5 rounded-full bg-accent" />
        <span className="font-semibold">{rows.length} new {rows.length === 1 ? "reply" : "replies"}</span>
        <button className="ml-auto link text-sm" onClick={() => void markRepliesSeen().then(() => setRows([]))}>Mark read</button>
      </div>
      {rows.map((r) => {
        const own = r.entries?.user_id === me.id;
        const body = (
          <>
            <b>{names[r.author_id] ?? "Teammate"}</b>
            <span className="text-muted"> on {own ? "your" : `${names[r.entries?.user_id ?? ""] ?? "a"}'s`} “{r.entries?.task || "entry"}” · {r.entries ? pretty(r.entries.date) : ""}</span>
            <div className="whitespace-pre-wrap">{r.body}</div>
          </>
        );
        return own && r.entries ? (
          <Link key={r.id} href={`/day/${r.entries.date}`} className="block text-sm rounded-lg bg-accent-soft px-2.5 py-1.5 hover:underline">{body}</Link>
        ) : (
          <div key={r.id} className="text-sm rounded-lg bg-accent-soft px-2.5 py-1.5">{body}</div>
        );
      })}
    </section>
  );
}
