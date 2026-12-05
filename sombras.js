'use strict';

// Perfis no plano da parede. O segundo contorno determina os recortes de luz.
const shadows = {
  ship: {
    width: 4.52,
    border: [[-.99,-.45],[-.70,-.41],[-.87,.20],[-.36,.37],[-.09,.87],[-.08,.98],[.26,.98],[.42,.86],[.03,.88],[.04,.74],[.69,-.16],[.74,-.39],[.99,-.41],[.74,-.75],[.56,-.91],[-.56,-.91],[-.81,-.70]],
    holes: [[[.09,.47],[.16,.37],[.17,-.28],[.60,-.28],[.63,-.34],[.09,-.34]], [[-.13,.41],[-.18,.30],[-.26,-.24],[-.61,-.28],[-.13,-.32]]],
  },
  fish: {
    width: 4.64,
    border: [[-.99,.63],[-.73,.50],[-.47,.21],[-.24,.50],[-.12,.88],[.15,.60],[.50,.59],[.78,.36],[.97,.10],[.99,-.11],[.77,-.37],[.42,-.58],[.04,-.59],[-.22,-.81],[-.37,-.46],[-.46,-.20],[-.74,-.49],[-.99,-.56],[-.82,.01]],
    holes: [oval(.59,.17,.081,.15,16)],
  },
  crown: {
    width: 4.12,
    border: [[-.99,.72],[-.56,.27],[-.22,.58],[0,.93],[.22,.58],[.56,.27],[.99,.72],[.87,.29],[.73,-.43],[.75,-.59],[.70,-.83],[-.70,-.83],[-.75,-.59],[-.73,-.43],[-.87,.29]],
    holes: [[[0,.35],[.16,.02],[0,-.24],[-.16,.02]]],
  },
  lighthouse: {
    width: 3.30,
    border: [[-.95,-.92],[-.91,-.69],[-.72,-.59],[-.57,-.44],[-.35,-.40],[-.22,.36],[-.30,.40],[-.30,.53],[-.24,.53],[-.24,.69],[-.34,.69],[-.34,.74],[-.08,.92],[-.055,.99],[.055,.99],[.08,.92],[.34,.74],[.34,.69],[.24,.69],[.24,.53],[.31,.53],[.31,.40],[.22,.36],[.34,-.46],[.55,-.53],[.68,-.70],[.95,-.74],[.96,-.92]],
    holes: [[[-.10,.56],[-.10,.69],[.10,.69],[.10,.56]]],
  },
  ghost: {
    width: 3.31,
    border: [[0,.99],[.29,.95],[.51,.79],[.64,.53],[.66,.28],[.75,.10],[.95,-.11],[.98,-.32],[.82,-.46],[.69,-.33],[.70,-.68],[.86,-.92],[.60,-.92],[.39,-.77],[.19,-.92],[-.08,-.93],[-.27,-.78],[-.51,-.91],[-.78,-.91],[-.66,-.66],[-.63,-.29],[-.85,-.42],[-.99,-.26],[-.92,-.04],[-.69,.15],[-.64,.35],[-.60,.62],[-.47,.82],[-.23,.96]],
    holes: [oval(-.27,.37,.13,.18,16),oval(.27,.37,.13,.18,16),oval(0,.03,.09,.10,14)],
  },
  house: {
    width: 4.39,
    border: [[-.98,.07],[-.02,.94],[.22,.73],[.22,.93],[.46,.93],[.46,.53],[.99,.07],[.82,-.04],[.67,.08],[.67,-.92],[.12,-.92],[.12,-.48],[.01,-.39],[-.12,-.48],[-.12,-.92],[-.67,-.92],[-.67,.08],[-.82,-.04]],
    holes: [[[-.49,.08],[-.26,.08],[-.26,-.22],[-.49,-.22]], [[.26,.08],[.49,.08],[.49,-.22],[.26,-.22]]],
  },
};

function readSpans(pixels, ratio) {
  const row = Math.max(0, Math.min(pixels.height - 1, Math.floor((1 - ratio) * pixels.height)));
  const edges = [];
  let last = false;
  for (let x = 0; x <= pixels.width; x++) {
    const filled = x < pixels.width && pixels.data[4 * (row * pixels.width + x) + 3] >= 115;
    if (filled !== last) edges.push(x / pixels.width);
    last = filled;
  }
  const spans = [];
  for (let i = 0; i < edges.length; i += 2) spans.push([edges[i], edges[i + 1]]);
  return spans;
}

