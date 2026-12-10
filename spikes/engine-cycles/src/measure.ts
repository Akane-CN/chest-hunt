// Measures the cycles of replaying one run inside ckb-js-vm, with the ckb-testtool verifier.
import { hexFrom, hashTypeToBytes, Transaction, WitnessArgs } from "@ckb-ccc/core";
import { readFileSync } from "node:fs";
import { DEFAULT_SCRIPT_ALWAYS_SUCCESS, DEFAULT_SCRIPT_CKB_JS_VM, Resource, Verifier } from "ckb-testtool";
import { playBot, replay } from "./engine";

async function main() {
(globalThis as { FULL?: boolean }).FULL = true;
const code = process.argv[2];
const seeds = [1, 42];
for (const seed of seeds) {
  const tape = playBot(seed);
  const claim = replay(tape);
  const witnessJson = JSON.stringify({ tape, claim: { cleared: claim.cleared, total: claim.total } });

  const resource = Resource.default();
  const alwaysSuccessCell = resource.mockCellAsCellDep(hexFrom(readFileSync(DEFAULT_SCRIPT_ALWAYS_SUCCESS)));
  const alwaysSuccess = resource.createScriptByData(alwaysSuccessCell, "0x");
  const jsCell = resource.mockCellAsCellDep(hexFrom(readFileSync(code)));
  const jsScript = resource.createScriptByData(jsCell, "0x");
  const vmCell = resource.mockCellAsCellDep(hexFrom(readFileSync(DEFAULT_SCRIPT_CKB_JS_VM)));
  const runScript = resource.createScriptByData(
    vmCell,
    hexFrom("0x0000" + jsScript.codeHash.slice(2) + hexFrom(hashTypeToBytes(jsScript.hashType)).slice(2)),
  );
  // The replay script guards the input as its lock.
  const input = resource.mockCell(runScript, undefined, "0x");
  const tx = Transaction.from({
    cellDeps: [
      Resource.createCellDep(alwaysSuccessCell, "code"),
      Resource.createCellDep(jsCell, "code"),
      Resource.createCellDep(vmCell, "code"),
    ],
    inputs: [Resource.createCellInput(input)],
    outputs: [Resource.createCellOutput(alwaysSuccess)],
    outputsData: ["0x"],
    witnesses: [hexFrom(new TextEncoder().encode(witnessJson))],
  });
  void WitnessArgs;
  const verifier = Verifier.from(resource, tx); (verifier as unknown as { useWasmDebugger: boolean }).useWasmDebugger = true;
  const cycles = await verifier.verifySuccess(false);
  console.log(
    `seed ${seed}: blinds cleared ${claim.cleared}/9, actions ${tape.actions.length}, witness ${witnessJson.length} bytes, cycles ${cycles.toLocaleString()}`,
  );
}
}
main().catch((e) => { console.error(e); process.exit(1); });
