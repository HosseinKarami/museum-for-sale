// Floor and wall surfaces, drawn here so nothing has to be downloaded.
import * as THREE from 'three';

function random(seed: number): () => number {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

function sheet(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return [canvas, canvas.getContext('2d')!];
}

function repeating(canvas: HTMLCanvasElement, colour: boolean): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 16;
  if (colour) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Herringbone oak. The tile repeats every 8 plank widths. */
export function oak(): THREE.CanvasTexture {
  const size = 1024;
  const [canvas, ctx] = sheet(size);
  const next = random(7);
  const plank = size / 8;
  const long = plank * 4;
  ctx.fillStyle = '#4a3020';
  ctx.fillRect(0, 0, size, size);
  const draw = (x: number, y: number, w: number, h: number) => {
    const tone = next();
    const hue = 24 + next() * 7;
    const light = 27 + tone * 13;
    for (const dx of [-size, 0, size]) {
      for (const dy of [-size, 0, size]) {
        if (x + dx > size || y + dy > size || x + dx + w < 0 || y + dy + h < 0) continue;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x + dx + 1, y + dy + 1, w - 2, h - 2);
        ctx.clip();
        ctx.fillStyle = `hsl(${hue} 42% ${light}%)`;
        ctx.fillRect(x + dx, y + dy, w, h);
        const grain = random(Math.round(x * 31 + y * 17 + 3) % 99991 || 5);
        for (let i = 0; i < 26; i++) {
          ctx.strokeStyle = `hsl(${hue - 4} 45% ${light + (grain() - 0.6) * 12}% / 0.4)`;
          ctx.lineWidth = 0.6 + grain() * 2;
          ctx.beginPath();
          const across = grain();
          const bend = (grain() - 0.5) * 9;
          if (w > h) {
            ctx.moveTo(x + dx, y + dy + across * h);
            ctx.bezierCurveTo(x + dx + w * 0.3, y + dy + across * h + bend, x + dx + w * 0.7, y + dy + across * h - bend, x + dx + w, y + dy + across * h);
          } else {
            ctx.moveTo(x + dx + across * w, y + dy);
            ctx.bezierCurveTo(x + dx + across * w + bend, y + dy + h * 0.3, x + dx + across * w - bend, y + dy + h * 0.7, x + dx + across * w, y + dy + h);
          }
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  };
  // Each step moves one plank along the diagonal, which gives the zigzag.
  for (let row = 0; row < 8; row++) {
    draw(row * plank, row * plank, long, plank);
    draw(row * plank, (row + 1) * plank, plank, long);
  }
  return repeating(canvas, true);
}

/** Faint brush marks and unevenness, so big painted walls don't look like plastic. */
export function plaster(): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = sheet(size);
  const next = random(21);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 2600; i++) {
    const shade = next() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgb(${shade} ${shade} ${shade} / ${0.012 + next() * 0.02})`;
    ctx.beginPath();
    ctx.ellipse(next() * size, next() * size, 4 + next() * 26, 2 + next() * 9, next() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  return repeating(canvas, false);
}

/** A soft round fade, for dust in the light. */
export function mote(): THREE.CanvasTexture {
  const [canvas, ctx] = sheet(64);
  const fade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, 'rgb(255 255 255 / 1)');
  fade.addColorStop(1, 'rgb(255 255 255 / 0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}
