import { ReceiptText } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { DuesLists, type DueBill, type DueWorker } from "@/components/dues/DuesLists";
import { AppHeader } from "@/components/layout/AppHeader";
import { BackButton } from "@/components/ui/BackButton";
import { PageHeader } from "@/components/ui/primitives";
import { applyAppConfig } from "@/lib/app-config";
import { addMoney, computeLedger, unpaidBills } from "@/lib/ledger";
import { pageHome } from "@/lib/server/page-cache";

export const metadata: Metadata = { title: "Dues" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * What's still owed across all your projects, opened from the dashboard's "Owed to workers" and "Unpaid bills"
 * tiles. Each bill or worker opens its saved entry in its own project.
 */
export default function AllDuesPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <AppHeader />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-8">
        <div className="-mb-2 -ml-2">
          <BackButton />
        </div>
        <PageHeader icon={ReceiptText} accent="rose" title="Dues" description="Bills not fully paid and wages still owed, across all your projects." />
        <Suspense fallback={<div className="skeleton h-96 rounded-xl" />}>
          <AllDues searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

async function AllDues({ searchParams }: { searchParams: SearchParams }) {
  const show = (await searchParams).show === "workers" ? "workers" : "bills";
  const home = await pageHome();
  if (!home) redirect(`/login?next=${encodeURIComponent(`/dues?show=${show}`)}`);
  // The admin's form choices, so names on the lists match.
  applyAppConfig(home.config);
  const named = home.projects.length > 1;
  const bills: DueBill[] = [];
  const owed: DueWorker[] = [];
  for (const { project, records } of home.projects) {
    const ledger = computeLedger({ project, ...records });
    const where = { projectId: project.id, ...(named && { projectName: project.name }) };
    bills.push(...unpaidBills(records.materials, records.transport).map((b) => ({ ...b, ...where })));
    owed.push(...ledger.workerDues.filter((w) => w.due > 0).map((w) => ({ ...w, ...where })));
  }
  bills.sort((a, b) => a.date.localeCompare(b.date));

  return (
    <DuesLists
      show={show}
      tabHref="/dues"
      bills={bills}
      owed={owed}
      billsTotal={addMoney(bills.map((b) => b.balance))}
      workersTotal={addMoney(owed.map((w) => w.due))}
    />
  );
}
