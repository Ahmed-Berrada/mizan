import * as THREE from 'three';

import { blendAt, phaseAt, POSES } from './curve';
import { BODY, MOVES, type Files, type Gear, type Move } from './files';

export interface Scene {
  /** Turns to an angle in degrees, 0 facing, 90 from his right, at once or smoothly. */
  turnTo: (degrees: number, atOnce?: boolean) => void;
  turnBy: (degrees: number) => void;
  setPlaying: (on: boolean) => void;
  setSpeed: (speed: number) => void;
  /** Stops at a moment of the movement, 0 to 1. */
  setPhase: (phase: number) => void;
  setGround: (colours: { back: string; floor: string }) => void;
  dispose: () => void;
}

/** Numbers written for one bone: a quaternion, then a place. */
const PER_BONE = 7;
const RADIANS = Math.PI / 180;
const FIELD = 26;

const steel = { color: '#B0B0AE', metalness: 0.55, roughness: 0.38 };
const plate = { color: '#191918', roughness: 0.55 };
const foam = { color: '#222221', roughness: 0.85 };
const cable = { color: '#CECDCA', roughness: 0.5 };
const frame = { color: '#62615F', metalness: 0.3, roughness: 0.55 };

function skinGeometry(file: ArrayBuffer): THREE.BufferGeometry {
  const { parts, low, high } = BODY;
  const count = parts.position[1] / 4;
  const packed = new Uint16Array(file, parts.position[0], count * 4);
  const position = new Float32Array(count * 3);
  for (let i = 0; i < count; i++)
    for (const k of [0, 1, 2] as const) position[i * 3 + k] = low[k] + ((high[k] - low[k]) * (packed[i * 4 + k] ?? 0)) / 65535;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(file, parts.uv[0], count * 2), 2, true));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(file, parts.normal[0], count * 4), 4, true));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(file, parts.bone[0], count * 4), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(file, parts.weight[0], count * 4), 4, true));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(file, parts.index[0], parts.index[1]), 1));
  return g;
}

