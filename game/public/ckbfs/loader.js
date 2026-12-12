import { findCell, readFile, sha256, unpack } from "./reader.js";

const zh = navigator.language.toLowerCase().startsWith("zh");
const t = (en, cn) => (zh ? cn : en);
const $ = (id) => document.getElementById(id);
const EXPLORER = "https://testnet.explorer.nervos.org/transaction/";
const CACHE = "embers-ckbfs-site";

if (zh) {
  document.documentElement.lang = "zh-CN";
  $("title").textContent = "余烬：从 CKB 读取";
  $("lead").textContent = "这个页面本身不含游戏。它从 CKB 测试网上的一个 CKBFS 文件读出整个网站，校验后在你的浏览器里运行。";
  $("hosted").textContent = "GitHub Pages 上的常规版本";
  $("docs").textContent = "原理说明";
  $("go").textContent = "开始游戏";
  $("txsum").textContent = "交易";
}

const status = (text, cls = "") => { $("status").textContent = text; $("status").className = cls; };

async function main() {
  if (!("serviceWorker" in navigator) || !("DecompressionStream" in window)) {
    throw new Error(t("This browser lacks service workers or DecompressionStream.", "这个浏览器不支持 Service Worker 或 DecompressionStream。"));
  }
  const params = new URLSearchParams(location.search);
  const pinned = await fetch("./mirror.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const typeId = params.get("id") ?? pinned?.typeId;
  const rpcUrl = params.get("rpc") ?? pinned?.rpc ?? "https://testnet.ckb.dev/";
  if (!typeId) throw new Error(t("No CKBFS file given (mirror.json or ?id=).", "没有指定 CKBFS 文件（mirror.json 或 ?id=）。"));
  const usingPinned = !params.get("id") && pinned;

  const reg = navigator.serviceWorker.register("./sw.js");
  status(t(`Finding the CKBFS cell ${typeId.slice(0, 12)}… on ${new URL(rpcUrl).host}`, `正在 ${new URL(rpcUrl).host} 上查找 CKBFS Cell ${typeId.slice(0, 12)}…`));
  const cell = await findCell(rpcUrl, typeId);
  const expectTxs = pinned && usingPinned ? pinned.txs.length : 0;

  const { bytes, txs } = await readFile(rpcUrl, cell, ({ read }) => {
    status(t(`Reading transaction ${read + 1}${expectTxs ? ` of ${expectTxs}` : ""} from CKB…`, `正在从 CKB 读取第 ${read + 1}${expectTxs ? ` / ${expectTxs}` : ""} 笔交易…`));
    if (expectTxs) $("bar").value = read / expectTxs;
  });
  $("bar").value = 1;
  $("txsum").textContent = t(`${txs.length} transactions on CKB testnet`, `CKB 测试网上的 ${txs.length} 笔交易`);
  for (const tx of txs) {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.href = EXPLORER + tx.txHash;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = tx.txHash;
    li.append(a, ` · ${t("block", "区块")} ${Number(tx.block)}`);
    $("txs").append(li);
  }
  const digest = await sha256(bytes);
  const facts = [
    `${cell.data.filename} · ${(bytes.length / 1e6).toFixed(2)} MB · adler32 ${cell.data.checksum.toString(16)} ✓`,
    `sha256 ${digest}`,
  ];
  let verdict = "";
  if (usingPinned && pinned.sha256) {
    verdict = digest === pinned.sha256
      ? t("Matches the build recorded in mirror.json.", "与 mirror.json 记录的构建一致。")
      : t("Differs from the build recorded in mirror.json.", "与 mirror.json 记录的构建不一致。");
  }
  $("facts").textContent = facts.join("\n");

  status(t("Unpacking…", "正在解包…"));
  const { manifest, files } = await unpack(bytes);
  const cache = await caches.open(CACHE);
  await Promise.all((await cache.keys()).map((k) => cache.delete(k)));
  const base = new URL("./app/", location.href);
  for (const f of files) {
    await cache.put(new URL(f.path, base).href, new Response(f.bytes, { headers: { "content-type": f.type, "content-length": String(f.size) } }));
  }
  await reg;
  await navigator.serviceWorker.ready;
  const commit = manifest.commit ? ` · commit ${manifest.commit.slice(0, 7)}` : "";
  status(`${t(`${files.length} files ready`, `${files.length} 个文件已就绪`)}${commit}. ${verdict}`, digest === pinned?.sha256 || !usingPinned ? "ok" : "bad");
  $("go").hidden = false;
  $("go").onclick = () => location.assign(base.href);
  window.__ckbfs = { typeId, cell, txs, sha256: digest, files: files.length, matches: usingPinned ? digest === pinned.sha256 : null };
}

main().catch((e) => {
  status(String(e.message ?? e), "bad");
  window.__ckbfs = { error: String(e.message ?? e) };
});
