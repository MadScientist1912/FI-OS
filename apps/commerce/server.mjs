import http from "node:http";
import { Readable } from "node:stream";
import { handleCommerceRequest } from "./http.mjs";
import { commerceRuntime } from "./runtime.mjs";

const port = Number(process.env.FIOS_COMMERCE_PORT ?? 3115);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Invalid commerce port");
http.createServer(async (incoming, outgoing) => {
  try {
    const origin = process.env.FIOS_PORTAL_ORIGIN ?? `http://127.0.0.1:${port}`;
    const url = new URL(incoming.url, origin);
    const action = /^\/api\/commerce\/([a-z]+)$/.exec(url.pathname)?.[1] ?? "unknown";
    const request = new Request(url, { method: incoming.method, headers: incoming.headers,
      ...(["GET", "HEAD"].includes(incoming.method) ? {} : { body: Readable.toWeb(incoming), duplex: "half" }) });
    const response = await handleCommerceRequest(request, action, commerceRuntime);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
    else outgoing.end();
  } catch { outgoing.writeHead(503, { "cache-control": "no-store" }); outgoing.end('Service unavailable'); }
}).listen(port, "127.0.0.1", () => console.log(`FI/OS commerce listener ready on loopback port ${port}; configuration and sales acceptance are separate checks.`));
