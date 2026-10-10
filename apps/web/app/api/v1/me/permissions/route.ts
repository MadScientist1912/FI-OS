import { permissionsFor } from "@fio/permissions";
import { findCloudWorkspaceAccess } from "@fio/cloud/repository";
import { requireCurrentPrincipal } from "@web/modules/auth/access";
import {
  correlationId,
  dataResponse,
  safeErrorResponse,
} from "@web/modules/api/responses";

export async function GET(request: Request) {
  const correlation = correlationId(request);
  try {
    const principal = await requireCurrentPrincipal();
    const workspaceId = new URL(request.url).searchParams.get("workspace_id");
    const workspaceAccess = workspaceId
      ? await findCloudWorkspaceAccess(principal, workspaceId)
      : null;

    return dataResponse(
      {
        user_id: principal.userId,
        organisation_id: principal.organisationId,
        organisation_role: principal.organisationRole,
        workspace_id: workspaceId,
        workspace_role: workspaceAccess?.role ?? null,
        permissions: permissionsFor(
          principal.organisationRole,
          workspaceAccess?.status === "active"
            ? workspaceAccess.role
            : undefined,
        ),
      },
      correlation,
    );
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}
