export type Role = "admin" | "member";

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  active: boolean;
  replies_seen_at: string;
  created_at: string;
}

export interface Project {
  id: string;
  name: string;
  code: string;
  description: string;
  status: "active" | "paused" | "done";
  color: string;
  created_at: string;
}

export type EntryStatus = "done" | "in_progress" | "blocked";

export interface Entry {
  id: string;
  user_id: string;
  date: string;
  project_id: string | null;
  task: string;
  what: string;
  how: string;
  proof: string;
  hours: number | null;
  status: EntryStatus;
  blockers: string;
  next: string;
  task_id: string | null;
  created_at: string;
  updated_at: string;
  profiles?: { full_name: string; email: string } | null;
  projects?: { name: string; color: string } | null;
}

export type IssueKind = "issue" | "incident" | "near_miss";
export type Severity = "low" | "medium" | "high" | "critical";
export type IssueStatus = "open" | "investigating" | "resolved" | "closed";

export interface Issue {
  id: string;
  no: number;
  reported_by: string;
  project_id: string | null;
  kind: IssueKind;
  severity: Severity;
  title: string;
  occurred_on: string;
  description: string;
  cause: string;
  corrective_action: string;
  status: IssueStatus;
  owner_id: string | null;
  closed_on: string | null;
  created_at: string;
  updated_at: string;
  reporter?: { full_name: string; email: string } | null;
  owner?: { full_name: string; email: string } | null;
  projects?: { name: string; color: string } | null;
}

export interface FileRow {
  id: string;
  user_id: string;
  entry_id: string | null;
  issue_id: string | null;
  notice_id: string | null;
  path: string;
  name: string;
  mime: string;
  size: number;
  caption: string;
  created_at: string;
}

export interface Invite {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  created_at: string;
  expires_at: string;
  used_at: string | null;
  revoked: boolean;
}

export const STATUS_LABEL: Record<EntryStatus, string> = { done: "Done", in_progress: "In progress", blocked: "Blocked" };
export const STATUS_COLOR: Record<EntryStatus, string> = { done: "#16a34a", in_progress: "#2563eb", blocked: "#dc2626" };

export const SEVERITY_COLOR: Record<Severity, string> = { low: "#6b7079", medium: "#ca8a04", high: "#ea580c", critical: "#dc2626" };
export const KIND_LABEL: Record<IssueKind, string> = { issue: "Issue", incident: "Incident", near_miss: "Near miss" };
export const ISSUE_STATUS_LABEL: Record<IssueStatus, string> = {
  open: "Open",
  investigating: "Investigating",
  resolved: "Resolved",
  closed: "Closed",
};

export function personName(p?: { full_name: string; email: string } | null): string {
  if (!p) return "—";
  return p.full_name || p.email.split("@")[0];
}

export interface CalEvent {
  id: string;
  title: string;
  category: string;
  venue: string;
  date: string;
  end_date: string | null;
  start_time: string | null;
  end_time: string | null;
  everyone: boolean;
  notes: string;
  created_at: string;
  event_people?: { user_id: string }[];
  /** Set on finance reminders merged into the admin's calendar view (not stored as events). */
  finance?: boolean;
}

export interface Teammate {
  id: string;
  full_name: string;
}

const CAT_COLORS = ["#2563eb", "#c2412d", "#16a34a", "#9333ea", "#ca8a04", "#0891b2", "#db2777", "#475569", "#ea580c", "#0d9488"];

/** Same category text → same colour, without a fixed list of categories. */
export function categoryColor(category: string): string {
  const s = category.trim().toLowerCase();
  if (!s) return "#6b7079";
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CAT_COLORS[h % CAT_COLORS.length];
}

export function eventNeeds(e: CalEvent, userId: string): boolean {
  return e.everyone || !!e.event_people?.some((p) => p.user_id === userId);
}

export function eventOn(e: CalEvent, date: string): boolean {
  return e.date <= date && (e.end_date ?? e.date) >= date;
}

export function timeLabel(e: CalEvent): string {
  if (!e.start_time) return "All day";
  return e.start_time.slice(0, 5) + (e.end_time ? `–${e.end_time.slice(0, 5)}` : "");
}

export interface Notice {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  posted_by: string | null;
  created_at: string;
  updated_at: string;
}

export type TaskStatus = "open" | "in_progress" | "done" | "cancelled";

export interface Task {
  id: string;
  title: string;
  details: string;
  project_id: string | null;
  assignee_id: string;
  due_date: string | null;
  status: TaskStatus;
  done_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  projects?: { name: string; color: string } | null;
}

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = { open: "To do", in_progress: "In progress", done: "Done", cancelled: "Cancelled" };

export interface Comment {
  id: string;
  entry_id: string;
  author_id: string;
  body: string;
  created_at: string;
}

export interface Message {
  id: string;
  sender_id: string;
  recipient_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
}

export interface LedgerRow {
  id: string;
  date: string;
  kind: "income" | "expense";
  amount: number;
  category: string;
  project_id: string | null;
  party: string;
  method: string;
  note: string;
  source: "manual" | "salary" | "claims" | "reminder";
  created_at: string;
}

export interface SalaryRow {
  user_id: string;
  monthly_amount: number;
  note: string;
}

export interface SalaryPayment {
  id: string;
  user_id: string;
  bs_year: number;
  bs_month: number;
  amount: number;
  paid_on: string;
  ledger_id: string | null;
}

export interface PaymentReminder {
  id: string;
  title: string;
  amount: number | null;
  party: string;
  category: string;
  project_id: string | null;
  due_date: string;
  repeat_monthly: boolean;
  note: string;
  paid_on: string | null;
  ledger_id: string | null;
  created_at: string;
}

export type ClaimStatus = "submitted" | "approved" | "rejected" | "paid";

export interface Claim {
  id: string;
  user_id: string;
  date: string;
  kind: "lunch" | "expense";
  amount: number;
  description: string;
  project_id: string | null;
  status: ClaimStatus;
  admin_note: string;
  paid_on: string | null;
  ledger_id: string | null;
  created_at: string;
}

export const CLAIM_STATUS_LABEL: Record<ClaimStatus, string> = { submitted: "Waiting", approved: "Approved", rejected: "Rejected", paid: "Paid" };
export const CLAIM_STATUS_COLOR: Record<ClaimStatus, string> = { submitted: "#ca8a04", approved: "#2563eb", rejected: "#dc2626", paid: "#16a34a" };

/** NPR with Nepali-style grouping: 1,23,45,678.50 */
export function npr(n: number | null | undefined): string {
  const v = Number(n ?? 0);
  const neg = v < 0;
  const [int, dec] = Math.abs(v).toFixed(2).split(".");
  const last3 = int.slice(-3);
  const rest = int.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  const s = (rest ? rest + "," : "") + last3 + (dec === "00" ? "" : "." + dec);
  return `${neg ? "−" : ""}Rs ${s}`;
}
