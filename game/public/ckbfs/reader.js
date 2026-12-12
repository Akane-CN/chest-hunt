// Reads a CKBFS v3 file from CKB and unpacks the Embers site archive in it.
// No dependencies: plain JSON-RPC over fetch, so it runs in a browser and in Node 22.

const enc = new TextEncoder();
const dec = new TextDecoder();
const HEAD = enc.encode("CKBFS");
const ZERO32 = "0x" + "00".repeat(32);

/** CKBFS v3 on testnet (the protocol's own deployment, not ours). */
export const CKBFS_V3_TESTNET = {
  codeHash: "0xb5d13ffe0547c78021c01fe24dce2e959a1ed8edbca3cb93dd2e9f57fb56d695",
  hashType: "data1",
};

const hex = (h) => {
  const s = h.startsWith("0x") ? h.slice(2) : h;
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 2, 2), 16);
  return out;
};
const toHex = (b) => "0x" + Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const u32 = (b, at) => new DataView(b.buffer, b.byteOffset + at, 4).getUint32(0, true);

async function rpc(url, method, params) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: 1, jsonrpc: "2.0", method, params }),
  });
  if (!res.ok) throw new Error(`${method}: HTTP ${res.status}`);
  const body = await res.json();
  if (body.error) throw new Error(`${method}: ${body.error.message}`);
  return body.result;
}

/** CKBFS v3 cell data: a molecule table { index: u32, checksum: u32, contentType: Bytes, filename: Bytes }. */
export function decodeCellData(data) {
  const total = u32(data, 0);
  if (total !== data.length) throw new Error("CKBFS cell data: bad length");
  const off = [0, 1, 2, 3].map((i) => u32(data, 4 + i * 4));
  const field = (i) => data.subarray(off[i], i < 3 ? off[i + 1] : total);
  const bytes = (b) => b.subarray(4, 4 + u32(b, 0));
  return {
    index: u32(field(0), 0),
    checksum: u32(field(1), 0),
    contentType: dec.decode(bytes(field(2))),
    filename: dec.decode(bytes(field(3))),
  };
}

/** Adler-32, the checksum CKBFS keeps in the cell. */
export function adler32(bytes) {
  let a = 1, b = 0;
  const MOD = 65521, NMAX = 5552;
  for (let i = 0; i < bytes.length; ) {
    const end = Math.min(i + NMAX, bytes.length);
    for (; i < end; i++) { a += bytes[i]; b += a; }
    a %= MOD; b %= MOD;
  }
  return ((b << 16) | a) >>> 0;
}

/** Finds the live CKBFS cell for a type id (its type script args). */
export async function findCell(rpcUrl, typeId, script = CKBFS_V3_TESTNET) {
  const res = await rpc(rpcUrl, "get_cells", [
    { script: { code_hash: script.codeHash, hash_type: script.hashType, args: typeId }, script_type: "type", script_search_mode: "exact", with_data: true },
    "desc",
    "0x1",
  ]);
  const cell = res.objects[0];
  if (!cell) throw new Error(`no live CKBFS cell with type id ${typeId}`);
  return { txHash: cell.out_point.tx_hash, index: Number(cell.out_point.index), data: decodeCellData(hex(cell.output_data)) };
}

/**
 * Reads the whole file: the content witnesses of the latest transaction, then of each
 * transaction its head witness links back to, until the publishing transaction.
 */
export async function readFile(rpcUrl, cell, onProgress = () => {}) {
  const parts = [];
  const txs = [];
  let txHash = cell.txHash;
  let index = cell.data.index;
  for (;;) {
    onProgress({ txHash, read: txs.length });
    const got = await rpc(rpcUrl, "get_transaction", [txHash]);
    if (!got || !got.transaction) throw new Error(`transaction ${txHash} not found`);
    if (got.tx_status.status !== "committed") throw new Error(`transaction ${txHash} is ${got.tx_status.status}`);
    const witnesses = got.transaction.witnesses;
    const head = hex(witnesses[index]);
    if (head.length < 50 || HEAD.some((v, i) => head[i] !== v) || head[5] !== 3) throw new Error(`witness ${index} of ${txHash} is not a CKBFS v3 head`);
    const prevTx = toHex(head.subarray(6, 38));
    const prevIndex = u32(head, 38);
    const pieces = [head.subarray(50)];
    let next = u32(head, 46);
    while (next > 0) {
      const w = hex(witnesses[next]);
      pieces.push(w.subarray(4));
      next = u32(w, 0);
    }
    parts.unshift(...pieces);
    txs.unshift({ txHash, block: got.tx_status.block_number });
    if (prevTx === ZERO32) break;
    txHash = prevTx;
    index = prevIndex;
  }
  const size = parts.reduce((n, p) => n + p.length, 0);
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { bytes.set(p, at); at += p.length; }
  const checksum = adler32(bytes);
  if (checksum !== cell.data.checksum) throw new Error(`checksum ${checksum} ≠ cell checksum ${cell.data.checksum}`);
  return { bytes, txs };
}

export async function sha256(bytes) {
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
}

/**
 * The site archive: gzip( "EMBSITE1" ‖ u32 manifest length ‖ manifest JSON ‖ file bytes ).
 * manifest = { built, commit, files: [{ path, type, offset, size }] }
 */
export async function unpack(gz) {
  const raw = new Uint8Array(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  if (dec.decode(raw.subarray(0, 8)) !== "EMBSITE1") throw new Error("not an Embers site archive");
  const len = u32(raw, 8);
  const manifest = JSON.parse(dec.decode(raw.subarray(12, 12 + len)));
  const body = raw.subarray(12 + len);
  const files = manifest.files.map((f) => ({ ...f, bytes: body.subarray(f.offset, f.offset + f.size) }));
  return { manifest, files };
}
