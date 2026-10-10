import { getCloudControlExport } from "@fio/cloud/control";
import { requireCloudWorkspace } from "@fio/cloud/repository";
import { requireCurrentPrincipal } from "@web/modules/auth/access";
import { correlationId, safeErrorResponse } from "@web/modules/api/responses";

export async function GET(
  request: Request,
  context: { params: Promise<{ workspaceId: string; exportId: string }> },
) {
  const correlation = correlationId(request);
  try {
    const principal = await requireCurrentPrincipal();
    const { workspaceId, exportId } = await context.params;
    await requireCloudWorkspace(principal, workspaceId, "export.read");
    const output = await getCloudControlExport({ principal, workspaceId, exportId, correlationId: correlation });
    return new Response(output.csvBody, {
      status: 200,
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="control-v${output.version}.csv"`,
        "cache-control": "private, no-store",
        vary: "Cookie",
        "x-content-sha256": output.checksumSha256,
        "x-correlation-id": correlation,
      },
    });
  } catch (error) {
    return safeErrorResponse(error, correlation);
  }
}
