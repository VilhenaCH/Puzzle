'use strict';

// Ajustes da sessão. Posição inicial e solução são dadas em graus.
const puzzle = {
  start: { pitch: 21, yaw: -14, roll: -6 },
  target: { pitch: -2, yaw: 20, roll: -8 },
  match: .84,
  holdMs: 400,
  ending: 'A trava cede. Do outro lado, ouve-se um bater de asas.',
};
const axes = [
  { key: 'pitch', label: 'Inclinar', name: 'inclinação' },
  { key: 'yaw', label: 'Girar', name: 'giro' },
  { key: 'roll', label: 'Rodar', name: 'rotação' },
];
const keymap = new Map([
  ['ArrowUp', ['pitch', -1]], ['ArrowDown', ['pitch', 1]],
  ['ArrowLeft', ['yaw', -1]], ['ArrowRight', ['yaw', 1]],
  ['q', ['roll', -1]], ['e', ['roll', 1]],
]);
const lightZ = 7.2;
const wallZ = -3.9;
const radians = Math.PI / 180;
const tau = Math.PI * 2;
const clamp = (value, low, high) => Math.max(low, Math.min(value, high));
const wrap = value => ((value + 180) % 360 + 360) % 360 - 180;
const byId = id => document.getElementById(id);

// O contorno da mariposa determina a posição dos vértices ao longo dos raios de luz.
const wing = [
  [.18, .56], [.48, .91], [.95, 1.20], [1.61, 1.43], [2.42, 1.45],
  [2.32, 1.14], [2.12, .82], [1.83, .56], [1.47, .33], [1.68, .19],
  [1.90, -.09], [1.77, -.39], [1.49, -.61], [1.14, -.71], [.83, -.68], [.47, -.49], [.19, -.22],
];
const outline = [
  ...wing,
  [.14, -.56], [0, -.91], [-.14, -.56],
  ...wing.slice().reverse().map(([x, y]) => [-x, y]),
  [-.29, .87], [-.52, 1.13], [-.42, 1.19], [-.22, 1.02], [-.10, .80],
  [0, .86], [.10, .80], [.22, 1.02], [.42, 1.19], [.52, 1.13], [.29, .87],
];

function cross(a, b, c) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function polygonPath(points) {
  const path = new Path2D();
  path.moveTo(...points[0]);
  for (const point of points.slice(1)) path.lineTo(...point);
  path.closePath();
  return path;
}

function triangulate(polygon) {
  const points = polygon.map((_, index) => index);
  const winding = Math.sign(polygon.reduce((sum, a, index) => {
    const b = polygon[(index + 1) % polygon.length];
    return sum + a[0] * b[1] - a[1] * b[0];
  }, 0));
  const triangles = [];
  while (points.length > 3) {
    const ear = points.findIndex((middle, index) => {
      const previous = points.at(index - 1), next = points[(index + 1) % points.length];
      const [a, b, c] = [polygon[previous], polygon[middle], polygon[next]];
      if (cross(a, b, c) * winding <= 1e-8) return false;
      return !points.some(vertex => {
        if (vertex === previous || vertex === middle || vertex === next) return false;
        const p = polygon[vertex];
        return cross(a, b, p) * winding >= 0 && cross(b, c, p) * winding >= 0 && cross(c, a, p) * winding >= 0;
      });
    });
    if (ear === -1) throw new Error('Contorno da mariposa inválido');
    triangles.push([points.at(ear - 1), points[ear], points[(ear + 1) % points.length]]);
    points.splice(ear, 1);
  }
  triangles.push(points);
  return triangles;
}

function vertexOnRay([x, y], z) {
  const ratio = (lightZ - z) / (lightZ - wallZ);
  return [x * ratio, y * ratio, z];
}

