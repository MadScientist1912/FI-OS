import { createHash } from "node:crypto";
import { evidenceTypes } from "@fio/contracts/ingestion";
import { createCloudUploadReservation } from "@fio/cloud/ingestion";
import { requireCloudWorkspace } from "@fio/cloud/repository";
import { validateUploadMetadata } from "@fio/ingestion";
import { z } from "zod";
import { requireCurrentPrincipal } from "@web/modules/auth/access";
import {
  correlationId,
  dataResponse,
  requireSameOrigin,
  safeErrorResponse,
} from "@web/modules/api/responses";

const bodySchema = z.object({
  evidence_type: z.enum(evidenceTypes),
  file_name: z.string(),
  mime_type: z.string(),
  size_bytes: z.number().int(),
  checksum_sha256: z.string(),
}).strict();

export async function POST(
  request: Request,
  context: { params: Promise<{ workspaceId: string }> },
) {
  const correlation = correlationId(request);
  try {
    requireSameOrigin(request);
    const principal = await requireCurrentPrincipal();
    const { workspaceId } = await context.params;
    await requireCloudWorkspace(principal, workspaceId, "evidence.review");
    const key = request.headers.get("idempotency-key");
    if (!key?.match(/^[A-Za-z0-9_-]{16,200}$/)) throw new TypeError("A valid Idempotency-Key header is required");
    const rawBody = await request.text();
    const parsed = bodySchema.parse(JSON.parse(rawBody));
    const metadata = validateUploadMetadata({
      evidenceType: parsed.evidence_type,
      fileName: parsed.file_name,
      mimeType: parsed.mime_type,
      sizeBytes: parsed.size_bytes,
      checksumSha256: parsed.checksum_sha256,
    });
    const result = await createCloudUploadReservation({
      principal,
      workspaceId,
      metadata,
      idempotencyKey: key,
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
