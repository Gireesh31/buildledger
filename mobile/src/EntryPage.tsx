import { useLocalSearchParams, useNavigation } from "expo-router";
import { List } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import type { CatalogName } from "@/lib/catalogs";
import { getCollection, type CollectionName } from "@/lib/collections";
import type { LedgerRecord } from "@/lib/types";
import { LEDGER_COLLECTIONS } from "@/lib/ledger";
import { canWrite, loadRecords, useLoad, useProjectData, useProjectId } from "./data";
import { RecordForm } from "./RecordForm";
import { RecordList, type Extra } from "./RecordList";
import { colors } from "./theme";
import { Button, Loading, Message, Screen, SectionTitle } from "./ui";

/**
 * An entry page like the website's: the add form is always open, and saved entries sit behind
 * "View saved entries", still there to edit or delete mistakes.
 */
export function EntryPage({
  collection,
  catalog,
  multiple,
  header,
  extras,
  footer,
}: {
  collection: CollectionName;
  catalog?: CatalogName;
  multiple?: boolean;
  /** Stat tiles above the form, worked out from the saved entries. */
  header?: (records: LedgerRecord[]) => ReactNode;
  extras?: (records: LedgerRecord[]) => Extra[];
  /** More sections below the list (e.g. labour attendance). */
  footer?: (records: LedgerRecord[], reload: () => void) => ReactNode;
}) {
  const id = useProjectId();
  const def = getCollection(collection);
  const shared = useProjectData(id);
  // Materials, labour and transport are in the project's shared copy; the daily log has its own.
  const inShared = LEDGER_COLLECTIONS.find((name) => name === collection);
  const own = useLoad(async () => (inShared ? null : await loadRecords(id, collection)), inShared ? undefined : `entry:${collection}:${id}`);
  const records = inShared ? shared.data?.records[inShared] : own.data;
  const data = shared.data && records ? { project: shared.data.project, records } : undefined;
  const error = shared.error ?? own.error;
  const refreshing = shared.refreshing || own.refreshing;
  const reload = async (pull = false) => void (await Promise.all([shared.reload(pull), inShared ? null : own.reload(pull)]));
  const onRefresh = () => reload(true);
  const [showSaved, setShowSaved] = useState(false);
  // Opened from the Dues page: that entry is shown first, ready to edit, until it's closed.
  const { entry } = useLocalSearchParams<{ entry?: string }>();
  const navigation = useNavigation<{ setParams: (params: { entry?: string }) => void }>();
  const [savedNote, setSavedNote] = useState<string | null>(null);

  if (!data) return error ? <Screen onRefresh={onRefresh}>{<Message text={error} />}</Screen> : <Loading />;
  const editable = canWrite(data.project.role);
  const focused = entry ? data.records.find((record) => record.id === entry) : undefined;

  return (
    <Screen refreshing={refreshing} onRefresh={onRefresh}>
      {error ? <Message text={error} /> : null}
      {focused ? <SectionTitle text="Opened from Dues" /> : null}
      {focused ? (
        <RecordList projectId={id} collection={collection} records={[focused]} canEdit={editable} extras={extras?.(data.records)} catalog={catalog} onChanged={() => void reload()} />
      ) : null}
      {focused ? <Button tone="ghost" label="Close" onPress={() => navigation.setParams({ entry: undefined })} /> : null}
      {header?.(data.records)}
      {savedNote ? <Message tone="success" text={savedNote} /> : null}
      {editable ? (
        <RecordForm
          projectId={id}
          collection={collection}
          catalog={catalog}
          multiple={multiple}
          onDone={(count) => {
            setSavedNote(count > 1 ? `Saved ${count} entries.` : "Saved.");
            setTimeout(() => setSavedNote(null), 4000);
            void reload();
          }}
        />
      ) : (
        <Message text="You can view this project but not add entries (viewer access)." />
      )}

      <SectionTitle text={`Saved ${def.label.toLowerCase()} (${data.records.length})`} />
      {showSaved || !editable ? (
        <>
          <RecordList projectId={id} collection={collection} records={data.records} canEdit={editable} extras={extras?.(data.records)} catalog={catalog} onChanged={() => void reload()} />
          {editable && data.records.length > 0 ? <Button tone="ghost" label="Hide saved entries" onPress={() => setShowSaved(false)} /> : null}
        </>
      ) : (
        <Button tone="secondary" label={`View saved entries (${data.records.length})`} icon={<List size={16} color={colors.text} />} onPress={() => setShowSaved(true)} />
      )}
      {footer?.(data.records, () => void reload())}
    </Screen>
  );
}
