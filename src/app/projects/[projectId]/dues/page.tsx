import { ArrowRight, ReceiptText, Users } from "lucide-react";
import type { Metadata } from "next";
import { KeepFresh } from "@/components/layout/KeepFresh";
import Link from "next/link";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { optionLabel, getCollection } from "@/lib/collections";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import { computeLedger, LEDGER_COLLECTIONS, unpaidBills } from "@/lib/ledger";
import { requirePageAccess } from "@/lib/server/page-data";
import { pageRecords } from "@/lib/server/page-cache";

export const metadata: Metadata = { title: "Dues" };

/**
 * What's still owed on a project, opened from the overview's "Unpaid bills" and "Owed to workers" tiles:
 * every bill not fully paid with its balance, and every worker or team with wages still to pay.
 */
export default async function DuesPage({ params, searchParams }: PageProps<"/projects/[projectId]/dues">) {
  const { projectId } = await params;
  const show = (await searchParams).show === "workers" ? "workers" : "bills";
  const [{ project }, records] = await Promise.all([requirePageAccess(projectId), pageRecords(projectId, LEDGER_COLLECTIONS)]);
  const ledger = computeLedger({ project, ...records });
  const money = (value: number | undefined) => formatMoney(value, project.currency);
  const bills = unpaidBills(records.materials, records.transport);
  const owed = ledger.workerDues.filter((w) => w.due > 0);
  const billsTotal = ledger.billsDue;
  const tradeField = getCollection("workers").fields.find((f) => f.name === "trade")!;
  const base = `/projects/${projectId}`;

  const tab = (key: "bills" | "workers", label: string, amount: number, count: number) => (
    <Link
      href={`${base}/dues?show=${key}`}
      replace
      scroll={false}
      aria-current={show === key ? "page" : undefined}
      className={`flex flex-1 flex-col rounded-xl border px-4 py-3 transition-colors ${
        show === key ? "border-brand bg-brand text-white" : "border-foreground/10 bg-surface hover:border-brand/40"
      }`}
    >
      <span className={`text-sm font-medium ${show === key ? "text-white/80" : "text-foreground/60"}`}>{label}</span>
      <span className="text-xl font-semibold tabular-nums">{money(amount)}</span>
      <span className={`text-xs ${show === key ? "text-white/75" : "text-foreground/55"}`}>
        {count} {key === "bills" ? (count === 1 ? "bill" : "bills") : count === 1 ? "worker or team" : "workers and teams"}
      </span>
    </Link>
  );

  return (
    <div className="flex flex-col gap-6">
      <KeepFresh url={`/api/projects/${projectId}/version`} version={project.updatedAt} />
      <PageHeader icon={ReceiptText} accent="rose" title="Dues" description="Bills not fully paid and wages still owed on this project." />

      <div className="flex gap-3">
        {tab("bills", "Unpaid bills", billsTotal, bills.length)}
        {tab("workers", "Owed to workers", ledger.workerDueTotal, owed.length)}
      </div>

      {show === "bills" ? (
        <Card title="Unpaid bills" action={<span className="text-sm font-semibold text-critical tabular-nums">{money(billsTotal)}</span>}>
          {bills.length === 0 ? (
            <EmptyState>Every bill is paid.</EmptyState>
          ) : (
            <ul className="divide-y divide-foreground/[0.07]">
              {bills.map((b) => (
                <li key={`${b.collection}-${b.id}`}>
                  <Link href={`${base}/${b.collection}`} className="flex items-center justify-between gap-3 py-3 text-sm hover:bg-brand-soft/40">
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {b.title} <span className="font-normal text-foreground/50">· {b.collection === "materials" ? "Material" : "Transport"}</span>
                      </p>
                      <p className="text-xs text-foreground/60">
                        {[formatDate(b.date), b.detail].filter(Boolean).join(" · ")}
                        {b.status === "partial" ? ` · Paid ${money(b.paid)} of ${money(b.total)}` : ` · Bill ${money(b.total)}, nothing paid`}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 text-right">
                      <div>
                        <p className="font-semibold tabular-nums text-critical">{money(b.balance)}</p>
                        <p className="text-xs text-foreground/55">{b.status === "partial" ? "Part paid" : "Due"}</p>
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
        <Card
          title="Owed to workers"
          action={<span className="text-sm font-semibold text-critical tabular-nums">{money(ledger.workerDueTotal)}</span>}
        >
          {owed.length === 0 ? (
            <EmptyState>Nothing owed to workers.</EmptyState>
          ) : (
            <ul className="divide-y divide-foreground/[0.07]">
              {owed.map((w) => (
                <li key={w.id}>
                  <Link href={`${base}/labour`} className="flex items-center justify-between gap-3 py-3 text-sm hover:bg-brand-soft/40">
                    <div className="flex min-w-0 items-center gap-3">
                      <Users className="h-4 w-4 shrink-0 text-foreground/45" aria-hidden />
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {w.name} <span className="font-normal text-foreground/50">· {w.isTeam ? "Team" : optionLabel(tradeField, w.trade)}</span>
                        </p>
                        <p className="text-xs text-foreground/60">
                          {w.isTeam
                            ? `Team amount ${money(w.earned)} · Paid ${money(w.paid)}`
                            : `${formatNumber(w.days)} day${w.days === 1 ? "" : "s"} × ${money(w.dailyWage)} = ${money(w.earned)} · Paid ${money(w.paid)}`}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <p className="font-semibold tabular-nums text-critical">{money(w.due)}</p>
                      <ArrowRight className="h-4 w-4 text-foreground/35" aria-hidden />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
