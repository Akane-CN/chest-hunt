/**
 * The chest catalog and who has opened what.
 *
 * A chest code can be redeemed once per player. Redemptions are kept in a JSON
 * file so that a restart does not let anyone redeem the same code twice.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";

export const CKB = 100_000_000n;

export type Rarity = "common" | "rare" | "legendary";
export type ChestSource = "welcome" | "docs" | "chain" | "invite";

/** Amounts are at least 100 CKB: the receiver's output needs 61 CKB of capacity. */
export const AMOUNT: Record<Rarity, bigint> = {
  common: 100n * CKB,
  rare: 500n * CKB,
  legendary: 2000n * CKB,
};

export type Chest = { code: string; rarity: Rarity; source: ChestSource; hint?: string };

export type Redemption = {
  receiverId: string;
  code: string;
  rarity: Rarity;
  amount: string;
  paymentHash?: string;
  atMs: number;
};

export class ChestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const normalise = (code: string) => code.trim().toUpperCase();

export class ChestStore {
  private readonly catalog = new Map<string, Chest>();
  private redemptions: Redemption[] = [];

  constructor(
    chests: Chest[],
    private readonly path: string,
  ) {
    for (const chest of chests) {
      this.catalog.set(normalise(chest.code), { ...chest, code: normalise(chest.code) });
    }
    if (existsSync(path)) {
      this.redemptions = JSON.parse(readFileSync(path, "utf8")) as Redemption[];
    }
  }

  /** Reserves a chest for a player; throws if the code is unknown or already used by them. */
  reserve(receiverId: string, rawCode: string): Redemption {
    if (!/^[0-9a-f]{32}$/.test(receiverId)) {
      throw new ChestError(400, "receiver_id must be the id the LSP issued");
    }
    const code = normalise(rawCode);
    const chest = this.catalog.get(code);
    if (!chest) {
      throw new ChestError(404, "no chest has this code");
    }
    if (this.redemptions.some((r) => r.receiverId === receiverId && r.code === code)) {
      throw new ChestError(409, "you have already opened this chest");
    }
    const redemption: Redemption = {
      receiverId,
      code,
      rarity: chest.rarity,
      amount: AMOUNT[chest.rarity].toString(),
      atMs: Date.now(),
    };
    this.redemptions.push(redemption);
    this.save();
    return redemption;
  }

  /** Gives a reservation back when the treasury could not pay it. */
  release(redemption: Redemption) {
    this.redemptions = this.redemptions.filter((r) => r !== redemption);
    this.save();
  }

  paid(redemption: Redemption, paymentHash: string) {
    redemption.paymentHash = paymentHash;
    this.save();
  }

  recent(limit = 50): Redemption[] {
    return this.redemptions.slice(-limit).reverse();
  }

  private save() {
    const tmp = `${this.path}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.redemptions, null, 2));
    renameSync(tmp, this.path);
  }
}
