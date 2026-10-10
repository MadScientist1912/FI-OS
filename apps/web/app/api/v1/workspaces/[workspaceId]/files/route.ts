import { listCloudFiles, listCloudJobs } from "@fio/cloud/ingestion";
import { requireCloudWorkspace } from "@fio/cloud/repository";
import { maximumUploadBytes } from "@fio/ingestion";
import { requireCurrentPrincipal } from "@web/modules/auth/access";
import { correlationId, dataResponse, safeErrorResponse } from "@web/modules/api/responses";
import { presentProcessingJob, presentSourceFile } from "@web/modules/ingestion/presenters";

export async function GET(
  request: Request,
  context: { params: Promise<{ workspaceId: string }> },
) {
  const correlation = correlationId(request);
  try {
    const principal = await requireCurrentPrincipal();
    const { workspaceId } = await context.params;
    await requireCloudWorkspace(principal, workspaceId, "evidence.read");
    const [files, jobs] = await Promise.all([
      listCloudFiles(principal, workspaceId),
      listCloudJobs(principal, workspaceId),
    ]);
    return dataResponse(
      {
        files: files.map(presentSourceFile),
        jobs: jobs.map(presentProcessingJob),
        upload_policy: {
          allowed_extensions: ["csv", "xlsx", "pdf"],
          maximum_bytes: maximumUploadBytes(),
          private_storage: true,
        },
      },
      correlation,
    );
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}
