// Turns a flat store photo into a solid object: cut along its outline, then blown up like a cushion (stones)
// or given an even thickness (slabs). The lamps in the room then light it and throw its shadow.
import * as THREE from 'three';
import type { Exhibit } from './exhibits.ts';
import { OUTLINES } from './outlines.ts';

/** Texture size along the longest side. */
const DETAIL = 1024;
/** Mesh squares along the longest side. */
const GRID = 132;

export interface Relief {
  mesh: THREE.Mesh;
  width: number;
  height: number;
  /** Lowest point of the shape above the pin, in metres from the middle. */
  pinTop: number;
}

const canvas = (width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const made = document.createElement('canvas');
  made.width = width;
  made.height = height;
  return [made, made.getContext('2d', { willReadFrequently: true })!];
};

const fileName = (url: string) => decodeURIComponent(new URL(url).pathname.split('/').pop()!);

export function loadPhoto(url: string, width: number): Promise<HTMLImageElement> {
  const sized = new URL(url);
  if (/cdn\.shopify\.com$/.test(sized.hostname) || sized.pathname.startsWith('/cdn/shop/')) sized.searchParams.set('width', String(width));
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    const timer = setTimeout(() => reject(new Error('Photo took too long')), 20_000);
    image.onload = () => (clearTimeout(timer), resolve(image));
    image.onerror = () => (clearTimeout(timer), reject(new Error('Photo failed')));
    image.src = sized.href;
  });
}

/** The traced outline, or the whole photo when the store has changed it since. */
function outlineOf(url: string): [number, number][][] {
  const known = OUTLINES[fileName(url)];
  if (!known) return [[[0, 0], [1, 0], [1, 1], [0, 1]]];
  return known.split('|').map((loop) => {
    const numbers = loop.split(' ').map((n) => Number(n) / 2000);
    return Array.from({ length: numbers.length / 2 }, (_, i) => [numbers[i * 2]!, numbers[i * 2 + 1]!] as [number, number]);
  });
}

export function buildRelief(photo: HTMLImageElement, url: string, exhibit: Pick<Exhibit, 'size' | 'depth' | 'shape' | 'relief' | 'glow'>): Relief {
  const loops = outlineOf(url);
  const xs = loops.flat().map((p) => p[0] * photo.naturalWidth);
  const ys = loops.flat().map((p) => p[1] * photo.naturalHeight);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min(DETAIL / Math.max(x1 - x0, y1 - y0), 2);
  const pad = 8;
  const W = Math.round((x1 - x0) * scale) + pad * 2;
  const H = Math.round((y1 - y0) * scale) + pad * 2;

  const path = new Path2D();
  for (const loop of loops) {
    loop.forEach(([x, y], i) => path[i ? 'lineTo' : 'moveTo']((x * photo.naturalWidth - x0) * scale + pad, (y * photo.naturalHeight - y0) * scale + pad));
    path.closePath();
  }

  // The shape in white on black. A thin black line pulls the edge in, past the photo's own blurry rim.
  const [mask, maskCtx] = canvas(W, H);
  maskCtx.fillRect(0, 0, W, H);
  maskCtx.fillStyle = '#fff';
  maskCtx.fill(path, 'evenodd');
  maskCtx.strokeStyle = '#000';
  maskCtx.lineWidth = 3 * Math.max(1, scale);
  maskCtx.lineJoin = 'round';
  maskCtx.stroke(path);

  // The photo, with its edge colours smeared outwards so no background shows along the rim.
  const [cut, cutCtx] = canvas(W, H);
  cutCtx.save();
  cutCtx.clip(path, 'evenodd');
  cutCtx.drawImage(photo, pad - x0 * scale, pad - y0 * scale, photo.naturalWidth * scale, photo.naturalHeight * scale);
  cutCtx.globalCompositeOperation = 'destination-out';
  cutCtx.lineWidth = 3 * Math.max(1, scale);
  cutCtx.stroke(path);
  cutCtx.restore();
  const [skin, skinCtx] = canvas(W, H);
  for (const reach of [10, 5, 2]) {
    for (let turn = 0; turn < 12; turn++) {
      const angle = (turn / 12) * Math.PI * 2;
      skinCtx.drawImage(cut, Math.cos(angle) * reach, Math.sin(angle) * reach);
    }
  }
  skinCtx.drawImage(cut, 0, 0);

  const long = Math.max(W, H);
  const metres = exhibit.size / long;
  if (exhibit.shape === 'slab') {
    const outline = loops.map((loop) => tidy(loop.map(([x, y]) => [((x * photo.naturalWidth - x0) * scale + pad) * metres, ((y * photo.naturalHeight - y0) * scale + pad) * metres]), exhibit.size));
    return block(outline, skin, W * metres, H * metres, exhibit);
  }
  const cols = Math.max(8, Math.round((W / long) * GRID));
  const rows = Math.max(8, Math.round((H / long) * GRID));
  const inside = shrink(mask, cols + 1, rows + 1);
  const bulge = cushion(inside, cols + 1, rows + 1);

  const [width, height] = [W * metres, H * metres];
  const deep = exhibit.size * exhibit.depth;
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (const side of [1, -1]) {
    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c <= cols; c++) {
        positions.push((c / cols - 0.5) * width, (0.5 - r / rows) * height, bulge[r * (cols + 1) + c]! * deep * side);
        uvs.push(c / cols, 1 - r / rows);
      }
    }
  }
  const back = (cols + 1) * (rows + 1);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const [b, d, e] = [a + 1, a + cols + 1, a + cols + 2];
      if (!inside[a] && !inside[b] && !inside[d] && !inside[e]) continue;
      index.push(a, d, b, b, d, e, back + a, back + b, back + d, back + b, back + e, back + d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();

  const alphaMap = new THREE.CanvasTexture(mask);
  alphaMap.anisotropy = 8;
  const material = surface(skin, exhibit);
  material.alphaMap = alphaMap;
  material.alphaTest = 0.5;
  material.alphaToCoverage = true;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  let lowest = rows;
  const middle = Math.round(cols / 2);
  while (lowest > 0 && inside[lowest * (cols + 1) + middle]! < 0.5) lowest--;
  return { mesh, width, height, pinTop: (0.5 - lowest / rows) * height };
}

