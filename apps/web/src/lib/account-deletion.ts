import "server-only";

export type AccountDeletionResult =
  | { ok: true }
  | { ok: false; reason: string };

type AccountDeletionObject = {
  bucket_id: string;
  object_name: string;
};

type AccountDeletionAdmin = {
  rpc: (
    name: string,
    params: { p_user_id: string },
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
  storage: {
    from: (bucket: string) => {
      remove: (
        paths: string[],
      ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
    };
  };
  auth: {
    admin: {
      deleteUser: (
        userId: string,
      ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
    };
  };
};

const FAILURE_REASON =
  "Couldn’t delete account. Try again or contact support.";
const STORAGE_REMOVE_LIMIT = 1_000;
const MAX_STORAGE_PASSES = 3;

function storageObjects(data: unknown): AccountDeletionObject[] | null {
  if (!Array.isArray(data)) return null;
  const objects: AccountDeletionObject[] = [];
  for (const value of data) {
    if (!value || typeof value !== "object") return null;
    const bucketId = Reflect.get(value, "bucket_id");
    const objectName = Reflect.get(value, "object_name");
    if (
      typeof bucketId !== "string" ||
      bucketId.length === 0 ||
      typeof objectName !== "string" ||
      objectName.length === 0
    ) {
      return null;
    }
    objects.push({ bucket_id: bucketId, object_name: objectName });
  }
  return objects;
}

async function removeStorageObjects(
  admin: AccountDeletionAdmin,
  objects: AccountDeletionObject[],
) {
  const byBucket = new Map<string, Set<string>>();
  for (const object of objects) {
    const paths = byBucket.get(object.bucket_id) ?? new Set<string>();
    paths.add(object.object_name);
    byBucket.set(object.bucket_id, paths);
  }
  for (const [bucket, objectNames] of byBucket) {
    const paths = [...objectNames];
    for (let offset = 0; offset < paths.length; offset += STORAGE_REMOVE_LIMIT) {
      const result = await admin.storage
        .from(bucket)
        .remove(paths.slice(offset, offset + STORAGE_REMOVE_LIMIT));
      if (result.error) return false;
    }
  }
  return true;
}

export async function deletePreparedSupabaseAccount(input: {
  admin: AccountDeletionAdmin;
  userId: string;
}): Promise<AccountDeletionResult> {
  const prepared = await input.admin.rpc("prepare_account_deletion", {
    p_user_id: input.userId,
  });
  let pending = prepared.error ? null : storageObjects(prepared.data);
  if (!pending) return { ok: false, reason: FAILURE_REASON };

  for (let pass = 0; pass < MAX_STORAGE_PASSES; pass += 1) {
    if (!(await removeStorageObjects(input.admin, pending))) {
      return { ok: false, reason: FAILURE_REASON };
    }
    const verification = await input.admin.rpc(
      "list_account_deletion_owned_storage",
      { p_user_id: input.userId },
    );
    pending = verification.error ? null : storageObjects(verification.data);
    if (!pending) return { ok: false, reason: FAILURE_REASON };
    if (pending.length === 0) break;
  }

  if (pending.length > 0) {
    return { ok: false, reason: FAILURE_REASON };
  }
  const deletion = await input.admin.auth.admin.deleteUser(input.userId);
  if (deletion.error) return { ok: false, reason: FAILURE_REASON };

  const completion = await input.admin.rpc("complete_account_deletion", {
    p_user_id: input.userId,
  });
  if (completion.error) {
    console.error(
      "[account-deletion] completion marker failed after Auth deletion",
      { userId: input.userId },
    );
  }
  return { ok: true };
}
