import { ReceiptText } from "lucide-react";
import type { Metadata } from "next";
import { DuesLists } from "@/components/dues/DuesLists";
import { KeepFresh } from "@/components/layout/KeepFresh";
import { PageHeader } from "@/components/ui/primitives";
import { addMoney, computeLedger, LEDGER_COLLECTIONS, unpaidBills } from "@/lib/ledger";
import { requirePageAccess } from "@/lib/server/page-data";
import { pageRecords } from "@/lib/server/page-cache";

export const metadata: Metadata = { title: "Dues" };

/**
 * What's still owed on a project, opened from the "Unpaid bills", "Owed to workers" and "Outstanding due" tiles:
 * every bill not fully paid with its balance, and every worker or team with wages still to pay.
 */
export default async function DuesPage({ params, searchParams }: PageProps<"/projects/[projectId]/dues">) {
  const { projectId } = await params;
  const query = await searchParams;
  // From the Materials or Transport page: only that page's bills.
  const only = query.only === "materials" || query.only === "transport" ? query.only : undefined;
  const show = query.show === "workers" && !only ? "workers" : "bills";
  const [{ project }, records] = await Promise.all([requirePageAccess(projectId), pageRecords(projectId, LEDGER_COLLECTIONS)]);
  const ledger = computeLedger({ project, ...records });
  const bills = unpaidBills(only === "transport" ? [] : records.materials, only === "materials" ? [] : records.transport).map((b) => ({ ...b, projectId }));
  const owed = ledger.workerDues.filter((w) => w.due > 0).map((w) => ({ ...w, projectId }));

  return (
    <div className="flex flex-col gap-6">
      <KeepFresh url={`/api/projects/${projectId}/version`} version={project.updatedAt} />
      <PageHeader icon={ReceiptText} accent="rose" title="Dues" description="Bills not fully paid and wages still owed on this project." />
      <DuesLists
        show={show}
        tabHref={`/projects/${projectId}/dues`}
        bills={bills}
        owed={owed}
        billsTotal={addMoney(bills.map((b) => b.balance))}
        only={only}
        workersTotal={ledger.workerDueTotal}
      />
    </div>
  );
}
