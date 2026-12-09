"use client";

import { sb, uid } from "./supabase";
import type { CalEvent, Claim, Comment, Entry, FileRow, Invite, Issue, LedgerRow, Message, Notice, PaymentReminder, Profile, Project, SalaryPayment, SalaryRow, Task, Teammate } from "./types";

/** Tell the admin reminder bar to refresh after money or task changes. */
function changed() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("alerts-changed"));
}

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

const ENTRY_COLS = "*, profiles(full_name, email), projects(name, color)";
const ISSUE_COLS =
  "*, reporter:profiles!issues_reported_by_fkey(full_name, email), owner:profiles!issues_owner_id_fkey(full_name, email), projects(name, color)";

// ---------------------------------------------------------------- profile
export async function myProfile(): Promise<Profile | null> {
  const id = await uid();
  const rows = check(await sb().from("profiles").select("*").eq("id", id).limit(1)) as Profile[];
  return rows[0] ?? null;
}

export async function listProfiles(): Promise<Profile[]> {
  return check(await sb().from("profiles").select("*").order("full_name")) as Profile[];
}

export async function saveProfile(id: string, patch: Partial<Profile>): Promise<void> {
  check(await sb().from("profiles").update(patch).eq("id", id));
}

// ---------------------------------------------------------------- projects
export async function listProjects(): Promise<Project[]> {
  return check(await sb().from("projects").select("*").order("status").order("name")) as Project[];
}

export async function createProject(p: Partial<Project>): Promise<Project> {
  return (check(await sb().from("projects").insert(p).select("*")) as Project[])[0];
}

export async function saveProject(id: string, patch: Partial<Project>): Promise<void> {
  check(await sb().from("projects").update(patch).eq("id", id));
}

// ---------------------------------------------------------------- entries
export async function myEntries(from: string, to: string): Promise<Entry[]> {
  const id = await uid();
  return check(
    await sb().from("entries").select(ENTRY_COLS).eq("user_id", id).gte("date", from).lte("date", to).order("date").order("created_at"),
  ) as Entry[];
}

/** Admin: everyone's entries in a range. RLS returns only your own if you are not admin. */
export async function allEntries(from: string, to: string): Promise<Entry[]> {
  return check(
    await sb().from("entries").select(ENTRY_COLS).gte("date", from).lte("date", to).order("date", { ascending: false }).order("created_at"),
  ) as Entry[];
}

export async function createEntry(e: Partial<Entry> & { date: string }): Promise<Entry> {
  const user_id = await uid();
  return (check(await sb().from("entries").insert({ user_id, ...e }).select(ENTRY_COLS)) as Entry[])[0];
}

export async function saveEntry(id: string, patch: Partial<Entry>): Promise<void> {
  const clean = { ...patch } as Record<string, unknown>;
  delete clean.profiles;
  delete clean.projects;
  check(await sb().from("entries").update(clean).eq("id", id));
}

export async function deleteEntry(id: string): Promise<void> {
  const files = (check(await sb().from("files").select("path").eq("entry_id", id)) ?? []) as { path: string }[];
  if (files.length) await sb().storage.from("files").remove(files.map((f) => f.path));
  check(await sb().from("entries").delete().eq("id", id));
}

// ---------------------------------------------------------------- issues
export async function listIssues(): Promise<Issue[]> {
  return check(await sb().from("issues").select(ISSUE_COLS).order("created_at", { ascending: false })) as Issue[];
}

export async function loadIssue(id: string): Promise<Issue | null> {
  const rows = check(await sb().from("issues").select(ISSUE_COLS).eq("id", id).limit(1)) as Issue[];
  return rows[0] ?? null;
}

export async function createIssue(i: Partial<Issue>): Promise<Issue> {
  const reported_by = await uid();
  return (check(await sb().from("issues").insert({ reported_by, ...i }).select(ISSUE_COLS)) as Issue[])[0];
}

export async function saveIssue(id: string, patch: Partial<Issue>): Promise<void> {
  const clean = { ...patch } as Record<string, unknown>;
  delete clean.reporter;
  delete clean.owner;
  delete clean.projects;
  check(await sb().from("issues").update(clean).eq("id", id));
}

