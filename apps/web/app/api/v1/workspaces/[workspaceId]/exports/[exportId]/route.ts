import { downloadExport } from "@fio/cloud/exports";
import { requireCurrentPrincipal } from "@web/modules/auth/access";
import { correlationId, safeErrorResponse } from "@web/modules/api/responses";
export async function GET(request: Request, context: { params: Promise<{ workspaceId: string; exportId: string }> }) {
  const correlation = correlationId(request);
  try {
    const { workspaceId, exportId } = await context.params;
    const result = await downloadExport(await requireCurrentPrincipal(), workspaceId, exportId, correlation);
    return new Response(result.body, { headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="reviewed-pack-v${result.version}.json"`, "Cache-Control": "private, no-store", "X-Content-SHA256": result.checksumSha256, "X-Correlation-ID": correlation } });
  } catch (error) { return safeErrorResponse(error, correlation); }
}
