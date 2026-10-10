import { listCloudEvidence, requireCloudWorkspace } from "@fio/cloud/repository";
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
    await requireCloudWorkspace(principal, workspaceId, "evidence.read");
    const items = await listCloudEvidence(principal, workspaceId);
    return dataResponse(
      {
        items,
        summary: {
          total: items.length,
          unreviewed: items.filter((item) => item.reviewStatus === "unreviewed").length,
          reviewed: items.filter((item) => item.reviewStatus !== "unreviewed").length,
        },
      },
      correlation,
    );
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}
