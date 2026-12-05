import { useLocalSearchParams, useNavigation } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { getCollection, optionLabel } from "@/lib/collections";
import { formatDate, formatINR, formatNumber } from "@/lib/format";
import { computeLedger, LEDGER_COLLECTIONS, unpaidBills } from "@/lib/ledger";
import { loadCollections, loadProject, useLoad, useProjectId } from "../../../src/data";
import { Text } from "../../../src/text";
import { colors, radius } from "../../../src/theme";
import { Card, Empty, Loading, Message, Screen } from "../../../src/ui";

type Show = "bills" | "workers";

/**
 * What's still owed on a project, opened from the Overview's "Unpaid bills" and "Owed to workers" tiles:
 * each bill not fully paid with its balance, and each worker or team with wages still to pay.
 */
export default function Dues() {
  const id = useProjectId();
  const params = useLocalSearchParams<{ show?: string }>();
  const navigation = useNavigation<{ navigate: (screen: string) => void }>();
  const [show, setShow] = useState<Show>(params.show === "workers" ? "workers" : "bills");
  // Tapping the other Overview tile later opens this screen again with a new "show".
  useEffect(() => setShow(params.show === "workers" ? "workers" : "bills"), [params.show]);

  const { data, error, refreshing, onRefresh } = useLoad(async () => {
    const [project, records] = await Promise.all([loadProject(id), loadCollections(id, LEDGER_COLLECTIONS)]);
    return { ledger: computeLedger({ project, ...records }), bills: unpaidBills(records.materials, records.transport) };
  }, `dues:${id}`);
  if (!data) return error ? <Screen onRefresh={onRefresh}><Message text={error} /></Screen> : <Loading />;

  const { ledger, bills } = data;
  const owed = ledger.workerDues.filter((w) => w.due > 0);
  const billsTotal = bills.reduce((s, b) => s + b.balance, 0);
  const tradeField = getCollection("workers").fields.find((f) => f.name === "trade")!;

  const tab = (key: Show, label: string, amount: number, count: number) => {
    const on = show === key;
    return (
      <Pressable
        onPress={() => setShow(key)}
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
    <Screen refreshing={refreshing} onRefresh={onRefresh}>
      {error ? <Message text={error} /> : null}
      <View style={{ flexDirection: "row", gap: 10 }} accessibilityRole="tablist">
        {tab("bills", "Unpaid bills", billsTotal, bills.length)}
        {tab("workers", "Owed to workers", ledger.workerDueTotal, owed.length)}
      </View>

      {show === "bills" ? (
        <Card title="Unpaid bills">
          {bills.length === 0 ? (
            <Empty text="Every bill is paid." />
          ) : (
            bills.map((b) =>
              row(
                `${b.collection}-${b.id}`,
                `${b.title} · ${b.collection === "materials" ? "Material" : "Transport"}`,
                [formatDate(b.date), b.detail, b.status === "partial" ? `Paid ${formatINR(b.paid)} of ${formatINR(b.total)}` : `Bill ${formatINR(b.total)}`]
                  .filter(Boolean)
                  .join(" · "),
                b.balance,
                b.status === "partial" ? "Part paid" : "Due",
                () => navigation.navigate(b.collection),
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
                w.id,
                `${w.name} · ${w.isTeam ? "Team" : optionLabel(tradeField, w.trade)}`,
                w.isTeam
                  ? `Team amount ${formatINR(w.earned)} · Paid ${formatINR(w.paid)}`
                  : `${formatNumber(w.days)} day${w.days === 1 ? "" : "s"} × ${formatINR(w.dailyWage)} · Paid ${formatINR(w.paid)}`,
                w.due,
                null,
                () => navigation.navigate("labour"),
              ),
            )
          )}
        </Card>
      )}
    </Screen>
  );
}
