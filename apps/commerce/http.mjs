import { open, readFile } from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { SubscriptionError } from "../../packages/licensing/src/subscription.mjs";

const privateHeaders = { "cache-control": "private, no-store", vary: "Cookie", "x-content-type-options": "nosniff" };
async function boundedBody(request, limit) {
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) { await reader.cancel(); throw new SubscriptionError("REQUEST_TOO_LARGE", 413); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks);
}
async function releaseResponse(manifestPath) {
  if (!manifestPath) throw new SubscriptionError("RELEASE_NOT_AVAILABLE", 503);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  // An unsigned preview is never sold as an approved customer release.
  if (manifest.channel !== "stable" || manifest.windowsSigningVerified !== true || manifest.product !== "FI/OS" ||
      !/^[a-f0-9]{64}$/.test(manifest.sha256 ?? "") || !/^[A-Za-z0-9._-]+\.zip$/.test(manifest.file ?? "")) throw new SubscriptionError("RELEASE_NOT_AVAILABLE", 503);
  const file = await open(path.join(path.dirname(manifestPath), manifest.file), "r");
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > 500 * 1024 * 1024 || info.size !== manifest.bytes) throw new SubscriptionError("RELEASE_INVALID", 503);
    const hash = createHash("sha256");
    for await (const chunk of file.createReadStream({ start: 0, autoClose: false })) hash.update(chunk);
    if (hash.digest("hex") !== manifest.sha256) throw new SubscriptionError("RELEASE_INVALID", 503);
    return new Response(Readable.toWeb(file.createReadStream({ start: 0, autoClose: true })), {
      headers: { ...privateHeaders, "content-type": "application/zip", "content-length": String(info.size),
        "content-disposition": `attachment; filename="${manifest.file}"`, "x-fios-sha256": manifest.sha256 },
    });
  } catch (error) { await file.close(); throw error; }
}

export async function handleCommerceRequest(request, action, getRuntime) {
  const correlation = randomUUID();
  const json = (body, status = 200) => Response.json(body, { status, headers: { ...privateHeaders, "x-correlation-id": correlation } });
  try {
    const allowed = { checkout: "POST", activate: "POST", entitlement: "GET", download: "GET", webhook: "POST", billing: "POST" };
    if (!Object.hasOwn(allowed, action)) return json({ error: { code: "NOT_FOUND" } }, 404);
    if (request.method !== allowed[action]) return json({ error: { code: "METHOD_NOT_ALLOWED" } }, 405);
    if (request.method === "POST" && action !== "webhook") {
      if (request.headers.get("origin") !== new URL(request.url).origin || request.headers.get("sec-fetch-site") === "cross-site") throw new SubscriptionError("ORIGIN_REQUIRED", 403);
    }
    const runtime = await getRuntime();
    if (action === "webhook") return json(await runtime.service.webhook(await boundedBody(request, 1024 * 1024), request.headers.get("stripe-signature")));
    const principal = await runtime.authenticate(request);
    if (action === "entitlement") return json({ data: await runtime.service.entitlement(principal), mode: "test" });
    if (action === "checkout") return json({ data: await runtime.service.checkout(principal, request.headers.get("idempotency-key")), mode: "test" });
    if (action === "billing") return json({ data: await runtime.service.billingPortal(principal), mode: "test" });
    if (action === "activate") {
      const input = JSON.parse((await boundedBody(request, 8192)).toString("utf8"));
      if (!input || Array.isArray(input) || Object.keys(input).length !== 1 || typeof input.installationId !== "string") throw new SubscriptionError("INVALID_REQUEST", 400);
      const result = await runtime.service.activate(principal, input.installationId);
      return new Response(result.token, { headers: { ...privateHeaders, "content-type": "application/octet-stream", "content-disposition": 'attachment; filename="FIOS.fios-license"' } });
    }
    await runtime.service.entitlement(principal);
    return await releaseResponse(runtime.releaseManifestPath);
  } catch (error) {
    const known = error instanceof SubscriptionError;
    return json({ error: { code: known ? error.code : error instanceof SyntaxError ? "INVALID_REQUEST" : "SERVICE_UNAVAILABLE",
      message: "The action could not be completed. Check your sign-in, subscription or service setup." }, correlation_id: correlation }, known ? error.status : error instanceof SyntaxError ? 400 : 503);
  }
}
