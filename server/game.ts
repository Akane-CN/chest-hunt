/**
 * The game service: turns a chest code into a held Fiber payment.
 *
 * POST /api/redeem {receiver_id, code}
 *   1. reserves the chest for this player (once per player and code);
 *   2. asks the LSP for an invoice that pays this player (a hold invoice);
 *   3. pays it from the treasury node.
 * The player's page then sees the payment arrive and opens the chest by
 * claiming it on chain. If nobody opens it, the LSP refunds it after expiry
 * and the treasury's payment fails back: the chest flies home.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { extname, join, resolve } from "node:path";
import { AMOUNT, ChestError, type ChestStore } from "./chests.js";

export type GameDeps = {
  store: ChestStore;
  /** The LSP's lsp_async_request_invoice, in process or over HTTP. */
  requestInvoice: (receiverId: string, amount: bigint, description: string) => Promise<{ invoice: string; paymentHash: string }>;
  /** Pays an invoice from the treasury node; returns the payment hash. */
  pay: (invoice: string) => Promise<string>;
  log?: (message: string) => void;
  /** Built player page to serve at /, if any. */
  staticDir?: string;
};

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

const MAX_BODY_BYTES = 4 * 1024;

function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new ChestError(413, "request too large"));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        reject(new ChestError(400, "body must be JSON"));
      }
    });
    request.on("error", reject);
  });
}

export async function redeem(deps: GameDeps, receiverId: string, code: string) {
  const redemption = deps.store.reserve(receiverId, code);
  const amount = AMOUNT[redemption.rarity];
  try {
    const { invoice } = await deps.requestInvoice(receiverId, amount, `chest ${redemption.code}`);
    const paymentHash = await deps.pay(invoice);
    deps.store.paid(redemption, paymentHash);
    deps.log?.(`chest ${redemption.code} (${redemption.rarity}) sent to ${receiverId.slice(0, 8)}…: ${paymentHash}`);
    return { paymentHash, amount: amount.toString(), rarity: redemption.rarity };
  } catch (err) {
    deps.store.release(redemption);
    throw err;
  }
}

export function createGameServer(deps: GameDeps): Server {
  const cors = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "content-type",
    "access-control-allow-methods": "GET, POST, OPTIONS",
  };
  const send = (response: import("node:http").ServerResponse, status: number, body: unknown) => {
    response.writeHead(status, { "content-type": "application/json", ...cors });
    response.end(JSON.stringify(body));
  };

  return createServer(async (request, response) => {
    if (request.method === "OPTIONS") {
      response.writeHead(204, cors);
      response.end();
      return;
    }
    const path = new URL(request.url ?? "/", "http://x").pathname;
    try {
      if (request.method === "POST" && path === "/api/redeem") {
        const body = await readJson(request);
        if (typeof body.receiver_id !== "string" || typeof body.code !== "string") {
          throw new ChestError(400, "receiver_id and code are required");
        }
        send(response, 200, await redeem(deps, body.receiver_id, body.code));
        return;
      }
      if (request.method === "GET" && path === "/api/recent") {
        send(
          response,
          200,
          deps.store.recent().map((r) => ({
            player: r.receiverId.slice(0, 8),
            rarity: r.rarity,
            amount: r.amount,
            paymentHash: r.paymentHash,
            atMs: r.atMs,
          })),
        );
        return;
      }
      if (request.method === "GET" && deps.staticDir) {
        const base = resolve(deps.staticDir);
        const file = resolve(join(base, decodeURIComponent(path === "/" ? "/index.html" : path)));
        if (file.startsWith(base + "/") && existsSync(file) && statSync(file).isFile()) {
          response.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
          response.end(readFileSync(file));
          return;
        }
      }
      send(response, 404, { error: "not found" });
    } catch (err) {
      const status = err instanceof ChestError ? err.status : 502;
      deps.log?.(`redeem failed (${status}): ${(err as Error).message}`);
      send(response, status, { error: (err as Error).message });
    }
  });
}
