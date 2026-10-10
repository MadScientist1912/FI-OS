import { z } from "zod";
import { createWorkflowExport, listExports } from "@fio/cloud/exports";
import { createCloudControlExport } from "@fio/cloud/control";
import { requireCurrentPrincipal } from "@web/modules/auth/access";
import { requireCloudWorkspace } from "@fio/cloud/repository";
import { correlationId, dataResponse, requireSameOrigin, safeErrorResponse } from "@web/modules/api/responses";
import { createHash } from "node:crypto";
type Context = { params: Promise<{ workspaceId: string }> };
export async function GET(request: Request, context: Context) {
  const correlation = correlationId(request);
  try { return dataResponse(await listExports(await requireCurrentPrincipal(), (await context.params).workspaceId), correlation); }
  catch (error) { return safeErrorResponse(error, correlation); }
}
export async function POST(request: Request, context: Context) {
  const correlation = correlationId(request);
  try {
    requireSameOrigin(request);
    const principal = await requireCurrentPrincipal();
    const { workspaceId } = await context.params;
    const key = z.string().regex(/^[A-Za-z0-9_-]{16,200}$/).parse(request.headers.get("idempotency-key"));
    const body = z.object({ kind: z.enum(["control", "assessment", "investigation"]), sourceId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/).optional() }).strict().parse(await request.json());
    await requireCloudWorkspace(principal, workspaceId, "export.create");
    const result = body.kind === "control"
      ? await createCloudControlExport({ principal, workspaceId, idempotencyKey: key, requestHash: createHash("sha256").update(`export:${workspaceId}:control`).digest("hex"), correlationId: correlation })
      : await createWorkflowExport({ principal, workspaceId, kind: body.kind, sourceId: z.string().min(1).parse(body.sourceId), idempotencyKey: key, correlationId: correlation });
    return dataResponse(result, correlation, 201);
  } catch (error) { return safeErrorResponse(error, correlation); }
}
