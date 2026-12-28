/**
 * Centralized engine runtime configuration.
 */

export const ENGINE_CONFIG = {
  title: 'ICEBOUND',
  subtitle: 'Extreme Ice Racing',
  version: '1.0.0',
  milestone: 'M10',

  loop: {
    /** Fixed simulation step in seconds (60 Hz) for deterministic future Rapier physics. */
    fixedDeltaSeconds: 1 / 60,
    /** Upper bound on real frame delta to prevent spiral-of-death after tab switches. */
    maxFrameDeltaSeconds: 0.1,
    /** Maximum fixed updates processed per rendered frame. */
    maxSubSteps: 5,
  },

  performance: {
    /** Sliding window size in frames for FPS / frame-time averaging. */
    sampleWindowSize: 90,
    /** Warmup duration before adaptive quality governor evaluates frame times. */
    adaptiveWarmupSeconds: 4.0,
    /** Evaluation cadence in seconds for adaptive quality adjustments. */
    adaptiveEvaluationIntervalSeconds: 2.5,
    /** Cooldown in seconds between consecutive automatic tier transitions. */
    adaptiveCooldownSeconds: 8.0,
    /** Consecutive bad evaluations required before lowering tier or dynamic scale. */
    downgradeStreakThreshold: 2,
    /** Consecutive good evaluations required before restoring dynamic scale. */
    upgradeStreakThreshold: 4,
    /** Dynamic resolution step adjustment. */
    dynamicScaleStep: 0.1,
    /** Minimum dynamic resolution multiplier before dropping a tier. */
    minDynamicScale: 0.75,
  },

  camera: {
    fov: 54,
    near: 0.4,
    far: 4200,
    initialPosition: [-152, 46, 178] as readonly [number, number, number],
    initialTarget: [24, 14, -36] as readonly [number, number, number],
    minDistance: 6,
    maxDistance: 560,
    minPolarAngle: 0.1,
    maxPolarAngle: Math.PI * 0.488,
    dampingFactor: 0.06,
  },

  assets: {
    ktx2TranscoderPath: '/basis/',
    maxConcurrentLoads: 4,
  },

  debug: {
    toggleKey: 'Backquote',
    panelOpenByDefault: true,
    exposeWindowHandle: true,
  },
} as const;
