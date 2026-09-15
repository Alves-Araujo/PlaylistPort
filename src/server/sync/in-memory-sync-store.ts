import type {
  BeginOperationInput,
  LedgerEntry,
  LedgerEntryData,
  RecordEventInput,
  SyncConfig,
  SyncOperation,
  SyncRunResult,
  SyncStatePatch,
  SyncStore,
} from "./types";

interface StoredOperation extends SyncOperation {
  syncId: string;
  errorCode?: string;
}

/** Test/dev implementation of SyncStore. Mirrors the semantics of the Prisma store. */
export class InMemorySyncStore implements SyncStore {
  readonly syncs = new Map<string, SyncConfig & { nextRunAt?: Date; lastError?: string | null; lastErrorCode?: string | null }>();
  readonly entries = new Map<string, LedgerEntry & { syncId: string }>();
  readonly operations = new Map<string, StoredOperation>();
  readonly events: RecordEventInput[] = [];
  readonly runs = new Map<string, { syncId: string; result?: SyncRunResult }>();
  private sequence = 0;
  /** Test hook: throw on the n-th next updateEntry call (simulates a crash). */
  failNextEntryUpdate = false;

  private nextId(prefix: string): string {
    this.sequence += 1;
    return `${prefix}_${this.sequence}`;
  }

  async getSync(syncId: string): Promise<SyncConfig | null> {
    const sync = this.syncs.get(syncId);
    return sync ? { ...sync } : null;
  }

  async listLedger(syncId: string): Promise<LedgerEntry[]> {
    return [...this.entries.values()].filter((e) => e.syncId === syncId).map(({ syncId: _s, ...entry }) => ({ ...entry }));
  }

  async createEntry(syncId: string, data: LedgerEntryData): Promise<LedgerEntry> {
    const entry = { ...data, id: this.nextId("entry"), syncId };
    this.entries.set(entry.id, entry);
    const { syncId: _s, ...result } = entry;
    return { ...result };
  }

  async updateEntry(entryId: string, patch: Partial<LedgerEntryData>): Promise<LedgerEntry> {
    if (this.failNextEntryUpdate) {
      this.failNextEntryUpdate = false;
      throw new Error("Simulated crash while updating ledger");
    }
    const entry = this.entries.get(entryId);
    if (!entry) throw new Error(`Entry ${entryId} not found`);
    Object.assign(entry, patch);
    const { syncId: _s, ...result } = entry;
    return { ...result };
  }

  async listPendingOperations(syncId: string): Promise<SyncOperation[]> {
    return [...this.operations.values()].filter((o) => o.syncId === syncId && o.status === "PENDING").map((o) => ({ ...o }));
  }

  async beginOperation(input: BeginOperationInput): Promise<SyncOperation | null> {
    const existing = [...this.operations.values()].find((o) => o.idempotencyKey === input.idempotencyKey);
    if (existing) {
      if (existing.status === "APPLIED" || existing.status === "PENDING") return null;
      existing.status = "PENDING";
      existing.targetKey = input.targetKey;
      return { ...existing };
    }
    const operation: StoredOperation = {
      id: this.nextId("op"),
      syncId: input.syncId,
      idempotencyKey: input.idempotencyKey,
      type: input.type,
      side: input.side,
      syncItemId: input.syncItemId,
      targetKey: input.targetKey,
      status: "PENDING",
    };
    this.operations.set(operation.id, operation);
    return { ...operation };
  }

  async completeOperation(operationId: string, result: { status: "APPLIED" | "FAILED" | "ABANDONED"; errorCode?: string }): Promise<void> {
    const operation = this.operations.get(operationId);
    if (operation) {
      operation.status = result.status;
      operation.errorCode = result.errorCode;
    }
  }

  async recordEvent(input: RecordEventInput): Promise<void> {
    this.events.push(input);
  }

  async startRun(syncId: string): Promise<string> {
    const id = this.nextId("run");
    this.runs.set(id, { syncId });
    return id;
  }

  async finishRun(runId: string, result: SyncRunResult): Promise<void> {
    const run = this.runs.get(runId);
    if (run) run.result = result;
  }

  async updateSync(syncId: string, patch: SyncStatePatch): Promise<void> {
    const sync = this.syncs.get(syncId);
    if (sync) Object.assign(sync, patch);
  }
}
