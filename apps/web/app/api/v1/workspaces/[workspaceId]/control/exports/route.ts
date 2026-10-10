import { createHash } from "node:crypto";
import { createCloudControlExport } from "@fio/cloud/control";
import { requireCloudWorkspace } from "@fio/cloud/repository";
import { requireCurrentPrincipal } from "@web/modules/auth/access";
import { correlationId, dataResponse, requireSameOrigin, safeErrorResponse } from "@web/modules/api/responses";

export async function POST(
  request: Request,
  context: { params: Promise<{ workspaceId: string }> },
) {
  const correlation = correlationId(request);
  try {
    requireSameOrigin(request);
    const principal = await requireCurrentPrincipal();
    const { workspaceId } = await context.params;
    const key = request.headers.get("idempotency-key");
    if (!key?.match(/^[A-Za-z0-9_-]{16,200}$/)) throw new TypeError("Invalid Idempotency-Key");
    const requestHash = createHash("sha256").update(`${request.method}:${new URL(request.url).pathname}`).digest("hex");
    await requireCloudWorkspace(principal, workspaceId, "export.create");
    return dataResponse(await createCloudControlExport({
      principal,
      workspaceId,
      idempotencyKey: key,
      requestHash,
      correlationId: correlation,
    }), correlation, 201);
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}