function makeMesh() {
  const depthAt = ([x, y]) => .63 * Math.sin(x * 1.84 + y * 3.1) + .34 * Math.sin(x * 4.6 - y * 2.3) + .22 * x;
  const depths = outline.map(depthAt);
  const front = outline.map((point, index) => vertexOnRay(point, depths[index]));
  const back = outline.map((point, index) => vertexOnRay(point, depths[index] - .30));
  const vertices = [...front, ...back];
  const count = outline.length;
  const faces = [];
  const add = (a, b, c, alloy, wear) => faces.push({ indices: [a, b, c], alloy, wear });
  for (const [index, [a, b, c]] of triangulate(outline).entries()) {
    const center = outline[a].map((value, axis) => (value + outline[b][axis] + outline[c][axis]) / 3);
    const area = Math.abs(cross(outline[a], outline[b], outline[c]));
    const ridge = Math.min(.52, Math.sqrt(area) * .55);
    const z = (depths[a] + depths[b] + depths[c]) / 3 + ridge;
    const peak = vertices.push(vertexOnRay(center, z)) - 1;
    add(a, b, peak, 0, index % 11);
    add(b, c, peak, index % 4 === 0 ? 1 : 0, (index + 3) % 11);
    add(c, a, peak, index % 3 === 0 ? 2 : 0, (index + 7) % 11);
    add(a + count, c + count, b + count, 2, (index + 2) % 11);
  }
  for (let index = 0; index < count; index++) {
    const next = (index + 1) % count;
    add(index, index + count, next, 1, index % 11);
    add(index + count, next + count, next, 1, index % 11);
  }
  return { vertices, faces };
}

function rotation(pitch, yaw, roll) {
  const cx = Math.cos(pitch), sx = Math.sin(pitch);
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cz = Math.cos(roll), sz = Math.sin(roll);
  return ([x, y, z]) => {
    const liftedY = y * cx - z * sx;
    const liftedZ = y * sx + z * cx;
    const turnedX = x * cy + liftedZ * sy;
    return [turnedX * cz - liftedY * sz, turnedX * sz + liftedY * cz, -x * sy + liftedZ * cy];
  };
}

function projectOnWall([x, y, z]) {
  const ratio = (lightZ - wallZ) / (lightZ - z);
  return [x * ratio, y * ratio];
}

function shadowPath(points) {
  const path = new Path2D();
  for (const { indices } of mesh.faces) {
    const [a, b, c] = indices.map(index => points[index]);
    path.moveTo(...a);
    path.lineTo(...(cross(a, b, c) >= 0 ? b : c));
    path.lineTo(...(cross(a, b, c) >= 0 ? c : b));
    path.closePath();
  }
  return path;
}

// A pontuação compara a área ocupada pela projeção com a do contorno de referência.
const mesh = makeMesh();
const guide = polygonPath(outline);
const mask = document.createElement('canvas');
mask.width = mask.height = 180;
const maskContext = mask.getContext('2d', { willReadFrequently: true });
function rasterize(path) {
  maskContext.setTransform(1, 0, 0, 1, 0, 0);
  maskContext.clearRect(0, 0, mask.width, mask.height);
  maskContext.setTransform(20, 0, 0, -20, mask.width / 2, mask.height / 2);
  maskContext.fill(path);
  return maskContext.getImageData(0, 0, mask.width, mask.height).data;
}
const reference = rasterize(guide);

function measure(path) {
  const current = rasterize(path);
  let intersection = 0;
  let union = 0;
  for (let index = 3; index < reference.length; index += 4) {
    intersection += Math.min(reference[index], current[index]);
    union += Math.max(reference[index], current[index]);
  }
  return intersection / union;
}

function projection(pose) {
  const turn = rotation(...axes.map(({ key }) => wrap(pose[key] - puzzle.target[key]) * radians));
  const vertices = mesh.vertices.map(turn);
  const shadow = shadowPath(vertices.map(projectOnWall));
  return { vertices, shadow, alignment: measure(shadow) };
}

