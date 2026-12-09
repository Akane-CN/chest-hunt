/**
 * The player's page.
 *
 * A wallet is made in this browser the first time; nobody needs to install
 * anything. From one signature of it the page derives the secrets that let it
 * open chests: the LSP only ever sees their hashes. Opening a chest is an L1
 * transaction that needs no signature and no CKB of the player's own.
 */
import {
  buildClaimForVerifiedCell,
  ccc,
  ClaimCellRejected,
  type Deployment,
  deriveAuth,
  derivePool,
  KNOWN_DEPLOYMENTS,
  receiveSeedMessage,
  seedFromSignature,
  verifyClaimCell,
} from "fiber-claim-cell/receiver";

const params = new URLSearchParams(location.search);
/** Test builds may be pointed at another LSP and RPC from the URL; real builds never are. */
const TEST_BUILD = import.meta.env.DEV || import.meta.env.VITE_TEST_BUILD === "1";
const override = (name: string) => (TEST_BUILD ? params.get(name) : null);
const LSP_URL = override("lsp") ?? import.meta.env.VITE_LSP_URL ?? "";
const RPC_URL = override("rpc") ?? import.meta.env.VITE_CKB_RPC_URL ?? "";
/** The game service; the same origin as this page unless set at build time. */
const GAME_URL = import.meta.env.VITE_GAME_URL ?? "";
const EXPLORER = "https://testnet.explorer.nervos.org/transaction/";

const BATCH = 16;
const POLL_MS = 4000;
const MIN_CONFIRMATIONS = 4n;
const MIN_MARGIN_SECONDS = 60n;

type LspInfo = {
  claimLock: Deployment & { hashType: string };
  nodePubkey: string;
  refundLock: ccc.ScriptLike;
  network: "mainnet" | "testnet" | "devnet";
  feePathB: { base: string; ppm: string };
  deltaMarginMs: string;
  minConfirmations: number;
};
type Payment = {
  paymentHash: `0x${string}`;
  amount: string;
  state: string;
  note?: string;
  cell?: { txHash: `0x${string}`; index: number; receiverCapacity: string; expirySeconds: string };
};
type View = { status: string; label: string; text: string; link?: string; canOpen?: boolean };

const RARITY: Record<string, string> = { "10000000000": "普通", "50000000000": "稀有", "200000000000": "传说" };

function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string)[]) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

function store(key: string, value?: string): string | null {
  try {
    if (value !== undefined) localStorage.setItem(key, value);
    return localStorage.getItem(key);
  } catch {
    return value ?? null;
  }
}

async function lsp<T>(method: string, callParams: Record<string, unknown> = {}, token?: string): Promise<T> {
  const response = await fetch(LSP_URL, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: `lsp_async_${method}`, params: callParams }),
  });
  const body = (await response.json()) as { result?: T; error?: { message: string } };
  if (body.error) throw new Error(body.error.message);
  return body.result as T;
}

const root = document.getElementById("app")!;
const status = h("p", { class: "muted", id: "status" }, "正在准备你的钱包…");
root.replaceChildren(
  h("h1", {}, "宝箱猎人"),
  h("p", { class: "muted" }, "CKB 测试网 · 代币没有任何价值"),
  status,
);

