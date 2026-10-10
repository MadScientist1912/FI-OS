import { listCloudMembers } from "@fio/cloud/repository";
import { requireOrganisationAction } from "@fio/permissions";
import { requireCurrentPrincipal } from "@web/modules/auth/access";
import { correlationId, dataResponse, safeErrorResponse } from "@web/modules/api/responses";

export async function GET(request: Request) {
  const correlation = correlationId(request);
  try {
    const principal = await requireCurrentPrincipal();
    requireOrganisationAction(principal, "members.read");
    return dataResponse(
      { members: await listCloudMembers(principal.organisationId) },
      correlation,
    );
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}
