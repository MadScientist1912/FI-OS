import "server-only";

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { getStorage } from "firebase-admin/storage";
import { getFirebaseAdminApp } from "@fio/cloud/admin";

export interface PrivateStorageAdapter {
  put(objectKey: string, bytes: Uint8Array): Promise<void>;
  read(objectKey: string): Promise<Uint8Array>;
  delete(objectKey: string): Promise<void>;
}

function resolvePrivatePath(root: string, objectKey: string) {
  if (!/^[A-Za-z0-9/_-]+$/.test(objectKey)) {
    throw new Error("Invalid private object key");
  }
  const resolvedRoot = path.resolve(root);
  const target = path.resolve(resolvedRoot, objectKey);
  const relative = path.relative(resolvedRoot, target);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error("Private object path escaped its storage root");
  }
  return target;
}

export class LocalPrivateStorage implements PrivateStorageAdapter {
  constructor(
    private readonly root = path.resolve(
      /* turbopackIgnore: true */
      process.env.FIO_STORAGE_ROOT ?? ".local/private-storage",
    ),
  ) {}

  async put(objectKey: string, bytes: Uint8Array) {
    const target = resolvePrivatePath(this.root, objectKey);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, bytes, { flag: "wx", mode: 0o600 });
  }

  async read(objectKey: string) {
    return new Uint8Array(await readFile(resolvePrivatePath(this.root, objectKey)));
  }

  async delete(objectKey: string) {
    await rm(resolvePrivatePath(this.root, objectKey), { force: true });
  }
}

let storage: PrivateStorageAdapter | undefined;

export class FirebasePrivateStorage implements PrivateStorageAdapter {
  constructor(private readonly bucketName: string) {}
  private file(key: string) {
    if (!/^[A-Za-z0-9/_-]+$/.test(key) || key.split("/").some((part) => !part)) throw new TypeError("Invalid private object key");
    return getStorage(getFirebaseAdminApp()).bucket(this.bucketName).file(key);
  }
  async put(key: string, bytes: Uint8Array) {
    await this.file(key).save(Buffer.from(bytes), { resumable: false, validation: "crc32c", preconditionOpts: { ifGenerationMatch: 0 }, metadata: { contentType: "application/octet-stream", cacheControl: "private, no-store" } });
  }
  async read(key: string) { const [bytes] = await this.file(key).download({ validation: "crc32c" }); return new Uint8Array(bytes); }
  async delete(key: string) { await this.file(key).delete({ ignoreNotFound: true }); }
}

export function getPrivateStorage() {
  const mode = process.env.FIO_STORAGE_MODE ?? "local";
  if (mode === "firebase") {
    if (!process.env.FIREBASE_STORAGE_BUCKET) throw new Error("Private Firebase Storage bucket is required");
    return new FirebasePrivateStorage(process.env.FIREBASE_STORAGE_BUCKET);
  }
  if (mode !== "local") {
    throw new Error("The configured private storage adapter is unavailable");
  }
  if (process.env.NODE_ENV === "production" && process.env.FIO_ALLOW_LOCAL_STORAGE !== "true") {
    throw new Error("Local private storage is disabled in production");
  }
  storage ??= new LocalPrivateStorage();
  return storage;
}
