import { createHash } from "node:crypto";
import { processCloudJob } from "@fio/cloud/ingestion";
import { requireCloudWorkspace } from "@fio/cloud/repository";
import { ResourceUnavailableError } from "@fio/permissions";
import { getPrivateStorage } from "@fio/storage";
import { requireCurrentPrincipal } from "@web/modules/auth/access";
import {
  correlationId,
  dataResponse,
  requireSameOrigin,
  safeErrorResponse,
} from "@web/modules/api/responses";

export async function POST(
  request: Request,
  context: { params: Promise<{ workspaceId: string; jobId: string }> },
) {
  const correlation = correlationId(request);
  try {
    requireSameOrigin(request);
    const principal = await requireCurrentPrincipal();
    const { workspaceId, jobId } = await context.params;
    await requireCloudWorkspace(principal, workspaceId, "control.review");
    const key = request.headers.get("idempotency-key");
    if (!key?.match(/^[A-Za-z0-9_-]{16,200}$/)) throw new TypeError("A valid Idempotency-Key header is required");
    const processed = await processCloudJob({
      principal,
      workspaceId,
      jobId,
      idempotencyKey: key,
      requestHash: createHash("sha256")
        .update(`${request.method}:${new URL(request.url).pathname}`)
        .digest("hex"),
      correlationId: correlation,
      readSource: (storageKey) => getPrivateStorage().read(storageKey),
    });
    if (!processed) throw new ResourceUnavailableError();
    return dataResponse(processed, correlation);
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}