function shadowArtwork(profile) {
  const canvas = document.createElement('canvas');
  canvas.width = 296;
  canvas.height = 240;
  const ctx = canvas.getContext('2d');
  const rows = profile.border.map(point => point[1]);
  const first = Math.min(...rows), last = Math.max(...rows);
  const scaleY = canvas.height / (last - first);
  const path = polygonPath(profile.border);
  for (const hole of profile.holes) polygonPath(hole, path);
  ctx.setTransform(canvas.width / 2, 0, 0, -scaleY, canvas.width / 2, last * scaleY);
  ctx.fill(path, 'evenodd');
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

function blendSpans(row, neighbor) {
  if (!neighbor || neighbor.length !== row.length) return row;
  return row.map(([left, right], i) => {
    const [nearLeft, nearRight] = neighbor[i];
    if (right < nearLeft || nearRight < left) return [left, right];
    return [(left + nearLeft) / 2, (right + nearRight) / 2];
  });
}

function rectangles(light, front) {
  return light.flatMap(([left, right]) => front.map(([near, far]) => [left, right, near, far]));
}

function exposedParts(rect, cover) {
  let pieces = [rect];
  for (const [left, right, near, far] of cover) {
    pieces = pieces.flatMap(([a,b,c,d]) => {
      const x0 = Math.max(a,left), x1 = Math.min(b,right), z0 = Math.max(c,near), z1 = Math.min(d,far);
      if (x1 - x0 < 1e-7 || z1 - z0 < 1e-7) return [[a,b,c,d]];
      return [[a,x0,c,d],[x1,b,c,d],[x0,x1,c,z0],[x0,x1,z1,d]].filter(([u,v,s,t]) => v - u > 1e-7 && t - s > 1e-7);
    });
  }
  return pieces;
}

// Na orientação certa, toda seção da peça ocupa a interseção de dois perfis.
// O eixo horizontal da vista lateral é a profundidade em relação ao projetor.
function makeDoubleMesh(front, profile) {
  const model = new ObjectMesh();
  const art = shadowArtwork(profile);
  const width = profile.width;
  const height = front.height * (lightZ - wallZ) / lightZ * 1.07;
  const steps = 56;
  const colors = ['edgeLight', 'castSide', 'edgeLight', 'tinted'];
  const cell = Array.from({ length: steps }, (_, i) => {
    const y = (i + .5) / steps;
    const light = readSpans(art, y).map(span => span.map(x => (x - .5) * width));
    const motif = readSpans(front.image, y).map(span => span.map(x => (x - .5) * front.width));
    return { light, motif };
  });
  function border(i, adjacent) {
    return rectangles(blendSpans(cell[i].light, cell[adjacent]?.light), blendSpans(cell[i].motif, cell[adjacent]?.motif));
  }
  const bands = cell.map((_, i) => ({ low: border(i, i - 1), high: border(i, i + 1) }));
  const uv = [];
  function corners([left, right, near, far], y) {
    const row = [];
    for (const [screen, side] of [[left,near], [right,near], [right,far], [left,far]]) {
      const scale = (lightZ - side) / (lightZ - wallZ);
      row.push(model.vertices.push([screen * scale, (y - .5) * height * scale, side]) - 1);
      uv.push([(side / front.width + .5) * front.image.width, (1 - y) * front.image.height]);
    }
    return row;
  }
  function quad(a, b, c, d, material) {
    model.triangle(a, b, c, material);
    model.triangle(a, c, d, material);
  }
  for (const [index, { low, high }] of bands.entries()) {
    const before = bands[index - 1]?.high || [];
    const after = bands[index + 1]?.low || [];
    for (let i = 0; i < low.length; i++) {
      const baseY = index / steps;
      const topY = (index + 1) / steps;
      const l = corners(low[i], baseY);
      const h = corners(high[i], topY);
      for (let j = 0; j < 4; j++) {
        const k = (j + 1) % 4;
        quad(l[j], h[j], h[k], l[k], colors[j]);
      }
      for (const diff of exposedParts(low[i], before)) quad(...corners(diff, baseY), 'castSide');
      for (const diff of exposedParts(high[i], after)) quad(...corners(diff, topY).reverse(), 'edgeLight');
    }
  }
  for (const face of model.faces) {
    if (face.material !== 'tinted') continue;
    const [u,v] = face.indices.reduce(([x,y], index) => [x + uv[index][0] / 3, y + uv[index][1] / 3], [0,0]);
    const x = Math.max(0, Math.min(front.image.width - 1, Math.floor(u)));
    const y = Math.max(0, Math.min(front.image.height - 1, Math.floor(v)));
    const offset = 4 * (y * front.image.width + x);
    if (front.image.data[offset + 3] > 110) face.color = front.image.data.slice(offset, offset + 3);
  }
  return { ...model, uv, height, width };
}

// Mapeia a aparência da peça para a face que a pessoa vê de frente.
function paintTextureTriangle(ctx, canvas, pixels, triangle) {
  const [[u0,v0],[u1,v1],[u2,v2]] = pixels;
  const [[x0,y0],[x1,y1],[x2,y2]] = triangle;
  const du1 = u1-u0, dv1 = v1-v0, du2 = u2-u0, dv2 = v2-v0;
  const area = du1*dv2 - du2*dv1;
  if (Math.abs(area) < .005) return;
  const a = ((x1-x0)*dv2 - (x2-x0)*dv1) / area;
  const b = ((y1-y0)*dv2 - (y2-y0)*dv1) / area;
  const c = (du1*(x2-x0) - du2*(x1-x0)) / area;
  const d = (du1*(y2-y0) - du2*(y1-y0)) / area;
  // Sobreposição subpixel impede frestas visíveis entre duas faces vizinhas.
  const center = [(x0+x1+x2)/3, (y0+y1+y2)/3];
  const clip = triangle.map(([x,y]) => {
    const dx=x-center[0], dy=y-center[1];
    const factor=.70/Math.max(Math.hypot(dx,dy),1);
    return [x+dx*factor,y+dy*factor];
  });
  ctx.save();
  ctx.clip(polygonPath(clip));
  ctx.transform(a, b, c, d, x0 - a*u0 - c*v0, y0 - b*u0 - d*v0);
  ctx.drawImage(canvas, 0, 0);
  ctx.restore();
}
