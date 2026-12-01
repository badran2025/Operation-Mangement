import Link from "next/link";
import { AlertTriangleIcon, ArrowDownRightIcon, ArrowUpRightIcon, CalendarRangeIcon, CheckCircle2Icon } from "lucide-react";
import type { Dict } from "@/lib/i18n/dictionaries";
import type { Locale } from "@/lib/i18n/config";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyNote, Panel } from "@/components/app/blocks";
import { cn } from "@/lib/utils";
import { STATUS_COLOR } from "./Charts";
import { StatusBadge } from "./StatusBadge";
import type { Agg, aggregate, Period } from "./period";
import { monthLabel } from "./MonthNav";

export const f0 = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
const f1 = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
const f2 = new Intl.NumberFormat("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const abs = (v: number) => f0.format(Math.abs(v));
const pctOf = (a: number | null | undefined, b: number | null | undefined) => (a !== null && a !== undefined && b ? ((a / b) - 1) * 100 : null);
/** "89% more than" or "2.3×" */
export const howMuch = (t: Dict, ratio: number) => (ratio >= 2 ? t.diesel.ov.times(f1.format(ratio)) : t.diesel.ov.more(f0.format((ratio - 1) * 100)));
/** "last month" or "the 3 months before" */
export const prevLabel = (t: Dict, period: Period) => (period.months.length === 1 ? t.diesel.ov.prevMonth : t.diesel.ov.prevMonths(String(period.months.length)));

/** The button to the monthly figures screen, easy to find. */
export function MonthFiguresButton({ t, month }: { t: Dict; month: string }) {
  return <Button render={<Link href={`/diesel/months?m=${month}`} />} nativeButton={false} variant="secondary" className="border border-primary/30 bg-surface-tint text-primary hover:bg-surface-tint/70"><CalendarRangeIcon data-icon="inline-start" />{t.diesel.perf.enter}</Button>;
}

/** A big number with one line under it. */
export function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: React.ReactNode; tone?: "good" | "bad" }) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl border border-hairline bg-surface p-4">
      <span className="text-[13px] text-ink-muted">{label}</span>
      <span className={cn("num text-[28px] leading-9 font-semibold", tone === "bad" && "text-danger", tone === "good" && "text-success")}>{value}</span>
      {sub && <span className="text-[12.5px] text-ink-muted">{sub}</span>}
    </div>
  );
}
export function Change({ v, t }: { v: number | null; t: Dict }) {
  if (v === null) return <>{t.diesel.ov.noLast}</>;
  if (Math.abs(v) < 0.5) return <span className="num font-semibold">0%</span>;
  const Icon = v > 0 ? ArrowUpRightIcon : ArrowDownRightIcon;
  return <span className={cn("inline-flex items-center gap-0.5 font-semibold", v > 0 ? "text-danger" : "text-success")}><Icon className="size-3.5" aria-hidden /><span className="num">{abs(v)}%</span></span>;
}

type A = ReturnType<typeof aggregate>;
/** The few things worth knowing about the period, most important first. */
function alertsFor(t: Dict, agg: A, period: Period, nm: (id: number) => string) {
  const O = t.diesel.ov, prev = prevLabel(t, period);
  const ok = [...agg.rows.values()].filter((r) => r.valid && !r.estimated);
  const out: { id: number; bad: boolean; text: string; weight: number }[] = [];
  const used = new Set<number>();
  for (const r of ok.filter((x) => x.status === "risk" || (x.index ?? 0) > 120).sort((a, b) => (b.savingL ?? 0) - (a.savingL ?? 0))) {
    const x = howMuch(t, r.lp1000! / agg.net.lp1000!);
    out.push({ id: r.branchId, bad: true, weight: 1000 + (r.savingL ?? 0), text: r.change !== null && r.change > 5 ? O.highWorse(nm(r.branchId), x, f0.format(r.lp1000!), abs(r.change), prev) : O.high(nm(r.branchId), x, f0.format(r.lp1000!)) });
    used.add(r.branchId);
  }
  let pair: [Agg, Agg] | null = null, ratio = 1;
  for (const a of ok) for (const b of ok) if (a !== b && Math.abs(a.validPieces / b.validPieces - 1) <= 0.25 && a.lp1000! / b.lp1000! > ratio) { ratio = a.lp1000! / b.lp1000!; pair = [a, b]; }
  const pairAlert = pair && ratio >= 1.5 ? { id: pair[0].branchId, bad: true, weight: 0, text: O.pair(nm(pair[0].branchId), nm(pair[1].branchId), howMuch(t, ratio), f0.format(pair[0].validPieces), f0.format(pair[1].validPieces)) } : null;
  for (const r of ok.filter((x) => !used.has(x.branchId) && x.change !== null && x.change > 10).sort((a, b) => b.change! - a.change!)) out.push({ id: r.branchId, bad: true, weight: 500 + r.change!, text: O.worse(nm(r.branchId), abs(r.change!), prev) });
  for (const r of ok.filter((x) => x.priceVsRegion !== null && x.priceVsRegion > 5)) out.push({ id: r.branchId, bad: true, weight: 400, text: O.price(nm(r.branchId), abs(r.priceVsRegion!)) });
  const best = ok.filter((x) => x.change !== null && x.change < -10).sort((a, b) => a.change! - b.change!)[0];
  const ranked = out.sort((a, b) => b.weight - a.weight);
  const bad = [...ranked.slice(0, 2), ...(pairAlert ? [pairAlert] : []), ...ranked.slice(2)].slice(0, best ? 4 : 5);
  return [...bad, ...(best ? [{ id: best.branchId, bad: false, weight: 0, text: O.better(nm(best.branchId), abs(best.change!), prev) }] : [])];
}

