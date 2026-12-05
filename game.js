'use strict';

const storageKey = 'camara-de-sombras.fase.v2';
const holdMs = 420;
const ending = 'A sombra revela uma casa. O telefone toca uma vez e a passagem se abre.';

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

function cross(a, b, c) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function polygonPath(points, path = new Path2D()) {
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
    if (ear === -1) throw new Error('Contorno da peça inválido');
    triangles.push([points.at(ear - 1), points[ear], points[(ear + 1) % points.length]]);
    points.splice(ear, 1);
  }
  triangles.push(points);
  return triangles;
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

function shadowPath(mesh, points) {
  const paths = [];
  let path;
  let count = 0;
  for (const { indices } of mesh.faces) {
    const [a, b, c] = indices.map(index => points[index]);
    if (cross(a, b, c) <= 1e-8) continue;
    // Desenha lotes opacos para unir a sobreposição de centenas de faces finas.
    if (count++ % 48 === 0) {
      path = new Path2D();
      paths.push(path);
    }
    path.moveTo(...a);
    path.lineTo(...b);
    path.lineTo(...c);
    path.closePath();
  }
  return paths;
}

// Máscaras em duas resoluções dão um gabarito fiel sem pesar no arrasto.
const playMask = makeMask(184, 24);
const guideMask = makeMask(400, 61);
const displayMask = makeMask(480, 56, false);
const stages = new Map();

function makeMask(size, scale, readOften = true) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return { canvas, size, scale, ctx: canvas.getContext('2d', { willReadFrequently: readOften }) };
}

function fillMask({ ctx, size, scale }, paths) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, size, size);
  ctx.setTransform(scale, 0, 0, -scale, size / 2, size / 2);
  ctx.fillStyle = ctx.strokeStyle = '#241c16';
  ctx.lineWidth = .52 / scale;
  ctx.lineJoin = 'round';
  for (const path of paths) {
    ctx.fill(path);
    ctx.stroke(path);
  }
}

function rasterize(mask, paths) {
  fillMask(mask, paths);
  const { ctx, size } = mask;
  return ctx.getImageData(0, 0, size, size).data;
}

// O perímetro vem da união das faces, inclusive nas aberturas por onde a luz passa.
function traceGuide(path) {
  const { size, scale } = guideMask;
  const stride = size + 1;
  const data = rasterize(guideMask, path);
  const occupied = (x, y) => x >= 0 && y >= 0 && x < size && y < size && data[4 * (y * size + x) + 3] > 127;
  const edges = new Map();
  function edge(start, end) {
    if (!edges.has(start)) edges.set(start, []);
    edges.get(start).push(end);
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!occupied(x, y)) continue;
      const a = y * stride + x;
      if (!occupied(x, y - 1)) edge(a, a + 1);
      if (!occupied(x + 1, y)) edge(a + 1, a + stride + 1);
      if (!occupied(x, y + 1)) edge(a + stride + 1, a + stride);
      if (!occupied(x - 1, y)) edge(a + stride, a);
    }
  }
  const border = new Path2D();
  while (edges.size) {
    const start = edges.keys().next().value;
    let cursor = start;
    const ring = [];
    do {
      ring.push([cursor % stride, Math.floor(cursor / stride)]);
      const options = edges.get(cursor);
      if (!options) break;
      const end = options.pop();
      if (!options.length) edges.delete(cursor);
      cursor = end;
    } while (cursor !== start);
    if (cursor !== start || ring.length < 10) continue;
    // Uma média local suaviza os degraus da grade do contorno pontilhado.
    const points = ring.map(([x, y], index) => {
      const prev = ring[(index + ring.length - 2) % ring.length];
      const next = ring[(index + 2) % ring.length];
      return [(prev[0] + x * 2 + next[0] - size * 2) / (scale * 4), (size * 2 - prev[1] - y * 2 - next[1]) / (scale * 4)];
    });
    polygonPath(points, border);
  }
  return border;
}

function getStage(number) {
  if (!stages.has(number)) {
    const level = levels[number];
    const finish = decorateObject(level.build());
    const mesh = makeDoubleMesh(finish, shadows[level.shape]);
    const shadow = shadowPath(mesh, mesh.vertices.map(projectOnWall));
    stages.set(number, { ...level, mesh, finish, guide: traceGuide(shadow), reference: rasterize(playMask, shadow) });
  }
  return stages.get(number);
}

function initialStage() {
  try {
    const saved = Number(localStorage.getItem(storageKey));
    if (Number.isInteger(saved) && saved >= 0 && saved < levels.length) return saved;
  } catch { /* A sessão pode rodar de um arquivo local. */ }
  return 0;
}


