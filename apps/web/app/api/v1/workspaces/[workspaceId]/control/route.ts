import { cloudControlSummary } from "@fio/cloud/control";
import { requireCloudWorkspace } from "@fio/cloud/repository";
import { requireCurrentPrincipal } from "@web/modules/auth/access";
import { correlationId, dataResponse, safeErrorResponse } from "@web/modules/api/responses";

export async function GET(
  request: Request,
  context: { params: Promise<{ workspaceId: string }> },
) {
  const correlation = correlationId(request);
  try {
    const principal = await requireCurrentPrincipal();
    const { workspaceId } = await context.params;
    await requireCloudWorkspace(principal, workspaceId, "workspace.read");
    return dataResponse(await cloudControlSummary(principal, workspaceId), correlation);
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}