/** Which months of the period are not in the totals, and why (no pieces yet, still being worked out, an estimate). */
export function leftNote(t: Dict, locale: Locale, rows: Agg[]) {
  const by = new Map<string, Map<string, number>>();
  for (const r of rows) for (const x of r.left) { const m = by.get(x.month) ?? new Map(); m.set(x.why, (m.get(x.why) ?? 0) + 1); by.set(x.month, m); }
  if (!by.size) return null;
  const parts = [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([m, w]) => `${monthLabel(locale, m)} (${[...w.keys()].map((k) => t.diesel.ov.why[k]).join("، ")})`);
  return (
    <p className="mt-3 mb-0 rounded-[14px] bg-warning-soft px-4 py-2.5 text-[13px] leading-6 text-warning">
      <b className="font-semibold">{t.diesel.ov.left}:</b> {parts.join(" · ")}
    </p>
  );
}

/** Bars of litres per 1,000 pieces, worst first, coloured by status, with the network average. */
function StatusBars({ t, rows, avg, nm, href }: { t: Dict; rows: Agg[]; avg: number | null; nm: (id: number) => string; href: (id: number) => string }) {
  const max = Math.max(...rows.map((r) => r.lp1000!), avg ?? 0) * 1.05;
  return (
    <div className="flex flex-col gap-1">
      <div className="grid grid-cols-[8.5rem_1fr_3rem] items-end gap-3 px-1 pb-1 text-[12px] font-semibold text-ink-muted sm:grid-cols-[10rem_1fr_3.5rem]">
        <span>{t.diesel.ov.cols.branch}</span>
        <span>{t.diesel.ov.barsAxis}</span>
        <span className="text-end leading-4">{t.diesel.ov.barsUnit}</span>
      </div>
      {rows.map((r) => (
        <Link key={r.branchId} href={href(r.branchId)} className="group grid grid-cols-[8.5rem_1fr_3rem] items-center gap-3 rounded-lg px-1 py-0.5 text-sm hover:bg-surface-tint/60 sm:grid-cols-[10rem_1fr_3.5rem]"
          title={`${nm(r.branchId)}: ${f0.format(r.lp1000!)} · ${t.diesel.status[r.status]}`}>
          <span className="truncate font-medium group-hover:text-primary">{nm(r.branchId)}</span>
          <span className="relative h-4">
            <span className="absolute inset-y-0 start-0 rounded-e-[4px]" style={{ width: `${(r.lp1000! / max) * 100}%`, background: STATUS_COLOR[r.status] }} />
            {avg && <span className="absolute -inset-y-1 w-0.5 bg-ink" style={{ insetInlineStart: `${(avg / max) * 100}%` }} aria-hidden />}
          </span>
          <span className="num text-end font-semibold">{f0.format(r.lp1000!)}</span>
        </Link>
      ))}
      {avg && <p className="m-0 mt-1 flex items-center gap-2 text-[12.5px] text-ink-muted"><span className="h-3.5 w-0.5 bg-ink" aria-hidden />{t.diesel.ov.avg}: <b className="num">{f0.format(avg)}</b></p>}
      <p className="m-0 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-ink-muted">
        {(["risk", "watch", "normal", "good"] as const).map((k) => <span key={k} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: STATUS_COLOR[k] }} aria-hidden />{t.diesel.status[k]}</span>)}
      </p>
    </div>
  );
}

