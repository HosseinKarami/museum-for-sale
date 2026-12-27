// The building: a straight row of painted rooms you can see through, one exhibit in each.
// Position in the museum is a single number: -1 is the entrance hall, 0 the first room, and so on.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { HALL_WALL, LAST_WALL, type Exhibit } from './exhibits.ts';
import type { Relief } from './relief.ts';
import { mote, oak, plaster } from './surfaces.ts';

const ROOM = { width: 7.4, depth: 7.2, height: 4.5, wall: 0.5 };
const DOOR = { width: 2.5, height: 3.3 };
const STEP = ROOM.depth + ROOM.wall;
const PLINTH = { size: 0.62, height: 1.0 };
/** Exhibits stand beside the door, left and right in turn. */
const sideOf = (room: number) => (room % 2 ? -1 : 1);
const EXHIBIT_X = 2.3;
const FROM_WALL = 1.35;

/** The z of a room's near edge. Rooms run away from the visitor. */
const nearEdge = (room: number) => -room * STEP;

interface Room {
  group: THREE.Group;
  lamp: number;
  holder: THREE.Group;
  beam: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
}

export class Gallery {
  readonly #renderer: THREE.WebGLRenderer;
  readonly #scene = new THREE.Scene();
  readonly #camera = new THREE.PerspectiveCamera(40, 1, 0.1, 160);
  readonly #rooms: Room[] = [];
  readonly #lamps: THREE.SpotLight[] = [];
  readonly #floor: Reflector;
  readonly #exhibits: Exhibit[];
  readonly #frames: { mount: THREE.Group; light: THREE.Mesh; pool: THREE.MeshBasicMaterial }[] = [];
  readonly #dust: THREE.Points;
  readonly #plaster = plaster();
  #path!: { eye: THREE.CatmullRomCurve3; aim: THREE.CatmullRomCurve3 };
  #pointer = new THREE.Vector2();
  #lean = new THREE.Vector2();
  #portrait = false;
  #calm: boolean;

  constructor(canvas: HTMLCanvasElement, exhibits: Exhibit[], calm: boolean) {
    this.#exhibits = exhibits;
    this.#calm = calm;
    this.#renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.#renderer.toneMapping = THREE.NeutralToneMapping;
    this.#renderer.toneMappingExposure = 1.05;
    this.#renderer.shadowMap.enabled = true;
    this.#renderer.shadowMap.type = THREE.PCFShadowMap;
    this.#scene.background = new THREE.Color(LAST_WALL);
    this.#scene.add(new THREE.HemisphereLight(0xffffff, 0xcdb69c, 2.7));

    this.#buildRoom(-1, HALL_WALL, false);
    exhibits.forEach((exhibit, i) => this.#buildRoom(i, exhibit.wall, false));
    this.#buildRoom(exhibits.length, LAST_WALL, true);
    this.#buildFrames();
    this.#floor = this.#buildFloor();

    for (let i = 0; i < 2; i++) {
      const lamp = new THREE.SpotLight(0xfff1dc, 0, 9, 0.4, 0.8, 1.4);
      lamp.castShadow = true;
      lamp.shadow.mapSize.set(1024, 1024);
      lamp.shadow.camera.near = 0.6;
      lamp.shadow.camera.far = 8;
      lamp.shadow.bias = -0.0006;
      lamp.shadow.normalBias = 0.012;
      lamp.shadow.radius = 5;
      this.#lamps.push(lamp);
      this.#scene.add(lamp, lamp.target);
    }
    this.#dust = this.#buildDust();
    addEventListener('pointermove', (event) => event.pointerType === 'mouse' && this.#pointer.set(event.clientX / innerWidth - 0.5, event.clientY / innerHeight - 0.5));
    this.resize();
  }

  get rooms(): number {
    return this.#exhibits.length;
  }

  // ---- Building ----

  #paint(colour: string, shine = 0.94): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({ color: colour, vertexColors: true, roughness: shine, bumpMap: this.#plaster, bumpScale: 1.6 });
  }

  #buildRoom(room: number, colour: string, last: boolean): void {
    const group = new THREE.Group();
    const { width: w, depth: d, height: h, wall } = ROOM;
    const z0 = nearEdge(room);
    const z1 = z0 - d;
    const walls: THREE.BufferGeometry[] = [];
    const trims: THREE.BufferGeometry[] = [];
    const base = new THREE.Color(colour);

    // Light from above fades towards the floor and gathers dust in the corners.
    const shade = (geometry: THREE.BufferGeometry) => {
      const at = geometry.getAttribute('position');
      const colours = new Float32Array(at.count * 3);
      for (let i = 0; i < at.count; i++) {
        const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
        const up = y / h;
        const nearCorner = Math.min(1, (w / 2 - Math.abs(x)) / 0.9 + (Math.abs(x) > w / 2 - 0.01 ? Math.min(z0 - z, z - z1) / 0.9 : 0));
        const wash = 0.5 + 0.55 * Math.exp(-(((up - 0.8) / 0.42) ** 2));
        const v = wash * (0.72 + 0.28 * THREE.MathUtils.smoothstep(nearCorner, 0, 1)) * (0.8 + 0.2 * THREE.MathUtils.smoothstep(y, 0, 0.7));
        colours.set([v, v, v], i * 3);
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
      return geometry;
    };
    const flat = (width: number, height: number, x: number, y: number, z: number, turn = 0) => {
      const plane = new THREE.PlaneGeometry(width, height, Math.max(2, Math.round(width / 0.3)), Math.max(2, Math.round(height / 0.3)));
      const uv = plane.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * width) / 2.2, (uv.getY(i) * height) / 2.2);
      plane.rotateY(turn);
      plane.translate(x, y, z);
      walls.push(shade(plane));
    };
    const bar = (width: number, height: number, depth: number, x: number, y: number, z: number) => {
      const box = new THREE.BoxGeometry(width, height, depth, 1, Math.max(1, Math.round(height / 0.5)), 1);
      box.translate(x, y, z);
      trims.push(shade(box));
    };

