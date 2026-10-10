import { createHash } from "node:crypto";
import { actOnCloudException } from "@fio/cloud/control";
import { requireCloudWorkspace } from "@fio/cloud/repository";
import { z } from "zod";
import { requireCurrentPrincipal } from "@web/modules/auth/access";
import { correlationId, dataResponse, requireSameOrigin, safeErrorResponse } from "@web/modules/api/responses";

const shared = { expected_version: z.number().int().positive() };
const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("comment"), comment: z.string().trim().min(1).max(1000), ...shared }).strict(),
  z.object({ action: z.literal("assign"), owner_user_id: z.string().min(3).max(100), due_date: z.iso.date(), ...shared }).strict(),
  z.object({ action: z.literal("resolve"), decision: z.string().trim().min(3).max(80), rationale: z.string().trim().min(5).max(1000), ...shared }).strict(),
  z.object({ action: z.literal("reopen"), comment: z.string().trim().min(5).max(1000), ...shared }).strict(),
  z.object({ action: z.literal("convert"), comment: z.string().trim().min(5).max(1000), ...shared }).strict(),
]);

export async function POST(
  request: Request,
  context: { params: Promise<{ workspaceId: string; exceptionId: string }> },
) {
  const correlation = correlationId(request);
  try {
    requireSameOrigin(request);
    const principal = await requireCurrentPrincipal();
    const { workspaceId, exceptionId } = await context.params;
    const key = request.headers.get("idempotency-key");
    if (!key?.match(/^[A-Za-z0-9_-]{16,200}$/)) throw new TypeError("Invalid Idempotency-Key");
    const raw = await request.text();
    const body = bodySchema.parse(JSON.parse(raw));
    const requestHash = createHash("sha256").update(`${request.method}:${new URL(request.url).pathname}:${raw}`).digest("hex");
    await requireCloudWorkspace(principal, workspaceId, "control.review");
    return dataResponse(await actOnCloudException({
      principal,
      workspaceId,
      exceptionId,
      body,
      idempotencyKey: key,
      requestHash,
      correlationId: correlation,
    }), correlation);
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}
