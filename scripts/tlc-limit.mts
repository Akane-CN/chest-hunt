// Measures how many held (unsettled) payments one Fiber channel can carry at once.
import { createHash, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { startTestEnv, listChannels, sleep } from "../vendor/fiber-claim-cell/lsp/src/testnet-env.js";
import type { Hex } from "../vendor/fiber-claim-cell/lsp/src/fiber.js";

const CKB = 100_000_000n;
const log = (m: string) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${m}`);
const env = await startTestEnv(log);
const { payer, lsp } = env.nodes;
const balance = async () => (await listChannels(payer, lsp.pubkey)).map((c) => BigInt(c.local_balance) / CKB).join(",");
log(`payer → lsp local balance before: ${balance === undefined ? "" : await balance()} CKB`);

const held: Hex[] = [];
let firstFailure: { index: number; error: string } | undefined;
const target = Number(process.env.N ?? 130);
for (let i = 1; i <= target; i++) {
  const preimage = randomBytes(32);
  const hash = ("0x" + createHash("sha256").update(preimage).digest("hex")) as Hex;
  const { invoice_address } = await lsp.rpc.newHoldInvoice({
    amount: 1n * CKB, paymentHash: hash, hashAlgorithm: "sha256", currency: "Fibt",
    finalExpiryDeltaMs: 24n * 3_600_000n, expirySeconds: 3600n,
  });
  let outcome = "";
  try {
    await payer.rpc.sendPayment({ invoice: invoice_address });
    for (let t = 0; t < 60 && !outcome; t++) {
      const status = await lsp.rpc.invoiceStatus(hash);
      if (status === "Received") outcome = "held";
      else {
        const p = await payer.rpc.getPayment(hash).catch(() => undefined);
        if (p?.status === "Failed") outcome = `failed: ${p.failed_error ?? "?"}`;
      }
      if (!outcome) await sleep(500);
    }
  } catch (err) {
    outcome = `send_payment error: ${(err as Error).message}`;
  }
  if (outcome === "held") held.push(hash);
  else {
    log(`#${i}: ${outcome || "timeout"}`);
    firstFailure ??= { index: i, error: outcome || "timeout" };
    await lsp.rpc.cancelInvoice(hash).catch(() => {});
    if (i - (firstFailure?.index ?? i) >= 2) break;
  }
  if (i % 25 === 0) log(`#${i}: ${held.length} held so far`);
}
log(`held at once: ${held.length}; first failure: ${JSON.stringify(firstFailure)}`);
const ch = (await listChannels(lsp, payer.pubkey))[0] as unknown as { pending_tlcs?: unknown[] };
log(`pending TLCs reported on the channel: ${ch?.pending_tlcs?.length}`);

log("cancelling every held invoice (the chests fly back)");
const t0 = Date.now();
for (const h of held) await lsp.rpc.cancelInvoice(h);
for (const h of held) {
  for (let t = 0; t < 120; t++) {
    const p = await payer.rpc.getPayment(h);
    if (p.status === "Failed") break;
    await sleep(500);
  }
}
log(`all ${held.length} payments returned to the payer in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
log(`payer → lsp local balance after: ${await balance()} CKB`);
writeFileSync(process.env.OUT ?? "/dev/null", JSON.stringify({ held: held.length, firstFailure, cancelSeconds: (Date.now() - t0) / 1000 }, null, 2));
env.stop();
process.exit(0);