const scene = byId('scene');
const room = byId('room');
const context = scene.getContext('2d', { alpha: false });
const scenery = document.createElement('canvas');
const sceneryContext = scenery.getContext('2d', { alpha: false });
const still = document.createElement('canvas');
const stillContext = still.getContext('2d', { alpha: false });
const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
const texture = new Image();
const beam = makeBeam();
let layout;
let sceneDirty = true;

function composition(width, height) {
  const vertical = width / height < 1.06;
  const close = width <= 720;
  const wall = vertical
    ? { x: width * .54, y: height * .315, scale: Math.min(width / 6.05, height / 10.8) }
    : { x: width * .68, y: height * .447, scale: Math.min(width / 13.5, height / 5.35) };
  const piece = vertical
    ? { x: width * .49, y: height * .60, scale: Math.min(width / 5.7, height / 10.2) }
    : { x: width * .295, y: height * .535, scale: Math.min(width / 10.1, height / 5.05) };
  const lamp = vertical ? { x: -width * .02, y: height * .76 } : { x: width * .073, y: height * .614 };
  piece.base = piece.y + piece.scale * (vertical ? 1.00 : 1.10);
  const promptY = Math.min(piece.base + piece.scale * .70, height - (close ? 116 : 94));
  const successY = Math.max(close ? 63 : 73, wall.y - wall.scale * (vertical ? 2.53 : 2.5));
  return { width, height, vertical, lamp, piece, wall, promptY, successY };
}

function pool(ctx, x, y, radiusX, radiusY, stops) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(radiusX, radiusY);
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  for (const [stop, color] of stops) light.addColorStop(stop, color);
  ctx.fillStyle = light;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

function paintRoom(ctx) {
  const { width, height, vertical, wall, lamp, piece } = layout;
  ctx.fillStyle = '#152021';
  ctx.fillRect(0, 0, width, height);
  if (texture.naturalWidth) {
    const scale = Math.max(width / texture.naturalWidth, height / texture.naturalHeight);
    const imageWidth = texture.naturalWidth * scale, imageHeight = texture.naturalHeight * scale;
    const offsetX = (width - imageWidth) * (vertical ? .64 : .50);
    ctx.drawImage(texture, offsetX, (height - imageHeight) * .48, imageWidth, imageHeight);
  }
  const radius = wall.scale * 3.6;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  pool(ctx, wall.x + wall.scale * .14, wall.y + wall.scale * .04, radius, radius * .83,
    [[0, '#c1a273a7'], [.41, '#ad8d61a2'], [.67, '#9d7c4865'], [.87, '#74573920'], [1, '#543c2600']]);
  pool(ctx, wall.x, wall.y, radius * .78, radius * .67,
    [[0, '#e5c49820'], [.77, '#bb976918'], [1, '#9e764400']]);
  pool(ctx, piece.x - piece.scale * .2, piece.y, piece.scale * 2.15, piece.scale * 1.5,
    [[0, '#769b922c'], [.52, '#668f831a'], [1, '#6b8c8100']]);
  paintBeam(ctx, radius);
  ctx.restore();

  const frame = ctx.createLinearGradient(0, 0, 0, height);
  frame.addColorStop(0, '#070c0d83');
  frame.addColorStop(.15, '#0c111216');
  frame.addColorStop(.66, '#0c111200');
  frame.addColorStop(.90, '#080d0ecb');
  frame.addColorStop(1, '#080d0ef9');
  ctx.fillStyle = frame;
  ctx.fillRect(0, 0, width, height);
  pool(ctx, lamp.x, lamp.y, piece.scale * .62, piece.scale * .42,
    [[0, '#e4c37c30'], [.32, '#e4c37c15'], [1, '#e4c37c00']]);
  paintLamp(ctx);
  paintPlinth(ctx);
}

