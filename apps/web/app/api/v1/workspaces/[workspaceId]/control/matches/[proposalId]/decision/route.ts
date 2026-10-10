import { createHash } from "node:crypto";
import { decideCloudMatch } from "@fio/cloud/control";
import { requireCloudWorkspace } from "@fio/cloud/repository";
import { z } from "zod";
import { requireCurrentPrincipal } from "@web/modules/auth/access";
import { correlationId, dataResponse, requireSameOrigin, safeErrorResponse } from "@web/modules/api/responses";

const bodySchema = z.object({
  decision: z.enum(["accepted", "rejected"]),
  rationale: z.string().trim().min(5).max(1000),
  expected_version: z.number().int().positive(),
}).strict();

export async function POST(
  request: Request,
  context: { params: Promise<{ workspaceId: string; proposalId: string }> },
) {
  const correlation = correlationId(request);
  try {
    requireSameOrigin(request);
    const principal = await requireCurrentPrincipal();
    const { workspaceId, proposalId } = await context.params;
    const key = request.headers.get("idempotency-key");
    if (!key?.match(/^[A-Za-z0-9_-]{16,200}$/)) throw new TypeError("Invalid Idempotency-Key");
    const raw = await request.text();
    const body = bodySchema.parse(JSON.parse(raw));
    const requestHash = createHash("sha256").update(`${request.method}:${new URL(request.url).pathname}:${raw}`).digest("hex");
    await requireCloudWorkspace(principal, workspaceId, "control.review");
    return dataResponse(await decideCloudMatch({
      principal,
      workspaceId,
      proposalId,
      decision: body.decision,
      rationale: body.rationale,
      expectedVersion: body.expected_version,
      idempotencyKey: key,
      requestHash,
      correlationId: correlation,
    }), correlation);
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}
