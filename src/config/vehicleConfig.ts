/**
 * Centralized physical tuning constants for the ICEBOUND APEX-X off-road rally truck.
 * Tuned for heavy, planted, exhilarating snow & ice handling at 60 Hz fixed timestep.
 */

export const VEHICLE_CONFIG = {
  name: 'APEX-X Arctic Rally Truck',
  massKg: 1650,

  chassis: {
    /** Physics collider box half-extents (m). Total size: 2.08m W × 1.18m H × 4.60m L. */
    halfWidth: 1.04,
    halfHeight: 0.59,
    halfLength: 2.30,
    /** Offset placing visual body snugly over the lowered center-of-mass collider. */
    visualOffsetY: -0.08,
    linearDamping: 0.08,
    angularDamping: 0.48,
  },

  wheels: {
    radius: 0.48,
    width: 0.34,
    /** Wheel hard-point offsets in chassis local space (X right, Y up, Z forward). */
    trackHalfWidth: 1.02,
    frontAxleZ: 1.48,
    rearAxleZ: -1.42,
    connectionY: -0.18,
    suspensionRestLength: 0.54,
    maxSuspensionTravel: 0.38,
    suspensionStiffness: 34.0,
    suspensionCompression: 4.8,
    suspensionRelaxation: 6.2,
  },

  drivetrain: {
    /** Total peak engine driving force (N) distributed AWD with slight rear bias. */
    maxEngineForce: 11200,
    maxReverseForce: 6200,
    frontTorqueSplit: 0.42,
    rearTorqueSplit: 0.58,
    maxBrakeImpulse: 48,
    handbrakeRearImpulse: 52,
    maxSpeedMps: 46, // ~165 km/h top speed on compacted snow
    maxReverseSpeedMps: 14,
    idleRpm: 1100,
    redlineRpm: 7400,
    gearRatios: [3.4, 2.3, 1.65, 1.24, 0.96, 0.78] as readonly number[],
  },

  steering: {
    maxLowSpeedRad: 0.54, // ~31 deg
    maxHighSpeedRad: 0.23, // ~13 deg
    steerResponseRate: 5.8,
    steerReturnRate: 7.4,
    counterSteerAssist: 0.24,
  },

  drift: {
    /** Lateral speed (m/s) threshold to classify active drift state. */
    minLateralSpeedMps: 1.75,
    minSpeedMps: 5.0,
    handbrakeRearSideFrictionScale: 0.32,
  },

  spawn: {
    /** Offset behind start/finish gantry along track tangent (m). */
    startOffsetMeters: -8.5,
    spawnClearanceY: 1.65,
  },

  recovery: {
    /** Chassis local-up Y dot product below which vehicle is treated as overturned/on side (~62.5° tilt). */
    tiltDotThreshold: 0.46,
    /** Speed threshold (m/s) below which a tilted vehicle counts toward stuck auto-recovery. */
    maxStuckSpeedMps: 14.0,
    /** Sustained overturned duration (s) before automatic recovery triggers. */
    autoRecoverDelaySeconds: 2.2,
    /** Show rollover warning prompt after this many seconds tilted (s). */
    promptDelaySeconds: 0.45,
    /** Minimum delay (s) between consecutive recovery activations. */
    cooldownSeconds: 0.85,
    /** Short post-recovery stabilization damping window (s) preventing immediate re-overturn. */
    stabilizationSeconds: 0.9,
    /** Clearance above highest raycasted terrain/track/lake surface at chassis + 4 wheel corners (m). */
    minSafeClearanceY: 1.16,
    /** Minimum horizontal margin from static obstacle colliders (m). */
    obstacleClearancePadding: 3.2,
    /** Minimum horizontal distance from active AI vehicles (m). */
    vehicleClearanceRadius: 5.4,
  },
} as const;