    // Side walls, and the far wall with its door.
    const middle = (z0 + z1) / 2;
    flat(d, h, -w / 2, h / 2, middle, Math.PI / 2);
    flat(d, h, w / 2, h / 2, middle, -Math.PI / 2);
    const beside = (w - DOOR.width) / 2;
    if (last) flat(w, h, 0, h / 2, z1);
    else {
      flat(beside, h, -(DOOR.width + beside) / 2, h / 2, z1);
      flat(beside, h, (DOOR.width + beside) / 2, h / 2, z1);
      flat(DOOR.width, h - DOOR.height, 0, (h + DOOR.height) / 2, z1);
    }

    // Skirting, cornice and one big moulded panel on each side wall.
    for (const s of [-1, 1]) {
      const x = s * (w / 2);
      bar(0.05, 0.2, d, x - s * 0.025, 0.1, middle);
      bar(0.16, 0.08, d, x - s * 0.08, h - 0.04, middle);
      bar(0.09, 0.1, d, x - s * 0.045, h - 0.13, middle);
      const [low, high, inset] = [0.55, h - 0.55, 0.65];
      for (const y of [low, high]) bar(0.045, 0.06, d - inset * 2, x - s * 0.022, y, middle);
      for (const z of [z0 - inset, z1 + inset]) bar(0.045, high - low, 0.06, x - s * 0.022, (low + high) / 2, z);
      if (!last) bar(beside - 0.17, 0.2, 0.05, (s * (DOOR.width + beside + 0.17)) / 2, 0.1, z1 + 0.025);
    }
    if (last) bar(w, 0.2, 0.05, 0, 0.1, z1 + 0.025);
    bar(w, 0.08, 0.16, 0, h - 0.04, z1 + 0.08);
    bar(w, 0.1, 0.09, 0, h - 0.13, z1 + 0.045);

    if (!last) {
      // The door frame, in two steps, and the thickness of the wall.
      for (const [reach, out] of [[0.17, 0.05], [0.09, 0.085]] as const) {
        for (const s of [-1, 1]) bar(reach, DOOR.height + reach, out, s * (DOOR.width / 2 + reach / 2), (DOOR.height + reach) / 2, z1 + out / 2);
        bar(DOOR.width, reach, out, 0, DOOR.height + reach / 2, z1 + out / 2);
      }
      for (const s of [-1, 1]) bar(0.02, DOOR.height, wall, s * (DOOR.width / 2 + 0.01), DOOR.height / 2, z1 - wall / 2);
      bar(DOOR.width, 0.02, wall, 0, DOOR.height + 0.01, z1 - wall / 2);
    }

