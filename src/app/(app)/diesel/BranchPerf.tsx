import { AlertTriangleIcon, CheckCircle2Icon } from "lucide-react";
import type { Dict } from "@/lib/i18n/dictionaries";
import type { Locale } from "@/lib/i18n/config";
import { EmptyNote, Panel } from "@/components/app/blocks";
import { cn } from "@/lib/utils";
import { Lines } from "./Charts";
import { monthLabel } from "./MonthNav";
import { Change, DieselTable, f0, howMuch, leftNote, prevLabel, Tile } from "./Overview";
import { formatDate } from "@/lib/i18n/format";

const f1 = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
import { StatusBadge } from "./StatusBadge";
import type { aggregate, Period } from "./period";
import type { Perf } from "./perf";

/** One branch over the period: four numbers, what is wrong (in sentences), month by month. */
export function BranchPerf({ t, locale, perf, agg, period, branchId, names }: {
  t: Dict; locale: Locale; perf: Perf; agg: ReturnType<typeof aggregate>; period: Period; branchId: number; names: Map<number, string>;
}) {
  const O = t.diesel.ov;
  const a = agg.at(branchId), net = agg.net;
  // this branch's share of the litres of all branches (counted months)
  const r = { ...a, share: net.liters && a.validLiters ? (a.validLiters / net.liters) * 100 : null };
  // month by month: the period's months, or the last 6 for a single month
  const shown = (period.months.length > 1 ? period.months : perf.months.slice(-6)).filter((m) => perf.has(branchId, m));
  const tableMonths = [...shown].reverse().filter((m) => m === period.to || perf.at(branchId, m).liters !== null || perf.at(branchId, m).pieces);
  const chartMonths = shown.filter((m) => perf.at(branchId, m).lp1000 !== null || perf.network.get(m)?.lp1000 !== null);

  return (
    <div className="flex flex-col gap-4">
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label={O.bLp} value={r.lp1000 === null ? "—" : f0.format(r.lp1000)} tone={r.index !== null && r.index > 120 ? "bad" : r.index !== null && r.index < 80 ? "good" : undefined}
          sub={<span className="flex flex-wrap items-center gap-x-2 gap-y-1">{r.status !== "none" && <StatusBadge status={r.status} label={t.diesel.status[r.status]} title={t.diesel.statusHelp[r.status]} />}{net.lp1000 ? O.bAvg(f0.format(net.lp1000)) : null}{r.lp1000 !== null && <span>· <Change v={r.change} t={t} /></span>}</span>} />
        <Tile label={O.kLiters} value={r.liters === null ? "—" : `${f0.format(r.liters)} L`} sub={r.share === null ? undefined : `${O.cols.share}: ${f1.format(r.share)}%`} />
        <Tile label={O.kPieces} value={r.pieces ? f0.format(r.pieces) : "—"} />
        <Tile label={O.kPrice} value={r.price === null ? "—" : r.price.toFixed(2)} sub={r.price !== null ? "SAR / L" : undefined} />
        <Tile label={O.bCost} value={r.cost === null ? "—" : f0.format(r.cost)} sub={r.cost !== null ? "SAR" : undefined} />
        <Tile label={O.kDeliveries} value={r.deliveries ? f0.format(r.deliveries) : "—"} sub={r.lastDelivery ? O.lastDeliveryOn(formatDate(locale, r.lastDelivery)) : undefined} />
        <Tile label={O.kPerDelivery} value={r.litersPerDelivery === null ? "—" : `${f0.format(r.litersPerDelivery)} L`} />
        <Tile label={O.kGap} value={r.deliveryGapDays === null ? "—" : f1.format(r.deliveryGapDays)} sub={r.deliveryGapDays === null ? undefined : O.gapSub} />
        <Tile label={O.kDaily} value={r.dailyLiters === null ? "—" : `${f0.format(r.dailyLiters)} L`} />
        <Tile label={O.kHours} value={r.hours === null ? "—" : f0.format(r.hours)} sub={O.hoursSub} />
        <Tile label={O.bSaving} value={r.savingL ? `${f0.format(r.savingL)} L` : "—"} tone={r.savingL ? "good" : undefined} sub={r.savingSAR ? `${f0.format(r.savingSAR)} SAR ${O.bSavingSub}` : O.bSavingSub} />
      </section>


      {chartMonths.length >= 2 && (
        <Panel title={`${O.overTime}: ${O.bLp}`}>
          <Lines unit={t.diesel.ov.barsUnitLong} labels={chartMonths.map((m) => monthLabel(locale, m, false))} series={[
            { name: names.get(branchId) ?? "", values: chartMonths.map((m) => perf.at(branchId, m).lp1000), color: "var(--primary)" },
            { name: O.avg, values: chartMonths.map((m) => perf.network.get(m)?.lp1000 ?? null), color: "var(--ink-muted)", dashed: true },
          ]} />
        </Panel>
      )}

      <Panel title={O.table}>
        <DieselTable t={t} first={O.months} rows={[
          ...tableMonths.map((m) => {
            const x = perf.at(branchId, m), netL = perf.network.get(m)?.liters;
            return {
              key: m, label: monthLabel(locale, m),
              data: { ...x, share: x.valid && !x.estimated && netL && x.liters ? (x.liters / netL) * 100 : null, perDay: x.liters && x.days ? x.liters / x.days : null, perDelivery: x.deliveries && x.delivered !== null ? x.delivered / x.deliveries : null },
            };
          }),
          ...(period.months.length > 1 && r.liters !== null ? [{ key: "total", label: O.branchTotal(names.get(branchId) ?? ""), total: true, data: { ...r, status: undefined, share: r.share, perDay: r.dailyLiters, perDelivery: r.litersPerDelivery } }] : []),
        ]} />
        {leftNote(t, locale, [r])}
      </Panel>
    </div>
  );
}

