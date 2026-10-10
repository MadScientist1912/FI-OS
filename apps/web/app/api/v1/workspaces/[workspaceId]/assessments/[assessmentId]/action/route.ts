import { decideAssessment } from "@fio/cloud/workflows";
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
  action: z.enum(["submit", "approve", "reject"]),
  rationale: z.string().trim().min(10).max(2_000),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ workspaceId: string; assessmentId: string }> },
) {
  const correlation = correlationId(request);
  try {
    requireSameOrigin(request);
    const principal = await requireCurrentPrincipal();
    const { workspaceId, assessmentId } = await context.params;
    const input = bodySchema.parse(await request.json());
    await requireCloudWorkspace(
      principal,
      workspaceId,
      input.action === "submit" ? "evidence.review" : "assessment.approve",
    );
    return dataResponse(
      {
        assessment: await decideAssessment(
          principal,
          workspaceId,
          assessmentId,
          input.action,
          input.rationale,
          correlation,
        ),
      },
      correlation,
    );
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}