    const wallMesh = new THREE.Mesh(mergeGeometries(walls), this.#paint(colour));
    const trimMesh = new THREE.Mesh(mergeGeometries(trims), this.#paint(`#${base.clone().offsetHSL(0, 0, 0.03).getHexString()}`, 0.55));
    wallMesh.receiveShadow = trimMesh.receiveShadow = true;
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(w, STEP), new THREE.MeshStandardMaterial({ color: base.clone().lerp(new THREE.Color('#ffffff'), 0.35), roughness: 1, emissive: base, emissiveIntensity: 0.12 }));
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, h, z0 - STEP / 2);
    group.add(wallMesh, trimMesh, ceiling);

    const holder = new THREE.Group();
    const beam = this.#buildBeam();
    if (room >= 0 && !last) {
      const x = sideOf(room) * EXHIBIT_X;
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(PLINTH.size, PLINTH.height, PLINTH.size), new THREE.MeshStandardMaterial({ color: base.clone().offsetHSL(0, -0.04, base.getHSL({ h: 0, s: 0, l: 0 }).l > 0.5 ? -0.16 : -0.05), roughness: 0.7 }));
      plinth.position.set(x, PLINTH.height / 2, z1 + FROM_WALL);
      plinth.castShadow = plinth.receiveShadow = true;
      holder.position.set(x, PLINTH.height, z1 + FROM_WALL);
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.24, 20), new THREE.MeshStandardMaterial({ color: '#191919', roughness: 0.5 }));
      const from = this.#lampSpot(room);
      can.position.copy(from);
      can.lookAt(holder.position.x, PLINTH.height + 0.4, holder.position.z);
      can.rotateX(Math.PI / 2);
      beam.position.copy(from);
      beam.lookAt(holder.position.x, PLINTH.height + 0.4, holder.position.z);
      group.add(plinth, holder, can, beam);
    }
    this.#rooms.push({ group, lamp: 0, holder, beam });
    this.#scene.add(group);
  }

  #lampSpot(room: number): THREE.Vector3 {
    const side = sideOf(room);
    return new THREE.Vector3(side * (EXHIBIT_X - 1.05), ROOM.height - 0.16, nearEdge(room) - ROOM.depth + FROM_WALL + 2.0);
  }

  /** The visible shaft of light. */
  #buildBeam(): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
    const long = 4.4;
    const cone = new THREE.CylinderGeometry(0.05, 0.92, long, 40, 1, true);
    cone.translate(0, -long / 2, 0);
    cone.rotateX(-Math.PI / 2);
    return new THREE.Mesh(
      cone,
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        uniforms: { power: { value: 0 }, reach: { value: long } },
        vertexShader: 'varying float down; varying vec3 n; varying vec3 v; uniform float reach; void main(){ down = abs(position.z)/reach; vec4 p = modelViewMatrix*vec4(position,1.); v = normalize(-p.xyz); n = normalize(normalMatrix*normal); gl_Position = projectionMatrix*p; }',
        fragmentShader: 'varying float down; varying vec3 n; varying vec3 v; uniform float power; void main(){ float edge = pow(abs(dot(normalize(n), normalize(v))), 2.2); float a = edge*pow(1.-down, 1.6)*smoothstep(0., .04, down)*.17*power; gl_FragColor = vec4(vec3(1., .94, .84)*a, a); }',
      }),
    );
  }

  /** Oak that mirrors the rooms softly. The mirror is Reflector's; the wood takes light and shadow like everything else. */
  #buildFloor(): Reflector {
    const long = STEP * (this.#exhibits.length + 2);
    const floor = new Reflector(new THREE.PlaneGeometry(ROOM.width, long), { textureWidth: 512, textureHeight: 512, clipBias: 0.002, multisample: 0 });
    const blurred = floor.getRenderTarget().texture;
    blurred.generateMipmaps = true;
    blurred.minFilter = THREE.LinearMipmapLinearFilter;
    const matrix = (floor.material as THREE.ShaderMaterial).uniforms.textureMatrix!.value as THREE.Matrix4;
    const wood = oak();
    wood.repeat.set(ROOM.width / 1.5, long / 1.5);
    const material = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.7 });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.mirrorMap = { value: blurred };
      shader.uniforms.mirrorMatrix = { value: matrix };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 mirrorMatrix; varying vec4 mirrorUv;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nmirrorUv = mirrorMatrix * vec4(position, 1.);');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D mirrorMap; varying vec4 mirrorUv;')
        .replace(
          '#include <opaque_fragment>',
          `vec2 seen = mirrorUv.xy / mirrorUv.w;
          vec3 mirrored = vec3(0.);
          for (int i = 0; i < 9; i++) { float k = float(i - 4); mirrored += texture2D(mirrorMap, seen + vec2(sin(k*2.4)*.004, k*.0075), 2.2).rgb; }
          mirrored /= 9.;
          float skim = pow(1. - max(dot(normalize(vViewPosition), normalize(vNormal)), 0.), 2.6);
          float gloss = .75 + .5 * (diffuseColor.r - .22);
          outgoingLight = outgoingLight * (1. - skim*.5) + mirrored * (.1 + .62*skim) * gloss;
          #include <opaque_fragment>`,
        );
    };
    floor.material = material;
    floor.receiveShadow = true;
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = STEP - long / 2;
    this.#scene.add(floor);
    return floor;
  }

  #print(photo: HTMLImageElement, width: number, height: number): THREE.Mesh {
    const map = new THREE.Texture(photo);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    map.needsUpdate = true;
    const print = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({ map, color: '#a8a8a8', roughness: 0.8, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.56 }));
    print.position.z = 0.035;
    return print;
  }

  /** Three picture frames on the last wall, for things from the visitor's own year. */
  #buildFrames(): void {
    const z = nearEdge(this.#exhibits.length) - ROOM.depth;
    const glow = mote();
    for (let i = 0; i < 3; i++) {
      const mount = new THREE.Group();
      mount.position.set((i - 1) * 1.75, 1.95, z + 0.03);
      const pool = new THREE.MeshBasicMaterial({ map: glow, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, color: '#ffd98a' });
      const light = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 3), pool);
      light.position.set(mount.position.x, 2.15, z + 0.012);
      this.#frames.push({ mount, light, pool });
      this.#scene.add(light, mount);
      this.hang(i, null);
    }
  }

  #buildDust(): THREE.Points {
    const count = 70;
    const spots = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) spots.set([(Math.random() - 0.5) * 1.5, Math.random() * 2.6, (Math.random() - 0.5) * 1.5], i * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(spots, 3));
    const dust = new THREE.Points(geometry, new THREE.PointsMaterial({ map: mote(), size: 0.014, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, color: '#ffe9c8' }));
    this.#scene.add(dust);
    return dust;
  }

  // ---- Exhibits ----

  place(room: number, exhibit: Exhibit, relief: Relief): void {
    const { holder } = this.#rooms[room + 1]!;
    const { mesh, height } = relief;
    // The piece before it was sold, so this one takes over the plinth.
    holder.clear();
    if (exhibit.mount === 'stand') mesh.position.y = height / 2 - 0.008;
    else {
      const gap = 0.16;
      mesh.position.y = gap + height / 2;
      const brass = new THREE.MeshStandardMaterial({ color: '#b98a3e', roughness: 0.32, metalness: 0.55 });
      const reach = gap + height / 2 + relief.pinTop + height * 0.12;
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, reach, 12), brass);
      pin.position.set(0, reach / 2, exhibit.depth < 0.03 ? -0.02 : 0);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.08, 0.014, 36), brass);
      foot.position.y = 0.007;
      pin.castShadow = foot.castShadow = true;
      pin.receiveShadow = foot.receiveShadow = true;
      holder.add(pin, foot);
    }
    holder.add(mesh);
    holder.userData.mesh = mesh;
  }

  hang(index: number, photo: HTMLImageElement | null): void {
    const { mount } = this.#frames[index]!;
    for (const child of [...mount.children]) {
      const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      mesh.geometry.dispose();
      mesh.material.map?.dispose();
      mesh.material.dispose();
      mount.remove(child);
    }
    // Without a photo the frame still hangs there, empty.
    const ratio = photo ? photo.naturalWidth / photo.naturalHeight : [1.25, 0.76, 1.25][index]!;
    const [w, h] = ratio > 1 ? [1.12, 1.12 / ratio] : [1.12 * ratio, 1.12];
    const paper = { color: '#c9c3b8', roughness: 0.9, emissive: '#fff6e4', emissiveIntensity: 0.34 };
    const card = new THREE.Mesh(new THREE.BoxGeometry(w + 0.18, h + 0.18, 0.03), new THREE.MeshStandardMaterial(paper));
    card.position.z = 0.015;
    mount.add(card);
    if (photo) mount.add(this.#print(photo, w, h));
    const wood = new THREE.MeshStandardMaterial({ color: '#17130f', roughness: 0.45 });
    const edge = 0.05;
    for (const [bw, bh, x, y] of [[w + 0.18 + edge * 2, edge, 0, (h + 0.18 + edge) / 2], [w + 0.18 + edge * 2, edge, 0, -(h + 0.18 + edge) / 2], [edge, h + 0.18, (w + 0.18 + edge) / 2, 0], [edge, h + 0.18, -(w + 0.18 + edge) / 2, 0]] as const) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.07), wood.clone());
      side.position.set(x, y, 0.035);
      side.castShadow = true;
      mount.add(side);
    }
  }

  // ---- Walking ----

  resize(): void {
    const { clientWidth: w, clientHeight: h } = this.#renderer.domElement.parentElement!;
    this.#portrait = w / h < 0.9;
    this.#renderer.setPixelRatio(Math.min(devicePixelRatio, this.#portrait ? 2 : 1.75));
    this.#renderer.setSize(w, h, false);
    this.#floor.getRenderTarget().setSize(Math.min(1024, Math.round(w * 0.7)), Math.min(1024, Math.round(h * 0.7)));
    this.#camera.aspect = w / h;
    this.#camera.fov = this.#portrait ? 52 : 40;
    this.#camera.updateProjectionMatrix();
    this.#layPath();
    // Three in a row on a wide screen, two above one on a tall one.
    const fit = Math.min(1, w / h / 1.45);
    this.#frames.forEach(({ mount, light }, i) => {
      const [x, y, scale] = this.#portrait ? [[-0.66, 2.28], [0, 1.12], [0.66, 2.28]][i]!.concat(0.78) : [(i - 1) * 1.75 * fit, 1.95, fit];
      mount.position.set(x!, y!, mount.position.z);
      mount.scale.setScalar(scale!);
      light.position.set(x!, y! + 0.2 * scale!, light.position.z);
      light.scale.setScalar(scale!);
    });
  }

  /** Where the visitor stands and looks, room by room. Even points are exhibits, odd points are doors. */
  #layPath(): void {
    const eye: THREE.Vector3[] = [];
    const aim: THREE.Vector3[] = [];
    const tall = this.#portrait;
    const count = this.#exhibits.length;
    eye.push(new THREE.Vector3(0, 1.72, nearEdge(-1) - (tall ? 1.4 : 3.1)));
    aim.push(new THREE.Vector3(0, tall ? 0.6 : 0.7, nearEdge(0) - 8));
    for (let room = 0; room < count; room++) {
      const entry = nearEdge(room) + ROOM.wall / 2;
      const side = sideOf(room);
      const z = nearEdge(room) - ROOM.depth + FROM_WALL;
      eye.push(new THREE.Vector3(0, 1.66, entry));
      aim.push(new THREE.Vector3(side * 0.7, 1.45, z));
      if (tall) {
        eye.push(new THREE.Vector3(side * (EXHIBIT_X - 0.75), 1.6, z + 3.15));
        aim.push(new THREE.Vector3(side * EXHIBIT_X, 1.17, z));
      } else {
        eye.push(new THREE.Vector3(side * 0.62, 1.6, z + 3.35));
        aim.push(new THREE.Vector3(side * 1.22, 1.22, z));
      }
    }
    const end = nearEdge(count);
    eye.push(new THREE.Vector3(0, 1.66, end + ROOM.wall / 2));
    aim.push(new THREE.Vector3(0, 1.6, end - ROOM.depth));
    eye.push(new THREE.Vector3(0, 1.6, end - ROOM.depth + (tall ? 6.4 : 5.0)));
    aim.push(new THREE.Vector3(0, tall ? 1.2 : 1.35, end - ROOM.depth));
    this.#path = { eye: new THREE.CatmullRomCurve3(eye, false, 'catmullrom', 0.35), aim: new THREE.CatmullRomCurve3(aim, false, 'catmullrom', 0.35) };
  }

  /** Keeps the camera level and slides the picture up or down instead, like an architect's lens, so walls stay upright. */
  #look(eye: THREE.Vector3, aim: THREE.Vector3): void {
    const { clientWidth: w, clientHeight: h } = this.#renderer.domElement.parentElement!;
    const away = Math.hypot(aim.x - eye.x, aim.z - eye.z);
    const slide = (eye.y - aim.y) / away / (2 * Math.tan(THREE.MathUtils.degToRad(this.#camera.fov / 2)));
    this.#camera.position.copy(eye);
    this.#camera.lookAt(aim.x, eye.y, aim.z);
    this.#camera.setViewOffset(w, h, 0, slide * h, w, h);
  }

  /** Draws one frame. `where` runs from -1 (entrance) to the number of exhibits (the last room). */
  draw(where: number, seconds: number, passed: number): void {
    const count = this.#exhibits.length;
    const along = THREE.MathUtils.clamp((where + 1) / (count + 1), 0, 1);
    const eye = this.#path.eye.getPoint(along);
    const aim = this.#path.aim.getPoint(along);
    const ease = 1 - Math.exp(-passed * 4);
    this.#lean.lerp(this.#pointer, ease);
    if (!this.#calm) {
      eye.x += this.#lean.x * 0.5;
      eye.y -= this.#lean.y * 0.22;
    }
    this.#look(eye, aim);

    // A lamp comes on as you step through its door, and stays on behind you.
    this.#rooms.forEach((room, i) => {
      const index = i - 1;
      const wanted = where > index - 0.62 ? 1 : 0;
      room.lamp += (wanted - room.lamp) * (1 - Math.exp(-passed * (wanted ? 3.2 : 1.5)));
      room.beam.material.uniforms.power!.value = room.lamp;
      room.group.visible = index >= where - 1.6;
      const mesh = room.holder.userData.mesh as THREE.Object3D | undefined;
      if (mesh && room.group.visible) {
        // The object turns with the visitor a little, and sways, so its shape shows.
        const at = Math.atan2(eye.x - room.holder.position.x, eye.z - room.holder.position.z);
        mesh.rotation.y = THREE.MathUtils.clamp(at, -1.1, 1.1) * 0.8 + (this.#calm ? 0 : Math.sin(seconds * 0.55 + index) * 0.13);
      }
    });

    // Two real lamps follow the visitor: one for the nearest exhibit, one for the next.
    const nearest = THREE.MathUtils.clamp(Math.round(where), 0, count - 1);
    const other = THREE.MathUtils.clamp(where > nearest ? nearest + 1 : nearest - 1, 0, count - 1);
    // Even rooms always use the first lamp, so a lamp never jumps while it is lit.
    for (const room of new Set([nearest, other])) {
      const lamp = this.#lamps[room % 2]!;
      const holder = this.#rooms[room + 1]!.holder;
      lamp.position.copy(this.#lampSpot(room));
      lamp.target.position.set(holder.position.x, PLINTH.height + 0.42, holder.position.z);
      lamp.intensity = this.#rooms[room + 1]!.lamp * 82;
    }
    const last = this.#rooms[count + 1]!.lamp;
    for (const { pool } of this.#frames) pool.opacity = last * 0.5;
    this.#dust.position.copy(this.#rooms[nearest + 1]!.holder.position);
    this.#dust.rotation.y = seconds * 0.04;
    (this.#dust.material as THREE.PointsMaterial).opacity = this.#calm ? 0 : this.#rooms[nearest + 1]!.lamp * Math.max(0, 1 - Math.abs(where - nearest) * 2.2) * 0.5;

    this.#renderer.render(this.#scene, this.#camera);
  }
}