export async function deleteIssue(id: string): Promise<void> {
  const files = (check(await sb().from("files").select("path").eq("issue_id", id)) ?? []) as { path: string }[];
  if (files.length) await sb().storage.from("files").remove(files.map((f) => f.path));
  check(await sb().from("issues").delete().eq("id", id));
}

// ---------------------------------------------------------------- invites
export async function listInvites(): Promise<Invite[]> {
  return check(await sb().from("invites").select("id,email,full_name,role,created_at,expires_at,used_at,revoked").order("created_at", { ascending: false })) as Invite[];
}

export async function createInvite(email: string, name: string, role: "admin" | "member"): Promise<string> {
  return check(await sb().rpc("create_invite", { p_email: email, p_name: name, p_role: role })) as string;
}

export async function revokeInvite(id: string): Promise<void> {
  check(await sb().from("invites").update({ revoked: true }).eq("id", id));
}

export async function resetTwoFactor(userId: string): Promise<void> {
  check(await sb().rpc("admin_reset_2fa", { p_user: userId }));
}

export async function inviteInfo(token: string): Promise<{ email: string; full_name: string; usable: boolean } | null> {
  const rows = check(await sb().rpc("invite_info", { p_token: token })) as { email: string; full_name: string; usable: boolean }[];
  return rows?.[0] ?? null;
}

// ---------------------------------------------------------------- files
export type Owner = { entry_id: string } | { issue_id: string } | { notice_id: string } | { ledger_id: string } | { claim_id: string };

export function ownerKey(o: Owner): [string, string] {
  const [k, v] = Object.entries(o)[0] as [string, string];
  return [k, v];
}

export async function listFiles(owner: Owner): Promise<FileRow[]> {
  const [col, val] = ownerKey(owner);
  return check(await sb().from("files").select("*").eq(col, val).order("created_at")) as FileRow[];
}

async function shrink(file: File): Promise<Blob> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size < 600_000) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 2200 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file;
  }
}

export async function uploadFile(owner: Owner, file: File): Promise<FileRow> {
  const user_id = await uid();
  const body = await shrink(file);
  const type = body === file ? file.type || "application/octet-stream" : "image/jpeg";
  const safe = file.name.replace(/[^\w.\-]+/g, "_").slice(-80) || "file";
  const name = body === file ? safe : safe.replace(/\.\w+$/, "") + ".jpg";
  const path = `${user_id}/${new Date().getFullYear()}/${crypto.randomUUID()}-${name}`;
  const up = await sb().storage.from("files").upload(path, body, { contentType: type, upsert: false });
  if (up.error) throw new Error(up.error.message);
  return (
    check(await sb().from("files").insert({ user_id, ...owner, path, name: file.name, mime: type, size: body.size }).select("*")) as FileRow[]
  )[0];
}

export async function signedUrls(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const res = await sb().storage.from("files").createSignedUrls(paths, 60 * 60);
  if (res.error) throw new Error(res.error.message);
  const out: Record<string, string> = {};
  for (const r of res.data) if (r.signedUrl && r.path) out[r.path] = r.signedUrl;
  return out;
}

/** A link that downloads the file under its original name. */
export async function downloadUrl(path: string, name: string): Promise<string> {
  const res = await sb().storage.from("files").createSignedUrl(path, 60 * 10, { download: name });
  if (res.error) throw new Error(res.error.message);
  return res.data.signedUrl;
}

export async function saveFileCaption(id: string, caption: string): Promise<void> {
  check(await sb().from("files").update({ caption }).eq("id", id));
}

export async function deleteFile(f: FileRow): Promise<void> {
  await sb().storage.from("files").remove([f.path]);
  check(await sb().from("files").delete().eq("id", f.id));
}

// ---------------------------------------------------------------- calendar
const EVENT_COLS = "*, event_people(user_id)";

/** Events that touch [from, to], including multi-day events that started earlier. */
export async function listEvents(from: string, to: string): Promise<CalEvent[]> {
  return check(
    await sb()
      .from("events")
      .select(EVENT_COLS)
      .lte("date", to)
      .or(`end_date.gte.${from},and(end_date.is.null,date.gte.${from})`)
      .order("date")
      .order("start_time", { nullsFirst: true }),
  ) as CalEvent[];
}

type EventInput = Omit<CalEvent, "id" | "created_at" | "event_people">;