function shrink(from: HTMLCanvasElement, width: number, height: number): Float32Array {
  // In halves, so thin parts are averaged rather than skipped.
  let [now, w, h] = [from, from.width, from.height];
  while (w > width * 2) {
    const [half, ctx] = canvas(Math.ceil(w / 2), Math.ceil(h / 2));
    ctx.drawImage(now, 0, 0, half.width, half.height);
    [now, w, h] = [half, half.width, half.height];
  }
  const [, ctx] = canvas(width, height);
  ctx.drawImage(now, 0, 0, width, height);
  const px = ctx.getImageData(0, 0, width, height).data;
  return Float32Array.from({ length: width * height }, (_, i) => px[i * 4]! / 255);
}

/** Height of a soap film pushed up inside the outline. Its square root is round at the rim, like a pebble. */
function cushion(inside: Float32Array, w: number, h: number): Float32Array {
  const film = new Float32Array(w * h);
  const sweep = 1.93;
  for (let round = 0; round < 220; round++) {
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (inside[i]! < 0.4) continue;
        const next = (film[i - 1]! + film[i + 1]! + film[i - w]! + film[i + w]! + 1) / 4;
        film[i]! += (next - film[i]!) * sweep;
      }
    }
  }
  const top = Math.max(1e-6, ...film);
  return film.map((v) => Math.sqrt(Math.max(0, v) / top));
}

type Point = [number, number];

/** Store photos already carry their own light, so the lamp only adds to it. */
function surface(skin: HTMLCanvasElement, exhibit: Pick<Exhibit, 'relief' | 'glow'>): THREE.MeshStandardMaterial {
  const map = new THREE.CanvasTexture(skin);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const material = new THREE.MeshStandardMaterial({ map, color: '#a6a6a6', roughness: 0.62, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.16 + (exhibit.glow ?? 0) });
  if (exhibit.relief) material.normalMap = new THREE.CanvasTexture(texture(skin, exhibit.relief));
  return material;
}

