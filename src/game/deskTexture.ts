import * as THREE from 'three';

export function createDeskTextures(
  maxAnisotropy: number,
  compactMobile = false
): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const width = compactMobile ? 1024 : 2048;
  const height = compactMobile ? 640 : 1280;
  const scale = compactMobile ? 0.5 : 1;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const rCtx = roughCanvas.getContext('2d')!;

  ctx.save();
  rCtx.save();
  ctx.scale(scale, scale);
  rCtx.scale(scale, scale);

  const logicalW = 2048;
  const logicalH = 1280;

  // Warm varnished Indian school bench teak planks
  const plankCount = 5;
  const plankH = logicalH / plankCount;
  const plankShades = ['#915125', '#9d592a', '#884a20', '#a35e2e', '#8e4e23'];

  for (let p = 0; p < plankCount; p++) {
    const y0 = p * plankH;
    const grad = ctx.createLinearGradient(0, y0, logicalW, y0 + plankH);
    grad.addColorStop(0, plankShades[p]);
    grad.addColorStop(0.5, '#ad6632');
    grad.addColorStop(1, plankShades[(p + 1) % plankCount]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, y0, logicalW, plankH);

    // Varnished glossy wood roughness (~0.35) so window light gleams across the desk
    rCtx.fillStyle = p % 2 === 0 ? '#5a5a5a' : '#646464';
    rCtx.fillRect(0, y0, logicalW, plankH);

    for (let i = 0; i < 200; i++) {
      const gy = y0 + Math.random() * plankH;
      const alpha = 0.045 + Math.random() * 0.085;
      ctx.strokeStyle =
        i % 3 === 0
          ? `rgba(42, 16, 4, ${alpha})`
          : `rgba(225, 152, 82, ${alpha * 0.72})`;
      ctx.lineWidth = 1 + Math.random() * 2.4;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      const cp1y = gy + (Math.random() - 0.5) * 18;
      const cp2y = gy + (Math.random() - 0.5) * 18;
      ctx.bezierCurveTo(
        logicalW * 0.33,
        cp1y,
        logicalW * 0.66,
        cp2y,
        logicalW,
        gy + (Math.random() - 0.5) * 10
      );
      ctx.stroke();

      rCtx.strokeStyle = `rgba(118,118,118,${alpha * 1.4})`;
      rCtx.lineWidth = 1.5;
      rCtx.beginPath();
      rCtx.moveTo(0, gy);
      rCtx.lineTo(logicalW, gy);
      rCtx.stroke();
    }

    if (p > 0) {
      ctx.fillStyle = 'rgba(28, 12, 3, 0.58)';
      ctx.fillRect(0, y0 - 2, logicalW, 4);
      rCtx.fillStyle = '#d4d4d4';
      rCtx.fillRect(0, y0 - 2, logicalW, 4);
    }
  }

  // Geometry compass circles & overlapping arcs (matching video frames 00:08–00:25)
  const circles = [
    { x: 560, y: 540, r: 245 },
    { x: 610, y: 580, r: 175 },
    { x: 1410, y: 690, r: 285 },
    { x: 1410, y: 690, r: 195 },
    { x: 1024, y: 510, r: 220 },
  ];
  circles.forEach((c) => {
    ctx.strokeStyle = 'rgba(242, 196, 142, 0.34)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
    ctx.stroke();

    rCtx.strokeStyle = 'rgba(225, 225, 225, 0.65)';
    rCtx.lineWidth = 2.6;
    rCtx.beginPath();
    rCtx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
    rCtx.stroke();
  });

  // Sharp ruler & divider scratches across the varnish
  for (let s = 0; s < 170; s++) {
    const sx = 60 + Math.random() * (logicalW - 120);
    const sy = 50 + Math.random() * (logicalH - 100);
    const len = 35 + Math.random() * 185;
    const ang = (Math.random() - 0.5) * 1.35;
    ctx.strokeStyle =
      s % 4 === 0 ? 'rgba(38, 15, 4, 0.38)' : 'rgba(238, 188, 134, 0.3)';
    ctx.lineWidth = 1 + Math.random() * 1.8;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
    ctx.stroke();

    rCtx.strokeStyle = 'rgba(218, 218, 218, 0.5)';
    rCtx.lineWidth = 1.6;
    rCtx.beginPath();
    rCtx.moveTo(sx, sy);
    rCtx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
    rCtx.stroke();
  }

  // Carved school desk graffiti (matching exact carvings seen in the video!)
  const carvings = [
    { text: 'SACHIN 180*', x: 740, y: 1015, size: 48, rot: -0.025 },
    { text: 'BUNTY', x: 1470, y: 890, size: 36, rot: 0.035 },
    { text: 'PEN WAR 2026', x: 1410, y: 195, size: 36, rot: -0.02 },
    { text: 'CLASS X-A', x: 260, y: 215, size: 32, rot: 0.02 },
    { text: 'KHUSHI + ROHIT', x: 820, y: 165, size: 34, rot: 0.01 },
    { text: 'CHOTU', x: 310, y: 980, size: 30, rot: -0.03 },
  ];

  carvings.forEach((item) => {
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.rot);
    ctx.font = `800 ${item.size}px "Barlow Condensed", sans-serif`;
    ctx.fillStyle = 'rgba(38, 14, 4, 0.52)';
    ctx.fillText(item.text, 2, 2);
    ctx.fillStyle = 'rgba(240, 192, 138, 0.42)';
    ctx.fillText(item.text, 0, 0);
    ctx.restore();

    rCtx.save();
    rCtx.translate(item.x, item.y);
    rCtx.rotate(item.rot);
    rCtx.font = `800 ${item.size}px "Barlow Condensed", sans-serif`;
    rCtx.fillStyle = 'rgba(235, 235, 235, 0.9)';
    rCtx.fillText(item.text, 0, 0);
    rCtx.restore();
  });

  // Ballpoint royal-blue ink stains & smudges (visible in frames 00:08–00:13)
  const stains = [
    { x: 540, y: 960, r: 28 },
    { x: 1380, y: 410, r: 16 },
    { x: 895, y: 615, r: 11 },
  ];
  stains.forEach((st) => {
    const g = ctx.createRadialGradient(st.x, st.y, 2, st.x, st.y, st.r);
    g.addColorStop(0, 'rgba(18, 44, 165, 0.72)');
    g.addColorStop(0.55, 'rgba(29, 78, 216, 0.4)');
    g.addColorStop(1, 'rgba(29, 78, 216, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
    ctx.fill();
  });

  const edgeGrad = ctx.createRadialGradient(
    logicalW * 0.5,
    logicalH * 0.5,
    logicalW * 0.25,
    logicalW * 0.5,
    logicalH * 0.5,
    logicalW * 0.65
  );
  edgeGrad.addColorStop(0, 'rgba(0,0,0,0)');
  edgeGrad.addColorStop(1, 'rgba(22, 9, 2, 0.28)');
  ctx.fillStyle = edgeGrad;
  ctx.fillRect(0, 0, logicalW, logicalH);

  ctx.restore();
  rCtx.restore();

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(roughCanvas);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, roughnessMap, bumpMap };
}

