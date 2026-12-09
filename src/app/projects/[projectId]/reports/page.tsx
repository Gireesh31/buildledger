import { BarChart3, Package, Truck, Users, Wallet } from "lucide-react";
import type { Metadata } from "next";
import { KeepFresh } from "@/components/layout/KeepFresh";
import { BarList, MonthlyColumns } from "@/components/charts/charts";
import { PeriodReportView } from "@/components/reports/PeriodReportView";
import { Card, EmptyState, PageHeader, StatTile } from "@/components/ui/primitives";
import { moneyIcon } from "@/components/ui/money-icon";
import { formatMoney } from "@/lib/format";
import { computeLedger, LEDGER_COLLECTIONS } from "@/lib/ledger";
import { buildReportData } from "@/lib/report-data";
import { requirePageAccess } from "@/lib/server/page-data";
import { pageRecords } from "@/lib/server/page-cache";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage({ params }: PageProps<"/projects/[projectId]/reports">) {
  const { projectId } = await params;
  // The data loads alongside the access check (it's only shown once that passes), not after it.
  const [{ project }, records] = await Promise.all([requirePageAccess(projectId, "reports"), pageRecords(projectId, LEDGER_COLLECTIONS)]);
  const ledger = computeLedger({ project, ...records });
  const money = (value: number | undefined) => formatMoney(value, project.currency);
  const lastMonths = ledger.byMonth.slice(-12);

  return (
    <div className="flex flex-col gap-6">
      <KeepFresh url={`/api/projects/${projectId}/version`} version={project.updatedAt} />
      <PageHeader title="Reports" icon={BarChart3} accent="violet" description="Project totals, spending trends, and daily, weekly or monthly reports you can download as PDF." />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatTile index={0} icon={moneyIcon(project.currency)} accent="orange" label="Total spent" value={money(ledger.totalCost)} />
        <StatTile index={1} icon={Package} accent="amber" label="Material purchases" value={money(ledger.materialTotal)} />
        <StatTile index={2} icon={Users} accent="green" label="Labour" value={money(ledger.labourCost)} />
        <StatTile index={3} icon={Truck} accent="violet" label="Transport" value={money(ledger.transportTotal)} />
        <StatTile index={4} icon={Wallet} accent="blue" label="Paid out" value={money(ledger.paidTotal)} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Spend by category">
          {ledger.byCategory.length === 0 ? (
            <EmptyState>No spending recorded yet.</EmptyState>
          ) : (
            <BarList currency={project.currency} caption="Spend by category" data={ledger.byCategory.map((c) => ({ label: c.label, value: c.amount }))} />
          )}
        </Card>
        <Card title={lastMonths.length < ledger.byMonth.length ? "Monthly spend (last 12 months)" : "Monthly spend"}>
          {lastMonths.length === 0 ? <EmptyState>No spending recorded yet.</EmptyState> : <MonthlyColumns currency={project.currency} caption="Monthly spend" data={lastMonths} />}
        </Card>
      </div>

      <Card title="Daily, weekly, monthly & custom-date report">
        <PeriodReportView data={buildReportData(project, records)} projectId={projectId} projectName={project.name} />
      </Card>
    </div>
  );
}
