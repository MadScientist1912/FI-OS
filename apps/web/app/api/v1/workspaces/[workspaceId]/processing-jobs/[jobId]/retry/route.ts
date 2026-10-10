import { createHash } from "node:crypto";
import { retryCloudJob } from "@fio/cloud/ingestion";
import { requireCloudWorkspace } from "@fio/cloud/repository";
import { ResourceUnavailableError } from "@fio/permissions";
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
  context: { params: Promise<{ workspaceId: string; jobId: string }> },
) {
  const correlation = correlationId(request);
  try {
    requireSameOrigin(request);
    const principal = await requireCurrentPrincipal();
    const { workspaceId, jobId } = await context.params;
    await requireCloudWorkspace(principal, workspaceId, "evidence.review");
    const key = request.headers.get("idempotency-key");
    if (!key?.match(/^[A-Za-z0-9_-]{16,200}$/)) throw new TypeError("A valid Idempotency-Key header is required");
    const job = await retryCloudJob({
      principal,
      workspaceId,
      jobId,
      idempotencyKey: key,
      requestHash: createHash("sha256")
        .update(`${request.method}:${new URL(request.url).pathname}`)
        .digest("hex"),
      correlationId: correlation,
    });
    if (!job) throw new ResourceUnavailableError();
    return dataResponse({ job: presentProcessingJob(job) }, correlation);
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}
