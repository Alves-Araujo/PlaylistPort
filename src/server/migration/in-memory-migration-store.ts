import type { NormalizedTrack } from "@/domain/music";
import {
  computeCounters,
  type MigrationCounters,
  type MigrationItemPatch,
  type MigrationItemRecord,
  type MigrationItemStatus,
  type MigrationJobPatch,
  type MigrationJobRecord,
  type MigrationNotificationType,
  type MigrationStore,
} from "./types";

type StoredJob = MigrationJobRecord & Omit<MigrationJobPatch, keyof MigrationJobRecord>;

/** Test implementation of MigrationStore. */
export class InMemoryMigrationStore implements MigrationStore {
  readonly jobs = new Map<string, StoredJob>();
  readonly items = new Map<string, MigrationItemRecord & { jobId: string }>();
  readonly notifications: Array<{ userId: string; type: MigrationNotificationType; title: string }> = [];
  private sequence = 0;
  /** Test hook: makes the next updateItem call to set this status throw. */
  failNextUpdateTo: MigrationItemStatus | null = null;

  async getJob(jobId: string): Promise<MigrationJobRecord | null> {
    const job = this.jobs.get(jobId);
    return job ? { ...job } : null;
  }

  async updateJob(jobId: string, patch: MigrationJobPatch): Promise<void> {
    const job = this.jobs.get(jobId);
    if (job) Object.assign(job, patch);
  }

  async countItems(jobId: string): Promise<number> {
    return [...this.items.values()].filter((i) => i.jobId === jobId).length;
  }

  async createItems(jobId: string, items: Array<{ position: number; sourceTrack: NormalizedTrack; sourceAddedAt?: Date | null }>): Promise<void> {
    const existing = new Set([...this.items.values()].filter((i) => i.jobId === jobId).map((i) => i.position));
    for (const item of items) {
      if (existing.has(item.position)) continue;
      this.sequence += 1;
      const id = `item_${this.sequence}`;
      this.items.set(id, {
        id,
        jobId,
        position: item.position,
        sourceTrack: item.sourceTrack,
        sourceAddedAt: item.sourceAddedAt ?? null,
        status: "PENDING",
        matchScore: null,
        matchMethod: null,
        targetTrack: null,
        targetItemRef: null,
        candidates: null,
        errorCode: null,
        errorMessage: null,
        attempts: 0,
      });
    }
  }

  async listItems(jobId: string, statuses: MigrationItemStatus[], limit: number): Promise<MigrationItemRecord[]> {
    return [...this.items.values()]
      .filter((i) => i.jobId === jobId && statuses.includes(i.status))
      .sort((a, b) => a.position - b.position)
      .slice(0, limit)
      .map((i) => ({ ...i }));
  }

  async updateItem(itemId: string, patch: MigrationItemPatch): Promise<void> {
    if (this.failNextUpdateTo && patch.status === this.failNextUpdateTo) {
      this.failNextUpdateTo = null;
      throw new Error("Simulated database failure");
    }
    const item = this.items.get(itemId);
    if (item) Object.assign(item, patch);
  }

  async summarize(jobId: string): Promise<MigrationCounters> {
    return computeCounters([...this.items.values()].filter((i) => i.jobId === jobId));
  }

  async notify(input: { userId: string; type: MigrationNotificationType; title: string }): Promise<void> {
    this.notifications.push({ userId: input.userId, type: input.type, title: input.title });
  }

  itemsOf(jobId: string): MigrationItemRecord[] {
    return [...this.items.values()].filter((i) => i.jobId === jobId).sort((a, b) => a.position - b.position);
  }
}
