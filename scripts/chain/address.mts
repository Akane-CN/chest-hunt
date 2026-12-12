// Prints the testnet address and balance of TESTNET_KEY_FILE (to fund it from the faucet).
//   TESTNET_KEY_FILE=… NODE_USE_ENV_PROXY=1 npx tsx scripts/chain/address.mts
import { ccc } from "@ckb-ccc/core";
import { setup } from "./common.mts";

const { signer } = setup();
console.log(`address ${await signer.getRecommendedAddress()}`);
console.log(`balance ${ccc.fixedPointToString(await signer.getBalance())} CKB`);
process.exit(0);
