// Bikram Sambat (Nepali) ⇄ Gregorian (AD) conversion, via nepali-date-converter.
// Checked against Hamro Patro on 2026-12-08: 9 of 9 reference dates matched.
import NepaliDate from "nepali-date-converter";
import { iso, parse } from "./dates";

export const BS_MONTHS = ["Baisakh", "Jestha", "Asar", "Shrawan", "Bhadra", "Asoj", "Kartik", "Mangsir", "Poush", "Magh", "Falgun", "Chaitra"];
export const BS_MONTHS_NP = ["वैशाख", "जेठ", "असार", "साउन", "भदौ", "असोज", "कात्तिक", "मंसिर", "पुस", "माघ", "फागुन", "चैत"];

const NP_DIGITS = "०१२३४५६७८९";
export function npDigits(n: number | string): string {
  return String(n).replace(/\d/g, (d) => NP_DIGITS[Number(d)]);
}

export interface BS {
  y: number;
  m: number; // 1..12
  d: number;
}

export function toBS(isoDate: string): BS {
  const nd = new NepaliDate(parse(isoDate));
  return { y: nd.getYear(), m: nd.getMonth() + 1, d: nd.getDate() };
}

export function fromBS(y: number, m: number, d: number): string {
  return iso(new NepaliDate(y, m - 1, d).toJsDate());
}

export function bsMonthLength(y: number, m: number): number {
  const a = parse(fromBS(y, m, 1));
  const b = parse(m === 12 ? fromBS(y + 1, 1, 1) : fromBS(y, m + 1, 1));
  return Math.round((b.getTime() - a.getTime()) / 864e5);
}

export function bsLabel(isoDate: string, nepali = false): string {
  const b = toBS(isoDate);
  return nepali ? `${npDigits(b.d)} ${BS_MONTHS_NP[b.m - 1]} ${npDigits(b.y)}` : `${b.d} ${BS_MONTHS[b.m - 1]} ${b.y}`;
}

/** Salary day: BS day 30, or the month's last day when it has only 29 days. Returns the AD date. */
export function salaryDay(y: number, m: number): string {
  return fromBS(y, m, Math.min(30, bsMonthLength(y, m)));
}
