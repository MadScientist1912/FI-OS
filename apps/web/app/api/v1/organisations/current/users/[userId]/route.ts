import { updateCloudMembership } from "@fio/cloud/repository";
import { createHash } from "node:crypto";
import { requireOrganisationAction } from "@fio/permissions";
import { z } from "zod";
import { requireCurrentPrincipal } from "@web/modules/auth/access";
import {
  correlationId,
  dataResponse,
  requireSameOrigin,
  safeErrorResponse,
} from "@web/modules/api/responses";

const updateMembership = z
  .object({
    role: z.enum(["admin", "lead", "reviewer", "auditor"]).optional(),
    status: z.enum(["active", "disabled"]).optional(),
  })
  .strict()
  .refine((value) => value.role || value.status, {
    message: "At least one change is required",
  });

export async function PATCH(
  request: Request,
  context: { params: Promise<{ userId: string }> },
) {
  const correlation = correlationId(request);
  try {
    requireSameOrigin(request);
    const principal = await requireCurrentPrincipal();
    requireOrganisationAction(principal, "members.manage");
    const { userId } = await context.params;
    const idempotencyKey = request.headers.get("idempotency-key");
    if (!idempotencyKey?.match(/^[A-Za-z0-9_-]{16,200}$/)) {
      throw new TypeError("A valid Idempotency-Key header is required");
    }
    const rawBody = await request.text();
    const change = updateMembership.parse(JSON.parse(rawBody));
    if (userId === principal.userId && change.status === "disabled") {
      throw new TypeError("Self-disable is not accepted");
    }
    const membership = await updateCloudMembership({
      principal,
      userId,
      role: change.role,
      status: change.status,
      correlationId: correlation,
      idempotencyKey,
      requestHash: createHash("sha256")
        .update(`${request.method}:${new URL(request.url).pathname}:${rawBody}`)
        .digest("hex"),
    });
    return dataResponse({ membership }, correlation);
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}
