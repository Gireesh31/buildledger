import { formatNumber } from "@/lib/format";
import { addMoney, balanceDue, outstandingBills } from "@/lib/ledger";
import { useMoney } from "../../../src/data";
import { EntryPage } from "../../../src/EntryPage";
import { StatTile, TileGrid } from "../../../src/ui";

export default function Transport() {
  const money = useMoney();
  return (
    <EntryPage
      collection="transport"
      catalog="vehicle"
      multiple
      header={(records) => {
        const due = outstandingBills(records);
        const hours = records.reduce((s, v) => s + (v.chargeType === "hourly" && typeof v.hours === "number" ? v.hours : 0), 0);
        return (
          <TileGrid>
            <StatTile label="Transport cost" value={money(addMoney(records.map((r) => Number(r.amount) || 0)))} />
            <StatTile label="Outstanding due" value={money(due.amount)} hint={due.count > 0 ? `${due.count} unpaid bill${due.count === 1 ? "" : "s"}` : "No unpaid bills"} critical={due.amount > 0} />
            <StatTile label="Hours hired" value={formatNumber(hours)} hint="Per-hour vehicles only" />
            <StatTile label="Entries" value={String(records.length)} />
          </TileGrid>
        );
      }}
      extras={(records) => [
        { label: "Balance due", values: Object.fromEntries(records.filter((r) => balanceDue(r) > 0).map((r) => [r.id, { text: money(balanceDue(r), true), critical: true }])) },
      ]}
    />
  );
}
