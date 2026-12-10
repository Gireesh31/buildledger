import { ArrowRight, Users } from "lucide-react";
import Link from "next/link";
import { Card, EmptyState } from "@/components/ui/primitives";
import { getCollection, optionLabel } from "@/lib/collections";
import { formatDate, formatINR, formatNumber } from "@/lib/format";
import { unpaidBillStatusLabel, type computeLedger, type UnpaidBill } from "@/lib/ledger";

type WorkerDue = ReturnType<typeof computeLedger>["workerDues"][number];
/** A bill or worker on a Dues list, with its project (named only on the list for all your projects). */
export type DueBill = UnpaidBill & { projectId: string; projectName?: string };
export type DueWorker = WorkerDue & { projectId: string; projectName?: string };
export type DuesShow = "bills" | "workers";
/** Opened from the Materials or Transport page: only that page's bills. */
export type DuesOnly = "materials" | "transport";

/**
 * The two Dues lists, one at a time behind two tabs: every bill not fully paid with its balance, and every worker
 * or team with wages still to pay. Each item opens its saved entry on the Materials, Transport or Labour page.
 */
export function DuesLists({
  show,
  tabHref,
  bills,
  owed,
  billsTotal,
  workersTotal,
  only,
}: {
  show: DuesShow;
  /** The page itself, without "?show=". */
  tabHref: string;
  bills: DueBill[];
  owed: DueWorker[];
  billsTotal: number;
  workersTotal: number;
  /** Only the bills of this page (no tabs), with a link to every due. */
  only?: DuesOnly;
}) {
  const tradeField = getCollection("workers").fields.find((f) => f.name === "trade")!;

  const tab = (key: DuesShow, label: string, amount: number, count: number) => (
    <Link
      href={`${tabHref}?show=${key}`}
      replace
      scroll={false}
      aria-current={show === key ? "page" : undefined}
      className={`flex flex-1 flex-col rounded-xl border px-4 py-3 transition-colors ${
        show === key ? "border-brand bg-brand text-white" : "border-foreground/10 bg-surface hover:border-brand/40"
      }`}
    >
      <span className={`text-sm font-medium ${show === key ? "text-white/80" : "text-foreground/60"}`}>{label}</span>
      <span className="text-xl font-semibold tabular-nums">{formatINR(amount)}</span>
      <span className={`text-xs ${show === key ? "text-white/75" : "text-foreground/55"}`}>
        {count} {key === "bills" ? (count === 1 ? "bill" : "bills") : count === 1 ? "worker or team" : "workers and teams"}
      </span>
    </Link>
  );

  return (
    <>
      {only ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-foreground/10 bg-surface px-4 py-3">
          <div>
            <p className="text-sm font-medium text-foreground/60">{only === "materials" ? "Outstanding due on materials" : "Outstanding due on transport"}</p>
            <p className="text-xl font-semibold tabular-nums text-critical">{formatINR(billsTotal)}</p>
          </div>
          <Link href={`${tabHref}?show=bills`} className="text-sm font-medium text-brand hover:underline">
            See all dues
          </Link>
        </div>
      ) : (
      <div className="flex gap-3">
        {tab("bills", "Unpaid bills", billsTotal, bills.length)}
        {tab("workers", "Owed to workers", workersTotal, owed.length)}
      </div>
      )}

      {show === "bills" ? (
        <Card title={only === "materials" ? "Unpaid material bills" : only === "transport" ? "Unpaid transport bills" : "Unpaid bills"} action={<span className="text-sm font-semibold text-critical tabular-nums">{formatINR(billsTotal)}</span>}>
          {bills.length === 0 ? (
            <EmptyState>Every bill is paid.</EmptyState>
          ) : (
            <ul className="divide-y divide-foreground/[0.07]">
              {bills.map((b) => (
                <li key={`${b.collection}-${b.id}`}>
                  <Link
                    href={`/projects/${b.projectId}/${b.collection}?entry=${b.id}`}
                    className="flex items-center justify-between gap-3 py-3 text-sm hover:bg-brand-soft/40"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {b.title} <span className="font-normal text-foreground/50">· {b.collection === "materials" ? "Material" : "Transport"}</span>
                      </p>
                      <p className="text-xs text-foreground/60">
                        {[b.projectName, formatDate(b.date), b.detail].filter(Boolean).join(" · ")}
                        {b.status === "due" ? ` · Bill ${formatINR(b.total)}, nothing paid` : ` · Paid ${formatINR(b.paid)} of ${formatINR(b.total)}`}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 text-right">
                      <div>
                        <p className="font-semibold tabular-nums text-critical">{formatINR(b.balance)}</p>
                        <p className="text-xs text-foreground/55">{unpaidBillStatusLabel[b.status]}</p>
                      </div>
                      <ArrowRight className="h-4 w-4 text-foreground/35" aria-hidden />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : (
        <Card title="Owed to workers" action={<span className="text-sm font-semibold text-critical tabular-nums">{formatINR(workersTotal)}</span>}>
          {owed.length === 0 ? (
            <EmptyState>Nothing owed to workers.</EmptyState>
          ) : (
            <ul className="divide-y divide-foreground/[0.07]">
              {owed.map((w) => (
                <li key={`${w.projectId}-${w.id}`}>
                  <Link href={`/projects/${w.projectId}/labour?entry=${w.id}`} className="flex items-center justify-between gap-3 py-3 text-sm hover:bg-brand-soft/40">
                    <div className="flex min-w-0 items-center gap-3">
                      <Users className="h-4 w-4 shrink-0 text-foreground/45" aria-hidden />
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {w.name} <span className="font-normal text-foreground/50">· {w.isTeam ? "Team" : optionLabel(tradeField, w.trade)}</span>
                        </p>
                        <p className="text-xs text-foreground/60">
                          {w.projectName ? `${w.projectName} · ` : ""}
                          {w.isTeam
                            ? `Team amount ${formatINR(w.earned)} · Paid ${formatINR(w.paid)}`
                            : `${formatNumber(w.days)} day${w.days === 1 ? "" : "s"} × ${formatINR(w.dailyWage)} = ${formatINR(w.earned)} · Paid ${formatINR(w.paid)}`}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <p className="font-semibold tabular-nums text-critical">{formatINR(w.due)}</p>
                      <ArrowRight className="h-4 w-4 text-foreground/35" aria-hidden />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </>
  );
}