function makeBeam() {
  const image = document.createElement('canvas');
  image.width = 156;
  image.height = 96;
  const ctx = image.getContext('2d');
  const field = ctx.createImageData(image.width, image.height);
  for (let x = 0; x < image.width; x++) {
    const t = x / (image.width - 1);
    const falloff = Math.pow(1 - t, .65) * (1 - Math.exp(-t * 80));
    for (let y = 0; y < image.height; y++) {
      const distance = Math.abs((y / (image.height - 1)) * 2 - 1);
      const spread = .026 + Math.pow(t, .92) * 1.17;
      const opacity = Math.max(0, Math.exp(-4.8 * (distance / spread) ** 2) - .03);
      const index = (y * image.width + x) * 4;
      field.data.set([247, 219, 164, 37 * falloff * opacity], index);
    }
  }
  ctx.putImageData(field, 0, 0);
  return image;
}

function paintBeam(ctx, radius) {
  const { lamp, wall, vertical } = layout;
  const direction = Math.atan2(wall.y - lamp.y, wall.x - lamp.x);
  const distance = Math.hypot(wall.x - lamp.x, wall.y - lamp.y);
  const spread = radius * (vertical ? .68 : .65);
  ctx.save();
  ctx.translate(lamp.x, lamp.y);
  ctx.rotate(direction);
  ctx.drawImage(beam, 0, -spread, distance * 1.25, spread * 2);
  ctx.restore();
}

function paintLamp(ctx) {
  const { lamp, wall, piece } = layout;
  const size = clamp(piece.scale * .14, 8, 19);
  ctx.save();
  ctx.translate(lamp.x, lamp.y);
  ctx.rotate(Math.atan2(wall.y - lamp.y, wall.x - lamp.x));
  ctx.scale(size, size);
  const shade = ctx.createLinearGradient(0, -1.1, 0, 1.4);
  shade.addColorStop(0, '#42423b');
  shade.addColorStop(.34, '#252a29');
  shade.addColorStop(1, '#0d1314');
  ctx.fillStyle = shade;
  ctx.fill(polygonPath([[-2.3,-.78], [-.66,-.79], [0,-.48], [0,.48], [-.66,.68], [-2.3,.68], [-2.62,.4], [-2.62,-.45]]));
  ctx.beginPath();
  ctx.ellipse(.02, 0, .13, .47, 0, 0, tau);
  ctx.fillStyle = '#fff0bf';
  ctx.shadowBlur = size * .72;
  ctx.shadowColor = '#f2b866';
  ctx.fill();
  ctx.restore();
}

function paintPlinth(ctx) {
  const { piece } = layout;
  ctx.save();
  ctx.translate(piece.x, piece.base);
  ctx.scale(piece.scale, piece.scale);
  pool(ctx, .07, .25, 1.65, .37, [[0, '#050909da'], [.56, '#070b0bc0'], [1, '#0a0e0e00']]);
  const metal = ctx.createLinearGradient(-1.16, 0, 1.16, .38);
  metal.addColorStop(0, '#111a19');
  metal.addColorStop(.27, '#34413c');
  metal.addColorStop(.52, '#25302b');
  metal.addColorStop(1, '#101714');
  ctx.beginPath();
  ctx.moveTo(-1.16, -.02);
  ctx.lineTo(-1.08, .22);
  ctx.ellipse(0, .22, 1.08, .22, 0, Math.PI, 0, true);
  ctx.lineTo(1.16, -.02);
  ctx.closePath();
  ctx.fillStyle = metal;
  ctx.fill();
  const slate = ctx.createLinearGradient(-1, -.2, 1, .16);
  slate.addColorStop(0, '#41504a');
  slate.addColorStop(.47, '#27342e');
  slate.addColorStop(1, '#151e1a');
  ctx.beginPath();
  ctx.ellipse(0, -.02, 1.16, .236, 0, 0, tau);
  ctx.fillStyle = slate;
  ctx.fill();
  if (texture.naturalWidth) {
    ctx.save();
    ctx.clip();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.globalAlpha = .56;
    ctx.drawImage(texture, 390, 400, 600, 170, -1.16, -.256, 2.32, .472);
    ctx.restore();
  }
  ctx.strokeStyle = '#b5bc994e';
  ctx.lineWidth = .012;
  ctx.beginPath();
  ctx.ellipse(0, -.02, 1.16, .236, 0, Math.PI * .16, Math.PI * .87);
  ctx.stroke();
  pool(ctx, 0, 0, .78, .132, [[0, '#080c0bbf'], [.56, '#0c151098'], [1, '#0c151000']]);
  ctx.restore();
}

