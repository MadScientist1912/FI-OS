import { createHash } from "node:crypto";
import { queueCloudFile } from "@fio/cloud/ingestion";
import { requireCloudWorkspace } from "@fio/cloud/repository";
import { requireCurrentPrincipal } from "@web/modules/auth/access";
import {
  correlationId,
  dataResponse,
  requireSameOrigin,
  safeErrorResponse,
} from "@web/modules/api/responses";
import { presentProcessingJob } from "@web/modules/ingestion/presenters";

export async function POST(
  request: Request,
  context: { params: Promise<{ workspaceId: string; fileId: string }> },
) {
  const correlation = correlationId(request);
  try {
    requireSameOrigin(request);
    const principal = await requireCurrentPrincipal();
    const { workspaceId, fileId } = await context.params;
    await requireCloudWorkspace(principal, workspaceId, "evidence.review");
    const key = request.headers.get("idempotency-key");
    if (!key?.match(/^[A-Za-z0-9_-]{16,200}$/)) throw new TypeError("A valid Idempotency-Key header is required");
    const requestHash = createHash("sha256")
      .update(`${request.method}:${new URL(request.url).pathname}`)
      .digest("hex");
    const result = await queueCloudFile({
      principal,
      workspaceId,
      fileId,
      idempotencyKey: key,
      requestHash,
      correlationId: correlation,
    });
    return dataResponse({ job: presentProcessingJob(result.job) }, correlation, 201);
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}