async function setPeople(eventId: string, people: string[]) {
  check(await sb().from("event_people").delete().eq("event_id", eventId));
  if (people.length) check(await sb().from("event_people").insert(people.map((user_id) => ({ event_id: eventId, user_id }))));
}

export async function createEvent(e: EventInput, people: string[]): Promise<void> {
  const row = (check(await sb().from("events").insert(e).select("id")) as { id: string }[])[0];
  await setPeople(row.id, e.everyone ? [] : people);
}

export async function saveEvent(id: string, e: EventInput, people: string[]): Promise<void> {
  check(await sb().from("events").update(e).eq("id", id));
  await setPeople(id, e.everyone ? [] : people);
}

export async function deleteEvent(id: string): Promise<void> {
  check(await sb().from("events").delete().eq("id", id));
}

export async function teamDirectory(): Promise<Teammate[]> {
  return check(await sb().rpc("team_directory")) as Teammate[];
}

let namesCache: Promise<Record<string, string>> | null = null;
/** id → name for active teammates, fetched once per page load. */
export function teamNames(): Promise<Record<string, string>> {
  if (!namesCache) {
    namesCache = teamDirectory().then(
      (t) => Object.fromEntries(t.map((x) => [x.id, x.full_name])),
      (e) => { namesCache = null; throw e; },
    );
  }
  return namesCache;
}

// ---------------------------------------------------------------- notices
export async function listNotices(): Promise<Notice[]> {
  return check(
    await sb().from("notices").select("*").order("pinned", { ascending: false }).order("created_at", { ascending: false }).limit(200),
  ) as Notice[];
}

export async function myReadNoticeIds(): Promise<Set<string>> {
  const id = await uid();
  const rows = check(await sb().from("notice_reads").select("notice_id").eq("user_id", id)) as { notice_id: string }[];
  return new Set(rows.map((r) => r.notice_id));
}

/** Admin: who has read which notice. */
export async function allNoticeReads(): Promise<{ notice_id: string; user_id: string; read_at: string }[]> {
  return check(await sb().from("notice_reads").select("notice_id,user_id,read_at")) as { notice_id: string; user_id: string; read_at: string }[];
}

export async function markNoticesRead(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const user_id = await uid();
  check(await sb().from("notice_reads").upsert(ids.map((notice_id) => ({ notice_id, user_id })), { ignoreDuplicates: true }));
}

export async function unreadNoticeCount(): Promise<number> {
  const [all, read] = await Promise.all([sb().from("notices").select("id"), myReadNoticeIds()]);
  if (all.error) return 0;
  return (all.data as { id: string }[]).filter((n) => !read.has(n.id)).length;
}

export async function createNotice(n: Pick<Notice, "title" | "body" | "pinned">): Promise<Notice> {
  return (check(await sb().from("notices").insert(n).select("*")) as Notice[])[0];
}

export async function saveNotice(id: string, n: Partial<Pick<Notice, "title" | "body" | "pinned">>): Promise<void> {
  check(await sb().from("notices").update(n).eq("id", id));
}

export async function deleteNotice(id: string): Promise<void> {
  const files = (check(await sb().from("files").select("path").eq("notice_id", id)) ?? []) as { path: string }[];
  if (files.length) await sb().storage.from("files").remove(files.map((f) => f.path));
  check(await sb().from("notices").delete().eq("id", id));
}

// ---------------------------------------------------------------- tasks
const TASK_COLS = "*, projects(name, color)";

/** Members get their own tasks (RLS); admins get everyone's. */
export async function listTasks(opts: { open?: boolean; assignee?: string } = {}): Promise<Task[]> {
  let q = sb().from("tasks").select(TASK_COLS);
  if (opts.open) q = q.in("status", ["open", "in_progress"]);
  if (opts.assignee) q = q.eq("assignee_id", opts.assignee);
  return check(await q.order("due_date", { ascending: true, nullsFirst: false }).order("created_at", { ascending: false }).limit(500)) as Task[];
}

export async function createTask(t: Pick<Task, "title" | "details" | "project_id" | "assignee_id" | "due_date">): Promise<void> {
  check(await sb().from("tasks").insert(t));
}

export async function saveTask(id: string, patch: Partial<Task>): Promise<void> {
  const clean = { ...patch } as Record<string, unknown>;
  delete clean.projects;
  check(await sb().from("tasks").update(clean).eq("id", id));
  changed();
}

