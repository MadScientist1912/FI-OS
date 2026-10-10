import { actOnCase } from "@fio/cloud/workflows";
import { requireCloudWorkspace } from "@fio/cloud/repository";
import { z } from "zod";
import { requireCurrentPrincipal } from "@web/modules/auth/access";
import {
  correlationId,
  dataResponse,
  requireSameOrigin,
  safeErrorResponse,
} from "@web/modules/api/responses";

const bodySchema = z.object({
  action: z.enum([
    "triage",
    "require_evidence",
    "mark_evidence_received",
    "waive_gap",
    "begin_analysis",
    "draft_narrative",
    "request_approval",
    "close",
    "reopen",
  ]),
  description: z.string().trim().min(5).max(1_000).optional(),
  gapId: z.string().min(5).max(128).optional(),
  evidenceItemId: z.string().min(3).max(128).optional(),
  outcome: z.string().trim().min(3).max(500).optional(),
  rationale: z.string().trim().min(10).max(2_000).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ workspaceId: string; caseId: string }> },
) {
  const correlation = correlationId(request);
  try {
    requireSameOrigin(request);
    const principal = await requireCurrentPrincipal();
    const { workspaceId, caseId } = await context.params;
    const input = bodySchema.parse(await request.json());
    await requireCloudWorkspace(
      principal,
      workspaceId,
      ["close", "reopen", "waive_gap"].includes(input.action)
        ? "investigation.approve"
        : "control.review",
    );
    return dataResponse(
      {
        case: await actOnCase({
          principal,
          workspaceId,
          caseId,
          ...input,
          correlationId: correlation,
        }),
      },
      correlation,
    );
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}
