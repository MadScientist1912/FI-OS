import { latestAssessment, startAssessment } from "@fio/cloud/workflows";
import { requireCloudWorkspace } from "@fio/cloud/repository";
import { requireCurrentPrincipal } from "@web/modules/auth/access";
import {
  correlationId,
  dataResponse,
  requireSameOrigin,
  safeErrorResponse,
} from "@web/modules/api/responses";

export async function GET(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  const correlation = correlationId(request);
  try {
    const principal = await requireCurrentPrincipal();
    const { workspaceId } = await context.params;
    await requireCloudWorkspace(principal, workspaceId, "workspace.read");
    return dataResponse({ assessment: await latestAssessment(principal, workspaceId) }, correlation);
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}

export async function POST(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  const correlation = correlationId(request);
  try {
    requireSameOrigin(request);
    const principal = await requireCurrentPrincipal();
    const { workspaceId } = await context.params;
    await requireCloudWorkspace(principal, workspaceId, "evidence.review");
    const refresh = new URL(request.url).searchParams.get("refresh") === "true";
    return dataResponse(
      { assessment: await startAssessment(principal, workspaceId, correlation, refresh) },
      correlation,
      201,
    );
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}
