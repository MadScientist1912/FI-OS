import { cloudEvidenceDetail, requireCloudWorkspace } from "@fio/cloud/repository";
import { requireCurrentPrincipal } from "@web/modules/auth/access";
import { correlationId, dataResponse, safeErrorResponse } from "@web/modules/api/responses";

export async function GET(
  request: Request,
  context: { params: Promise<{ workspaceId: string; evidenceItemId: string }> },
) {
  const correlation = correlationId(request);
  try {
    const principal = await requireCurrentPrincipal();
    const { workspaceId, evidenceItemId } = await context.params;
    await requireCloudWorkspace(principal, workspaceId, "evidence.read");
    return dataResponse(
      await cloudEvidenceDetail(principal, workspaceId, evidenceItemId),
      correlation,
    );
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}
