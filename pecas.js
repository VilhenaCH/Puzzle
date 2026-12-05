'use strict';

// Cada objeto usa a mesma malha para o desenho e para a sombra na parede.
const turnCount = Math.PI * 2;
const arc = (x, y, rx, ry, from, to, steps) => Array.from({ length: steps + 1 }, (_, i) => {
  const angle = from + (to - from) * i / steps;
  return [x + rx * Math.cos(angle), y + ry * Math.sin(angle)];
});
const oval = (x, y, rx, ry, steps = 24) => arc(x, y, rx, ry, 0, turnCount, steps).slice(0, -1);
const mirror = ([x, y]) => [-x, y];

class ObjectMesh {
  vertices = [];
  faces = [];

  ring(points) {
    return points.map(point => this.vertices.push(point) - 1);
  }

  triangle(a, b, c, material, highlight = false) {
    this.faces.push({ indices: [a, b, c], material, highlight });
  }

  connect(first, second, material, highlight = false) {
    for (let i = 0; i < first.length; i++) {
      const j = (i + 1) % first.length;
      this.triangle(first[i], second[i], second[j], material, highlight);
      this.triangle(first[i], second[j], first[j], material, highlight);
    }
  }

  plate(outline, z, thickness, material, edge = material, bevel = 0) {
    const front = this.ring(outline.map(([x, y]) => [x, y, z]));
    const rear = this.ring(outline.map(([x, y]) => [x, y, z - thickness]));
    const midpoint = outline.reduce(([x, y], point) => [x + point[0] / outline.length, y + point[1] / outline.length], [0, 0]);
    const inset = outline.map(([x, y]) => [x + (midpoint[0] - x) * bevel, y + (midpoint[1] - y) * bevel]);
    const cap = bevel ? this.ring(inset.map(([x, y]) => [x, y, z + Math.min(.09, thickness * .4)])) : front;
    for (const [a, b, c] of triangulate(outline)) {
      this.triangle(cap[a], cap[b], cap[c], material, true);
      this.triangle(rear[a], rear[c], rear[b], material);
    }
    this.connect(front, rear, edge);
    if (bevel) this.connect(cap, front, edge, true);
  }

  disc(x, y, rx, ry, z, thickness, material, steps = 14) {
    this.plate(oval(x, y, rx, ry, steps), z, thickness, material);
  }

  tube(path, radius, material, closed = false, sides = 10) {
    const rings = path.map(([x, y, z = 0], index) => {
      const before = path[closed ? (index + path.length - 1) % path.length : Math.max(0, index - 1)];
      const after = path[closed ? (index + 1) % path.length : Math.min(path.length - 1, index + 1)];
      const angle = Math.atan2(after[1] - before[1], after[0] - before[0]);
      return this.ring(oval(0, 0, radius, radius, sides).map(([u, v]) => [x - Math.sin(angle) * u, y + Math.cos(angle) * u, z + v]));
    });
    const sections = closed ? rings.length : rings.length - 1;
    for (let i = 0; i < sections; i++) this.connect(rings[i], rings[(i + 1) % rings.length], material, true);
    if (!closed) {
      for (const end of [rings[0], rings.at(-1)]) {
        for (let i = 1; i < end.length - 1; i++) this.triangle(end[0], end[i], end[i + 1], material);
      }
    }
  }

  lathe(profile, materials, centerX) {
    const rings = profile.map(([radius, y]) => this.ring(oval(centerX, 0, radius, radius * .68, 26).map(([x, z]) => [x, y, z])));
    for (let i = 1; i < rings.length; i++) this.connect(rings[i - 1], rings[i], materials[i - 1], true);
  }
}

