/** Which results have been paid a bounty: one bounty per result cell, ever. */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";

export type BountyRecord = {
  result: string;
  receiverId: string;
  playerLockHash: string;
  amount: string;
  state: "SENDING" | "SENT" | "FAILED";
  paymentHash?: string;
  error?: string;
  atMs: number;
};

export class BountyStore {
  private records: Record<string, BountyRecord>;

  constructor(private readonly path: string) {
    this.records = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
  }

  get(result: string): BountyRecord | undefined {
    return this.records[result];
  }

  /** Paid (or being paid) today to this player. */
  countToday(playerLockHash: string, nowMs = Date.now()): number {
    const day = Math.floor(nowMs / 86_400_000);
    return Object.values(this.records).filter(
      (r) => r.playerLockHash === playerLockHash && r.state !== "FAILED" && Math.floor(r.atMs / 86_400_000) === day,
    ).length;
  }

  /** Claims the result for this payout; false if it already has one. */
  reserve(record: Omit<BountyRecord, "state" | "atMs">): boolean {
    const existing = this.records[record.result];
    if (existing && existing.state !== "FAILED") return false;
    this.records[record.result] = { ...record, state: "SENDING", atMs: Date.now() };
    this.persist();
    return true;
  }

  update(result: string, patch: Partial<BountyRecord>) {
    this.records[result] = { ...this.records[result], ...patch };
    this.persist();
  }

  private persist() {
    writeFileSync(this.path + ".tmp", JSON.stringify(this.records, null, 2));
    renameSync(this.path + ".tmp", this.path);
  }
}
