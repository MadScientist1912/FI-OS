import { handleCommerceRequest } from "../../../../../commerce/http.mjs";
import { commerceRuntime } from "../../../../../commerce/runtime.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ action: string }> };
async function handle(request: Request, { params }: Context) {
  return handleCommerceRequest(request, (await params).action, commerceRuntime);
}
export { handle as GET, handle as POST };
