import { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { Text } from "../../../src/text";
import { getCollection, isTeam, optionLabel } from "@/lib/collections";
import { formatNumber, todayISO } from "@/lib/format";
import { computeLedger } from "@/lib/ledger";
import type { LedgerRecord, Project } from "@/lib/types";
import { api, errorMessage } from "../../../src/api";
import { useMoney, useProjectData, useProjectId } from "../../../src/data";
import { EntryPage } from "../../../src/EntryPage";
import { DateInput } from "../../../src/inputs";
import { colors } from "../../../src/theme";
import { Button, Card, Chip, Empty, Field } from "../../../src/ui";

/** What each worker or team has earned, been paid and is owed (shared ledger code, same as the website). */
const duesOf = (workers: LedgerRecord[], attendance: LedgerRecord[]) =>
  computeLedger({ project: {} as Project, workers, attendance, transport: [], materials: [] });

const NONE: LedgerRecord[] = [];

export default function Labour() {
  const money = useMoney();
  const id = useProjectId();
  const { data, reload } = useProjectData(id);
  const attendance = data?.records.attendance ?? NONE;

  return (
    <EntryPage
      collection="workers"
      multiple
      extras={(workers) => [
        {
          label: "Due",
          values: Object.fromEntries(
            duesOf(workers, attendance).workerDues.map((w) => [
              w.id,
              w.due > 0 ? { text: money(w.due), critical: true } : { text: w.due < 0 ? `${money(-w.due)} advance` : "Paid" },
            ]),
          ),
        },
      ]}
      footer={(workers) => (
        <>
          <AttendanceSheet projectId={id} workers={workers.filter((w) => !isTeam(w))} attendance={attendance} onSaved={() => void reload()} />
          <Dues workers={workers} attendance={attendance} />
        </>
      )}
    />
  );
}

const STATUSES = [
  { value: "present", label: "Present" },
  { value: "half", label: "Half day" },
  { value: "absent", label: "Absent" },
] as const;

/** Mark one day's attendance for the individual workers (teams are paid a fixed amount). */
function AttendanceSheet({ projectId, workers, attendance, onSaved }: { projectId: string; workers: LedgerRecord[]; attendance: LedgerRecord[]; onSaved: () => void }) {
  const money = useMoney();
  const [date, setDate] = useState(todayISO());
  const [marks, setMarks] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  // Start from what's already saved for the chosen day.
  useEffect(() => {
    setMarks(Object.fromEntries(attendance.filter((a) => a.date === date).map((a) => [String(a.workerId), String(a.status)])));
  }, [date, attendance]);

  async function save() {
    setSaving(true);
    try {
      await api(`/api/projects/${projectId}/attendance`, {
        method: "PUT",
        body: { date, entries: Object.entries(marks).map(([workerId, status]) => ({ workerId, status })) },
      });
      onSaved();
      Alert.alert("Attendance saved");
    } catch (e) {
      Alert.alert("Couldn't save attendance", errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card title="Daily attendance">
      <Field label="Date">
        <DateInput value={date} onChange={setDate} />
      </Field>
      {workers.length === 0 ? (
        <Empty text="Add individual workers above to mark their attendance." />
      ) : (
        <>
          {workers.map((w) => (
            <View key={w.id} style={{ gap: 6, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 }}>
              <Text style={{ fontWeight: "600", color: colors.text }}>
                {String(w.name)} <Text style={{ color: colors.muted, fontWeight: "400" }}>· {optionLabel(getCollection("workers").fields.find((f) => f.name === "trade")!, w.trade)} · {money(Number(w.dailyWage) || 0)}/day</Text>
              </Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {STATUSES.map((s) => (
                  <Chip key={s.value} label={s.label} selected={marks[w.id] === s.value} onPress={() => setMarks((m) => ({ ...m, [w.id]: s.value }))} />
                ))}
              </View>
            </View>
          ))}
          <Button label="Save attendance" busy={saving} onPress={save} />
        </>
      )}
    </Card>
  );
}

function Dues({ workers, attendance }: { workers: LedgerRecord[]; attendance: LedgerRecord[] }) {
  const money = useMoney();
  const { workerDues, labourCost } = duesOf(workers, attendance);
  if (workerDues.length === 0) return null;
  return (
    <Card title={`Wages and dues · total labour ${money(labourCost)}`}>
      {workerDues.map((w) => (
        <View key={w.id} style={{ flexDirection: "row", justifyContent: "space-between", gap: 10, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: "600", color: colors.text }}>{w.name}</Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>
              {w.isTeam ? "Team" : `${formatNumber(w.days)} days`} · earned {money(w.earned)} · paid {money(w.paid)}
            </Text>
          </View>
          <Text style={{ fontWeight: "700", color: w.due > 0 ? colors.critical : colors.text }}>{w.due < 0 ? `${money(-w.due)} advance` : money(w.due)}</Text>
        </View>
      ))}
    </Card>
  );
}
