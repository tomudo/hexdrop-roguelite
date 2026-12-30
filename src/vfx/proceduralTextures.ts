/**
 * PROCEDURAL ALCHEMICAL TEXTURE GENERATOR
 * ---------------------------------------
 * Generates 2x-supersampled metallic, crystalline, and radial-glow textures
 * on offscreen HTML5 canvases at startup so pegs, bumpers, sockets, orb glass
 * shells, aim runes, and VFX bursts have rich tactile shading instead of flat
 * plain circle primitives (0 kB extra bundle weight).
 */

import { Texture } from 'pixi.js';

export interface ProceduralTexturePack {
  glowHalo: Texture;
  shockwaveRing: Texture;
  starSpark: Texture;
  aimMote: Texture;
  pegNormal: Texture;
  pegCrit: Texture;
  pegRefresh: Texture;
  pegBomb: Texture;
  pegSocket: Texture;
  orbGlassShell: Texture;
  bumperCap: Texture;
  launcherRing: Texture;
  cauldronBubble: Texture;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to create 2D canvas context for procedural textures');
  }
  return [canvas, ctx];
}

function buildGlowHaloTexture(): Texture {
  const size = 128;
  const c = size * 0.5;
  const [canvas, ctx] = makeCanvas(size);
  const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  grad.addColorStop(0.22, 'rgba(255, 255, 255, 0.58)');
  grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.18)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return Texture.from(canvas);
}

function buildShockwaveRingTexture(): Texture {
  const size = 128;
  const c = size * 0.5;
  const [canvas, ctx] = makeCanvas(size);
  const grad = ctx.createRadialGradient(c, c, c * 0.35, c, c, c);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
  grad.addColorStop(0.58, 'rgba(255, 255, 255, 0.18)');
  grad.addColorStop(0.78, 'rgba(255, 255, 255, 0.95)');
  grad.addColorStop(0.9, 'rgba(255, 255, 255, 0.35)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(c, c, c, 0, Math.PI * 2);
  ctx.fill();
  return Texture.from(canvas);
}

function buildStarSparkTexture(): Texture {
  const size = 64;
  const c = size * 0.5;
  const [canvas, ctx] = makeCanvas(size);

  const glow = ctx.createRadialGradient(c, c, 0, c, c, c * 0.85);
  glow.addColorStop(0, 'rgba(255, 255, 255, 1)');
  glow.addColorStop(0.35, 'rgba(255, 255, 255, 0.45)');
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  // Elongated 4-point star flare (stretches along X for directional motion)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.beginPath();
  ctx.moveTo(size - 2, c);
  ctx.quadraticCurveTo(c + 5, c + 4, c, size * 0.78);
  ctx.quadraticCurveTo(c - 5, c + 4, 2, c);
  ctx.quadraticCurveTo(c - 5, c - 4, c, size * 0.22);
  ctx.quadraticCurveTo(c + 5, c - 4, size - 2, c);
  ctx.closePath();
  ctx.fill();

  return Texture.from(canvas);
}

function buildAimMoteTexture(): Texture {
  const size = 48;
  const c = size * 0.5;
  const [canvas, ctx] = makeCanvas(size);

  const aura = ctx.createRadialGradient(c, c, 0, c, c, c);
  aura.addColorStop(0, 'rgba(248, 240, 255, 0.95)');
  aura.addColorStop(0.4, 'rgba(196, 148, 255, 0.45)');
  aura.addColorStop(1, 'rgba(196, 148, 255, 0)');
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, size, size);

  // Faceted diamond core
  ctx.fillStyle = '#fff9ff';
  ctx.strokeStyle = '#c490ff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(c, c - 10);
  ctx.lineTo(c + 9, c);
  ctx.lineTo(c, c + 10);
  ctx.lineTo(c - 9, c);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  return Texture.from(canvas);
}

