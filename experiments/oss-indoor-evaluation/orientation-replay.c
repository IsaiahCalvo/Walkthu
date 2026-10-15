/* Streaming native-clock adapter harness for original MIT x-io Fusion.
 * Input rows: reset dt gx gy gz ax ay az mx my mz mag_eligible.
 * The Python caller owns causal joining, units and frame assumptions.
 */
#include "Fusion.h"
#include <stdio.h>

static void initialise(FusionAhrs *ahrs) {
    FusionAhrsInitialise(ahrs);
    FusionAhrsSettings settings = fusionAhrsDefaultSettings;
    settings.sampleRate = 20.0f;
    settings.convention = FusionConventionNwu;
    settings.gyroscopeRange = 0.0f; /* Unknown physical range; do not invent one. */
    settings.accelerationRejection = 10.0f;
    settings.magneticRejection = 10.0f;
    settings.rejectionTimeout = 5.0f;
    FusionAhrsSetSettings(ahrs, &settings);
}

static void output(FusionAhrs *ahrs) {
    FusionQuaternion q = FusionAhrsGetQuaternion(ahrs);
    FusionAhrsInternalStates s = FusionAhrsGetInternalStates(ahrs);
    FusionAhrsFlags f = FusionAhrsGetFlags(ahrs);
    printf(" %.9g %.9g %.9g %.9g %.9g %d %.9g %d %d %d %d",
           q.element.w, q.element.x, q.element.y, q.element.z,
           s.accelerationError, s.accelerometerIgnored,
           s.magneticError, s.magnetometerIgnored, f.startup,
           f.accelerationRecovery, f.magneticRecovery);
}

int main(void) {
    FusionAhrs inertial, magnetic;
    initialise(&inertial);
    initialise(&magnetic);
    int reset, mag_eligible;
    float dt, gx, gy, gz, ax, ay, az, mx, my, mz;
    while (scanf("%d %f %f %f %f %f %f %f %f %f %f %d",
                 &reset, &dt, &gx, &gy, &gz, &ax, &ay, &az,
                 &mx, &my, &mz, &mag_eligible) == 12) {
        if (reset) { initialise(&inertial); initialise(&magnetic); }
        FusionAhrsSetSamplePeriod(&inertial, dt);
        FusionAhrsSetSamplePeriod(&magnetic, dt);
        FusionVector gyro = {.axis = {.x = gx, .y = gy, .z = gz}};
        FusionVector accel = {.axis = {.x = ax, .y = ay, .z = az}};
        FusionVector mag = {.axis = {.x = mx, .y = my, .z = mz}};
        FusionAhrsUpdateNoMagnetometer(&inertial, gyro, accel);
        if (mag_eligible) FusionAhrsUpdate(&magnetic, gyro, accel, mag);
        else FusionAhrsUpdateNoMagnetometer(&magnetic, gyro, accel);
        output(&inertial);
        output(&magnetic);
        printf("\n");
    }
    return ferror(stdin) ? 1 : 0;
}
