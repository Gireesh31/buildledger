import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { addMoney, computeLedger, unpaidBills } from "@/lib/ledger";
import { useHome } from "../src/data";
import { DuesView, type DueBill, type DueWorker, type DuesShow } from "../src/DuesView";
import { Loading, Message, Screen } from "../src/ui";

/**
 * What's still owed across all your projects, opened from the home screen's "Owed to workers" and "Unpaid bills"
 * tiles. Each bill or worker opens its saved entry in its own project.
 */
export default function AllDues() {
  const params = useLocalSearchParams<{ show?: string }>();
  const [show, setShow] = useState<DuesShow>(params.show === "workers" ? "workers" : "bills");
  useEffect(() => setShow(params.show === "workers" ? "workers" : "bills"), [params.show]);

  const { projects, error, refreshing, onRefresh } = useHome();
  const versions = projects?.map((p) => p.project.id + p.project.updatedAt).join();
  const data = useMemo(() => {
    if (!projects) return undefined;
    const named = projects.length > 1;
    const bills: DueBill[] = [];
    const owed: DueWorker[] = [];
    for (const { project, records } of projects) {
      const ledger = computeLedger({ project, ...records });
      const where = { projectId: project.id, ...(named && { projectName: project.name }) };
      bills.push(...unpaidBills(records.materials, records.transport).map((b) => ({ ...b, ...where })));
      owed.push(...ledger.workerDues.filter((w) => w.due > 0).map((w) => ({ ...w, ...where })));
    }
    bills.sort((a, b) => a.date.localeCompare(b.date));
    return { bills, owed };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the versions say when the projects changed
  }, [versions]);
  if (!data) return error ? <Screen onRefresh={onRefresh}><Message text={error} /></Screen> : <Loading />;

  return (
    <Screen refreshing={refreshing} onRefresh={onRefresh}>
      {error ? <Message text={error} /> : null}
      <DuesView
        show={show}
        onShow={setShow}
        bills={data.bills}
        owed={data.owed}
        billsTotal={addMoney(data.bills.map((b) => b.balance))}
        workersTotal={addMoney(data.owed.map((w) => w.due))}
        onOpenBill={(b) =>
          router.push({ pathname: b.collection === "transport" ? "/projects/[id]/transport" : "/projects/[id]/materials", params: { id: b.projectId, entry: b.id } })
        }
        onOpenWorker={(w) => router.push({ pathname: "/projects/[id]/labour", params: { id: w.projectId, entry: w.id } })}
      />
    </Screen>
  );
}
