import { createHash } from "node:crypto";
import { requireCloudWorkspace, reviewCloudEvidence } from "@fio/cloud/repository";
import { z } from "zod";
import { requireCurrentPrincipal } from "@web/modules/auth/access";
import {
  correlationId,
  dataResponse,
  requireSameOrigin,
  safeErrorResponse,
} from "@web/modules/api/responses";

const reviewBody = z
  .object({
    decision: z.enum(["accepted", "corrected", "unsupported", "rejected"]),
    corrected_value: z.string().trim().min(1).max(500).nullable().optional(),
    rationale: z.string().trim().min(5).max(1000),
    expected_version: z.number().int().positive(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.decision === "corrected" && !value.corrected_value) {
      context.addIssue({ code: "custom", path: ["corrected_value"], message: "A corrected value is required" });
    }
    if (value.decision !== "corrected" && value.corrected_value) {
      context.addIssue({ code: "custom", path: ["corrected_value"], message: "A correction is only valid for a corrected decision" });
    }
  });

export async function POST(
  request: Request,
  context: { params: Promise<{ workspaceId: string; evidenceItemId: string }> },
) {
  const correlation = correlationId(request);
  try {
    requireSameOrigin(request);
    const principal = await requireCurrentPrincipal();
    const { workspaceId, evidenceItemId } = await context.params;
    await requireCloudWorkspace(principal, workspaceId, "evidence.review");
    const key = request.headers.get("idempotency-key");
    if (!key?.match(/^[A-Za-z0-9_-]{16,200}$/)) {
      throw new TypeError("A valid Idempotency-Key header is required");
    }
    const rawBody = await request.text();
    const body = reviewBody.parse(JSON.parse(rawBody));
    const result = await reviewCloudEvidence({
      principal,
      workspaceId,
      evidenceItemId,
      decision: body.decision,
      correctedValue: body.corrected_value,
      rationale: body.rationale,
      expectedVersion: body.expected_version,
      idempotencyKey: key,
      requestHash: createHash("sha256")
        .update(`${request.method}:${new URL(request.url).pathname}:${rawBody}`)
        .digest("hex"),
      correlationId: correlation,
    });
    return dataResponse(result, correlation);
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}