function paintShadow(ctx, now) {
  const { wall, ratio } = layout;
  const { shadow } = visible;
  const flare = solved && !motion.matches ? Math.max(0, 1 - (now - solvedAt) / 1250) : 0;
  ctx.save();
  ctx.translate(wall.x, wall.y);
  ctx.scale(wall.scale, -wall.scale);
  ctx.shadowColor = '#21141190';
  ctx.shadowBlur = (layout.vertical ? 5 : 9) * ratio;
  ctx.fillStyle = '#1e1a16b9';
  ctx.fill(shadow);
  ctx.shadowBlur = 0;
  ctx.lineJoin = 'round';
  ctx.lineWidth = (solved ? 1.7 : 1.35) / wall.scale;
  ctx.setLineDash(solved ? [] : [3.4 / wall.scale, 4.1 / wall.scale]);
  if (solved) {
    ctx.shadowColor = '#f9ca80';
    ctx.shadowBlur = (7 + 17 * flare) * ratio;
    ctx.strokeStyle = `rgba(254, 224, 169, ${.79 + flare * .2})`;
  } else {
    ctx.strokeStyle = visible.alignment >= .73 ? '#ffe8baef' : '#f5e1b8bf';
  }
  ctx.stroke(guide);
  ctx.restore();
}

const view = rotation(-.18, .22, -.05);
const metals = [[119, 135, 132], [113, 106, 89], [91, 103, 104]];

function lightOnFace([a, b, c], alloy, wear) {
  const u = b.map((value, index) => value - a[index]);
  const v = c.map((value, index) => value - a[index]);
  const normal = [u[1]*v[2] - u[2]*v[1], u[2]*v[0] - u[0]*v[2], u[0]*v[1] - u[1]*v[0]];
  const magnitude = Math.hypot(...normal) || 1;
  const [nx, ny, nz] = normal.map(value => value * (normal[2] < 0 ? -1 : 1) / magnitude);
  const key = Math.max(0, -.59*nx + .66*ny + .47*nz);
  const ambient = Math.max(0, .89*nx + .16*ny + .28*nz);
  const specular = Math.pow(Math.max(0, -.31*nx + .40*ny + .86*nz), 11);
  return metals[alloy].map((value, index) => Math.round(
    value * (.31 + .95 * key + wear * .016) + [94, 85, 65][index] * specular + [17, 32, 36][index] * ambient,
  ));
}

function paintPiece(ctx) {
  const { piece } = layout;
  const points = visible.vertices.map(view);
  const screen = points.map(([x,y,z]) => {
    const perspective = 7.8 / (7.8 - z);
    return [piece.x + x * piece.scale * perspective, piece.y - y * piece.scale * perspective];
  });
  const faces = mesh.faces.map(face => ({
    face,
    depth: face.indices.reduce((sum, index) => sum + points[index][2], 0),
  })).sort((a, b) => a.depth - b.depth);
  for (const { face } of faces) {
    const corners = face.indices.map(index => screen[index]);
    const [a, , c] = corners;
    const area = Math.abs(cross(...corners));
    if (area < .1) continue;
    const [r,g,b] = lightOnFace(face.indices.map(index => points[index]), face.alloy, face.wear);
    const glint = ctx.createLinearGradient(a[0], a[1], c[0], c[1]);
    glint.addColorStop(0, `rgb(${r + 17},${g + 15},${b + 10})`);
    glint.addColorStop(.41, `rgb(${r + 6},${g + 6},${b + 4})`);
    glint.addColorStop(1, `rgb(${r - 17},${g - 15},${b - 12})`);
    const path = polygonPath(corners);
    ctx.fillStyle = glint;
    ctx.fill(path);
    ctx.strokeStyle = `rgba(${r + 19},${g + 19},${b + 13},.5)`;
    ctx.lineWidth = .62;
    ctx.stroke(path);
  }
}

