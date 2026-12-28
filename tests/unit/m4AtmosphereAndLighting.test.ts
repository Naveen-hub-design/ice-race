import { describe, expect, it } from 'vitest';
import { ATMOSPHERE_PRESETS } from '@/config/environmentConfig';
import { getGraphicsProfile } from '@/config/graphicsProfiles';
import { GLSL_HEIGHT_FOG } from '@/rendering/shaders/heightFog.glsl';

describe('M4 Cinematic Lighting, Atmosphere & Environmental Rendering', () => {
  it('scales fog, god rays, mist layers, AO, and CSM distance monotonically across profiles', () => {
    const low = getGraphicsProfile('LOW');
    const med = getGraphicsProfile('MEDIUM');
    const high = getGraphicsProfile('HIGH');
    const ultra = getGraphicsProfile('ULTRA');

    expect(low.atmosphere.godRaySamples).toBe(0);
    expect(low.atmosphere.lakeMistLayers).toBe(0);
    expect(low.atmosphere.heightFogEnabled).toBe(false);
    expect(low.atmosphere.contactShadowsEnabled).toBe(false);

    expect(med.atmosphere.godRaySamples).toBeLessThan(high.atmosphere.godRaySamples);
    expect(high.atmosphere.godRaySamples).toBeLessThan(ultra.atmosphere.godRaySamples);

    expect(med.atmosphere.lakeMistLayers).toBeLessThan(high.atmosphere.lakeMistLayers);
    expect(high.atmosphere.lakeMistLayers).toBeLessThan(ultra.atmosphere.lakeMistLayers);

    expect(med.atmosphere.aoStrength).toBeLessThan(high.atmosphere.aoStrength);
    expect(high.atmosphere.aoStrength).toBeLessThan(ultra.atmosphere.aoStrength);

    expect(high.atmosphere.contactShadowsEnabled).toBe(true);
    expect(ultra.atmosphere.glacierFogEnabled).toBe(true);

    expect(med.shadows.shadowDistance).toBeLessThan(high.shadows.shadowDistance);
    expect(high.shadows.shadowDistance).toBeLessThan(ultra.shadows.shadowDistance);
  });

  it('defines complete M4 atmosphere parameters across all three lighting presets', () => {
    for (const id of ['golden-sunset', 'crisp-sunrise', 'polar-twilight'] as const) {
      const p = ATMOSPHERE_PRESETS[id];
      expect(p.heightFogFalloff).toBeGreaterThan(0);
      expect(p.godRayStrength).toBeGreaterThan(0);
      expect(p.sunScatterColor).toMatch(/^#[0-9a-f]{6}$/i);
      expect(p.mistTint).toMatch(/^#[0-9a-f]{6}$/i);
      expect(p.shadowSplitTint).toMatch(/^#[0-9a-f]{6}$/i);
      expect(p.highlightSplitTint).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('keeps analytical height-fog GLSL NaN-safe across horizontal and vertical rays', () => {
    expect(GLSL_HEIGHT_FOG).toContain('ib_heightFogAmount');
    expect(GLSL_HEIGHT_FOG).toContain('ib_heightFogColor');
    expect(GLSL_HEIGHT_FOG).toContain('abs(dy) < 0.01');
    expect(GLSL_HEIGHT_FOG).toContain('clamp(camH');
    expect(GLSL_HEIGHT_FOG).toContain('max(optical, 0.0)');
  });
});
