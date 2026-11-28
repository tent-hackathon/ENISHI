/**
 * L3 — GEB
 * Input: 有効な終了済み滞在、サーバー時計。
 * Output: 直近30日のスポット・時間帯・曜日と粗いカテゴリー集計。
 * Pos: [L2](L2.md) プロフィール公開用の集計。
 * Effects/Dependencies: DB を読み取り、Asia/Tokyo の日付で重複を除く。履歴自体は返さない。
 */
import { MAX_VISIT_HOURS } from '../shared/contracts';
import type { Sql } from './db';

export interface SummaryVisit {
  placeId: string; name: string; kind: string;
  start: string | Date; end: string | Date | null; discarded: boolean;
}
const MINUTE = 60_000, DAY = 24 * 60 * MINUTE, JST = 9 * 60 * MINUTE;
export function summarizeVisits(visits: SummaryVisit[], now: Date) {
  const until = now.getTime(), since = until - 30 * DAY;
  const spots = new Map<string, { name: string; kind: string; count: number }>();
  const slots = Array.from({ length: 48 }, () => new Set<number>());
  const weekdays = Array.from({ length: 7 }, () => new Set<number>());
  for (const visit of visits) {
    const start = new Date(visit.start).getTime(), end = visit.end === null ? NaN : new Date(visit.end).getTime();
    if (visit.discarded || !Number.isFinite(start) || !Number.isFinite(end) || end <= start
      || end > until || end - start > MAX_VISIT_HOURS * 60 * MINUTE || end <= since || start >= until) continue;
    // A check-in is counted only if its start belongs to the reporting period.
    if (start >= since) {
      const spot = spots.get(visit.placeId) ?? { name: visit.name, kind: visit.kind, count: 0 };
      spot.count++; spots.set(visit.placeId, spot);
    }
    const from = Math.max(start, since) + JST, to = Math.min(end, until) + JST;
    for (let day = Math.floor(from / DAY); day * DAY < to; day++) {
      weekdays[new Date(day * DAY).getUTCDay()].add(day);
      for (let slot = 0; slot < 48; slot++) {
        const left = day * DAY + slot * 30 * MINUTE;
        if (Math.min(to, left + 30 * MINUTE) - Math.max(from, left) >= 15 * MINUTE) slots[slot].add(day);
      }
    }
  }
  const frequent = [...spots.values()].filter(s => s.count >= 3).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const maxSlots = Math.max(3, ...slots.map(s => s.size));
  const winning = slots.map((s, i) => s.size === maxSlots ? i : -1).filter(i => i >= 0);
  const ranges: { start: number; end: number }[] = [];
  for (const slot of winning) {
    const last = ranges.at(-1);
    if (last?.end === slot) last.end++;
    else ranges.push({ start: slot, end: slot + 1 });
  }
  const time = (slot: number) => `${String(Math.floor(slot / 2)).padStart(2, '0')}:${slot % 2 ? '30' : '00'}`;
  const maxDays = Math.max(3, ...weekdays.map(s => s.size));
  return {
    spots: frequent.map(({ name, count }) => ({ name, count })),
    timeRanges: ranges.map(r => `${time(r.start)}–${time(r.end)}`),
    weekdays: weekdays.map((s, i) => s.size === maxDays ? i : -1).filter(i => i >= 0),
    categories: [...new Set(frequent.map(s => s.kind))],
    periods: [...new Set(winning.map(s => s < 12 ? '深夜・早朝' : s < 24 ? '午前' : s < 36 ? '午後' : '夜'))],
  };
}
export async function readSummary(db: Sql, userId: string, now: Date) {
  const rows = await db.query<SummaryVisit>(`
    select v.place_id as "placeId", p.name, p.kind, v.checked_in_at as start,
      v.checked_out_at as end, v.discarded
    from public.enishi_visits v join public.enishi_places p on p.id = v.place_id
    where v.user_id = $1 and p.enabled and not v.discarded
      and v.checked_out_at is not null
      and v.checked_out_at > v.checked_in_at
      and v.checked_out_at <= v.checked_in_at + $3::int * interval '1 hour'
      and v.checked_out_at > $2::timestamptz - interval '30 days'
      and v.checked_out_at <= $2::timestamptz
  `, [userId, now.toISOString(), MAX_VISIT_HOURS]);
  return summarizeVisits(rows, now);
}
