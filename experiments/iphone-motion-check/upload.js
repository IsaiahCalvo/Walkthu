import * as FileSystem from 'expo-file-system/legacy';
import * as Crypto from 'expo-crypto';
import { createUploader } from './upload-core';
import { inboxEndpoint, inboxPublishableKey } from './upload-config';

const pendingPath = `${FileSystem.documentDirectory}walkthu-pending-test.json`;
const temporaryPath = `${pendingPath}.tmp`;
const storage = {
  async load() {
    for (const path of [pendingPath, temporaryPath]) {
      const info = await FileSystem.getInfoAsync(path);
      if (info.exists) return JSON.parse(await FileSystem.readAsStringAsync(path));
    }
    return null;
  },
  async save(recording) {
    await FileSystem.writeAsStringAsync(temporaryPath, JSON.stringify(recording));
    // If termination interrupts replacement, load() recovers the durable temp file.
    await FileSystem.deleteAsync(pendingPath, { idempotent: true });
    await FileSystem.moveAsync({ from: temporaryPath, to: pendingPath });
  },
  async clear() {
    await FileSystem.deleteAsync(temporaryPath, { idempotent: true });
    await FileSystem.deleteAsync(pendingPath, { idempotent: true });
  },
};

const uploader = createUploader({ storage, fetchImpl: (...args) => fetch(...args), uuid: () => Crypto.randomUUID(), endpoint: inboxEndpoint, publishableKey: inboxPublishableKey });
export const { loadPendingRecording, persistPendingRecording, sendRecording } = uploader;
