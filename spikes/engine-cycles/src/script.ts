// CKB script: replays the tape found in the first witness of its group and
// succeeds only if the result matches the claim encoded after the tape.
import * as bindings from "@ckb-js-std/bindings";
import { replay, type Tape } from "./engine";

(globalThis as { FULL?: boolean }).FULL = true;
function main(): number {
  const witness = bindings.loadWitness(0, bindings.SOURCE_GROUP_INPUT);
  const bytes = new Uint8Array(witness);
  let text = "";
  for (let i = 0; i < bytes.length; i += 4096) text += String.fromCharCode(...bytes.subarray(i, i + 4096));
  const { tape, claim } = JSON.parse(text) as { tape: Tape; claim: { cleared: number; total: number } };
  const result = replay(tape);
  return result.cleared === claim.cleared && result.total === claim.total ? 0 : 1;
}

bindings.exit(main());