/** Straightens the small wobbles of a traced edge, then rounds the corners a little. */
export function tidy(loop: Point[], size: number): Point[] {
  const away = (p: Point, a: Point, b: Point) => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return length < 1e-9 ? Math.hypot(p[0] - a[0], p[1] - a[1]) : Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / length;
  };
  const simplify = (points: Point[]): Point[] => {
    let [most, at] = [0, 0];
    for (let i = 1; i < points.length - 1; i++) {
      const d = away(points[i]!, points[0]!, points.at(-1)!);
      if (d > most) [most, at] = [d, i];
    }
    return most > size * 0.011 ? [...simplify(points.slice(0, at + 1)).slice(0, -1), ...simplify(points.slice(at))] : [points[0]!, points.at(-1)!];
  };
  // Start from two far corners, so neither end of the loop is a point in the middle of an edge.
  const middle = [0, 1].map((k) => loop.reduce((sum, p) => sum + p[k]!, 0) / loop.length) as Point;
  const farthest = (from: Point) => loop.reduce((best, p, i) => (Math.hypot(p[0] - from[0], p[1] - from[1]) > Math.hypot(loop[best]![0] - from[0], loop[best]![1] - from[1]) ? i : best), 0);
  const first = farthest(middle);
  const turned = [...loop.slice(first), ...loop.slice(0, first)];
  const second = turned.reduce((best, p, i) => (Math.hypot(p[0] - turned[0]![0], p[1] - turned[0]![1]) > Math.hypot(turned[best]![0] - turned[0]![0], turned[best]![1] - turned[0]![1]) ? i : best), 0);
  const corners = [...simplify(turned.slice(0, second + 1)).slice(0, -1), ...simplify([...turned.slice(second), turned[0]!]).slice(0, -1)];
  return corners.flatMap((corner, i) => {
    const towards = (other: Point): Point => {
      const length = Math.hypot(other[0] - corner[0], other[1] - corner[1]);
      const step = Math.min(size * 0.018, length * 0.4) / length;
      return [corner[0] + (other[0] - corner[0]) * step, corner[1] + (other[1] - corner[1]) * step];
    };
    const from = towards(corners.at(i - 1)!);
    const to = towards(corners[(i + 1) % corners.length]!);
    return [0, 0.25, 0.5, 0.75, 1].map((t): Point => [0, 1].map((k) => (1 - t) ** 2 * from[k]! + 2 * t * (1 - t) * corner[k]! + t * t * to[k]!) as Point);
  });
}

/** Flat things: the outline pushed straight back, with softly rounded edges. */
function block(outline: Point[][], skin: HTMLCanvasElement, width: number, height: number, exhibit: Pick<Exhibit, 'size' | 'depth' | 'relief' | 'glow'>): Relief {
  const place = ([x, y]: Point) => new THREE.Vector2(x - width / 2, height / 2 - y);
  const area = (loop: Point[]) => Math.abs(THREE.ShapeUtils.area(loop.map(place)));
  const [largest, ...others] = [...outline].sort((a, b) => area(b) - area(a));
  const shape = new THREE.Shape(largest!.map(place));
  shape.holes = others.map((loop) => new THREE.Path(loop.map(place)));
  const deep = exhibit.size * exhibit.depth;
  const round = Math.min(deep * 0.3, exhibit.size * 0.012);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: deep - round * 2, bevelEnabled: true, bevelThickness: round, bevelSize: round, bevelOffset: -round - exhibit.size * 0.005, bevelSegments: 4, curveSegments: 1 });
  geometry.translate(0, 0, round - deep / 2);
  // The photo is laid on from the front. The sides take the colour of the nearest edge.
  const at = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i) / width + 0.5, at.getY(i) / height + 0.5);
  const front = surface(skin, exhibit);
  const sides = front.clone();
  sides.normalMap = null;
  const mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material[]>(geometry, [front, sides]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  geometry.computeBoundingBox();
  return { mesh, width, height, pinTop: geometry.boundingBox!.min.y };
}

/** Reads the photo's light and dark as bumps, so grooves catch the lamp. */
function texture(skin: HTMLCanvasElement, strength: number): HTMLCanvasElement {
  const w = Math.round(skin.width / 2);
  const h = Math.round(skin.height / 2);
  const [small, ctx] = canvas(w, h);
  ctx.drawImage(skin, 0, 0, w, h);
  const picture = ctx.getImageData(0, 0, w, h);
  const px = picture.data;
  const light = Float32Array.from({ length: w * h }, (_, i) => (px[i * 4]! * 0.3 + px[i * 4 + 1]! * 0.59 + px[i * 4 + 2]! * 0.11) / 255);
  const at = (x: number, y: number) => light[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))]!;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = at(x + 1, y) - at(x - 1, y) + (at(x + 1, y + 1) - at(x - 1, y + 1) + at(x + 1, y - 1) - at(x - 1, y - 1)) / 2;
      const dy = at(x, y + 1) - at(x, y - 1) + (at(x + 1, y + 1) - at(x + 1, y - 1) + at(x - 1, y + 1) - at(x - 1, y - 1)) / 2;
      const [nx, ny] = [-dx * strength, dy * strength];
      const length = Math.hypot(nx, ny, 1);
      const i = (y * w + x) * 4;
      px[i] = (nx / length / 2 + 0.5) * 255;
      px[i + 1] = (ny / length / 2 + 0.5) * 255;
      px[i + 2] = (1 / length / 2 + 0.5) * 255;
      px[i + 3] = 255;
    }
  }
  ctx.putImageData(picture, 0, 0);
  return small;
}
