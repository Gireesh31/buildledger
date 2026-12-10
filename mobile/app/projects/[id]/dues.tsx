import { useLocalSearchParams, useNavigation } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { addMoney, computeLedger, unpaidBills } from "@/lib/ledger";
import { useProjectData, useProjectId } from "../../../src/data";
import { DuesView, type DuesShow } from "../../../src/DuesView";
import { Loading, Message, Screen } from "../../../src/ui";

/**
 * What's still owed on a project, opened from the "Unpaid bills", "Owed to workers" and "Outstanding due" tiles:
 * each bill not fully paid with its balance, and each worker or team with wages still to pay.
 */
export default function Dues() {
  const id = useProjectId();
  const params = useLocalSearchParams<{ show?: string; only?: string }>();
  // From the Materials or Transport screen: only that screen's bills.
  const only = params.only === "materials" || params.only === "transport" ? params.only : undefined;
  const navigation = useNavigation<{ navigate: (screen: string, params?: Record<string, string | undefined>) => void }>();
  const [show, setShow] = useState<DuesShow>(params.show === "workers" ? "workers" : "bills");
  // Tapping another tile later opens this screen again with a new "show".
  useEffect(() => setShow(params.show === "workers" ? "workers" : "bills"), [params.show]);

  const { data: saved, error, refreshing, onRefresh } = useProjectData(id);
  const data = useMemo(() => {
    if (!saved) return undefined;
    const ledger = computeLedger({ project: saved.project, ...saved.records });
    return {
      ledger,
      bills: unpaidBills(only === "transport" ? [] : saved.records.materials, only === "materials" ? [] : saved.records.transport).map((b) => ({ ...b, projectId: id })),
      owed: ledger.workerDues.filter((w) => w.due > 0).map((w) => ({ ...w, projectId: id })),
    };
  }, [saved, id, only]);
  if (!data) return error ? <Screen onRefresh={onRefresh}><Message text={error} /></Screen> : <Loading />;

  return (
    <Screen refreshing={refreshing} onRefresh={onRefresh}>
      {error ? <Message text={error} /> : null}
      <DuesView
        show={only ? "bills" : show}
        only={only}
        onSeeAll={() => navigation.navigate("dues", { show: "bills", only: undefined })}
        onShow={setShow}
        bills={data.bills}
        owed={data.owed}
        billsTotal={addMoney(data.bills.map((b) => b.balance))}
        workersTotal={data.ledger.workerDueTotal}
        onOpenBill={(b) => navigation.navigate(b.collection, { entry: b.id })}
        onOpenWorker={(w) => navigation.navigate("labour", { entry: w.id })}
      />
    </Screen>
  );
}
