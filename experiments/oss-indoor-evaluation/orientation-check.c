/* Finite synthetic evaluation harness; the estimator is upstream MIT Fusion.
 * Copyright and license remain in the downloaded, digest-verified upstream tree.
 * Input: gyro degrees/s, acceleration g, magnetic vector arbitrary consistent units.
 */
#include "Fusion.h"
#include <math.h>
#include <stdio.h>

static FusionAhrs initial(void) {
    FusionAhrs ahrs;
    FusionAhrsInitialise(&ahrs);
    FusionAhrsSettings settings = fusionAhrsDefaultSettings;
    settings.sampleRate = 100.0f;
    settings.magneticRejection = 10.0f;
    settings.rejectionTimeout = 5.0f;
    FusionAhrsSetSettings(&ahrs, &settings);
    FusionAhrsSkipStartup(&ahrs);
    return ahrs;
}

int main(void) {
    const FusionVector gravity = {.axis = {.z = 1.0f}};
    const FusionVector zero = FUSION_VECTOR_ZERO;
    const FusionVector north = {.axis = {.x = 1.0f}};
    const FusionVector disturbance = {.axis = {.y = 1.0f}};
    const FusionVector rotation = {.axis = {.z = 90.0f}};
    FusionAhrs stationary = initial();
    for (int i = 0; i < 1000; i++) {
        FusionAhrsUpdateNoMagnetometer(&stationary, zero, gravity);
    }
    FusionEuler still = FusionQuaternionToEuler(FusionAhrsGetQuaternion(&stationary));
    FusionAhrs turning = initial();
    for (int i = 0; i < 100; i++) {
        FusionAhrsUpdateNoMagnetometer(&turning, rotation, gravity);
    }
    FusionEuler turned = FusionQuaternionToEuler(FusionAhrsGetQuaternion(&turning));
    FusionAhrs magnetic = initial();
    for (int i = 0; i < 100; i++) FusionAhrsUpdate(&magnetic, zero, gravity, north);
    FusionAhrsUpdate(&magnetic, zero, gravity, disturbance);
    FusionAhrsInternalStates rejected = FusionAhrsGetInternalStates(&magnetic);
    FusionEuler disturbed = FusionQuaternionToEuler(FusionAhrsGetQuaternion(&magnetic));
    printf("{\"stationary_yaw_deg\":%.6f,\"rotation_yaw_deg\":%.6f,"
           "\"disturbed_yaw_deg\":%.6f,\"magnetic_error_deg\":%.6f,"
           "\"magnetometer_ignored\":%s}\n",
           still.angle.yaw, turned.angle.yaw, disturbed.angle.yaw,
           rejected.magneticError, rejected.magnetometerIgnored ? "true" : "false");
    return !(fabsf(still.angle.yaw) < 0.01f && fabsf(turned.angle.yaw - 90.0f) < 0.2f && rejected.magnetometerIgnored);
}
