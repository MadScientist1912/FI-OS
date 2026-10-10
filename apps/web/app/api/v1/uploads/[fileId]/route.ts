import { createHash } from "node:crypto";
import { SafeDomainError } from "@fio/contracts/errors";
import {
  findCloudUploadReservation,
  markCloudUploadRejected,
  markCloudUploadStored,
  type CloudSourceFileRow,
} from "@fio/cloud/ingestion";
import { requireCloudWorkspace } from "@fio/cloud/repository";
import {
  maximumUploadBytes,
  screenUploadedBytes,
  type ValidatedUploadMetadata,
} from "@fio/ingestion";
import { getPrivateStorage } from "@fio/storage";
import { scanMalware } from "../../../../../../../packages/storage/src/malware";
import { readLimitedBody } from "../../../../../../../packages/ingestion/src/body";
import { requireCurrentPrincipal } from "@web/modules/auth/access";
import {
  correlationId,
  dataResponse,
  requireSameOrigin,
  safeErrorResponse,
} from "@web/modules/api/responses";

export const runtime = "nodejs";

export async function PUT(
  request: Request,
  context: { params: Promise<{ fileId: string }> },
) {
  const correlation = correlationId(request);
  let principal: Awaited<ReturnType<typeof requireCurrentPrincipal>> | undefined;
  let reservation: CloudSourceFileRow | null = null;
  try {
    requireSameOrigin(request);
    principal = await requireCurrentPrincipal();
    const { fileId } = await context.params;
    const token = request.headers.get("x-upload-token");
    if (!token?.match(/^[A-Za-z0-9_-]{40,100}$/)) throw new TypeError("A valid upload token is required");
    reservation = await findCloudUploadReservation(
      principal,
      fileId,
      createHash("sha256").update(token).digest("hex"),
    );
    if (!reservation) throw new SafeDomainError(404, "RESOURCE_NOT_FOUND", "The requested resource is unavailable", "Request a new upload from the authorised workspace");
    await requireCloudWorkspace(principal, reservation.workspace_id, "evidence.review");
    if (reservation.status === "uploaded") {
      return dataResponse({ file_id: reservation.id, status: "uploaded", replayed: true }, correlation);
    }
    if (reservation.status !== "awaiting_upload" || Date.parse(reservation.upload_expires_at) <= Date.now()) {
      throw new SafeDomainError(410, "UPLOAD_EXPIRED", "The upload authorisation has expired", "Request a new upload authorisation");
    }
    const declaredLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(declaredLength) && declaredLength > maximumUploadBytes()) {
      throw new SafeDomainError(413, "FILE_TOO_LARGE", "The file exceeds the configured upload limit", "Choose a smaller file and request a new upload");
    }
    if (request.headers.get("content-type") !== reservation.mime_type) {
      throw new SafeDomainError(415, "FILE_TYPE_MISMATCH", "The transferred file type did not match the upload request", "Request a new upload using the correct file type");
    }
    const bytes = await readLimitedBody(request, Math.min(maximumUploadBytes(), Number(reservation.size_bytes)));
    screenUploadedBytes(bytes, {
      evidenceType: reservation.evidence_type,
      fileName: reservation.file_name,
      extension: reservation.file_extension,
      mimeType: reservation.mime_type,
      sizeBytes: Number(reservation.size_bytes),
      checksumSha256: reservation.checksum_sha256,
    } satisfies ValidatedUploadMetadata);
    const scannerVersion = await scanMalware(bytes);
    const storage = getPrivateStorage();
    await storage.put(reservation.storage_key, bytes);
    try {
      const stored = await markCloudUploadStored({
        principal,
        fileId: reservation.id,
        scannerVersion,
        correlationId: correlation,
      });
      if (!stored) throw new SafeDomainError(409, "UPLOAD_STATE_CONFLICT", "The upload state changed before storage completed", "Refresh the file list before trying again");
      return dataResponse({ file_id: stored.id, status: stored.status, checksum_verified: true }, correlation);
    } catch (error) {
      await storage.delete(reservation.storage_key);
      throw error;
    }
  } catch (error) {
    if (principal && reservation && error instanceof SafeDomainError) {
      await markCloudUploadRejected({
        principal,
        file: reservation,
        safeErrorCode: error.code,
        correlationId: correlation,
      }).catch(() => undefined);
    }
    return safeErrorResponse(error, correlation);
  }
}
