"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { addClaim, deleteClaim, lunchRate, myLunch } from "@/lib/data";
import { tracked } from "@/lib/saving";
import { CLAIM_STATUS_LABEL, type Claim } from "@/lib/types";

/** "Lunch today" tick on My day, plus a link to log a small out-of-pocket expense. */
export default function LunchTick({ date }: { date: string }) {
  const [rate, setRate] = useState<number | null>(null);
  const [claim, setClaim] = useState<Claim | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    let live = true;
    Promise.all([lunchRate(), myLunch(date)]).then(([r, c]) => {
      if (!live) return;
      setRate(r);
      setClaim(c);
    }, () => live && setRate(0));
    return () => {
      live = false;
    };
  }, [date]);

  if (rate === null) return null;
  const locked = !!claim && claim.status !== "submitted";

  async function toggle() {
    setErr("");
    setBusy(true);
    try {
      if (claim) {
        await tracked(deleteClaim(claim.id));
        setClaim(null);
      } else {
        setClaim(await addClaim({ date, kind: "lunch", amount: rate || 1, description: "Lunch", project_id: null }));
      }
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card p-3 flex flex-wrap items-center gap-3 text-sm">
      {rate > 0 ? (
        <label className={`flex items-center gap-2 ${locked ? "opacity-70" : "cursor-pointer"}`}>
          <input type="checkbox" className="h-5 w-5" checked={!!claim} disabled={busy || locked} onChange={toggle} />
          <span>🍱 Lunch this day <span className="text-muted">(Rs {claim ? Number(claim.amount) : rate})</span></span>
          {claim && <span className="text-xs text-muted">· {CLAIM_STATUS_LABEL[claim.status]}</span>}
        </label>
      ) : (
        <span className="text-muted">🍱 Lunch allowance not set up yet</span>
      )}
      <Link href={`/expenses?date=${date}`} className="link ml-auto">+ Paid something from your pocket?</Link>
      {err && <span className="text-red-600 w-full">{err}</span>}
    </div>
  );
}