export function createChalkboardTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1b3828';
  ctx.fillRect(0, 0, 1024, 512);

  for (let i = 0; i < 36; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 512;
    const r = 30 + Math.random() * 80;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.045)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = 'rgba(240, 248, 240, 0.78)';
  ctx.font = '700 34px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('CLASS X-A · PEN FIGHT CHAMPIONSHIP', 70, 90);

  ctx.strokeStyle = 'rgba(240, 248, 240, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(70, 112);
  ctx.lineTo(720, 112);
  ctx.stroke();

  ctx.font = '500 24px "JetBrains Mono", monospace';
  ctx.fillStyle = 'rgba(235, 245, 235, 0.58)';
  ctx.fillText('F = m·a   |   τ = r × F', 70, 175);
  ctx.fillText('sin²θ + cos²θ = 1', 70, 225);
  ctx.fillText('2× TRIMAX = EXTREME RULES ONLY', 70, 300);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
  ctx.beginPath();
  ctx.arc(820, 270, 75, 0, Math.PI * 2);
  ctx.moveTo(745, 270);
  ctx.lineTo(895, 270);
  ctx.moveTo(820, 195);
  ctx.lineTo(820, 345);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createTrimaxGraphicTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0c1c36';
  ctx.fillRect(0, 0, 512, 256);

  ctx.fillStyle = '#f8fafc';
  for (let i = -2; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 110, 0);
    ctx.lineTo(i * 110 + 48, 0);
    ctx.lineTo(i * 110 + 18, 256);
    ctx.lineTo(i * 110 - 30, 256);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#2563eb';
  ctx.fillRect(0, 96, 512, 42);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(0, 138, 512, 14);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}