export async function deleteTask(id: string): Promise<void> {
  check(await sb().from("tasks").delete().eq("id", id));
}

// ---------------------------------------------------------------- replies
export async function listComments(entryIds: string[]): Promise<Comment[]> {
  if (!entryIds.length) return [];
  return check(await sb().from("entry_comments").select("*").in("entry_id", entryIds).order("created_at")) as Comment[];
}

export async function addComment(entry_id: string, body: string): Promise<Comment> {
  return (check(await sb().from("entry_comments").insert({ entry_id, body }).select("*")) as Comment[])[0];
}

export async function deleteComment(id: string): Promise<void> {
  check(await sb().from("entry_comments").delete().eq("id", id));
}

/** Replies by other people since I last cleared the card, with the entry they belong to. */
export async function newReplies(seenAt: string): Promise<(Comment & { entries: { date: string; task: string; user_id: string } | null })[]> {
  const me = await uid();
  return check(
    await sb().from("entry_comments").select("*, entries(date, task, user_id)").neq("author_id", me).gt("created_at", seenAt)
      .order("created_at", { ascending: false }).limit(30),
  ) as (Comment & { entries: { date: string; task: string; user_id: string } | null })[];
}

export async function markRepliesSeen(): Promise<string> {
  const me = await uid();
  const now = new Date().toISOString();
  check(await sb().from("profiles").update({ replies_seen_at: now }).eq("id", me));
  return now;
}

// ---------------------------------------------------------------- private messages
/** All my messages (sent and received). RLS returns only conversations I am part of. */
export async function myMessages(): Promise<Message[]> {
  return check(await sb().from("messages").select("*").order("created_at", { ascending: false }).limit(1000)) as Message[];
}

export async function sendMessage(recipient_id: string, body: string): Promise<Message> {
  return (check(await sb().from("messages").insert({ recipient_id, body }).select("*")) as Message[])[0];
}

export async function markConversationRead(otherId: string): Promise<void> {
  const me = await uid();
  check(await sb().from("messages").update({ read_at: new Date().toISOString() }).eq("recipient_id", me).eq("sender_id", otherId).is("read_at", null));
}

export async function unreadMessageCount(): Promise<number> {
  const me = await uid();
  const res = await sb().from("messages").select("id", { count: "exact", head: true }).eq("recipient_id", me).is("read_at", null);
  return res.error ? 0 : (res.count ?? 0);
}

export async function adminDirectory(): Promise<Teammate[]> {
  return check(await sb().rpc("admin_directory")) as Teammate[];
}

// ---------------------------------------------------------------- finance (admins; claims also members)
export async function lunchRate(): Promise<number> {
  const rows = check(await sb().from("finance_settings").select("lunch_rate").limit(1)) as { lunch_rate: number }[];
  return Number(rows[0]?.lunch_rate ?? 0);
}

export async function setLunchRate(rate: number): Promise<void> {
  check(await sb().from("finance_settings").update({ lunch_rate: rate, updated_at: new Date().toISOString() }).eq("id", 1));
}

export async function listLedger(from: string, to: string): Promise<LedgerRow[]> {
  return check(await sb().from("ledger").select("*").gte("date", from).lte("date", to).order("date", { ascending: false }).order("created_at", { ascending: false })) as LedgerRow[];
}

export type LedgerInput = Pick<LedgerRow, "date" | "kind" | "amount" | "category" | "project_id" | "party" | "method" | "note">;

export async function addLedger(r: LedgerInput): Promise<LedgerRow> {
  return (check(await sb().from("ledger").insert(r).select("*")) as LedgerRow[])[0];
}

export async function saveLedger(id: string, r: Partial<LedgerInput>): Promise<void> {
  check(await sb().from("ledger").update(r).eq("id", id));
}

export async function deleteLedger(id: string): Promise<void> {
  const files = (check(await sb().from("files").select("path").eq("ledger_id", id)) ?? []) as { path: string }[];
  if (files.length) await sb().storage.from("files").remove(files.map((f) => f.path));
  check(await sb().from("ledger").delete().eq("id", id));
}

