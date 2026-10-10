import { z } from "zod";
import { usageSummary, updatePilotLimits } from "@fio/cloud/usage";
import { requireCurrentPrincipal } from "@web/modules/auth/access";
import { correlationId, dataResponse, requireSameOrigin, safeErrorResponse } from "@web/modules/api/responses";
export async function GET(request: Request) {
  const correlation = correlationId(request);
  try { return dataResponse(await usageSummary(await requireCurrentPrincipal()), correlation); }
  catch (error) { return safeErrorResponse(error, correlation); }
}
export async function PATCH(request: Request) {
  const correlation = correlationId(request);
  try {
    requireSameOrigin(request);
    const principal = await requireCurrentPrincipal();
    const limit = z.number().int().min(0).max(1_000_000_000_000);
    const body = z.object({ workspaces: limit, uploadBytes: limit, processingJobs: limit, exports: limit }).strict().parse(await request.json());
    return dataResponse(await updatePilotLimits(principal, body, correlation), correlation);
  } catch (error) { return safeErrorResponse(error, correlation); }
}