/** How hard each spot of the skin works in this movement. */
function workTexture(picture: ImageBitmap, levels: Move['levels']): THREE.DataTexture {
  const size = picture.width;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  if (!pen) throw new Error('no 2D canvas');
  pen.drawImage(picture, 0, 0);
  const seen = pen.getImageData(0, 0, size, size).data;
  const shade = new Uint8Array(256);
  BODY.muscles.forEach((muscle, i) => {
    shade[i + 1] = [0, 45, 120, 255][levels[muscle] ?? 0] ?? 0;
  });
  const data = new Uint8Array(size * size);
  for (let i = 0; i < data.length; i++) data[i] = shade[seen[i * 4] ?? 0] ?? 0;
  const texture = new THREE.DataTexture(data, size, size, THREE.RedFormat);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

/** The skin, with the working muscles in orange. Tendons keep more of their own colour. */
function skinMaterial(map: THREE.Texture, work: THREE.DataTexture, effort: { value: number }): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.58, side: THREE.DoubleSide });
  const step = (1.6 / work.image.width).toFixed(8);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.work = { value: work };
    shader.uniforms.effort = effort;
    shader.fragmentShader = `uniform sampler2D work; uniform float effort;\n${shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      vec3 own = pow(diffuseColor.rgb, vec3(1. / 2.2));
      float amount = 0.;
      for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) amount += texture2D(work, vMapUv + vec2(i, j) * ${step}).r;
      float light = dot(own, vec3(.3, .5, .2));
      float tendon = smoothstep(.62, .80, own.g / max(own.r, .001));
      amount *= (.80 + .20 * effort) * (1. - .45 * tendon) / 25.;
      diffuseColor.rgb = pow(mix(own, min(vec3(1., .50, .13) * (.62 + .95 * light), 1.), amount), vec3(2.2));`,
    )}`;
  };
  return material;
}

/** A bar or a plate with softened edges, along the height. */
function barShape(length: number, radius: number): THREE.BufferGeometry {
  const edge = Math.min(radius * 0.22, length * 0.3, 0.008);
  const side = [new THREE.Vector2(0, -length / 2)];
  for (let i = 0; i <= 5; i++) {
    const a = (i / 5) * (Math.PI / 2);
    side.push(new THREE.Vector2(radius - edge + edge * Math.sin(a), -length / 2 + edge - edge * Math.cos(a)));
  }
  for (let i = 0; i <= 5; i++) {
    const a = (i / 5) * (Math.PI / 2);
    side.push(new THREE.Vector2(radius - edge + edge * Math.cos(a), length / 2 - edge + edge * Math.sin(a)));
  }
  side.push(new THREE.Vector2(0, length / 2));
  return new THREE.LatheGeometry(side, 44);
}

function padShape(width: number, height: number, depth: number): THREE.BufferGeometry {
  const r = Math.min(width, height, depth) * 0.32;
  const x = width / 2 - r;
  const y = height / 2 - r;
  const shape = new THREE.Shape();
  shape.absarc(x, y, r, 0, Math.PI / 2);
  shape.absarc(-x, y, r, Math.PI / 2, Math.PI);
  shape.absarc(-x, -y, r, Math.PI, Math.PI * 1.5);
  shape.absarc(x, -y, r, Math.PI * 1.5, Math.PI * 2);
  const inner = depth - 0.02;
  const g = new THREE.ExtrudeGeometry(shape, { depth: inner, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 3, curveSegments: 6 });
  return g.translate(0, 0, -inner / 2);
}

interface Piece {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  gear: Gear;
  length: number;
  /** A plate wide enough to hide him from the side. */
  wide: boolean;
}

const UP = new THREE.Vector3(0, 1, 0);

function place({ mesh, gear, length }: Piece, at: number[]) {
  const [ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0] = at;
  const from = new THREE.Vector3(ax, ay, az);
  const to = new THREE.Vector3(bx, by, bz);
  const along = to.clone().sub(from);
  const size = Math.max(along.length(), 1e-4);
  along.divideScalar(size);
  mesh.position.copy(from).add(to).multiplyScalar(0.5);
  if (gear.kind === 'bar') {
    mesh.quaternion.setFromUnitVectors(UP, along);
    mesh.scale.set(1, size / length, 1);
    return;
  }
  const across = Math.abs(along.x) > 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  across.addScaledVector(along, -across.dot(along)).normalize();
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, new THREE.Vector3().crossVectors(along, across), along));
}

function makePiece(gear: Gear): Piece {
  const first = gear.at[0] ?? [];
  const [ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0, size = 0.01, height = 0.05] = first;
  const length = Math.hypot(ax - bx, ay - by, az - bz);
  const wide = gear.kind === 'bar' && size > 0.1 && length < 0.1;
  const look = gear.kind === 'pad' ? foam : size <= 0.009 ? cable : size > 0.036 ? (length < 0.25 ? plate : foam) : size <= 0.019 ? steel : frame;
  const mesh = new THREE.Mesh(gear.kind === 'bar' ? barShape(length, size) : padShape(size, height, length), new THREE.MeshStandardMaterial({ ...look, transparent: wide }));
  mesh.castShadow = mesh.receiveShadow = true;
  const piece = { mesh, gear, length, wide };
  place(piece, first);
  return piece;
}

/** Draws one movement in `host` until disposed. Throws when the device can't draw in 3D. */
export function openScene(host: HTMLElement, name: string, files: Files, onLost: () => void): Scene {
  const move = MOVES[name];
  if (!move) throw new Error(`no movement ${name}`);
  const { moving, bones, pivots, fingers } = BODY;
  const poses = new Int16Array(files.moves, move.offset * 2, POSES * moving * PER_BONE);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);

  const scene = new THREE.Scene();
  const back = new THREE.Color();
  scene.background = back;
  const camera = new THREE.PerspectiveCamera(FIELD, 1, 0.1, 40);
  scene.add(new THREE.HemisphereLight('#ffffff', '#6a5a50', 1.7));
  // The lights turn with the camera: he reads as well from every side.
  const lights = new THREE.Group();
  const sun = new THREE.DirectionalLight('#fff4ea', 2.7);
  const rim = new THREE.DirectionalLight('#e6e2dc', 0.9);
  sun.position.set(-1.6, 3.2, 3);
  rim.position.set(3, 2, -2.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -1.6, right: 1.6, top: 1.9, bottom: -1.6, near: 0.5, far: 9 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.012;
  sun.shadow.radius = 5;
  lights.add(sun, sun.target, rim, rim.target);
  scene.add(lights);

  // He is described with the height along z.
  const world = new THREE.Group();
  world.rotation.x = -Math.PI / 2;
  scene.add(world);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.75, 72), new THREE.MeshStandardMaterial({ roughness: 1 }));
  floor.position.z = -0.002;
  floor.receiveShadow = true;
  world.add(floor);

  const effort = { value: 0 };
  const map = new THREE.Texture(files.skin);
  map.flipY = false;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  map.needsUpdate = true;
  const work = workTexture(files.muscles, move.levels);
  const skeleton = bones.map(() => {
    const bone = new THREE.Bone();
    bone.matrixAutoUpdate = bone.matrixWorldAutoUpdate = false;
    return bone;
  });
  // Fingers have no pivot of their own: they are placed from the hand.
  const toPivot = bones.map((_, i) => {
    const [x, y, z] = pivots[i] ?? [0, 0, 0];
    return new THREE.Matrix4().makeTranslation(-x, -y, -z);
  });
  const skin = new THREE.SkinnedMesh(skinGeometry(files.body), skinMaterial(map, work, effort));
  skin.frustumCulled = false;
  skin.castShadow = skin.receiveShadow = true;
  skin.bindMode = THREE.DetachedBindMode;
  skin.bind(new THREE.Skeleton(skeleton, toPivot), new THREE.Matrix4());
  skin.bindMatrixInverse.identity();
  world.add(skin);
  const closing = fingers.map((hand) => hand.map(([x, y, z, w, a, b, c]) => new THREE.Matrix4().compose(new THREE.Vector3(a, b, c), new THREE.Quaternion(x, y, z, w), new THREE.Vector3(1, 1, 1))));
  const hands = [bones.indexOf('gmain'), bones.indexOf('dmain')];
  const pieces = move.gear.map(makePiece);
  world.add(...pieces.map((p) => p.mesh));

  // The whole movement fits in the frame, so it never leaves it.
  const box = new THREE.Box3();
  for (let i = 0; i < poses.length; i += PER_BONE) box.expandByPoint(new THREE.Vector3(poses[i + 4], poses[i + 5], poses[i + 6]).multiplyScalar(1e-4));
  const top = box.max.z + 0.3;
  const bottom = Math.min(box.min.z - 0.1, 0);
  const middle = (box.min.y + box.max.y) / 2;
  const target = new THREE.Vector3(0, Math.max((top + bottom) / 2, 0.35), -middle);
  const tall = Math.max(0.62, (top - bottom) / 2 + 0.07);
  const broad = Math.max(0.55, Math.hypot(box.max.y - box.min.y, box.max.x - box.min.x) / 2 + 0.16);
  floor.position.y = middle;
  lights.position.copy(target);

  const turned = new THREE.Quaternion();
  const spot = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const pose = (phase: number) => {
    const { poses: around, shares } = blendAt(phase);
    const mix = (offset: number) => around.reduce((sum, p, k) => sum + (poses[p * moving * PER_BONE + offset] ?? 0) * (shares[k] ?? 0), 0);
    for (let b = 0; b < moving; b++) {
      const at = b * PER_BONE;
      turned.set(mix(at), mix(at + 1), mix(at + 2), mix(at + 3)).normalize();
      spot.set(mix(at + 4), mix(at + 5), mix(at + 6)).multiplyScalar(1e-4);
      skeleton[b]?.matrixWorld.compose(spot, turned, one);
    }
    closing.forEach((hand, side) => {
      const wrist = hands[side] ?? 0;
      const from = skeleton[wrist]?.matrixWorld;
      const home = toPivot[wrist];
      if (!from || !home) return;
      hand.forEach((close, j) => {
        const finger = skeleton[moving + side * hand.length + j]?.matrixWorld.copy(from).multiply(home);
        if (!move.open[side]) finger?.multiply(close);
      });
    });
    for (const piece of pieces) {
      const at = piece.gear.at;
      if (at.length > 1) place(piece, (at[0] ?? []).map((_, k) => around.reduce((sum, p, i) => sum + (at[p]?.[k] ?? 0) * (shares[i] ?? 0), 0)));
    }
    effort.value = 4 * phase * (1 - phase);
  };

  let angle = 0;
  let goal = 0;
  let playing = false;
  let speed = 1;
  let seconds = 0;
  let stopped = 0;
  let visible = true;
  let frameId = 0;
  let before = 0;

  const look = () => {
    const a = angle * RADIANS;
    const half = Math.tan((FIELD * Math.PI) / 360);
    const far = Math.max(tall / half, broad / half / camera.aspect) * 1.04 + 0.25;
    const TILT = 1.45;
    camera.position.set(target.x - far * Math.sin(TILT) * Math.sin(a), target.y + far * Math.cos(TILT), target.z + far * Math.sin(TILT) * Math.cos(a));
    camera.lookAt(target);
    lights.rotation.y = -a;
    // From the side, the nearer plate lets him show through.
    const side = -Math.sin(a);
    for (const { mesh, wide } of pieces) {
      if (!wide) continue;
      const hidden = mesh.position.x * side > 0 ? THREE.MathUtils.smoothstep(Math.abs(side), 0.55, 0.85) : 0;
      mesh.material.opacity = 1 - 0.8 * hidden;
      mesh.material.depthWrite = hidden < 0.1;
    }
  };
  const draw = (now: number) => {
    frameId = 0;
    const passed = Math.min((now - before) / 1000, 0.1);
    before = now;
    if (playing) seconds += passed * speed;
    if (Math.abs(goal - angle) > 0.05) angle += (goal - angle) * (1 - Math.exp(-passed * 9));
    else angle = goal;
    pose(playing ? phaseAt(seconds) : stopped);
    look();
    renderer.render(scene, camera);
    if (playing || angle !== goal) change();
  };
  /** One more image, if anyone can see it. */
  const change = () => {
    if (frameId || !visible || document.hidden) return;
    frameId = requestAnimationFrame(draw);
  };

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    // At once: a resized canvas is empty until drawn.
    look();
    renderer.render(scene, camera);
    change();
  };
  const sizes = new ResizeObserver(resize);
  sizes.observe(host);
  const sight = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? true;
    change();
  });
  sight.observe(host);
  document.addEventListener('visibilitychange', change);
  const lost = (e: Event) => {
    e.preventDefault();
    onLost();
  };
  canvas.addEventListener('webglcontextlost', lost);
  pose(0);

  return {
    turnTo: (degrees, atOnce) => {
      // By the shorter way round.
      goal = angle + THREE.MathUtils.euclideanModulo(degrees - angle + 180, 360) - 180;
      if (atOnce) angle = goal;
      change();
    },
    turnBy: (degrees) => {
      goal += degrees;
      change();
    },
    setPlaying: (on) => {
      if (playing && !on) stopped = phaseAt(seconds);
      playing = on;
      change();
    },
    setSpeed: (next) => {
      speed = next;
    },
    setPhase: (phase) => {
      stopped = phase;
      change();
    },
    setGround: (colours) => {
      back.set(colours.back);
      floor.material.color.set(colours.floor);
      change();
    },
    dispose: () => {
      cancelAnimationFrame(frameId);
      sizes.disconnect();
      sight.disconnect();
      document.removeEventListener('visibilitychange', change);
      canvas.removeEventListener('webglcontextlost', lost);
      for (const { geometry, material } of [skin, floor, ...pieces.map((p) => p.mesh)]) {
        geometry.dispose();
        material.dispose();
      }
      map.dispose();
      work.dispose();
      skin.skeleton.dispose();
      sun.shadow.dispose();
      renderer.dispose();
      // The browser allows few of them at a time: give it back now.
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