type RowData = {
  lp1000?: number | null; change?: number | null; liters?: number | null; cost?: number | null; price?: number | null; pieces?: number | null; blanketShare?: number | null; lph?: number | null;
  deliveries?: number; status?: string; estimated?: boolean; source?: string; days?: number | null;
  city?: string; share?: number | null; perDay?: number | null; perDelivery?: number | null; hours?: number | null;
};
export type Row = { key: string; label: string; href?: string; data: RowData; total?: boolean; highlight?: boolean; closed?: boolean };
/** The diesel columns. `withCity` adds the city column (lists of several branches). */
export function DieselTable({ t, rows, first, withCity = false }: { t: Dict; rows: Row[]; first: string; withCity?: boolean }) {
  const O = t.diesel.ov, C = O.cols;
  const n = (v: number | null | undefined, f = f0) => (v === null || v === undefined ? <span className="text-ink-muted">—</span> : f.format(v));
  // [label, group start?, tooltip]
  const cols: { h: string; tip?: string; start?: boolean; end?: boolean }[] = [
    ...(withCity ? [{ h: C.city }] : []), { h: C.status }, { h: C.lp }, { h: C.change },
    { h: C.liters, start: true }, { h: C.share, tip: O.tips.share }, { h: C.perDay, tip: O.tips.perDay, end: true },
    { h: C.deliveries, start: true }, { h: C.perDelivery, tip: O.tips.perDelivery, end: true },
    { h: C.cost }, { h: C.price }, { h: C.pieces }, { h: C.blankets },
    { h: C.hours, tip: O.tips.hours, start: true }, { h: C.lph, end: true },
  ];
  const lead = (withCity ? 1 : 0) + 3; // columns before the first group
  const edge = (c: { start?: boolean }) => (c.start ? "border-s border-hairline" : "");
  return (
    <div className="-mx-4 overflow-x-auto md:-mx-5">
      <table className="w-full text-sm whitespace-nowrap">
        <thead>
          <tr className="text-[12px] text-ink-muted">
            <th className="sticky start-0 z-[1] bg-surface" />
            <th colSpan={lead} />
            <th colSpan={3} className="border-s border-hairline px-2 pb-1 text-center font-semibold text-ink">{O.grpUse}</th>
            <th colSpan={2} className="border-s border-hairline px-2 pb-1 text-center font-semibold text-ink">{O.grpDeliveries}</th>
            <th colSpan={4} />
            <th colSpan={2} className="border-s border-hairline px-2 pb-1 text-center font-semibold text-ink">{O.grpOperation}</th>
          </tr>
          <tr className="text-[12.5px] text-ink-muted">
            <th className="sticky start-0 z-[1] h-10 bg-surface ps-4 pe-3 text-start font-semibold md:ps-5">{first}</th>
            {cols.map((c, i) => (
              <th key={c.h} title={c.tip} className={cn("h-10 px-2 font-semibold", i < (withCity ? 2 : 1) ? "text-start" : "text-end", edge(c), c.tip && "cursor-help underline decoration-dotted underline-offset-4")}>{c.h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const d = r.data;
            const bg = r.total ? "bg-canvas" : "bg-surface";
            return (
              <tr key={r.key} className={cn("border-t border-hairline", r.total && "border-t-2 font-semibold", r.highlight && "bg-surface-tint/60")}>
                <td className={cn("sticky start-0 z-[1] py-2 ps-4 pe-3 md:ps-5", bg)}>
                  {r.href ? <Link href={r.href} className="font-semibold text-primary hover:underline">{r.label}</Link> : <span className="font-semibold">{r.label}</span>}
                  {d.estimated && <Badge variant="warning" className="ms-2 h-5 px-1.5 text-[11px]">{t.diesel.perf.estimated}</Badge>}
                  {d.source === "partial" && <Badge variant="secondary" className="ms-2 h-5 px-1.5 text-[11px]" title={O.partialHelp(f0.format(d.days ?? 0))}>{O.partial}</Badge>}
                  {r.closed && <Badge variant="secondary" className="ms-2 h-5 px-1.5 text-[11px]">{O.closed}</Badge>}
                </td>
                {withCity && <td className={cn("px-2 font-normal", r.total && "bg-canvas")}>{d.city ?? ""}</td>}
                <td className={cn("px-2", r.total && "bg-canvas")}>{!r.total && !d.estimated && d.status && d.status !== "none" && <StatusBadge status={d.status} label={t.diesel.status[d.status]} title={t.diesel.statusHelp[d.status]} />}</td>
                <td className={cn("num px-2 text-end text-[15px] font-semibold", r.total && "bg-canvas")}>{n(d.lp1000)}</td>
                <td className={cn("px-2 text-end", r.total && "bg-canvas")}>{d.change === null || d.change === undefined ? <span className="text-ink-muted">—</span> : <Change v={d.change} t={t} />}</td>
                <td className="num border-s border-hairline px-2 text-end">{n(d.liters)}</td>
                <td className="num px-2 text-end">{d.share === null || d.share === undefined ? <span className="text-ink-muted">—</span> : `${f1.format(d.share)}%`}</td>
                <td className="num px-2 text-end">{n(d.perDay)}</td>
                <td className="num border-s border-hairline px-2 text-end">{d.deliveries ? f0.format(d.deliveries) : <span className="text-ink-muted">—</span>}</td>
                <td className="num px-2 text-end">{n(d.perDelivery)}</td>
                <td className="num px-2 text-end">{n(d.cost)}</td>
                <td className="num px-2 text-end">{n(d.price, f2)}</td>
                <td className="num px-2 text-end">{n(d.pieces)}</td>
                <td className="num px-2 text-end">{d.blanketShare === null || d.blanketShare === undefined ? <span className="text-ink-muted">—</span> : `${f1.format(d.blanketShare)}%`}</td>
                <td className="num border-s border-hairline px-2 text-end">{n(d.hours)}</td>
                <td className="num px-2 text-end">{n(d.lph, f1)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Diesel performance of all branches over the period: four numbers, the alerts, one chart, the table, what is missing. */
export function Overview({ t, locale, agg, names, cityOf, query, scope, scopeName, closed }: { t: Dict; locale: Locale; agg: A; period: Period; names: Map<number, string>; cityOf: Map<number, string>; query: string; scope?: number[]; scopeName?: string; closed?: Set<number> }) {
  const O = t.diesel.ov;
  const nm = (id: number) => names.get(id) ?? "";
  const href = (id: number) => `/diesel?b=${id}&${query}`;
  // a city: its branches only, its own totals; comparisons stay against the whole network
  const inScope = (id: number) => !scope || scope.includes(id);
  const sub = scope ? agg.netFor(scope.filter((id) => agg.rows.has(id))) : null;
  const net = sub ? sub.cur : agg.net, prev = sub ? sub.prev : agg.prevNet;
  const rows = [...agg.rows.values()].filter((r) => inScope(r.branchId));
  const ok = rows.filter((r) => r.valid && !r.estimated);
  const risk = ok.filter((r) => r.status === "risk").length, watch = ok.filter((r) => r.status === "watch").length;
  const saveL = ok.reduce((s, r) => s + (r.savingL ?? 0), 0), saveSAR = ok.reduce((s, r) => s + (r.savingSAR ?? 0), 0);
  const ranked = rows.filter((r) => r.lp1000 !== null).sort((a, b) => b.lp1000! - a.lp1000!);
  const left = leftNote(t, locale, rows);
  const unpriced = rows.reduce((s, r) => s + r.unpriced, 0);
  const lpChange = pctOf(net.lp1000, prev.lp1000), costChange = pctOf(net.cost, prev.cost);

  return (
    <div className="flex flex-col gap-4">
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tile label={O.kLp} value={net.lp1000 === null ? "—" : f0.format(net.lp1000)} sub={<Change v={lpChange} t={t} />} />
        <Tile label={O.kLiters} value={net.liters ? `${f0.format(net.liters)} L` : "—"} sub={<Change v={pctOf(net.liters, prev.liters)} t={t} />} />
        <Tile label={O.kPieces} value={net.pieces ? f0.format(net.pieces) : "—"} sub={<Change v={pctOf(net.pieces, prev.pieces)} t={t} />} />
        <Tile label={O.kCost} value={net.cost ? f0.format(net.cost) : "—"} sub={<>SAR · <Change v={costChange} t={t} /></>} />
        <Tile label={O.kDeliveries} value={net.deliveries ? f0.format(net.deliveries) : "—"} sub={<Change v={pctOf(net.deliveries, prev.deliveries)} t={t} />} />
        <Tile label={O.kFueled} value={`${f0.format(net.fueled)}`} sub={O.kFueledSub(f0.format(rows.length))} />
        <Tile label={O.kPerDelivery} value={net.perDelivery === null ? "—" : `${f0.format(net.perDelivery)} L`} sub={<Change v={pctOf(net.perDelivery, prev.perDelivery)} t={t} />} />
        <Tile label={O.kDaily} value={net.dailyPerBranch === null ? "—" : `${f0.format(net.dailyPerBranch)} L`} sub={net.dailyTotal === null ? undefined : O.dailySub(f0.format(net.dailyTotal))} />
        <Tile label={O.kProblems} value={ok.length ? f0.format(risk + watch) : "—"} tone={risk ? "bad" : undefined} sub={O.problemsSub(String(risk), String(watch))} />
        <Tile label={O.kSaving} value={saveL ? `${f0.format(saveL)} L` : "—"} tone={saveL ? "good" : undefined} sub={saveSAR ? O.savingSub(f0.format(saveSAR)) : undefined} />
      </section>


      <Panel title={O.chart}>
        <p className="-mt-1 mb-3 text-sm text-ink-muted">{O.chartSub}</p>
        {ranked.length === 0 ? <EmptyNote>{t.diesel.perf.noData}</EmptyNote> : <StatusBars t={t} rows={ranked} avg={agg.net.lp1000} nm={nm} href={href} />}
      </Panel>

      <Panel title={O.table}>
        <DieselTable t={t} first={O.cols.branch} withCity
          rows={[
            ...[...ranked, ...rows.filter((r) => r.lp1000 === null)].map((r) => ({
              key: String(r.branchId), label: nm(r.branchId), href: href(r.branchId), closed: closed?.has(r.branchId),
              data: { ...r, city: cityOf.get(r.branchId), share: net.liters && r.validLiters ? (r.validLiters / net.liters) * 100 : null, perDay: r.dailyLiters, perDelivery: r.litersPerDelivery },
            })),
            ...(net.liters ? [{ key: "total", label: scopeName ? t.diesel.scope.city(scopeName) : O.total, total: true, data: { liters: net.liters, cost: net.cost, price: net.price, pieces: net.pieces || null, lp1000: net.lp1000, lph: net.lph, change: lpChange, deliveries: net.deliveries, share: 100, perDay: net.dailyPerBranch, perDelivery: net.perDelivery, hours: net.hours || null } }] : []),
          ]} />
        {unpriced > 0 && <p className="mt-3 mb-0 rounded-[14px] bg-warning-soft px-4 py-2.5 text-[13px] text-warning">{O.unpriced(String(unpriced))}</p>}
        {left}
      </Panel>
    </div>
  );
}

/** The alerts tab: what needs a look in the period, most important first (all branches or a city). */
export function AlertsList({ t, agg, period, names, query, scope }: { t: Dict; agg: A; period: Period; names: Map<number, string>; query: string; scope?: number[] }) {
  const O = t.diesel.ov;
  const nm = (id: number) => names.get(id) ?? "";
  const href = (id: number) => `/diesel?b=${id}&tab=perf&${query}`;
  const alerts = alertsFor(t, agg, period, nm).filter((a) => !scope || scope.includes(a.id));
  return (
    <Panel title={O.alerts}>
      {alerts.length === 0 ? <EmptyNote>{O.noAlerts}</EmptyNote> : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {alerts.map((a, i) => (
            <li key={i}>
              <Link href={href(a.id)} className={cn("flex items-start gap-3 rounded-[14px] px-4 py-3 text-[15px] leading-7 hover:underline", a.bad ? "bg-danger-soft" : "bg-success-soft")}>
                {a.bad ? <AlertTriangleIcon className="mt-1.5 size-4 shrink-0 text-danger" aria-hidden /> : <CheckCircle2Icon className="mt-1.5 size-4 shrink-0 text-success" aria-hidden />}
                <span className="num">{a.text}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
