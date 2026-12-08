"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useIsAdmin, useProfile } from "@/components/AuthGate";
import { Loading } from "@/components/ui";
import { adminDirectory, markConversationRead, myMessages, sendMessage, teamDirectory } from "@/lib/data";
import type { Message, Teammate } from "@/lib/types";

const MAX = 1000;

function stamp(ts: string): string {
  const d = new Date(ts);
  const today = new Date().toDateString() === d.toDateString();
  return today
    ? d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export default function MessagesPage() {
  const me = useProfile();
  const admin = useIsAdmin();
  const [msgs, setMsgs] = useState<Message[] | null>(null);
  const [people, setPeople] = useState<Teammate[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [other, setOther] = useState<string>("");
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    try {
      // Members can write to admins only; admins to anyone. Names of past contacts come from the team list.
      const [m, everyone, admins] = await Promise.all([myMessages(), teamDirectory(), adminDirectory()]);
      setMsgs(m);
      setNames(Object.fromEntries(everyone.map((x) => [x.id, x.full_name])));
      setPeople((admin ? everyone : admins).filter((x) => x.id !== me.id));
      setErr("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }, [admin, me.id]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(load, 20000); // light polling while the page is open
    window.addEventListener("focus", load);
    return () => {
      clearTimeout(first);
      clearInterval(t);
      window.removeEventListener("focus", load);
    };
  }, [load]);

  if (!msgs) return <Loading error={err} />;

  // Conversations: everyone I have talked with, newest first, plus people I may start one with.
  const latest = new Map<string, Message>();
  for (const m of msgs) {
    const o = m.sender_id === me.id ? m.recipient_id : m.sender_id;
    if (!latest.has(o)) latest.set(o, m);
  }
  const unreadFrom = (o: string) => msgs.filter((m) => m.sender_id === o && m.recipient_id === me.id && !m.read_at).length;
  const contacts = [
    ...[...latest.keys()],
    ...people.map((p) => p.id).filter((id) => !latest.has(id)),
  ];
  const nameOf = (id: string) => names[id] ?? "Former member";

  return (
    <div className="max-w-4xl mx-auto space-y-3">
      <div>
        <h1 className="h1">Messages</h1>
        <p className="text-sm text-muted">
          Private: only you and the other person can read a conversation. Other admins cannot.
          {!admin && " You can message any admin."}
        </p>
      </div>
      <div className="card grid md:grid-cols-[16rem_1fr] min-h-[60vh] overflow-hidden">
        <aside className={`border-b md:border-b-0 md:border-r border-line ${other ? "hidden md:block" : ""}`}>
          {contacts.length === 0 && <p className="p-4 text-sm text-muted">No one to message yet.</p>}
          {contacts.map((id) => {
            const last = latest.get(id);
            const n = unreadFrom(id);
            return (
              <button key={id} onClick={() => setOther(id)}
                className={`w-full text-left px-3 py-2.5 border-b border-line hover:bg-accent-soft/50 ${other === id ? "bg-accent-soft" : ""}`}>
                <div className="flex items-center gap-2">
                  <span className={`truncate flex-1 ${n ? "font-bold" : "font-medium"}`}>{nameOf(id)}</span>
                  {n > 0 && <span className="min-w-[1.2rem] h-[1.2rem] px-1 rounded-full bg-accent text-white text-[11px] font-bold inline-flex items-center justify-center">{n}</span>}
                </div>
                <div className="text-xs text-muted truncate">
                  {last ? `${last.sender_id === me.id ? "You: " : ""}${last.body}` : "Start a conversation"}
                </div>
              </button>
            );
          })}
        </aside>
        <section className={`flex flex-col min-h-[60vh] ${other ? "" : "hidden md:flex"}`}>
          {other ? (
            <Thread key={other} other={other} name={nameOf(other)} canSend={people.some((p) => p.id === other)}
              msgs={msgs.filter((m) => m.sender_id === other || m.recipient_id === other).slice().reverse()}
              onBack={() => setOther("")} onChange={load} />
          ) : (
            <div className="flex-1 flex items-center justify-center text-muted text-sm p-6">Pick a person to message.</div>
          )}
        </section>
      </div>
    </div>
  );
}

function Thread({ other, name, msgs, canSend, onBack, onChange }: {
  other: string; name: string; msgs: Message[]; canSend: boolean; onBack: () => void; onChange: () => void;
}) {
  const me = useProfile();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const unread = msgs.some((m) => m.sender_id === other && !m.read_at);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [msgs.length]);

  useEffect(() => {
    if (unread) markConversationRead(other).then(() => window.dispatchEvent(new Event("messages-read")), () => {});
  }, [unread, other]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    setErr("");
    try {
      await sendMessage(other, body);
      setText("");
      onChange();
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header className="flex items-center gap-2 px-3 py-2.5 border-b border-line">
        <button className="md:hidden btn-ghost !py-1" onClick={onBack} aria-label="Back">←</button>
        <span className="font-semibold">{name}</span>
        <span className="text-xs text-muted ml-auto">🔒 private</span>
      </header>
      <div className="flex-1 overflow-y-auto p-3 space-y-2 max-h-[60vh]">
        {msgs.length === 0 && <p className="text-sm text-muted text-center pt-8">No messages yet. Keep it short: a question, a request, an update.</p>}
        {msgs.map((m) => {
          const mine = m.sender_id === me.id;
          return (
            <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${mine ? "bg-accent text-white rounded-br-sm" : "bg-paper border border-line rounded-bl-sm"}`}>
                <div className="whitespace-pre-wrap break-words">{m.body}</div>
                <div className={`text-[10px] mt-0.5 ${mine ? "text-white/80" : "text-muted"}`}>
                  {stamp(m.created_at)}{mine && (m.read_at ? " · seen" : " · sent")}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      {canSend ? (
        <form onSubmit={send} className="border-t border-line p-2 flex gap-2 items-end">
          <textarea className="field text-sm resize-none" rows={2} maxLength={MAX} placeholder={`Message ${name}…`} value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                (e.currentTarget.form as HTMLFormElement).requestSubmit();
              }
            }} />
          <button className="btn" disabled={busy || !text.trim()}>Send</button>
        </form>
      ) : (
        <p className="border-t border-line p-3 text-sm text-muted">You can&apos;t reply here (they are no longer an admin or active).</p>
      )}
      {text.length > MAX - 100 && <p className="px-3 pb-2 text-xs text-muted">{MAX - text.length} characters left</p>}
      {err && <p className="px-3 pb-2 text-sm text-red-600">{err}</p>}
    </>
  );
}
