"use client";

import { useEffect, useMemo, useState } from "react";
import { Err, useIsAdmin, useProfile } from "@/components/AuthGate";
import { Loading, useLoad } from "@/components/ui";
import Link from "next/link";
import { createEvent, deleteEvent, listEvents, listReminders, saveEvent, teamDirectory } from "@/lib/data";
import { BS_MONTHS, BS_MONTHS_NP, bsLabel, bsMonthLength, fromBS, npDigits, salaryDay, toBS } from "@/lib/bs";
import { addDays, iso, monthName, parse, pretty, today } from "@/lib/dates";
import { tracked } from "@/lib/saving";
import { categoryColor, eventNeeds, eventOn, npr, timeLabel, type CalEvent, type PaymentReminder, type Teammate } from "@/lib/types";

type Mode = "bs" | "ad";
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortAd = (d: string) => `${parse(d).getDate()} ${MON[parse(d).getMonth()]}`;

export default function CalendarPage() {
  const [ready, setReady] = useState<{ mode: Mode; t: string } | null>(null);
  useEffect(() => {
    let mode: Mode = "bs";
    try {
      if (localStorage.getItem("cal-mode") === "ad") mode = "ad";
    } catch {
      /* storage unavailable */
    }
    const t = setTimeout(() => setReady({ mode, t: today() }), 0);
    return () => clearTimeout(t);
  }, []);
  return ready ? <Calendar initialMode={ready.mode} t={ready.t} /> : <Loading />;
}

