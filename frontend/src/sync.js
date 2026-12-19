import { api } from "./api";
import { cacheAssignments, localDB } from "./db";

let syncing = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function syncNow(setSyncState = () => {}, { retryFailed = false } = {}) {
  const user = JSON.parse(localStorage.getItem("fieldops_user") || "null");
  if (syncing || !navigator.onLine || !localStorage.getItem("fieldops_token") || user?.role !== "staff" || !user.id) return;
  syncing = true;
  setSyncState("syncing");
  try {
    // Pull first so the device has the latest assigned work.
    const pull = await api.get("/api/sync/pull");
    await cacheAssignments(pull.data.assignments, user.id);
    await localDB.sync_meta.put({
      key: `last_server_contact_at:${user.id}`,
      value: pull.data.server_time || new Date().toISOString()
    });
    const queue = await localDB.outbox.where("owner_id").equals(user.id)
      .filter(item => item.status === "pending" || (retryFailed && item.status === "failed"))
      .toArray();
    for (const queued of queue) {
      let item = await localDB.outbox.get(queued.operation_id);
      if (!item || item.owner_id !== user.id) continue;
      if (item.status === "failed" && retryFailed) {
        const retryItem = { ...item, operation_id: crypto.randomUUID(), status: "pending", message: null };
        await localDB.transaction("rw", localDB.outbox, async () => {
          await localDB.outbox.delete(item.operation_id);
          await localDB.outbox.add(retryItem);
        });
        item = retryItem;
        await localDB.inspections.update(item.entity_id, { sync_status: "pending" });
      }
      if (item.status !== "pending") continue;
      let done = false;
      for (let attempt = 0; attempt < 4 && !done; attempt++) {
        try {
          const response = await api.post("/api/sync/push", { operations: [{
            operation_id: item.operation_id,
            entity: "inspection",
            entity_id: item.entity_id,
            base_version: item.base_version || 0,
            data: item.data
          }] });
          const result = response.data.results?.[0];
          if (result?.status === "synced") {
            await localDB.transaction("rw", localDB.outbox, localDB.inspections, async () => {
              await localDB.outbox.update(item.operation_id, { status: "synced", message: result.message });
              const inspectionUpdate = { sync_status: "synced" };
              if (Number.isInteger(result.version)) {
                inspectionUpdate.version = result.version;
                await localDB.outbox.where("entity_id").equals(item.entity_id)
                  .filter(operation => operation.owner_id === user.id && operation.status === "pending")
                  .modify({ base_version: result.version });
              }
              const hasPending = await localDB.outbox.where("entity_id").equals(item.entity_id)
                .filter(operation => operation.owner_id === user.id && operation.status === "pending").count();
              if (hasPending) inspectionUpdate.sync_status = "pending";
              await localDB.inspections.update(item.entity_id, inspectionUpdate);
            });
            done = true;
          } else if (result?.status === "conflict") {
            await localDB.outbox.update(item.operation_id, { status: "conflict", message: result.message });
            await localDB.inspections.update(item.entity_id, { sync_status: "conflict" });
            done = true;
          } else {
            await localDB.outbox.update(item.operation_id, { status: "failed", message: result?.message || "Server rejected the update" });
            await localDB.inspections.update(item.entity_id, { sync_status: "failed" });
            done = true;
          }
        } catch (error) {
          if (attempt === 3) {
            await localDB.outbox.update(item.operation_id, { status: "pending", message: error.message });
          } else await sleep(700 * (2 ** attempt));
        }
      }
    }
    const outstanding = await localDB.outbox.where("owner_id").equals(user.id)
      .filter(item => ["pending", "failed", "conflict"].includes(item.status))
      .toArray();
    if (outstanding.some(item => item.status === "pending")) setSyncState("pending");
    else if (outstanding.some(item => item.status === "failed")) setSyncState("error");
    else if (outstanding.some(item => item.status === "conflict")) setSyncState("conflict");
    else setSyncState("synced");
  } catch (error) {
    setSyncState(navigator.onLine ? "error" : "offline");
  } finally {
    syncing = false;
  }
}
