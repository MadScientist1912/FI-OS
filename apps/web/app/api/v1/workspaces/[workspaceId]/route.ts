import { createHash } from "node:crypto";
import {
  archiveCloudWorkspace,
  requireCloudWorkspace,
  updateCloudWorkspace,
} from "@fio/cloud/repository";
import { z } from "zod";
import { correlationId, dataResponse, requireSameOrigin, safeErrorResponse } from "@web/modules/api/responses";
import { requireCurrentPrincipal } from "@web/modules/auth/access";

const updateWorkspaceBody = z
  .object({
    client_name: z.string().trim().min(2).max(200).optional(),
    reporting_period_end: z.iso.date().optional(),
    owner_user_id: z.string().min(3).max(128).optional(),
    expected_version: z.number().int().positive(),
  })
  .strict()
  .refine(
    (value) =>
      value.client_name !== undefined ||
      value.reporting_period_end !== undefined ||
      value.owner_user_id !== undefined,
    { message: "At least one workspace change is required" },
  );

function requireIdempotencyKey(request: Request) {
  const key = request.headers.get("idempotency-key");
  if (!key?.match(/^[A-Za-z0-9_-]{16,200}$/)) {
    throw new TypeError("A valid Idempotency-Key header is required");
  }
  return key;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ workspaceId: string }> },
) {
  const correlation = correlationId(request);
  try {
    const principal = await requireCurrentPrincipal();
    const { workspaceId } = await context.params;
    return dataResponse(
      { workspace: await requireCloudWorkspace(principal, workspaceId, "workspace.read") },
      correlation,
    );
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ workspaceId: string }> },
) {
  const correlation = correlationId(request);
  try {
    requireSameOrigin(request);
    const principal = await requireCurrentPrincipal();
    const { workspaceId } = await context.params;
    await requireCloudWorkspace(principal, workspaceId, "workspace.update");
    const key = requireIdempotencyKey(request);
    const rawBody = await request.text();
    const change = updateWorkspaceBody.parse(JSON.parse(rawBody));
    const result = await updateCloudWorkspace({
      principal,
      workspaceId,
      expectedVersion: change.expected_version,
      clientName: change.client_name,
      reportingPeriodEnd: change.reporting_period_end,
      ownerUserId: change.owner_user_id,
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

export async function DELETE(
  request: Request,
  context: { params: Promise<{ workspaceId: string }> },
) {
  const correlation = correlationId(request);
  try {
    requireSameOrigin(request);
    const principal = await requireCurrentPrincipal();
    const { workspaceId } = await context.params;
    await requireCloudWorkspace(principal, workspaceId, "workspace.archive");
    const key = requireIdempotencyKey(request);
    const rawBody = await request.text();
    const body = z
      .object({ expected_version: z.number().int().positive() })
      .strict()
      .parse(JSON.parse(rawBody));
    const result = await archiveCloudWorkspace({
      principal,
      workspaceId,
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
