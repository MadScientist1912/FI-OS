import type { PoolClient } from "pg";

export class IdempotencyConflictError extends Error {
  readonly code = "IDEMPOTENCY_CONFLICT";

  constructor() {
    super("The idempotency key was already used for a different request");
    this.name = "IdempotencyConflictError";
  }
}

export async function executeIdempotent<T>(
  client: PoolClient,
  input: {
    organisationId: string;
    key: string;
    operation: string;
    requestHash: string;
  },
  operation: () => Promise<T>,
): Promise<T> {
  const reservation = await client.query<{ idempotency_key: string }>(
    `INSERT INTO idempotency_keys
      (organisation_id, idempotency_key, operation, request_hash, expires_at)
     VALUES ($1, $2, $3, $4, now() + interval '24 hours')
     ON CONFLICT (organisation_id, idempotency_key) DO NOTHING
     RETURNING idempotency_key`,
    [input.organisationId, input.key, input.operation, input.requestHash],
  );

  if (reservation.rows.length === 0) {
    const existing = await client.query<{
      request_hash: string;
      response_body: T | null;
    }>(
      `SELECT request_hash, response_body
         FROM idempotency_keys
        WHERE organisation_id = $1 AND idempotency_key = $2`,
      [input.organisationId, input.key],
    );
    const record = existing.rows[0];
    if (!record || record.request_hash !== input.requestHash) {
      throw new IdempotencyConflictError();
    }
    if (record.response_body === null) {
      throw new Error("The idempotent operation has no completed response");
    }
    return record.response_body;
  }

  const result = await operation();
  await client.query(
    `UPDATE idempotency_keys
        SET response_status = 200, response_body = $3::jsonb
      WHERE organisation_id = $1 AND idempotency_key = $2`,
    [input.organisationId, input.key, JSON.stringify(result)],
  );
  return result;
}