function brooch() {
  const mesh = new ObjectMesh();
  const highWing = [[.07,.12],[.23,.46],[.51,.70],[.92,.88],[1.48,.88],[1.40,.67],[1.21,.47],[.96,.31],[.53,.13],[.14,-.05]];
  const lowWing = [[.12,.06],[.48,.20],[.80,.20],[1.07,.06],[1.12,-.10],[.99,-.30],[.77,-.44],[.58,-.47],[.30,-.32],[.10,-.18]];
  for (const side of [1, -1]) {
    const applySide = side === 1 ? point => point : mirror;
    mesh.plate(highWing.map(applySide), .08, .15, 'enamel', 'gold', .05);
    mesh.plate(lowWing.map(applySide), .05, .12, 'green', 'gold', .07);
    for (const line of [ [[.21,.13],[.64,.43],[1.11,.65]], [[.23,.14],[.57,.54],[.87,.67]], [[.19,-.05],[.51,-.05],[.83,-.14]] ]) {
      mesh.tube(line.map(applySide).map(([x,y]) => [x,y,.159]), .020, 'gold', false, 5);
    }
    mesh.disc(side * .83, -.15, .09, .067, .174, .064, 'mint');
    mesh.tube([[.04,.43],[.14,.63],[.24,.73]].map(applySide).map(([x,y]) => [x,y,.08]), .026, 'gold', false, 6);
  }
  mesh.plate([[0,.49],[.10,.34],[.15,.16],[.12,-.15],[.06,-.48],[0,-.61],[-.06,-.48],[-.12,-.15],[-.15,.16],[-.10,.34]], .15,.28,'gold','brass',.12);
  mesh.disc(0,.17,.08,.14,.26,.09,'enamel');
  return mesh;
}

function key() {
  const mesh = new ObjectMesh();
  mesh.tube(oval(-.93,.10,.44,.42), .126, 'brass', true);
  mesh.plate([[-.57,.24],[-.38,.20],[-.31,.14],[1.54,.14],[1.54,-.30],[1.28,-.30],[1.28,-.14],[1.12,-.14],[1.12,-.36],[.89,-.36],[.89,-.18],[.64,-.18],[.64,-.03],[-.32,-.03],[-.4,-.11],[-.61,-.13]], .11,.23,'brass','gold',.04);
  mesh.tube([[-.31,.047,.163],[.51,.047,.163],[1.42,.047,.163]], .027, 'darkBrass', false, 6);
  mesh.disc(-.46,.048,.085,.085,.18,.07,'gold');
  return mesh;
}

function cup() {
  const mesh = new ObjectMesh();
  mesh.lathe([[.002,-.69],[.49,-.69],[.56,-.66],[.63,-.53],[.75,-.26],[.83,.06],[.85,.38],[.84,.45],[.765,.45],[.75,.33],[.72,.04],[.62,-.30],[.51,-.52],[.002,-.53]],
    ['clay','blue','blue','blue','blue','blue','cream','cream','porcelain','porcelain','porcelain','porcelain','clay'], -.31);
  const handle = arc(.55,-.015,.52,.34,-Math.PI * .68,Math.PI * .68,18).map(([x,y]) => [x,y,-.02]);
  mesh.tube(handle,.104,'blue',false,12);
  mesh.lathe([[.841,.16],[.845,.18],[.848,.215]],['cream','cream'],-.31);
  return mesh;
}

function scissors() {
  const mesh = new ObjectMesh();
  const oneBlade = [[-.69,-.43],[-.49,-.57],[-.14,-.22],[.29,.04],[.61,.39],[.91,1.04],[.65,.92],[.29,.55],[.02,.22],[-.25,-.04]];
  const cuttingEdge = [[.02,.16],[.26,.52],[.65,.93],[.91,1.04],[.61,.39],[.28,.03]];
  for (const side of [1,-1]) {
    const flip = side === 1 ? point => point : mirror;
    const z = side === 1 ? .095 : -.025;
    mesh.plate(oneBlade.map(flip), z,.12,'steel','steelDark',.035);
    mesh.plate(cuttingEdge.map(flip), z+.035,.045,'silver','steel',.025);
    const grip = oval(side * -.65,-.66,.32,.32 + side * .039);
    mesh.tube(grip,.119,'red',true,12);
    mesh.tube(grip.map(([x,y]) => [x,y,.09]),.047,'redLight',true,7);
  }
  mesh.disc(0,.11,.105,.105,.18,.32,'gold');
  mesh.plate([[-.06,.09],[.06,.09],[.06,.12],[-.06,.12]],.187,.021,'darkBrass');
  return mesh;
}

