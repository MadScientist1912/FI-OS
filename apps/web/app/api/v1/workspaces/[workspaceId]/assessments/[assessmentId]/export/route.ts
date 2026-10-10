import { SafeDomainError } from "@fio/contracts/errors";
import { requireCloudWorkspace } from "@fio/cloud/repository";
import { requireCurrentPrincipal } from "@web/modules/auth/access";
import { correlationId, safeErrorResponse } from "@web/modules/api/responses";

export async function GET(
  request: Request,
  context: { params: Promise<{ workspaceId: string; assessmentId: string }> },
) {
  const correlation = correlationId(request);
  try {
    const principal = await requireCurrentPrincipal();
    const { workspaceId } = await context.params;
    await requireCloudWorkspace(principal, workspaceId, "export.read");
    throw new SafeDomainError(410, "VERSIONED_EXPORT_REQUIRED", "Create and download a saved export version from the export centre", "Open the workspace Exports tab");
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}