/** The alerts tab for one branch: what is wrong, in sentences. */
export function BranchAlerts({ t, agg, period, branchId, names }: { t: Dict; agg: ReturnType<typeof aggregate>; period: Period; branchId: number; names: Map<number, string> }) {
  const O = t.diesel.ov;
  const r = agg.at(branchId), net = agg.net, prev = prevLabel(t, period);
  const lines: { bad: boolean; text: string }[] = [];
  if (r.valid && !r.estimated) {
    if (r.index !== null && r.index > 120 && net.lp1000) lines.push({ bad: true, text: O.bHigh(howMuch(t, r.lp1000! / net.lp1000)) });
    if (r.change !== null && r.change > 5) lines.push({ bad: true, text: O.bWorse(f0.format(r.change), prev) });
    if (r.change !== null && r.change < -5) lines.push({ bad: false, text: O.bBetter(f0.format(-r.change), prev) });
    const best = r.peers.map((id) => agg.at(id)).sort((a, b) => a.lp1000! - b.lp1000!)[0];
    if (best && best.lp1000! < r.lp1000! * 0.8) lines.push({ bad: true, text: O.bPeer(names.get(best.branchId) ?? "", f0.format(best.lp1000!), f0.format(best.validPieces)) });
    if (r.priceVsRegion !== null && r.priceVsRegion > 5) lines.push({ bad: true, text: O.bPrice(f0.format(r.priceVsRegion)) });
  }
  if (r.unpriced) lines.push({ bad: true, text: O.unpriced(String(r.unpriced)) });
  return (
    <Panel title={O.alerts}>
      {!r.valid && !lines.length ? <EmptyNote>{t.diesel.statusHelp.none}</EmptyNote> : lines.length === 0 ? (
        <p className="m-0 flex items-center gap-2 rounded-[14px] bg-success-soft px-4 py-3 text-[15px] text-success"><CheckCircle2Icon className="size-4" aria-hidden />{O.bFine}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {lines.map((l) => (
            <li key={l.text} className={cn("flex items-start gap-3 rounded-[14px] px-4 py-3 text-[15px] leading-7", l.bad ? "bg-danger-soft" : "bg-success-soft")}>
              {l.bad ? <AlertTriangleIcon className="mt-1.5 size-4 shrink-0 text-danger" aria-hidden /> : <CheckCircle2Icon className="mt-1.5 size-4 shrink-0 text-success" aria-hidden />}
              <span className="num">{l.text}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
