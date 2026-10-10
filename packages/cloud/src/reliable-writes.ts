import "server-only";
import { getFirebaseDatabase } from "./admin";

// BulkWriter.close does not reject individual failed writes. Observe every
// promise and preserve existing records when a partially finished job retries.
export function reliableWrites() {
  const writer = getFirebaseDatabase().bulkWriter();
  writer.onWriteError(
    (error) => [10, 14].includes(error.code) && error.failedAttempts < 3,
  );
  const pending: Promise<unknown>[] = [];
  let failed: unknown;
  function track(promise: Promise<unknown>, allowExisting = false) {
    pending.push(
      promise.catch((error: { code?: number }) => {
        if (!(allowExisting && error.code === 6)) failed ??= error;
      }),
    );
  }
  return {
    set(
      ref: FirebaseFirestore.DocumentReference,
      data: FirebaseFirestore.DocumentData,
    ) {
      track(writer.create(ref, data), true);
    },
    create(
      ref: FirebaseFirestore.DocumentReference,
      data: FirebaseFirestore.DocumentData,
    ) {
      track(writer.create(ref, data), true);
    },
    update(
      ref: FirebaseFirestore.DocumentReference,
      data: FirebaseFirestore.UpdateData<FirebaseFirestore.DocumentData>,
    ) {
      track(writer.update(ref, data));
    },
    async close() {
      await writer.close();
      await Promise.all(pending);
      if (failed) throw failed;
    },
  };
}
