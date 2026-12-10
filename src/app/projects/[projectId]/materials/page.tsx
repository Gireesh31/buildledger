import { AlertCircle, Hash, IndianRupee, Package } from "lucide-react";
import type { Metadata } from "next";
import { ExportPdfButton } from "@/components/reports/ExportPdfButtons";
import { RecordManager } from "@/components/records/RecordManager";
import { PageHeader, StatTile } from "@/components/ui/primitives";
import { formatINR } from "@/lib/format";
import { addMoney, balanceDue, billAdvance, outstandingBills } from "@/lib/ledger";
import { canWrite } from "@/lib/server/access";
import { KeepFresh } from "@/components/layout/KeepFresh";
import { requirePageAccess } from "@/lib/server/page-data";
import { pageAttachments, pageRecords } from "@/lib/server/page-cache";

export const metadata: Metadata = { title: "Materials" };

export default async function MaterialsPage({ params, searchParams }: PageProps<"/projects/[projectId]/materials">) {
  const { projectId } = await params;
  // Opened from the Dues page: that entry is shown in the saved entries.
  const { entry } = await searchParams;
  // The data loads alongside the access check (it's only shown once that passes), not after it.
  const [{ project, role }, { materials }, attachments] = await Promise.all([
    requirePageAccess(projectId),
    pageRecords(projectId, ["materials"]),
    pageAttachments(projectId),
  ]);
  const spent = addMoney(materials.map((m) => Number(m.amount) || 0));
  const due = outstandingBills(materials);

  return (
    <div className="flex flex-col gap-6">
      <KeepFresh url={`/api/projects/${projectId}/version`} version={project.updatedAt} />
      <PageHeader
        icon={Package}
        accent="amber"
        title="Materials"
        description="Material purchases by quantity, with the price per unit or the bill total."
        actions={
          <ExportPdfButton projectId={projectId} projectName={project.name} collection="materials" title="Material purchases" />
        }
      />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatTile index={0} icon={IndianRupee} accent="amber" label="Material spend" value={formatINR(spent)} />
        <StatTile
          index={1}
          icon={AlertCircle}
          accent="rose"
          label="Outstanding due"
          href={`/projects/${projectId}/dues?show=bills&only=materials`}
          value={formatINR(due.amount)}
          hint={due.count > 0 ? `${due.count} bill${due.count === 1 ? "" : "s"} not fully paid` : "No unpaid bills"}
          tone={due.amount > 0 ? "critical" : undefined}
        />
        <StatTile index={2} icon={Hash} accent="orange" label="Entries" value={String(materials.length)} />
      </div>
      <RecordManager
        focusEntry={typeof entry === "string" ? entry : undefined}
        formFirst
        multiple
        projectId={projectId}
        collection="materials"
        records={materials}
        canEdit={canWrite(role)}
        extraColumns={[
          {
            label: "Balance due",
            // What's still owed, or (Paid in advance, like on the labour page) how much was given beyond the bill.
            values: Object.fromEntries(
              materials.flatMap((r) =>
                balanceDue(r) > 0
                  ? [[r.id, { text: formatINR(balanceDue(r)), tone: "critical" as const }]]
                  : billAdvance(r) > 0
                    ? [[r.id, { text: `${formatINR(billAdvance(r))} advance` }]]
                    : [],
              ),
            ),
          },
        ]}
        attachments={attachments.filter((a) => a.collection === "materials")}
        catalog="material"
        title="Material list"
        emptyText="No materials yet. Add your first purchase above."
      />
    </div>
  );
}
