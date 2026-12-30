/**
 * WEBGL2 HOLO / FOIL RARITY SHADER
 * --------------------------------
 * Applies an animated Balatro-style GLSL prismatic foil sweep across Rare and
 * Legendary draft cards using PixiJS v8 Filter + GlProgram.
 */

import { Container, Filter, GlProgram } from 'pixi.js';

const FOIL_VERTEX_GLSL = `
in vec2 aPosition;
out vec2 vTextureCoord;

uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

vec4 filterVertexPosition(void)
{
    vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
    position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
    position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
    return vec4(position, 0.0, 1.0);
}

vec2 filterTextureCoord(void)
{
    return aPosition * (uOutputFrame.zw * uInputSize.zw);
}

void main(void)
{
    gl_Position = filterVertexPosition();
    vTextureCoord = filterTextureCoord();
}
`;

const FOIL_FRAGMENT_GLSL = `
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform float uTime;
uniform float uIntensity;
uniform float uIsLegendary;

vec3 spectralPalette(float t)
{
    vec3 a = vec3(0.55, 0.52, 0.62);
    vec3 b = vec3(0.45, 0.42, 0.38);
    vec3 c = vec3(1.0, 1.0, 1.0);
    vec3 d = mix(vec3(0.10, 0.42, 0.78), vec3(0.00, 0.18, 0.42), uIsLegendary);
    return a + b * cos(6.28318 * (c * t + d));
}

void main(void)
{
    vec4 base = texture(uTexture, vTextureCoord);
    if (base.a <= 0.001) {
        finalColor = base;
        return;
    }

    // Diagonal foil coordinates across the card surface
    float diag = vTextureCoord.x * 1.15 + vTextureCoord.y * 0.65;
    float sweepPos = fract(uTime * 0.36);
    float sweepDist = abs(fract(diag - sweepPos + 0.5) - 0.5);

    // Twin specular foil bands + subtle holographic interference waves
    float primaryBand = smoothstep(0.16, 0.0, sweepDist);
    float secondaryBand = smoothstep(0.07, 0.0, abs(sweepDist - 0.19)) * 0.65;
    float ripple = 0.5 + 0.5 * sin((diag * 18.0) - uTime * 3.2);

    vec3 holoRgb = spectralPalette(diag * 2.2 - uTime * 0.45);
    vec3 goldTint = vec3(1.0, 0.86, 0.42);
    vec3 shimmerColor = mix(holoRgb, mix(holoRgb, goldTint, 0.48), uIsLegendary);

    float sheen = (primaryBand + secondaryBand + ripple * 0.14) * uIntensity * base.a;
    finalColor = vec4(base.rgb + shimmerColor * sheen, base.a);
}
`;

export interface FoilCardRig {
  container: Container;
  update: (elapsedSec: number) => void;
  destroy: () => void;
}

export function attachRarityFoilEffect(
  parent: Container,
  _width: number,
  _height: number,
  rarity: 'common' | 'rare' | 'legendary'
): FoilCardRig | null {
  if (rarity === 'common') {
    return null;
  }

  const phaseOffset = Math.random() * 6.28318;
  const foilFilter = new Filter({
    glProgram: GlProgram.from({
      vertex: FOIL_VERTEX_GLSL,
      fragment: FOIL_FRAGMENT_GLSL,
      name: 'hexdrop-holo-foil-filter',
    }),
    resources: {
      foilUniforms: {
        uTime: { value: phaseOffset, type: 'f32' },
        uIntensity: { value: rarity === 'legendary' ? 0.36 : 0.24, type: 'f32' },
        uIsLegendary: { value: rarity === 'legendary' ? 1.0 : 0.0, type: 'f32' },
      },
    },
  });

  parent.filters = [foilFilter];

  return {
    container: parent,
    update(elapsedSec: number) {
      const uniforms = (foilFilter.resources as Record<string, { uniforms: { uTime: number } }>)
        .foilUniforms?.uniforms;
      if (uniforms) {
        uniforms.uTime = elapsedSec + phaseOffset;
      }
    },
    destroy() {
      parent.filters = null;
      foilFilter.destroy();
    },
  };
}
