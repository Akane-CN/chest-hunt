import { describe, expect, it } from "vitest";
import * as D from "../src/chain/duelCodec";

const A = "0x" + "01".repeat(32);
const B = "0x" + "02".repeat(32);

describe("duel cell data (same bytes as embers_core::duel)", () => {
  const offer = D.newOffer({
    rulesVersion: 3,
    commitWindow: 3600,
    revealWindow: 1800,
    a: { lockHash: A, token: 5, amount: 1n, loadout: [0, 4] },
    b: { token: 3, amount: 2n },
  });

  it("round-trips an offer and a match at the layout's lengths", () => {
    const hex = D.encode(offer);
    expect((hex.length - 2) / 2).toBe(116);
    expect(D.decode(hex)).toEqual(offer);
    const m = { ...D.acceptedBy(offer, B, [1]), originSet: true, originBlock: "0x" + "03".repeat(32), originOutPoint: "0x" + "04".repeat(36), originMs: 1_797_000_000_123n, phase: 1 };
    const withEntry = D.withReveal({ ...m, entries: [m.entries[0], { ...m.entries[1], commit: "0x" + "09".repeat(32) }] }, 1, { status: "cleared", fights_passed: 9, embers: 7, total_settlement: 123456 });
    const mhex = D.encode(withEntry);
    expect((mhex.length - 2) / 2).toBe(288);
    expect(D.decode(mhex)).toEqual(withEntry);
    expect(D.commitDeadline(withEntry)).toBe(1_797_000_000 + 3600);
    expect(D.revealDeadline(withEntry)).toBe(1_797_000_000 + 5400);
  });

  it("puts the fields where the script reads them", () => {
    const b = Buffer.from(D.encode(offer).slice(2), "hex");
    expect(b[0]).toBe(0x10);
    expect(b.readUInt32LE(2)).toBe(3600);
    expect(b.subarray(10, 42).toString("hex")).toBe("01".repeat(32));
    expect(b[42]).toBe(5); // A's token
    expect(b[59]).toBe(2); // A's loadout count
    expect(b[95]).toBe(3); // B's token
  });

  it("ranks cleared, then settlement, then Embers", () => {
    const e = (revealed: boolean, status: number, settlement: bigint, embers: number): D.Entry => ({ commit: "0x" + "00".repeat(32), revealed, status, fights: 0, embers, settlement });
    const with2 = (x: D.Entry, y: D.Entry) => ({ ...offer, entries: [x, y] as [D.Entry, D.Entry] });
    expect(D.winner(with2(e(true, 0, 100n, 0), e(true, 1, 9000n, 50)))).toBe(0);
    expect(D.winner(with2(e(true, 0, 100n, 0), e(true, 0, 200n, 0)))).toBe(1);
    expect(D.winner(with2(e(true, 0, 200n, 9), e(true, 0, 200n, 3)))).toBe(0);
    expect(D.winner(with2(e(true, 0, 200n, 3), e(true, 0, 200n, 3)))).toBe(null);
    expect(D.winner(with2(e(false, 0, 0n, 0), e(true, 2, 0n, 0)))).toBe(1);
    expect(D.winner(with2(e(false, 0, 0n, 0), e(false, 0, 0n, 0)))).toBe(null);
  });

  it("binds a commitment to the player, the salt and the tape", () => {
    const salt = new Uint8Array(32).fill(2);
    const tape = new Uint8Array([3, 1, 2, 3]);
    const c = D.commitment(A, salt, tape);
    expect(D.commitment(B, salt, tape)).not.toBe(c);
    expect(D.commitment(A, new Uint8Array(32), tape)).not.toBe(c);
    expect(D.commitment(A, salt, tape)).toBe(c);
  });
});
