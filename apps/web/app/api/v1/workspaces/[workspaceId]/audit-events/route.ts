import { listCloudAuditEvents, requireCloudWorkspace } from "@fio/cloud/repository";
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
    await requireCloudWorkspace(principal, workspaceId, "audit.read");
    return dataResponse(
      await listCloudAuditEvents(principal, workspaceId, new URL(request.url).searchParams.get("after") ?? undefined),
      correlation,
    );
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}