function measure(path) {
  const current = rasterize(playMask, path);
  const { reference } = stage;
  let intersection = 0;
  let union = 0;
  for (let index = 3; index < reference.length; index += 4) {
    intersection += Math.min(reference[index], current[index]);
    union += Math.max(reference[index], current[index]);
  }
  return intersection / union;
}

function projection(pose) {
  const turn = rotation(...axes.map(({ key }, index) => wrap(pose[key] - stage.target[index]) * radians));
  const vertices = stage.mesh.vertices.map(turn);
  const shadow = shadowPath(stage.mesh, vertices.map(projectOnWall));
  return { vertices, shadow, alignment: measure(shadow) };
}

function angleSet(offsets = []) {
  return Object.fromEntries(axes.map(({ key }, index) => [key, stage.target[index] + (offsets[index] || 0)]));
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
    ? { x: width * .49, y: height * .61, scale: Math.min(width / 5.7, height / 10.2) }
    : { x: width * .295, y: height * .535, scale: Math.min(width / 10.1, height / 5.05) };
  const lamp = vertical ? { x: -width * .02, y: height * .76 } : { x: width * .073, y: height * .614 };
  piece.base = piece.y + piece.scale * (vertical ? 1.12 : 1.20);
  const promptY = Math.min(piece.base + piece.scale * .70, height - (close ? 116 : 94));
  const successY = Math.max(close ? 59 : 86, wall.y - wall.scale * (vertical ? 2.7 : 2.55));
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
    [[0, '#c1a273a7'], [.41, stage.light], [.67, '#9d7c4865'], [.87, '#74573920'], [1, '#543c2600']]);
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
  if (lastDisplay !== shadow) {
    fillMask(displayMask, shadow);
    lastDisplay = shadow;
  }
  const extent = displayMask.size * wall.scale / displayMask.scale;
  ctx.save();
  ctx.shadowColor = '#21141190';
  ctx.shadowBlur = (layout.vertical ? 4 : 7) * ratio;
  ctx.globalAlpha = .8;
  ctx.drawImage(displayMask.canvas, -extent / 2, -extent / 2, extent, extent);
  ctx.restore();
  ctx.scale(wall.scale, -wall.scale);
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
  ctx.stroke(stage.guide);
  ctx.restore();
}

const view = rotation(-.08, 1.48, -.014);
let lastDisplay;
const surfaces = {
  brass: [160, 118, 61], gold: [214, 171, 94], darkBrass: [86, 60, 38],
  blue: [91, 147, 164], cream: [218, 209, 173], porcelain: [176, 187, 171], clay: [114, 98, 85],
  enamel: [64, 134, 131], green: [52, 96, 91], mint: [127, 197, 172],
  steel: [140, 156, 153], silver: [201, 213, 207], steelDark: [76, 91, 89],
  red: [143, 52, 46], redLight: [190, 81, 70],
  wine: [132, 41, 45], wineDark: [79, 33, 38], ivory: [220, 200, 160], coal: [34, 36, 37],
  castSide: [64, 77, 74], edgeLight: [103, 115, 106], tinted: [83, 102, 94],
};

function lightOnFace([a, b, c], material, highlight) {
  const u = b.map((value, index) => value - a[index]);
  const v = c.map((value, index) => value - a[index]);
  const normal = [u[1]*v[2] - u[2]*v[1], u[2]*v[0] - u[0]*v[2], u[0]*v[1] - u[1]*v[0]];
  const magnitude = Math.hypot(...normal) || 1;
  const [nx, ny, nz] = normal.map(value => value * (normal[2] < 0 ? -1 : 1) / magnitude);
  const key = Math.max(0, -.46*nx + .59*ny + .65*nz);
  const rim = Math.max(0, .8*nx + .1*ny + .32*nz);
  const gloss = Math.pow(Math.max(0, -.31*nx + .41*ny + .85*nz), 12) * (highlight ? 1 : .47);
  const intensity = .43 + .75 * key;
  return surfaces[material].map((value, index) => Math.round(
    clamp(value * intensity + [48, 44, 35][index] * gloss + [8, 16, 21][index] * rim, 0, 255),
  ));
}

function decorateObject(mesh) {
  const modelView = rotation(-.12, .12, 0);
  const points = mesh.vertices.map(modelView);
  const limits = [0,1].map(axis => [Math.min(...points.map(p => p[axis])) - .014, Math.max(...points.map(p => p[axis])) + .014]);
  const width = limits[0][1] - limits[0][0], height = limits[1][1] - limits[1][0];
  const canvas = document.createElement('canvas');
  const density = 143;
  canvas.width = Math.ceil(width * density);
  canvas.height = Math.ceil(height * density);
  const ctx = canvas.getContext('2d');
  const screen = points.map(([x,y]) => [(x - limits[0][0]) * density, (limits[1][1] - y) * density]);
  paintModel(ctx, mesh, points, screen, 1);
  return { canvas, width, height, image: ctx.getImageData(0, 0, canvas.width, canvas.height) };
}

