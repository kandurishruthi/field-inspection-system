import Dexie from "dexie";

export const localDB = new Dexie("FieldOpsLocal");
localDB.version(1).stores({
  assignments: "id, status, due_date",
  inspections: "id, assignment_id, sync_status, updated_at",
  outbox: "operation_id, entity_id, status, created_at"
});

localDB.version(2).stores({
  assignments: "id, status, due_date, owner_id",
  inspections: "id, assignment_id, sync_status, updated_at, owner_id, [owner_id+assignment_id]",
  outbox: "operation_id, entity_id, status, created_at, owner_id",
  sync_meta: "&key"
}).upgrade(async transaction => {
  const assignments = transaction.table("assignments");
  const inspections = transaction.table("inspections");
  const outbox = transaction.table("outbox");
  await assignments.toCollection().modify(row => {
    row.owner_id = row.owner_id || row.staff_id || "";
  });
  const assignmentOwners = new Map((await assignments.toArray()).map(row => [row.id, row.owner_id]));
  await inspections.toCollection().modify(row => {
    row.owner_id = row.owner_id || row.staff_id || assignmentOwners.get(row.assignment_id) || "";
  });
  const inspectionOwners = new Map((await inspections.toArray()).map(row => [row.id, row.owner_id]));
  await outbox.toCollection().modify(operation => {
    operation.owner_id = operation.owner_id || inspectionOwners.get(operation.entity_id) || "";
  });
});

export async function cacheAssignments(rows, ownerId) {
  if (!ownerId) throw new Error("A staff account ID is required to cache assignments.");
  const ownerRows = rows.map(row => ({ ...row, owner_id: ownerId }));
  const currentIds = new Set(ownerRows.map(row => row.id));
  await localDB.transaction("rw", localDB.assignments, async () => {
    await localDB.assignments.where("owner_id").equals(ownerId).and(row => !currentIds.has(row.id)).delete();
    if (ownerRows.length) await localDB.assignments.bulkPut(ownerRows);
  });
}
