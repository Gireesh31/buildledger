import { formatINR } from "@/lib/format";
import { useNavigation } from "expo-router";
import { addMoney, balanceDue, billAdvance, outstandingBills } from "@/lib/ledger";
import { EntryPage } from "../../../src/EntryPage";
import { StatTile, TileGrid } from "../../../src/ui";

export default function Materials() {
  // "Outstanding due" opens the Dues screen on the unpaid bills.
  const navigation = useNavigation<{ navigate: (screen: string, params?: { show: string; only: string }) => void }>();
  return (
    <EntryPage
      collection="materials"
      catalog="material"
      multiple
      header={(records) => {
        const due = outstandingBills(records);
        return (
          <TileGrid>
            <StatTile label="Material spend" value={formatINR(addMoney(records.map((r) => Number(r.amount) || 0)))} />
            <StatTile label="Outstanding due" onPress={() => navigation.navigate("dues", { show: "bills", only: "materials" })} value={formatINR(due.amount)} hint={due.count > 0 ? `${due.count} unpaid bill${due.count === 1 ? "" : "s"}` : "No unpaid bills"} critical={due.amount > 0} />
          </TileGrid>
        );
      }}
      extras={(records) => [
        {
          label: "Balance due",
          // What's still owed, or (Paid in advance, like on the labour page) how much was given beyond the bill.
          values: Object.fromEntries(
            records.flatMap((r) =>
              balanceDue(r) > 0
                ? [[r.id, { text: formatINR(balanceDue(r), true), critical: true }]]
                : billAdvance(r) > 0
                  ? [[r.id, { text: `${formatINR(billAdvance(r), true)} advance` }]]
                  : [],
            ),
          ),
        },
      ]}
    />
  );
}
