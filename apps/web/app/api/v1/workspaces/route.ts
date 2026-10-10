import { createHash } from "node:crypto";
import { createCloudWorkspace, listCloudWorkspaces } from "@fio/cloud/repository";
import { requireOrganisationAction } from "@fio/permissions";
import { z } from "zod";
import { requireCurrentPrincipal } from "@web/modules/auth/access";
import {
  correlationId,
  dataResponse,
  requireSameOrigin,
  safeErrorResponse,
} from "@web/modules/api/responses";

const createWorkspaceBody = z
  .object({
    client_name: z.string().trim().min(2).max(200),
    client_reference: z.string().regex(/^[A-Za-z0-9_-]{2,64}$/),
    reporting_period_end: z.iso.date(),
    owner_user_id: z.string().min(3).max(128).optional(),
    retention_policy_code: z.enum(["pilot_90_days"]),
  })
  .strict();

export async function GET(request: Request) {
  const correlation = correlationId(request);
  try {
    const principal = await requireCurrentPrincipal();
    requireOrganisationAction(principal, "workspace.list");
    return dataResponse(
      { workspaces: await listCloudWorkspaces(principal) },
      correlation,
    );
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}

export async function POST(request: Request) {
  const correlation = correlationId(request);
  try {
    requireSameOrigin(request);
    const principal = await requireCurrentPrincipal();
    requireOrganisationAction(principal, "workspace.create");
    const idempotencyKey = request.headers.get("idempotency-key");
    if (!idempotencyKey?.match(/^[A-Za-z0-9_-]{16,200}$/)) {
      throw new TypeError("A valid Idempotency-Key header is required");
    }
    const rawBody = await request.text();
    const input = createWorkspaceBody.parse(JSON.parse(rawBody));
    const result = await createCloudWorkspace({
      principal,
      clientName: input.client_name,
      clientReference: input.client_reference,
      reportingPeriodEnd: input.reporting_period_end,
      retentionPolicyCode: input.retention_policy_code,
      ownerUserId: input.owner_user_id ?? principal.userId,
      idempotencyKey,
      requestHash: createHash("sha256")
        .update(`${request.method}:${new URL(request.url).pathname}:${rawBody}`)
        .digest("hex"),
      correlationId: correlation,
    });
    return dataResponse(result, correlation, 201);
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}