function padlock() {
  const mesh = new ObjectMesh();
  const shackle = [[-.50,-.025],...arc(0,.44,.50,.49,Math.PI,0,20),[.50,-.025]];
  mesh.tube(shackle,.13,'steel',false,12);
  const block = [[-.79,-.09],[-.73,-.02],[.73,-.02],[.79,-.09],[.79,-.86],[.71,-.94],[-.71,-.94],[-.79,-.86]];
  mesh.plate(block,.32,.71,'brass','darkBrass',.085);
  mesh.plate(block.map(([x,y]) => [x*.91,(y+.48)*.86-.48]),.425,.045,'gold','brass',.018);
  mesh.disc(0,-.51,.29,.25,.478,.047,'darkBrass',22);
  mesh.disc(0,-.51,.24,.20,.495,.023,'brass',22);
  mesh.disc(0,-.46,.072,.067,.514,.029,'coal');
  mesh.plate([[-.038,-.47],[.038,-.47],[.061,-.595],[-.061,-.595]],.515,.027,'coal');
  return mesh;
}

function telephone() {
  const mesh = new ObjectMesh();
  const base = [[-1.27,-.80],[-1.41,-.66],[-1.24,-.28],[-.92,.42],[-.58,.50],[.58,.50],[.92,.42],[1.24,-.28],[1.41,-.66],[1.27,-.80]];
  mesh.plate(base,.31,.78,'wine','wineDark',.08);
  mesh.plate(base.map(([x,y]) => [x*.90,y*.88]),.405,.029,'wine','wineDark',.024);
  for (const side of [-1,1]) {
    mesh.plate([[-.25,.23],[.26,.22],[.21,.52],[-.20,.55]].map(([x,y]) => [x+side*.73,y]),.12,.46,'wineDark','coal',.12);
  }
  const handle = [[-1.26,.25],[-1.34,.47],[-1.21,.71],[-.92,.86],[-.49,.93],[0,.95],[.49,.93],[.92,.86],[1.21,.71],[1.34,.47],[1.26,.25],[1.02,.18],[.84,.31],[.73,.52],[.52,.61],[0,.67],[-.52,.61],[-.73,.52],[-.84,.31],[-1.02,.18]];
  mesh.plate(handle,.43,.43,'wine','wineDark',.05);
  mesh.disc(0,-.16,.58,.53,.470,.09,'wineDark',30);
  mesh.disc(0,-.16,.50,.46,.518,.056,'ivory',30);
  mesh.disc(0,-.16,.175,.16,.543,.028,'wineDark',20);
  mesh.disc(0,-.16,.121,.11,.554,.023,'gold',18);
  for (const [x,y] of oval(0,-.16,.34,.314,10)) mesh.disc(x,y,.055,.05,.533,.024,'coal',10);
  return mesh;
}

// Cada objeto é visto de lado em relação à lâmpada que revela sua segunda silhueta.
const levels = [
  { name: 'Broche de mariposa', build: brooch, shape: 'ship', reveal: 'Navio à vela', target: [-2,20,-8], offset: [16,-13,9], match: .87, light: '#ba9a69a0' },
  { name: 'Chave', build: key, shape: 'fish', reveal: 'Peixe', target: [11,-16,13], offset: [-13,17,9], match: .87, light: '#b9946ca3' },
  { name: 'Xícara', build: cup, shape: 'crown', reveal: 'Coroa', target: [-15,8,-6], offset: [18,18,-13], match: .88, light: '#94afa49d' },
  { name: 'Tesoura', build: scissors, shape: 'lighthouse', reveal: 'Farol', target: [4,14,21], offset: [17,16,-16], match: .89, light: '#c49b7e9f' },
  { name: 'Cadeado', build: padlock, shape: 'ghost', reveal: 'Fantasma', target: [6,-18,-13], offset: [-19,-17,19], match: .90, light: '#b69cdead' },
  { name: 'Telefone de disco', build: telephone, shape: 'house', reveal: 'Casa', target: [-12,18,14], offset: [20,-19,18], match: .91, light: '#c1957ba3' },
];
