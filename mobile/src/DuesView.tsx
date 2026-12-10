import { ChevronRight } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { getCollection, optionLabel } from "@/lib/collections";
import { formatDate, formatINR, formatNumber } from "@/lib/format";
import { unpaidBillStatusLabel, type computeLedger, type UnpaidBill } from "@/lib/ledger";
import { Text } from "./text";
import { colors, radius } from "./theme";
import { Card, Empty } from "./ui";

type WorkerDue = ReturnType<typeof computeLedger>["workerDues"][number];
/** A bill or worker on a Dues list, with its project (named only on the list for all your projects). */
export type DueBill = UnpaidBill & { projectId: string; projectName?: string };
export type DueWorker = WorkerDue & { projectId: string; projectName?: string };
export type DuesShow = "bills" | "workers";
/** Opened from the Materials or Transport screen: only that screen's bills. */
export type DuesOnly = "materials" | "transport";

/**
 * The two Dues lists behind two tabs, as on the website: every bill not fully paid with its balance, and every
 * worker or team with wages still to pay. Tapping one opens its saved entry (`onOpenBill`, `onOpenWorker`).
 */
export function DuesView({
  show,
  onShow,
  bills,
  owed,
  billsTotal,
  workersTotal,
  onOpenBill,
  onOpenWorker,
  only,
  onSeeAll,
}: {
  show: DuesShow;
  onShow: (show: DuesShow) => void;
  bills: DueBill[];
  owed: DueWorker[];
  billsTotal: number;
  workersTotal: number;
  onOpenBill: (bill: DueBill) => void;
  onOpenWorker: (worker: DueWorker) => void;
  /** Only the bills of that screen (no tabs), with "See all dues" (`onSeeAll`). */
  only?: DuesOnly;
  onSeeAll?: () => void;
}) {
  const tradeField = getCollection("workers").fields.find((f) => f.name === "trade")!;

  const tab = (key: DuesShow, label: string, amount: number, count: number) => {
    const on = show === key;
    return (
      <Pressable
        onPress={() => onShow(key)}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        style={{ flex: 1, borderRadius: radius.md, borderWidth: 1, borderColor: on ? colors.brand : colors.border, backgroundColor: on ? colors.brand : colors.surface, padding: 12 }}
      >
        <Text style={{ fontSize: 13, fontWeight: "600", color: on ? "rgba(255,255,255,0.85)" : colors.muted }}>{label}</Text>
        <Text style={{ fontSize: 19, fontWeight: "700", color: on ? "#fff" : colors.text }} numberOfLines={1} adjustsFontSizeToFit>
          {formatINR(amount)}
        </Text>
        <Text style={{ fontSize: 12, color: on ? "rgba(255,255,255,0.8)" : colors.muted }}>
          {count} {key === "bills" ? (count === 1 ? "bill" : "bills") : count === 1 ? "person" : "people"}
        </Text>
      </Pressable>
    );
  };

  const row = (key: string, title: string, sub: string, amount: number, tag: string | null, onPress: () => void) => (
    <Pressable
      key={key}
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 11, borderTopWidth: 1, borderTopColor: colors.border, opacity: pressed ? 0.7 : 1 })}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontSize: 15, fontWeight: "600", color: colors.text }} numberOfLines={1}>
          {title}
        </Text>
        <Text style={{ fontSize: 12.5, color: colors.muted }}>{sub}</Text>
      </View>
      <View style={{ alignItems: "flex-end" }}>
        <Text style={{ fontSize: 15, fontWeight: "700", color: colors.critical }}>{formatINR(amount)}</Text>
        {tag ? <Text style={{ fontSize: 12, color: colors.muted }}>{tag}</Text> : null}
      </View>
      <ChevronRight size={18} color={colors.faint} />
    </Pressable>
  );

  return (
    <>
      {only ? (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 13, fontWeight: "600", color: colors.muted }}>{only === "materials" ? "Outstanding due on materials" : "Outstanding due on transport"}</Text>
            <Text style={{ fontSize: 19, fontWeight: "700", color: colors.critical }}>{formatINR(billsTotal)}</Text>
          </View>
          {onSeeAll ? (
            <Pressable onPress={onSeeAll} hitSlop={8} accessibilityRole="button">
              <Text style={{ color: colors.brand, fontWeight: "600" }}>See all dues</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <View style={{ flexDirection: "row", gap: 10 }} accessibilityRole="tablist">
          {tab("bills", "Unpaid bills", billsTotal, bills.length)}
          {tab("workers", "Owed to workers", workersTotal, owed.length)}
        </View>
      )}

      {show === "bills" ? (
        <Card title={only === "materials" ? "Unpaid material bills" : only === "transport" ? "Unpaid transport bills" : "Unpaid bills"}>
          {bills.length === 0 ? (
            <Empty text="Every bill is paid." />
          ) : (
            bills.map((b) =>
              row(
                `${b.collection}-${b.id}`,
                `${b.title} · ${b.collection === "materials" ? "Material" : "Transport"}`,
                [b.projectName, formatDate(b.date), b.detail, b.status === "due" ? `Bill ${formatINR(b.total)}` : `Paid ${formatINR(b.paid)} of ${formatINR(b.total)}`]
                  .filter(Boolean)
                  .join(" · "),
                b.balance,
                unpaidBillStatusLabel[b.status],
                () => onOpenBill(b),
              ),
            )
          )}
        </Card>
      ) : (
        <Card title="Owed to workers">
          {owed.length === 0 ? (
            <Empty text="Nothing owed to workers." />
          ) : (
            owed.map((w) =>
              row(
                `${w.projectId}-${w.id}`,
                `${w.name} · ${w.isTeam ? "Team" : optionLabel(tradeField, w.trade)}`,
                [
                  w.projectName,
                  w.isTeam
                    ? `Team amount ${formatINR(w.earned)} · Paid ${formatINR(w.paid)}`
                    : `${formatNumber(w.days)} day${w.days === 1 ? "" : "s"} × ${formatINR(w.dailyWage)} · Paid ${formatINR(w.paid)}`,
                ]
                  .filter(Boolean)
                  .join(" · "),
                w.due,
                null,
                () => onOpenWorker(w),
              ),
            )
          )}
        </Card>
      )}
    </>
  );
}