function Calendar({ initialMode, t }: { initialMode: Mode; t: string }) {
  const me = useProfile();
  const admin = useIsAdmin();
  const [mode, setMode] = useState<Mode>(initialMode);
  const tb = toBS(t);
  const [bsYM, setBsYM] = useState<[number, number]>([tb.y, tb.m]);
  const [adYM, setAdYM] = useState<[number, number]>([parse(t).getFullYear(), parse(t).getMonth()]);
  const [selected, setSelected] = useState(t);
  const [onlyMine, setOnlyMine] = useState(false);
  const [n, setN] = useState(0);

  function switchMode(m: Mode) {
    setMode(m);
    try {
      localStorage.setItem("cal-mode", m);
    } catch {
      /* storage unavailable */
    }
    const b = toBS(selected);
    setBsYM([b.y, b.m]);
    setAdYM([parse(selected).getFullYear(), parse(selected).getMonth()]);
  }

  const { cells, title, from, to } = useMemo(() => {
    let first: string;
    let len: number;
    let title: string;
    if (mode === "bs") {
      const [y, m] = bsYM;
      first = fromBS(y, m, 1);
      len = bsMonthLength(y, m);
      title = `${BS_MONTHS[m - 1]} ${y} · ${BS_MONTHS_NP[m - 1]} ${npDigits(y)} — ${shortAd(first)} – ${shortAd(addDays(first, len - 1))}`;
    } else {
      const [y, m] = adYM;
      first = iso(new Date(y, m, 1));
      len = new Date(y, m + 1, 0).getDate();
      const a = toBS(first);
      const b = toBS(addDays(first, len - 1));
      title = `${monthName(y, m)} — ${BS_MONTHS[a.m - 1]}${a.m !== b.m ? `–${BS_MONTHS[b.m - 1]}` : ""} ${b.y}`;
    }
    const lead = parse(first).getDay();
    const cells: (string | null)[] = [...Array.from({ length: lead }, () => null), ...Array.from({ length: len }, (_, i) => addDays(first, i))];
    return { cells, title, from: first, to: addDays(first, len - 1) };
  }, [mode, bsYM, adYM]);

  const upTo = addDays(t, 60);
  const res = useLoad(async () => {
    const lo = from < t ? from : t;
    const hi = to > upTo ? to : upTo;
    const [events, team, bills] = await Promise.all([listEvents(lo, hi), teamDirectory(), admin ? listReminders() : Promise.resolve([])]);
    return { events: admin ? [...events, ...financeEvents(lo, hi, bills)] : events, team };
  }, [from, to, n]);

  function move(delta: number) {
    if (mode === "bs") {
      const [y, m] = bsYM;
      const mm = m + delta;
      setBsYM(mm < 1 ? [y - 1, 12] : mm > 12 ? [y + 1, 1] : [y, mm]);
    } else {
      const d = new Date(adYM[0], adYM[1] + delta, 1);
      setAdYM([d.getFullYear(), d.getMonth()]);
    }
  }

  function goToday() {
    setSelected(t);
    setBsYM([tb.y, tb.m]);
    setAdYM([parse(t).getFullYear(), parse(t).getMonth()]);
  }

  const all = res.data?.events ?? [];
  const team = res.data?.team ?? [];
  const events = onlyMine ? all.filter((e) => eventNeeds(e, me.id)) : all;
  const on = (d: string) => events.filter((e) => eventOn(e, d));
  const upcoming = all.filter((e) => (e.end_date ?? e.date) >= t && e.date <= upTo && (eventNeeds(e, me.id) || e.finance));
  const categories = [...new Set(all.filter((e) => !e.finance).map((e) => e.category.trim()).filter(Boolean))].sort();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="h1 mr-auto">Team calendar</h1>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} /> Only where I&apos;m needed
        </label>
        <div className="flex rounded-lg border border-line overflow-hidden text-sm">
          <button className={`px-3 py-1.5 ${mode === "bs" ? "bg-accent text-white" : ""}`} onClick={() => switchMode("bs")}>BS</button>
          <button className={`px-3 py-1.5 ${mode === "ad" ? "bg-accent text-white" : ""}`} onClick={() => switchMode("ad")}>AD</button>
        </div>
      </div>
      <p className="text-sm text-muted">
        Today: <b>{pretty(t)}</b> · <b>{bsLabel(t)}</b> · {bsLabel(t, true)}
        {!admin && " · Only the admin can add or change events."}
      </p>

      <div className="card p-2 sm:p-4">
        <div className="flex items-center gap-2 mb-3">
          <button className="btn-ghost" onClick={() => move(-1)} aria-label="Previous month">←</button>
          <div className="flex-1 text-center font-semibold text-sm sm:text-base">{title}</div>
          <button className="btn-ghost" onClick={goToday}>Today</button>
          <button className="btn-ghost" onClick={() => move(1)} aria-label="Next month">→</button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted mb-1">
          {DOW.map((d) => <div key={d} className={d === "Sat" ? "text-accent font-semibold" : ""}>{d}</div>)}
        </div>
        {!res.data && <Loading error={res.error} />}
        <div className="grid grid-cols-7 gap-1">
          {cells.map((d, i) => {
            if (!d) return <div key={i} />;
            const b = toBS(d);
            const evs = on(d);
            const sat = parse(d).getDay() === 6;
            return (
              <button key={d} onClick={() => setSelected(d)}
                className={`text-left rounded-lg border p-1 min-h-[70px] sm:min-h-[92px] flex flex-col hover:border-accent ${d === selected ? "border-accent ring-1 ring-accent" : "border-line"} ${d === t ? "bg-accent-soft" : "bg-panel"}`}>
                <div className="flex items-baseline justify-between">
                  <span className={`font-bold ${sat ? "text-accent" : ""}`}>{mode === "bs" ? npDigits(b.d) : parse(d).getDate()}</span>
                  <span className="text-[10px] text-muted">{mode === "bs" ? parse(d).getDate() : npDigits(b.d)}</span>
                </div>
                <div className="mt-0.5 space-y-0.5 overflow-hidden">
                  {evs.slice(0, 3).map((e) => (
                    <div key={e.id} title={e.title}
                      className={`text-[10px] leading-tight truncate rounded px-1 text-white ${eventNeeds(e, me.id) ? "ring-1 ring-offset-1 ring-fg" : ""}`}
                      style={{ background: categoryColor(e.category) }}>
                      {e.start_time && e.date === d ? e.start_time.slice(0, 5) + " " : ""}{e.title || "(untitled)"}
                    </div>
                  ))}
                  {evs.length > 3 && <div className="text-[10px] text-muted">+{evs.length - 3} more</div>}
                </div>
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted mt-2">Outlined events need you.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-[1fr_20rem]">
        <section className="card p-4 space-y-3">
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 className="h2">{pretty(selected)}</h2>
            <span className="text-sm text-muted">{bsLabel(selected)} · {bsLabel(selected, true)}</span>
          </div>
          {on(selected).map((e) => (
            <EventCard key={e.id} e={e} team={team} meId={me.id} admin={admin} categories={categories} onChange={() => setN((x) => x + 1)} />
          ))}
          {on(selected).length === 0 && <p className="text-sm text-muted">Nothing on this day.</p>}
          {admin && <EventForm key={selected} date={selected} team={team} categories={categories} onDone={() => setN((x) => x + 1)} />}
        </section>

        <section className="card p-4">
          <h2 className="h2 mb-3">You&apos;re needed at{admin && " · money due"}</h2>
          {!upcoming.length && <p className="text-sm text-muted">Nothing in the next 2 months.</p>}
          <ul className="space-y-2">
            {upcoming.map((e) => {
              const days = Math.round((parse(e.date).getTime() - parse(t).getTime()) / 864e5);
              return (
                <li key={e.id}>
                  <button className="text-left w-full" onClick={() => setSelected(e.date < t ? t : e.date)}>
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: categoryColor(e.category) }} />
                      <span className="font-medium truncate flex-1">{e.title}</span>
                      <span className={`text-xs font-bold ${days <= 2 ? "text-accent" : "text-muted"}`}>
                        {days <= 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} d`}
                      </span>
                    </div>
                    <div className="text-xs text-muted pl-4">
                      {shortAd(e.date)} · {bsLabel(e.date)} · {timeLabel(e)}{e.venue && ` · ${e.venue}`}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}

function People({ e, team, meId }: { e: CalEvent; team: Teammate[]; meId: string }) {
  if (e.everyone) return <span>Whole team</span>;
  const ids = e.event_people?.map((p) => p.user_id) ?? [];
  if (!ids.length) return <span className="text-muted">No one assigned</span>;
  return (
    <span>
      {ids.map((id, i) => {
        const name = team.find((x) => x.id === id)?.full_name ?? "former member";
        return (
          <span key={id}>
            {i > 0 && ", "}
            {id === meId ? <b>{name} (you)</b> : name}
          </span>
        );
      })}
    </span>
  );
}

function EventCard({ e, team, meId, admin, categories, onChange }: {
  e: CalEvent; team: Teammate[]; meId: string; admin: boolean; categories: string[]; onChange: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const needed = eventNeeds(e, meId);
  if (e.finance) {
    return (
      <div className="rounded-xl border border-line p-3 space-y-1" style={{ borderLeft: `4px solid ${categoryColor(e.category)}` }}>
        <div className="flex flex-wrap items-baseline gap-2">
          <span className="font-semibold">{e.title}</span>
          <span className="text-xs text-muted">🔒 admins only</span>
          <Link href="/finance" className="link text-sm ml-auto">Open Finance</Link>
        </div>
        {e.notes && <p className="text-sm text-muted whitespace-pre-wrap">{e.notes}</p>}
      </div>
    );
  }
  if (editing) return <EventForm event={e} date={e.date} team={team} categories={categories} onDone={() => { setEditing(false); onChange(); }} />;
  return (
    <div className="rounded-xl border border-line p-3 space-y-1" style={{ borderLeft: `4px solid ${categoryColor(e.category)}` }}>
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="font-semibold">{e.title || "(untitled)"}</span>
        {e.category && <span className="chip text-xs" style={{ borderColor: categoryColor(e.category), color: categoryColor(e.category) }}>{e.category}</span>}
        {needed && <span className="text-xs font-bold text-accent">You&apos;re needed</span>}
        {admin && <button className="link text-sm ml-auto" onClick={() => setEditing(true)}>Edit</button>}
      </div>
      <div className="text-sm">
        🕑 {timeLabel(e)}
        {e.end_date && e.end_date !== e.date && <> · {shortAd(e.date)} → {shortAd(e.end_date)} ({bsLabel(e.date)} → {bsLabel(e.end_date)})</>}
      </div>
      {e.venue && <div className="text-sm">📍 {e.venue}</div>}
      <div className="text-sm">👥 <People e={e} team={team} meId={meId} /></div>
      {e.notes && <p className="text-sm text-muted whitespace-pre-wrap">{e.notes}</p>}
    </div>
  );
}

function EventForm({ event, date, team, categories, onDone }: {
  event?: CalEvent; date: string; team: Teammate[]; categories: string[]; onDone: () => void;
}) {
  const [f, setF] = useState({
    title: event?.title ?? "",
    category: event?.category ?? "",
    venue: event?.venue ?? "",
    date: event?.date ?? date,
    end_date: event?.end_date ?? "",
    start_time: event?.start_time?.slice(0, 5) ?? "",
    end_time: event?.end_time?.slice(0, 5) ?? "",
    everyone: event?.everyone ?? false,
    notes: event?.notes ?? "",
  });
  const [people, setPeople] = useState<string[]>(event?.event_people?.map((p) => p.user_id) ?? []);
  const [open, setOpen] = useState(!!event);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setErr("");
    if (!f.title.trim()) return setErr("Give the event a title.");
    if (f.end_date && f.end_date < f.date) return setErr("End date is before the start date.");
    if (f.start_time && f.end_time && f.end_time <= f.start_time && (!f.end_date || f.end_date === f.date)) return setErr("End time is before the start time.");
    const row = {
      title: f.title.trim(),
      category: f.category.trim(),
      venue: f.venue.trim(),
      date: f.date,
      end_date: f.end_date && f.end_date !== f.date ? f.end_date : null,
      start_time: f.start_time || null,
      end_time: f.start_time && f.end_time ? f.end_time : null,
      everyone: f.everyone,
      notes: f.notes.trim(),
    };
    setBusy(true);
    try {
      if (event) await saveEvent(event.id, row, people);
      else await createEvent(row, people);
      if (!event) {
        setF({ ...f, title: "", venue: "", notes: "", start_time: "", end_time: "", end_date: "", everyone: false });
        setPeople([]);
        setOpen(false);
      }
      onDone();
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!event || !confirm(`Delete “${event.title}” for everyone?`)) return;
    await tracked(deleteEvent(event.id));
    onDone();
  }

  if (!open) {
    return <button className="btn-ghost w-full border-dashed" onClick={() => setOpen(true)}>+ Add event on {shortAd(date)}</button>;
  }

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <form onSubmit={submit} className="rounded-xl border border-dashed border-accent p-3 space-y-3">
      <div className="text-sm font-semibold">{event ? "Edit event" : "New event"}</div>
      <input className="field" placeholder="Title, e.g. SkyReaper flight demo, Tihar holiday, ArduPilot class" value={f.title} onChange={set("title")} autoFocus={!event} />
      <div className="grid sm:grid-cols-2 gap-2">
        <label className="block"><span className="lbl">Category (type anything)</span>
          <input className="field" list="cal-categories" placeholder="Festival, Class, Demo, Meeting…" value={f.category} onChange={set("category")} />
          <datalist id="cal-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        </label>
        <label className="block"><span className="lbl">Venue</span>
          <input className="field" placeholder="Office, test field, online link…" value={f.venue} onChange={set("venue")} />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <label className="block"><span className="lbl">Date</span><input type="date" className="field !w-40" value={f.date} onChange={set("date")} required /></label>
        <label className="block"><span className="lbl">Until (multi-day)</span><input type="date" className="field !w-40" value={f.end_date} min={f.date} onChange={set("end_date")} /></label>
        <label className="block"><span className="lbl">Start time</span><input type="time" className="field !w-32" value={f.start_time} onChange={set("start_time")} /></label>
        <label className="block"><span className="lbl">End time</span><input type="time" className="field !w-32" value={f.end_time} onChange={set("end_time")} disabled={!f.start_time} /></label>
      </div>
      <p className="text-xs text-muted -mt-1">No start time = all day.</p>
      <div>
        <span className="lbl">Who is needed</span>
        <label className="flex items-center gap-2 text-sm mb-2">
          <input type="checkbox" checked={f.everyone} onChange={(e) => setF({ ...f, everyone: e.target.checked })} /> Whole team
        </label>
        {!f.everyone && (
          <div className="flex flex-wrap gap-1.5">
            {team.map((p) => {
              const onP = people.includes(p.id);
              return (
                <button type="button" key={p.id} className={`chip ${onP ? "chip-on" : ""}`}
                  onClick={() => setPeople((x) => (onP ? x.filter((y) => y !== p.id) : [...x, p.id]))}>
                  {p.full_name}
                </button>
              );
            })}
            {team.length === 0 && <span className="text-sm text-muted">No teammates yet.</span>}
          </div>
        )}
      </div>
      <label className="block"><span className="lbl">Notes</span>
        <textarea className="field" rows={2} placeholder="What to bring, agenda, contact…" value={f.notes} onChange={set("notes")} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button className="btn" disabled={busy}>{event ? "Save" : "Add event"}</button>
        <button type="button" className="btn-ghost" onClick={() => (event ? onDone() : setOpen(false))}>Cancel</button>
        {event && <button type="button" className="ml-auto text-sm text-red-600 hover:underline" onClick={remove}>Delete</button>}
      </div>
      <Err msg={err} />
    </form>
  );
}

/** Salary day (BS 30 or last day), salary reminder (14th of each English month) and unpaid bills, as calendar items for admins. */
function financeEvents(from: string, to: string, bills: PaymentReminder[]): CalEvent[] {
  const out: CalEvent[] = [];
  const mk = (id: string, date: string, title: string, notes: string): CalEvent => ({
    id, title, category: "Finance", venue: "", date, end_date: null, start_time: null, end_time: null,
    everyone: false, notes, created_at: "", event_people: [], finance: true,
  });
  // English 14th of each month in range
  const start = new Date(from + "T00:00");
  for (let d = new Date(start.getFullYear(), start.getMonth(), 14); ; d = new Date(d.getFullYear(), d.getMonth() + 1, 14)) {
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-14`;
    if (iso > to) break;
    if (iso >= from) {
      const b = toBS(iso);
      const pay = salaryDay(b.y, b.m);
      const note = pay >= iso
        ? `Salary day is ${bsLabel(pay)} (${pay}). Check Finance → Salaries.`
        : `This month's salary day was ${bsLabel(pay)} (${pay}), before the 14th. Check Finance → Salaries that everyone was paid.`;
      out.push(mk(`fin-rem-${iso}`, iso, "💰 Salary reminder", note));
    }
  }
  // BS salary days
  const a = toBS(from);
  for (let y = a.y, m = a.m; ; ) {
    const pay = salaryDay(y, m);
    if (pay > to) break;
    if (pay >= from) out.push(mk(`fin-pay-${y}-${m}`, pay, "💰 Salary day", `${BS_MONTHS[m - 1]} ${Math.min(30, bsMonthLength(y, m))}, ${y} BS`));
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  for (const r of bills) {
    if (!r.paid_on && r.due_date >= from && r.due_date <= to) {
      out.push(mk(`fin-bill-${r.id}`, r.due_date, `🧾 ${r.title}`, [r.amount ? npr(r.amount) : "", r.party].filter(Boolean).join(" · ")));
    }
  }
  return out;
}
