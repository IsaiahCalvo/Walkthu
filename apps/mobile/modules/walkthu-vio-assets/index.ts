import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
export type VioAssetLease = Readonly<{
  status: 'available'|'unavailable'|'failed'; reason: string; owner: string;
  origin: string|null; manifestSha256: string|null; assetsVerified: boolean; algorithmConfigText: string|null;
  nativeQualified: false; metricPose: null;
}>;
type Module = { start(owner:string):Promise<VioAssetLease>; stop(owner:string):Promise<unknown> };
/** No socket, asset hash/read or permission request occurs on import. Actual start proves packaged assets. */
export function getVioAssetFactory():Module|null {
  if (Platform.OS!=='android')return null;
  return requireOptionalNativeModule<Module>('WalkthuVioAssets');
}