function paintModel(ctx, mesh, points, screen, ratio, mappedArtwork) {
  const faces = mesh.faces.map(face => ({
    face,
    depth: face.indices.reduce((sum, index) => sum + points[index][2], 0),
  })).sort((a, b) => a.depth - b.depth);
  for (const { face } of faces) {
    const corners = face.indices.map(index => screen[index]);
    const facing = cross(...corners);
    if (mappedArtwork ? facing >= -.06 : Math.abs(facing) < .06) continue;
    const [r,g,b] = face.color || lightOnFace(face.indices.map(index => points[index]), face.material, face.highlight);
    const path = polygonPath(corners);
    ctx.fillStyle = ctx.strokeStyle = `rgb(${r},${g},${b})`;
    ctx.lineWidth = .68 / ratio;
    ctx.lineJoin = 'round';
    ctx.stroke(path);
    ctx.fill(path);
    if (mappedArtwork && face.material === 'tinted') {
      paintTextureTriangle(ctx, mappedArtwork, face.indices.map(index => mesh.uv[index]), corners);
    }
  }
}

function paintPiece(ctx) {
  const { piece, ratio } = layout;
  const points = visible.vertices.map(view);
  const screen = points.map(([x,y,z]) => {
    const perspective = 8.9 / (8.9 - z);
    return [piece.x + x * piece.scale * perspective, piece.y - y * piece.scale * perspective];
  });
  paintModel(ctx, stage.mesh, points, screen, ratio, stage.finish.canvas);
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

let stageIndex = initialStage();
let stage = getStage(stageIndex);

const controls = byId('controls');
const hint = byId('hint');
const hintToggle = byId('hint-toggle');
const reveal = byId('reveal');
const prompt = byId('prompt');
const next = byId('next');
const counter = byId('stage-counter');
const angleButtons = new Map();
const requested = angleSet(stage.offset);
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
function syncStageLabel() {
  const label = `${String(stageIndex + 1).padStart(2, '0')} / ${String(levels.length).padStart(2, '0')}`;
  counter.textContent = label;
  counter.setAttribute('aria-label', `Fase ${stageIndex + 1} de ${levels.length}`);
}
syncStageLabel();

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
  if (!solved && visible.alignment >= stage.match && atRest) {
    heldSince ??= now;
    if (now - heldSince >= holdMs) finish(now);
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
  Object.assign(requested, angleSet());
  if (motion.matches) {
    Object.assign(pose, angleSet());
    visible = projection(pose);
  }
  sceneDirty = true;
  for (const button of angleButtons.values()) button.disabled = true;
  scene.setAttribute('aria-disabled', 'true');
  hintToggle.disabled = true;
  hint.hidden = true;
  const final = stageIndex === levels.length - 1;
  byId('reveal-title').textContent = final ? 'A passagem abriu' : stage.reveal;
  byId('reveal-copy').textContent = final ? ending : '';
  byId('reveal-copy').hidden = !final;
  byId('next-label').textContent = final ? 'Jogar de novo' : 'Próxima peça';
  reveal.hidden = false;
  next.focus({ preventScroll: true });
  byId('announcement').textContent = final ? ending : `Fase ${stageIndex + 1} resolvida. ${stage.reveal}.`;
  playSound('success');
}

function reset() {
  solved = false;
  heldSince = null;
  drag = null;
  scene.classList.remove('dragging');
  Object.assign(pose, angleSet(stage.offset));
  Object.assign(requested, pose);
  visible = projection(pose);
  sceneDirty = true;
  for (const button of angleButtons.values()) button.disabled = false;
  hintToggle.disabled = false;
  scene.removeAttribute('aria-disabled');
  prompt.classList.remove('dismissed');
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
  const errors = axes.map((axis, index) => ({ ...axis, delta: wrap(stage.target[index] - requested[axis.key]) }));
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
  const step = fine || visible.alignment >= stage.match - .045 ? 1 : visible.alignment >= .69 ? 2 : 4;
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
byId('reset').addEventListener('click', () => {
  reset();
  byId('announcement').textContent = 'Peça reiniciada.';
});
next.addEventListener('click', () => {
  if (!solved) return;
  stageIndex = (stageIndex + 1) % levels.length;
  stage = getStage(stageIndex);
  try { localStorage.setItem(storageKey, String(stageIndex)); } catch { /* O jogo segue nesta sessão. */ }
  syncStageLabel();
  reset();
  resize();
  scene.focus({ preventScroll: true, focusVisible: false });
  byId('announcement').textContent = `Fase ${stageIndex + 1} de ${levels.length}.`;
  if (!motion.matches && scene.animate) scene.animate([{ opacity: .28 }, { opacity: 1 }], { duration: 480, easing: 'ease-out' });
});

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
