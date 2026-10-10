import { createCase, latestCase } from "@fio/cloud/workflows";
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
  title: z.string().trim().min(5).max(240),
  severity: z.enum(["low", "medium", "high"]),
  due_date: z.iso.date().optional(),
});

export async function GET(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  const correlation = correlationId(request);
  try {
    const principal = await requireCurrentPrincipal();
    const { workspaceId } = await context.params;
    await requireCloudWorkspace(principal, workspaceId, "workspace.read");
    return dataResponse({ case: await latestCase(principal, workspaceId) }, correlation);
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
    await requireCloudWorkspace(principal, workspaceId, "control.review");
    const input = bodySchema.parse(await request.json());
    return dataResponse(
      {
        case: await createCase({
          principal,
          workspaceId,
          title: input.title,
          severity: input.severity,
          dueDate: input.due_date,
          correlationId: correlation,
        }),
      },
      correlation,
      201,
    );
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}