function drawGemPinBase(
  ctx: CanvasRenderingContext2D,
  size: number,
  rimLight: string,
  rimDark: string,
  gemHighlight: string,
  gemMid: string,
  gemDeep: string,
  rivetColor: string
): void {
  const c = size * 0.5;
  const outerR = size * 0.43;
  const gemR = size * 0.32;

  // Soft drop shadow
  const shadow = ctx.createRadialGradient(c, c + 3, gemR * 0.5, c, c + 3, outerR + 5);
  shadow.addColorStop(0, 'rgba(5, 2, 14, 0.78)');
  shadow.addColorStop(1, 'rgba(5, 2, 14, 0)');
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.arc(c, c + 3, outerR + 5, 0, Math.PI * 2);
  ctx.fill();

  // Brushed metallic bezel collar
  const bezel = ctx.createLinearGradient(c - outerR, c - outerR, c + outerR, c + outerR);
  bezel.addColorStop(0, rimLight);
  bezel.addColorStop(0.48, rimDark);
  bezel.addColorStop(1, '#1a102b');
  ctx.fillStyle = bezel;
  ctx.beginPath();
  ctx.arc(c, c, outerR, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = rimLight;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // 4 cardinal rivets on bezel
  for (let i = 0; i < 4; i++) {
    const ang = (Math.PI * 0.5) * i + Math.PI * 0.25;
    const rx = c + Math.cos(ang) * (outerR - 4.5);
    const ry = c + Math.sin(ang) * (outerR - 4.5);
    ctx.fillStyle = rivetColor;
    ctx.beginPath();
    ctx.arc(rx, ry, 2.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Recessed dark setting ring
  ctx.fillStyle = '#0e071c';
  ctx.beginPath();
  ctx.arc(c, c, gemR + 2.5, 0, Math.PI * 2);
  ctx.fill();

  // Spherical crystal dome
  const gemGrad = ctx.createRadialGradient(
    c - gemR * 0.34,
    c - gemR * 0.36,
    gemR * 0.06,
    c,
    c,
    gemR
  );
  gemGrad.addColorStop(0, gemHighlight);
  gemGrad.addColorStop(0.45, gemMid);
  gemGrad.addColorStop(1, gemDeep);
  ctx.fillStyle = gemGrad;
  ctx.beginPath();
  ctx.arc(c, c, gemR, 0, Math.PI * 2);
  ctx.fill();

  // Subtle hexagonal crystal facet lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i - Math.PI / 6;
    const px = c + Math.cos(a) * (gemR * 0.62);
    const py = c + Math.sin(a) * (gemR * 0.62);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();

  // Glossy top-left specular crescent
  ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.beginPath();
  ctx.ellipse(c - gemR * 0.32, c - gemR * 0.34, gemR * 0.28, gemR * 0.15, -Math.PI * 0.25, 0, Math.PI * 2);
  ctx.fill();

  // Bottom bounce-light arc
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(c, c, gemR * 0.82, Math.PI * 0.18, Math.PI * 0.82);
  ctx.stroke();
}

function buildNormalPegTexture(): Texture {
  const size = 96;
  const [canvas, ctx] = makeCanvas(size);
  drawGemPinBase(
    ctx,
    size,
    '#d8c3ff',
    '#6a4d9e',
    '#f6edff',
    '#966be0',
    '#351a69',
    '#efe3ff'
  );
  return Texture.from(canvas);
}

function buildCritPegTexture(): Texture {
  const size = 96;
  const c = size * 0.5;
  const [canvas, ctx] = makeCanvas(size);

  // 8-point golden sunburst crown spikes behind bezel
  ctx.fillStyle = '#ffdf6b';
  ctx.strokeStyle = '#b86b00';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  const spikes = 8;
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? size * 0.48 : size * 0.38;
    const a = (Math.PI * i) / spikes;
    const x = c + Math.cos(a) * r;
    const y = c + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  drawGemPinBase(
    ctx,
    size,
    '#fff4b8',
    '#c97e10',
    '#ffffff',
    '#ffbe24',
    '#7c3800',
    '#fff9d6'
  );

  // Central 4-point crit star emblem
  ctx.fillStyle = 'rgba(255, 252, 224, 0.9)';
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? 11 : 4.2;
    const a = (Math.PI * i) / 4;
    const x = c + Math.cos(a) * r;
    const y = c + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();

  return Texture.from(canvas);
}

function buildRefreshPegTexture(): Texture {
  const size = 96;
  const c = size * 0.5;
  const [canvas, ctx] = makeCanvas(size);
  drawGemPinBase(
    ctx,
    size,
    '#b8ffdf',
    '#1e8258',
    '#ecfff6',
    '#22e084',
    '#084c2e',
    '#d6ffec'
  );

  // Inner alchemical refresh cycle emblem
  ctx.strokeStyle = 'rgba(235, 255, 245, 0.88)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(c, c, 9.5, -Math.PI * 0.2, Math.PI * 0.95);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(c, c, 9.5, Math.PI * 0.8, Math.PI * 1.95);
  ctx.stroke();

  return Texture.from(canvas);
}

function buildBombPegTexture(): Texture {
  const size = 96;
  const c = size * 0.5 + 2;
  const cx = size * 0.5 - 2;
  const r = size * 0.36;
  const [canvas, ctx] = makeCanvas(size);

  // Drop shadow
  const shadow = ctx.createRadialGradient(cx, c + 4, r * 0.4, cx, c + 4, r + 8);
  shadow.addColorStop(0, 'rgba(8, 2, 14, 0.85)');
  shadow.addColorStop(1, 'rgba(8, 2, 14, 0)');
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.arc(cx, c + 4, r + 8, 0, Math.PI * 2);
  ctx.fill();

  // Brass fuse collar & burning spark at top-right
  ctx.save();
  ctx.translate(cx + r * 0.62, c - r * 0.62);
  ctx.rotate(Math.PI * 0.25);
  ctx.fillStyle = '#c8963e';
  ctx.strokeStyle = '#ffe299';
  ctx.lineWidth = 1.8;
  ctx.fillRect(-7, -8, 14, 10);
  ctx.strokeRect(-7, -8, 14, 10);
  ctx.restore();

  // Curved fuse cord
  ctx.strokeStyle = '#e0b872';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx + r * 0.72, c - r * 0.72);
  ctx.quadraticCurveTo(cx + r * 1.05, c - r * 1.1, cx + r * 0.92, c - r * 1.22);
  ctx.stroke();

  // Fuse spark glow
  const sx = cx + r * 0.92;
  const sy = c - r * 1.22;
  const sparkGrad = ctx.createRadialGradient(sx, sy, 0, sx, sy, 11);
  sparkGrad.addColorStop(0, '#ffffff');
  sparkGrad.addColorStop(0.4, '#ffae33');
  sparkGrad.addColorStop(1, 'rgba(255, 80, 40, 0)');
  ctx.fillStyle = sparkGrad;
  ctx.beginPath();
  ctx.arc(sx, sy, 11, 0, Math.PI * 2);
  ctx.fill();

  // Forged gunmetal iron shell
  const iron = ctx.createRadialGradient(cx - r * 0.35, c - r * 0.35, r * 0.1, cx, c, r);
  iron.addColorStop(0, '#78718a');
  iron.addColorStop(0.55, '#2d263b');
  iron.addColorStop(1, '#120d1c');
  ctx.fillStyle = iron;
  ctx.beginPath();
  ctx.arc(cx, c, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#ff6b7a';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Glowing molten magma core fissure
  const core = ctx.createRadialGradient(cx, c, 0, cx, c, r * 0.56);
  core.addColorStop(0, '#fff7bd');
  core.addColorStop(0.45, '#ff4d4d');
  core.addColorStop(1, 'rgba(180, 16, 40, 0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(cx, c, r * 0.56, 0, Math.PI * 2);
  ctx.fill();

  // Metallic highlight glint
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.34, c - r * 0.34, r * 0.22, r * 0.11, -Math.PI * 0.25, 0, Math.PI * 2);
  ctx.fill();

  return Texture.from(canvas);
}

function buildPegSocketTexture(): Texture {
  const size = 64;
  const c = size * 0.5;
  const r = size * 0.28;
  const [canvas, ctx] = makeCanvas(size);

  // Tarnished bronze socket ring
  ctx.fillStyle = '#24183b';
  ctx.strokeStyle = '#57407d';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(c, c, r + 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Sunken dark hole
  const hole = ctx.createRadialGradient(c, c + 1.5, 1, c, c, r);
  hole.addColorStop(0, '#070310');
  hole.addColorStop(1, '#1b1130');
  ctx.fillStyle = hole;
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.fill();

  // Faint dormant rune ember
  ctx.fillStyle = 'rgba(155, 122, 219, 0.45)';
  ctx.beginPath();
  ctx.arc(c, c, 2.5, 0, Math.PI * 2);
  ctx.fill();

  return Texture.from(canvas);
}

function buildOrbGlassShellTexture(): Texture {
  const size = 128;
  const c = size * 0.5;
  const r = size * 0.44;
  const [canvas, ctx] = makeCanvas(size);

  // Spherical inner rim shading + luminous outer glass edge
  const rim = ctx.createRadialGradient(c, c, r * 0.58, c, c, r);
  rim.addColorStop(0, 'rgba(255, 255, 255, 0)');
  rim.addColorStop(0.76, 'rgba(18, 8, 36, 0.24)');
  rim.addColorStop(0.93, 'rgba(255, 255, 255, 0.52)');
  rim.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.fill();

  // Crisp top-left curved glass reflection
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.beginPath();
  ctx.ellipse(c - r * 0.33, c - r * 0.35, r * 0.28, r * 0.14, -Math.PI * 0.25, 0, Math.PI * 2);
  ctx.fill();

  // Secondary pinpoint glint
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.beginPath();
  ctx.arc(c - r * 0.12, c - r * 0.52, r * 0.06, 0, Math.PI * 2);
  ctx.fill();

  return Texture.from(canvas);
}

function buildBumperCapTexture(): Texture {
  const size = 64;
  const [canvas, ctx] = makeCanvas(size);
  drawGemPinBase(
    ctx,
    size,
    '#ffe29e',
    '#8f6222',
    '#f7e8ff',
    '#b56cff',
    '#3d1766',
    '#fff0c2'
  );
  return Texture.from(canvas);
}

function buildLauncherRingTexture(): Texture {
  const size = 128;
  const c = size * 0.5;
  const [canvas, ctx] = makeCanvas(size);

  // Outer engraved astrolabe ring
  ctx.strokeStyle = 'rgba(226, 194, 117, 0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(c, c, 44, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(182, 132, 255, 0.65)';
  ctx.lineWidth = 1.8;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.arc(c, c, 36, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // 8 compass tick marks
  ctx.strokeStyle = '#ffe79e';
  ctx.lineWidth = 2;
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI / 4) * i;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * 40, c + Math.sin(a) * 40);
    ctx.lineTo(c + Math.cos(a) * 47, c + Math.sin(a) * 47);
    ctx.stroke();
  }

  // Downward (+Y) launch nozzle chevron (rotates with aim angle)
  ctx.fillStyle = '#ffe885';
  ctx.strokeStyle = '#361c00';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(c, c + 58);
  ctx.lineTo(c - 10, c + 41);
  ctx.lineTo(c, c + 45);
  ctx.lineTo(c + 10, c + 41);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  return Texture.from(canvas);
}

function buildCauldronBubbleTexture(): Texture {
  const size = 48;
  const c = size * 0.5;
  const r = size * 0.38;
  const [canvas, ctx] = makeCanvas(size);

  const grad = ctx.createRadialGradient(c - r * 0.25, c - r * 0.25, 1, c, c, r);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
  grad.addColorStop(0.65, 'rgba(255, 255, 255, 0.22)');
  grad.addColorStop(0.92, 'rgba(255, 255, 255, 0.78)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.fill();

  return Texture.from(canvas);
}

export function createProceduralTexturePack(): ProceduralTexturePack {
  return {
    glowHalo: buildGlowHaloTexture(),
    shockwaveRing: buildShockwaveRingTexture(),
    starSpark: buildStarSparkTexture(),
    aimMote: buildAimMoteTexture(),
    pegNormal: buildNormalPegTexture(),
    pegCrit: buildCritPegTexture(),
    pegRefresh: buildRefreshPegTexture(),
    pegBomb: buildBombPegTexture(),
    pegSocket: buildPegSocketTexture(),
    orbGlassShell: buildOrbGlassShellTexture(),
    bumperCap: buildBumperCapTexture(),
    launcherRing: buildLauncherRingTexture(),
    cauldronBubble: buildCauldronBubbleTexture(),
  };
}
