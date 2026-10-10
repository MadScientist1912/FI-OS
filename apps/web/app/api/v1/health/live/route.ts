import { PRODUCT_NAME } from "@web/modules/product";

// Process liveness only. Cloud dependencies and pilot acceptance are separate gates.
export function GET() {
  return Response.json(
    { data: { status: "ok", product: PRODUCT_NAME, check: "process_liveness" } },
    { headers: { "Cache-Control": "no-store" } },
  );
}