let seed = 7163;
const random = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
const dust = Array.from({ length: 33 }, () => ({
  depth: random(), across: random() * 2 - 1, phase: random() * tau, size: .27 + random() * 1.17, pace: .06 + random() * .16,
}));

function paintDust(now) {
  const ctx = context;
  const { wall, lamp, vertical } = layout;
  const t = motion.matches ? 0 : now / 1000;
  for (const speck of dust) {
    const distance = .13 + speck.depth * .94;
    const x = lamp.x + (wall.x - lamp.x) * distance + Math.sin(speck.phase + t * speck.pace) * 11;
    const y = lamp.y + (wall.y - lamp.y) * distance + speck.across * wall.scale * distance * (vertical ? 1.67 : 2.22)
      + Math.cos(speck.phase + t * speck.pace) * 8;
    const alpha = .12 + (.52 + .48 * Math.sin(t * speck.pace * 4 + speck.phase)) * .34;
    ctx.fillStyle = `rgba(235,212,172,${alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, speck.size, 0, tau);
    ctx.fill();
  }
}

function resize() {
  const rect = scene.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  layout = { ...composition(rect.width, rect.height), ratio };
  for (const canvas of [scene, scenery, still]) {
    canvas.width = Math.round(rect.width * ratio);
    canvas.height = Math.round(rect.height * ratio);
  }
  sceneryContext.setTransform(ratio, 0, 0, ratio, 0, 0);
  paintRoom(sceneryContext);
  room.style.setProperty('--piece-x', `${layout.piece.x}px`);
  room.style.setProperty('--prompt-y', `${layout.promptY}px`);
  room.style.setProperty('--wall-x', `${layout.wall.x}px`);
  room.style.setProperty('--success-y', `${layout.successY}px`);
  sceneDirty = true;
  requestFrame();
}

function draw(now) {
  if (!layout) return;
  if (sceneDirty) {
    stillContext.setTransform(1, 0, 0, 1, 0, 0);
    stillContext.drawImage(scenery, 0, 0);
    stillContext.setTransform(layout.ratio, 0, 0, layout.ratio, 0, 0);
    paintShadow(stillContext, now);
    paintPiece(stillContext);
    sceneDirty = false;
  }
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.drawImage(still, 0, 0);
  context.setTransform(layout.ratio, 0, 0, layout.ratio, 0, 0);
  paintDust(now);
}

const controls = byId('controls');
const hint = byId('hint');
const hintToggle = byId('hint-toggle');
const reveal = byId('reveal');
const prompt = byId('prompt');
const angleButtons = new Map();
const requested = { ...puzzle.start };
const pose = { ...requested };
let visible = projection(pose);
let hintEnabled = false;
let suggestedButton;
let solved = false;
let solvedAt = 0;
let heldSince = null;
let frameId = null;
let previousFrame = 0;
let lastDraw = -Infinity;
let lastPercent = -1;
let drag = null;

for (const { key, label, name } of axes) {
  const axis = document.createElement('div');
  axis.className = 'axis';
  const text = document.createElement('span');
  text.textContent = label;
  const buttons = [-1, 1].map(direction => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = direction < 0 ? '−' : '+';
    button.setAttribute('aria-label', `${direction < 0 ? 'Diminuir' : 'Aumentar'} ${name}`);
    button.addEventListener('click', event => nudge(key, direction, event.shiftKey));
    angleButtons.set(`${key}:${direction}`, button);
    return button;
  });
  axis.append(buttons[0], text, buttons[1]);
  controls.append(axis);
}
byId('reveal-copy').textContent = puzzle.ending;

function requestFrame() {
  if (frameId === null) frameId = requestAnimationFrame(runFrame);
}

function runFrame(now) {
  frameId = null;
  const elapsed = previousFrame ? clamp(now - previousFrame, 4, 50) : 16;
  previousFrame = now;
  let moved = false;
  let animating = false;
  for (const { key } of axes) {
    const difference = wrap(requested[key] - pose[key]);
    if (!difference) continue;
    const smoothing = 1 - Math.exp(-elapsed / (drag ? 26 : 44));
    pose[key] = motion.matches || Math.abs(difference) < .14 ? requested[key] : wrap(pose[key] + difference * smoothing);
    moved = true;
    animating ||= pose[key] !== requested[key];
  }
  if (moved) {
    visible = projection(pose);
    sceneDirty = true;
  }

  const atRest = axes.every(({ key }) => Math.abs(wrap(requested[key] - pose[key])) < .7);
  const wasHolding = heldSince !== null;
  if (!solved && visible.alignment >= puzzle.match && atRest) {
    heldSince ??= now;
    if (now - heldSince >= puzzle.holdMs) finish(now);
  } else {
    heldSince = null;
  }
  if (hintEnabled && wasHolding !== (heldSince !== null)) updateHint();
  if (solved && now - solvedAt < 1300 && !motion.matches) sceneDirty = true;
  syncMeter();
  if (moved || sceneDirty || now - lastDraw > 32 || motion.matches) {
    draw(now);
    lastDraw = now;
  }
  if (animating || heldSince !== null || (!motion.matches && !document.hidden)) requestFrame();
}

function syncMeter() {
  const percent = solved ? 100 : Math.min(99, Math.round(visible.alignment * 100));
  if (percent !== lastPercent) {
    byId('percentage').textContent = `${percent}%`;
    byId('meter').setAttribute('aria-valuenow', percent);
    byId('fill').style.transform = `scaleX(${percent / 100})`;
    lastPercent = percent;
  }
  room.classList.toggle('aligned', heldSince !== null);
}

function finish(now) {
  solved = true;
  solvedAt = now;
  heldSince = null;
  Object.assign(requested, puzzle.target);
  if (motion.matches) {
    Object.assign(pose, puzzle.target);
    visible = projection(pose);
  }
  sceneDirty = true;
  for (const button of angleButtons.values()) button.disabled = true;
  scene.setAttribute('aria-disabled', 'true');
  hintToggle.disabled = true;
  hint.hidden = true;
  reveal.hidden = false;
  reveal.focus({ preventScroll: true });
  byId('announcement').textContent = 'Enigma resolvido.';
  playSound('success');
}

function reset() {
  solved = false;
  heldSince = null;
  drag = null;
  scene.classList.remove('dragging');
  Object.assign(pose, puzzle.start);
  Object.assign(requested, puzzle.start);
  visible = projection(pose);
  sceneDirty = true;
  for (const button of angleButtons.values()) button.disabled = false;
  hintToggle.disabled = false;
  scene.removeAttribute('aria-disabled');
  prompt.classList.remove('dismissed');
  byId('announcement').textContent = 'Enigma reiniciado.';
  reveal.hidden = true;
  updateHint();
  lastDraw = -Infinity;
  requestFrame();
}

function updateHint() {
  hint.hidden = !hintEnabled || solved;
  suggestedButton?.classList.remove('suggested');
  suggestedButton = undefined;
  if (hint.hidden) return;
  if (heldSince !== null) {
    hint.textContent = 'Segure a peça nessa posição.';
    return;
  }
  const errors = axes.map(axis => ({ ...axis, delta: wrap(puzzle.target[axis.key] - requested[axis.key]) }));
  const { key, label, delta } = errors.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0];
  const direction = Math.sign(delta);
  const message = direction ? `Em ${label.toLowerCase()}, use ${direction > 0 ? '+' : '−'}.` : 'Segure a peça nessa posição.';
  if (message !== hint.textContent) hint.textContent = message;
  suggestedButton = angleButtons.get(`${key}:${direction}`);
  suggestedButton?.classList.add('suggested');
}

function adjust(delta) {
  if (solved) return;
  for (const [key, amount] of Object.entries(delta)) requested[key] = wrap(requested[key] + amount);
  heldSince = null;
  prompt.classList.add('dismissed');
  updateHint();
  requestFrame();
}

function nudge(axis, direction, fine) {
  const step = fine ? 1 : visible.alignment > .66 ? 2 : 4;
  adjust({ [axis]: step * direction });
}

scene.addEventListener('pointerdown', event => {
  if (drag || solved || event.button !== 0) return;
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  scene.setPointerCapture(event.pointerId);
  scene.classList.add('dragging');
});
scene.addEventListener('pointermove', event => {
  if (!drag || drag.id !== event.pointerId || solved) return;
  const gain = (visible.alignment > .67 ? .36 : .60) * (event.shiftKey ? .34 : 1);
  const dx = (event.clientX - drag.x) * gain;
  const dy = (event.clientY - drag.y) * gain;
  drag.x = event.clientX;
  drag.y = event.clientY;
  if (dx || dy) adjust(event.shiftKey ? { roll: dx } : { yaw: dx, pitch: dy });
});
scene.addEventListener('lostpointercapture', event => {
  if (drag?.id !== event.pointerId) return;
  drag = null;
  scene.classList.remove('dragging');
});
window.addEventListener('keydown', event => {
  if (solved || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
  const command = keymap.get(event.key) || keymap.get(event.key.toLowerCase());
  if (!command) return;
  event.preventDefault();
  nudge(...command, event.shiftKey);
});
hintToggle.addEventListener('click', () => {
  hintEnabled = !hintEnabled;
  hintToggle.setAttribute('aria-pressed', hintEnabled);
  updateHint();
});
byId('reset').addEventListener('click', reset);

let audio;
let sonic = false;
byId('sound').addEventListener('click', async event => {
  const button = event.currentTarget;
  if (!sonic) {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    audio ??= new Audio();
    try { await audio.resume(); } catch { return; }
  }
  sonic = !sonic;
  button.setAttribute('aria-pressed', sonic);
  button.title = sonic ? 'Desativar som' : 'Ativar som';
  byId('sound-waves').setAttribute('d', sonic ? 'M15 9a4.5 4.5 0 0 1 0 6m3-8a7.5 7.5 0 0 1 0 10' : 'm16 10 4 4m0-4-4 4');
  if (sonic) playSound('activate');
});

function playSound(kind) {
  if (!sonic || audio?.state !== 'running') return;
  const notes = kind === 'success' ? [82.4, 123.47, 185, 246.94] : [185];
  notes.forEach((frequency, index) => {
    const start = audio.currentTime + index * .095;
    const length = kind === 'success' ? .76 : .16;
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    tone.type = index ? 'sine' : 'triangle';
    tone.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(.095 / (index + 1), start + .025);
    gain.gain.exponentialRampToValueAtTime(.0001, start + length);
    tone.connect(gain).connect(audio.destination);
    tone.start(start);
    tone.stop(start + length + .02);
  });
}

texture.addEventListener('load', resize);
texture.src = 'assets/camara.webp';
if ('ResizeObserver' in window) new ResizeObserver(resize).observe(room);
window.addEventListener('resize', resize);
motion.addEventListener('change', requestFrame);
document.addEventListener('visibilitychange', requestFrame);
resize();
