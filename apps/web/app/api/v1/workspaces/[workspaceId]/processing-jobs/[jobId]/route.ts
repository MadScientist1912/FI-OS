import { findCloudJob } from "@fio/cloud/ingestion";
import { requireCloudWorkspace } from "@fio/cloud/repository";
import { ResourceUnavailableError } from "@fio/permissions";
import { requireCurrentPrincipal } from "@web/modules/auth/access";
import { correlationId, dataResponse, safeErrorResponse } from "@web/modules/api/responses";
import { presentProcessingJob } from "@web/modules/ingestion/presenters";

export async function GET(
  request: Request,
  context: { params: Promise<{ workspaceId: string; jobId: string }> },
) {
  const correlation = correlationId(request);
  try {
    const principal = await requireCurrentPrincipal();
    const { workspaceId, jobId } = await context.params;
    await requireCloudWorkspace(principal, workspaceId, "evidence.read");
    const job = await findCloudJob(principal, workspaceId, jobId);
    if (!job) throw new ResourceUnavailableError();
    return dataResponse({ job: presentProcessingJob(job) }, correlation);
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}