async function main() {
  if (!LSP_URL) throw new Error("页面没有配置 LSP 地址");
  const info = await lsp<LspInfo>("get_info");
  const client = new ccc.ClientPublicTestnet(RPC_URL ? { url: RPC_URL } : undefined);
  const known = info.network === "devnet" ? undefined : KNOWN_DEPLOYMENTS[info.network];
  if (known && known.codeHash !== info.claimLock.codeHash) throw new Error("LSP 使用了页面不认识的领取脚本");
  const deployment: Deployment = known ?? info.claimLock;
  const minConfirmations = BigInt(Math.max(info.minConfirmations, Number(MIN_CONFIRMATIONS)));
  const marginSeconds = BigInt(info.deltaMarginMs) / 1000n > MIN_MARGIN_SECONDS ? BigInt(info.deltaMarginMs) / 1000n : MIN_MARGIN_SECONDS;
  const netOf = (amount: bigint) => amount - BigInt(info.feePathB.base) - (amount * BigInt(info.feePathB.ppm)) / 1_000_000n;

  // The wallet lives in this browser. Losing it loses only unopened chests, and those fly home.
  let key = store("chest.key") as ccc.Hex | null;
  if (!key) key = store("chest.key", ccc.hexFrom(crypto.getRandomValues(new Uint8Array(32)))) as ccc.Hex;
  const signer = new ccc.SignerCkbPrivateKey(client, key);
  const address = await signer.getRecommendedAddressObj();
  const lock = address.script;

  const seedKey = `chest.seed.${lock.hash()}`;
  let seed = store(seedKey) as ccc.Hex | null;
  if (!seed) {
    const signed = await signer.signMessage(receiveSeedMessage(lock));
    seed = store(seedKey, seedFromSignature(signed.signature)) as ccc.Hex;
  }
  const scope = info.nodePubkey;
  const auth = deriveAuth(seed, scope);
  const preimages = new Map<string, ccc.Hex>();
  const growPool = (upTo: number) => {
    for (const entry of derivePool(seed!, scope, preimages.size, Math.max(0, upTo - preimages.size), "ckb_hash")) {
      preimages.set(entry.hash, entry.preimage);
    }
  };
  growPool(BATCH);
  const registration = await lsp<{ receiverId: string; registered: number }>("register", {
    lock: { codeHash: lock.codeHash, hashType: lock.hashType, args: lock.args },
    hash_algorithm: "ckb_hash",
    hashes: [...preimages.keys()],
    auth_hash: auth.authHash,
  });
  const receiverId = registration.receiverId;
  growPool(registration.registered);

  const codeInput = h("input", { id: "code", placeholder: "输入宝箱码", autocomplete: "off" });
  const redeemButton = h("button", { id: "redeem", type: "button" }, "使用宝箱码");
  const message = h("p", { class: "muted", id: "message" });
  const list = h("div", { id: "chests" });
  const empty = h("p", { class: "muted" }, "还没有宝箱。宝箱码藏在项目文档和测试网链上。");
  status.replaceChildren();
  root.append(
    h(
      "div",
      { class: "card", id: "player", "data-receiver": receiverId, "data-address": address.toString() },
      h("h2", {}, "我的钱包"),
      h("div", { class: "code", id: "address" }, address.toString()),
    ),
    h("div", { class: "card" }, h("h2", {}, "找到宝箱码了？"), h("div", { class: "row" }, codeInput, redeemButton), message),
    h("div", { class: "card" }, h("h2", {}, "我的宝箱"), empty, list),
  );

  redeemButton.addEventListener("click", async () => {
    redeemButton.disabled = true;
    message.className = "muted";
    message.textContent = "官方宝库正在发出宝箱…";
    try {
      const response = await fetch(`${GAME_URL}/api/redeem`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ receiver_id: receiverId, code: codeInput.value }),
      });
      const body = (await response.json()) as { error?: string; rarity?: string };
      if (!response.ok) throw new Error(body.error ?? `HTTP ${response.status}`);
      message.textContent = "宝箱已发出，马上就到。";
      codeInput.value = "";
      void poll();
    } catch (err) {
      message.className = "error";
      message.textContent = (err as Error).message;
    } finally {
      redeemButton.disabled = false;
    }
  });

  const claimsKey = `chest.claims.${receiverId}`;
  const claims: Record<string, string> = JSON.parse(store(claimsKey) ?? "{}");
  const claimTxKey = (hash: string) => `chest.claimtx.${receiverId}.${hash}`;
  const ready = new Map<string, Awaited<ReturnType<typeof verifyClaimCell>>>();

  async function open(payment: Payment) {
    const cell = ready.get(payment.paymentHash);
    const preimage = preimages.get(payment.paymentHash);
    if (!cell || !preimage || claims[payment.paymentHash]) return;
    const tx = buildClaimForVerifiedCell({ deployment, cell, preimage, receiverLock: lock, refundLock: info.refundLock });
    store(claimTxKey(payment.paymentHash), ccc.hexFrom(tx.toBytes()));
    // Recorded before sending: once sent, the preimage is public and the claim must not be dropped.
    claims[payment.paymentHash] = tx.hash();
    store(claimsKey, JSON.stringify(claims));
    await client.sendTransaction(tx);
    void poll();
  }

  async function describe(payment: Payment): Promise<View> {
    const claimed = claims[payment.paymentHash];
    switch (payment.state) {
      case "SETTLED":
      case "CLAIMED":
        return { status: "opened", label: "已到账", text: "宝箱里的 CKB 已经在你的钱包里。", link: claimed };
      case "REFUNDING":
        return { status: "returning", label: "正在飞回", text: "没有在期限内打开，宝箱正在飞回官方宝库。" };
      case "FAILED":
        return { status: "returned", label: "已飞回", text: "宝箱已经回到官方宝库。" };
      case "OPEN":
      case "HELD":
      case "FORWARDING":
      case "CELL_PENDING":
        return { status: "sending", label: "正在送达", text: "宝箱正在被锁上链，你不需要做任何事。" };
    }
    if (claimed) {
      const sent = await client.getTransaction(claimed).catch(() => undefined);
      const saved = store(claimTxKey(payment.paymentHash));
      if ((!sent || sent.status === "unknown" || sent.status === "rejected") && saved) {
        await client.sendTransaction(ccc.Transaction.fromBytes(saved)).catch(() => undefined);
      }
      return { status: "opening", label: "开箱中", text: "开箱交易已发出，等待链上确认。", link: claimed };
    }
    const preimage = preimages.get(payment.paymentHash);
    if (!payment.cell || !preimage) {
      return { status: "error", label: "出错了", text: payment.note ?? "这个宝箱不属于这个钱包。" };
    }
    try {
      // Nothing the LSP reports is trusted: the cell is read from the chain and checked first.
      const cell = await verifyClaimCell({
        client,
        deployment,
        outPoint: { txHash: payment.cell.txHash, index: payment.cell.index },
        entry: { preimage, hash: payment.paymentHash },
        hashAlgorithm: "ckb_hash",
        receiverLock: lock,
        minReceiverCapacity: netOf(BigInt(payment.amount)),
        minConfirmations,
        marginSeconds,
      });
      ready.set(payment.paymentHash, cell);
      const left = Number(BigInt(payment.cell.expirySeconds) - marginSeconds) - Date.now() / 1000;
      const hours = Math.max(0, Math.floor(left / 3600));
      const minutes = Math.max(0, Math.floor((left % 3600) / 60));
      return { status: "ready", label: "待开启", text: `${hours} 小时 ${minutes} 分后不开就会飞回官方宝库。`, canOpen: true };
    } catch (err) {
      const text = (err as Error).message;
      if (err instanceof ClaimCellRejected && /confirmations/.test(text)) {
        return { status: "confirming", label: "正在上链", text: "宝箱已上链，等待几个区块确认。" };
      }
      if (err instanceof ClaimCellRejected && /expiry/.test(text)) {
        return { status: "returning", label: "来不及了", text: "离期限太近，已不能安全打开，它会飞回官方宝库。" };
      }
      return { status: "error", label: "出错了", text };
    }
  }

  let polling = false;
  async function poll() {
    if (polling) return;
    polling = true;
    try {
      const result = await lsp<{ payments: Payment[]; registered: number; free: number }>(
        "list_payments",
        { receiver_id: receiverId },
        auth.token,
      );
      growPool(result.registered);
      if (result.free < 4) {
        const next = derivePool(seed!, scope, result.registered, BATCH, "ckb_hash");
        await lsp("add_hashes", { receiver_id: receiverId, hashes: next.map((e) => e.hash) }, auth.token);
        growPool(result.registered + BATCH);
      }
      const visible = result.payments.filter((p) => p.state !== "OPEN");
      empty.hidden = visible.length > 0;
      const rows: HTMLElement[] = [];
      for (const payment of visible) {
        const view = await describe(payment);
        const text = h("span", { class: "what" }, view.text);
        if (view.link) text.append(" ", h("a", { href: EXPLORER + view.link, target: "_blank", rel: "noreferrer" }, "链上记录"));
        const row = h(
          "div",
          { class: `chest ${view.status}`, "data-hash": payment.paymentHash, "data-status": view.status },
          h("span", { class: "rarity" }, RARITY[payment.amount] ?? "宝箱"),
          h("span", { class: "amt" }, `${ccc.fixedPointToString(netOf(BigInt(payment.amount)))} CKB`),
          h("span", { class: `tag ${view.status}` }, view.label),
          text,
        );
        if (view.canOpen) {
          const button = h("button", { class: "open", type: "button" }, "开箱");
          button.addEventListener("click", () => {
            button.disabled = true;
            open(payment).catch((err) => {
              button.disabled = false;
              message.className = "error";
              message.textContent = `开箱失败：${(err as Error).message}`;
            });
          });
          row.append(button);
        }
        rows.push(row);
      }
      list.replaceChildren(...rows);
    } catch (err) {
      status.className = "error";
      status.textContent = `连不上 LSP：${(err as Error).message}`;
    } finally {
      polling = false;
    }
  }
  void poll();
  setInterval(() => void poll(), POLL_MS);
}

main().catch((err) => {
  status.className = "error";
  status.textContent = `无法开始：${(err as Error).message}`;
});
