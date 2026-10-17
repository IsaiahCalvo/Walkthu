// SPDX-License-Identifier: MIT
package org.walkthu.nativebasalt;
import java.nio.ByteBuffer;
/** Not mounted or auto-loaded. A future bound private-process Service must load
 * the verified extracted ELF and own one serial executor for its entire epoch.
 * These methods must not be exposed as arbitrary JS entry points or run on UI.
 * Model ownership does not attest a camera calibration or clock mapping. */
public final class NativeBatchV2 {
  private NativeBatchV2() {}
  public static native long create(String ownedParent0700, byte[] calibration, byte[] config, byte[] declarationUtf8);
  public static native byte[] creation(long owner);
  public static native byte[] submit(long owner, long sourceNs, long ordinal, int width, int height, int rowStride,
    ByteBuffer directGray, String captureId, boolean sourceValid, String sourceClock, String clockEpoch, String frameEpoch, long[] pairedGridSourceNs, double[] accelGyro);
  public static native byte[] pump(long owner, String sourceClock, String clockEpoch, String frameEpoch, long[] pairedGridSourceNs, double[] accelGyro);
  public static native byte[] close(long owner);
}