/** Categories and payment methods already used, for suggestions. */
export async function ledgerVocab(): Promise<{ categories: string[]; methods: string[]; parties: string[] }> {
  const rows = check(await sb().from("ledger").select("category, method, party").order("created_at", { ascending: false }).limit(1000)) as Pick<LedgerRow, "category" | "method" | "party">[];
  const uniq = (xs: string[]) => [...new Set(xs.map((x) => x.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  return { categories: uniq(rows.map((r) => r.category)), methods: uniq(rows.map((r) => r.method)), parties: uniq(rows.map((r) => r.party)) };
}

export async function listSalaries(): Promise<SalaryRow[]> {
  return check(await sb().from("salaries").select("*")) as SalaryRow[];
}

export async function saveSalary(user_id: string, monthly_amount: number): Promise<void> {
  check(await sb().from("salaries").upsert({ user_id, monthly_amount, updated_at: new Date().toISOString() }));
  changed();
}

export async function listSalaryPayments(): Promise<SalaryPayment[]> {
  return check(await sb().from("salary_payments").select("*").order("paid_on", { ascending: false }).limit(1000)) as SalaryPayment[];
}

export async function paySalary(user: string, bsYear: number, bsMonth: number, amount: number, paidOn: string, method: string, name: string): Promise<void> {
  check(await sb().rpc("pay_salary", { p_user: user, p_bs_year: bsYear, p_bs_month: bsMonth, p_amount: amount, p_paid_on: paidOn, p_method: method, p_name: name }));
  changed();
}

export async function listReminders(): Promise<PaymentReminder[]> {
  return check(await sb().from("payment_reminders").select("*").order("due_date").limit(500)) as PaymentReminder[];
}

export type ReminderInput = Pick<PaymentReminder, "title" | "amount" | "party" | "category" | "project_id" | "due_date" | "repeat_monthly" | "note">;

export async function addReminder(r: ReminderInput): Promise<void> {
  check(await sb().from("payment_reminders").insert(r));
  changed();
}

export async function saveReminder(id: string, r: Partial<ReminderInput>): Promise<void> {
  check(await sb().from("payment_reminders").update(r).eq("id", id));
}

export async function deleteReminder(id: string): Promise<void> {
  check(await sb().from("payment_reminders").delete().eq("id", id));
}

export async function payReminder(id: string, amount: number, paidOn: string, method: string): Promise<void> {
  check(await sb().rpc("pay_reminder", { p_id: id, p_amount: amount, p_paid_on: paidOn, p_method: method }));
  changed();
}

/** Members get their own claims (RLS); admins get everyone's. */
export async function listClaims(from: string, to: string): Promise<Claim[]> {
  return check(await sb().from("claims").select("*").gte("date", from).lte("date", to).order("date", { ascending: false }).order("created_at", { ascending: false })) as Claim[];
}

export async function pendingClaimCount(): Promise<number> {
  const res = await sb().from("claims").select("id", { count: "exact", head: true }).eq("status", "submitted");
  return res.error ? 0 : (res.count ?? 0);
}

export async function addClaim(c: Pick<Claim, "date" | "kind" | "amount" | "description" | "project_id">): Promise<Claim> {
  const user_id = await uid();
  return (check(await sb().from("claims").insert({ user_id, ...c }).select("*")) as Claim[])[0];
}

export async function saveClaim(id: string, patch: Partial<Claim>): Promise<void> {
  check(await sb().from("claims").update(patch).eq("id", id));
  changed();
}

export async function deleteClaim(id: string): Promise<void> {
  const files = (check(await sb().from("files").select("path").eq("claim_id", id)) ?? []) as { path: string }[];
  if (files.length) await sb().storage.from("files").remove(files.map((f) => f.path));
  check(await sb().from("claims").delete().eq("id", id));
}

export async function myLunch(date: string): Promise<Claim | null> {
  const me = await uid();
  const rows = check(await sb().from("claims").select("*").eq("user_id", me).eq("kind", "lunch").eq("date", date).limit(1)) as Claim[];
  return rows[0] ?? null;
}

export async function payClaims(ids: string[], paidOn: string, method: string, name: string): Promise<void> {
  check(await sb().rpc("pay_claims", { p_ids: ids, p_paid_on: paidOn, p_method: method, p_name: name }));
  changed();
}

// ---------------------------------------------------------------- export
export function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
}

export function download(name: string, text: string, type = "text/csv") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
