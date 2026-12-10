(() => {
  'use strict';

  const textureSize = 768;
  const originX = 269;
  const originY = 56;
  const scale = 522 / textureSize;
  const leftContact = [365, 625];
  const rightContact = [407, 625];
  const neck = [393, 369];

  const wide = [0, 160, 246, 322, 386, 465, 536, 630, 768];
  const eyes = [0, 171, 258, 304, 326, 344, 366, 392, 421, 445, 470, 494, 614, 768];
  const sleeves = [0, 144, 246, 292, 316, 338, 367, 386, 408, 435, 461, 483, 521, 617, 768];
  const hands = [0, 148, 235, 289, 322, 343, 354, 365, 377, 386, 395, 407, 420, 433, 452, 483, 523, 585, 630, 768];

  function smooth(low, high, value) {
    const t = Math.min(1, Math.max(0, (value - low) / (high - low)));
    return t * t * (3 - 2 * t);
  }

  function taper(distance, inner, outer) {
    return 1 - smooth(inner, outer, distance);
  }

  function reach(y, end) {
    const reachDown = Math.max(0, (y - end - 8) / (textureSize - end - 8));
    return smooth(491, end, y) * (1 - reachDown);
  }

  function makeVertex(x, y) {
    const head = 1 - smooth(326, 425, y);
    const aboveLap = 1 - smooth(570, 745, y);
    const left = smooth(229, 344, x) * (1 - smooth(374, 397, x));
    const right = smooth(376, 399, x) * (1 - smooth(428, 553, x));
    const lift = reach(y, leftContact[1]);
    const outerHair = smooth(66, 122, Math.abs(x - neck[0])) *
      smooth(320, 485, y) * (1 - smooth(537, 621, y));

    const eyeLeft = taper(Math.abs(x - 343), 19, 42);
    const eyeRight = taper(Math.abs(x - 445), 19, 42);
    const blink = Math.max(eyeLeft, eyeRight) * taper(Math.abs(y - 285), 22, 46);

    return {
      x, y, dx: 0, dy: 0, head, aboveLap, left, right, lift, outerHair,
      eyeDelta: -(y - 285) * blink * .94
    };
  }

  function makeTriangle(a, b, c) {
    const bx = b.x - a.x;
    const by = b.y - a.y;
    const cx = c.x - a.x;
    const cy = c.y - a.y;
    const determinant = bx * cy - by * cx;
    const x0 = Math.max(0, Math.min(a.x, b.x, c.x) - 15);
    const y0 = Math.max(0, Math.min(a.y, b.y, c.y) - 15);
    const x1 = Math.min(textureSize, Math.max(a.x, b.x, c.x) + 15);
    const y1 = Math.min(textureSize, Math.max(a.y, b.y, c.y) + 15);
    return {
      a, b, c,
      inverse: [cy / determinant, -cx / determinant, -by / determinant, bx / determinant],
      box: [x0, y0, x1 - x0, y1 - y0]
    };
  }

  const textureBands = [
    [0, 75, 226, 442],
    [75, 225, 173, 576],
    [225, 350, 153, 621],
    [350, 536, 133, 642],
    [536, 635, 170, 620],
    [635, 751, 116, 656],
    [751, 768, 238, 529]
  ];

  function intersectsPortrait({ box: [x, y, w, h] }) {
    return textureBands.some(([top, bottom, left, right]) =>
      y < bottom && y + h > top && x < right && x + w > left
    );
  }

  function makeMesh() {
    const rows = [
      [0, wide], [75, wide], [155, wide], [226, wide],
      [249, eyes], [272, eyes], [286, eyes], [302, eyes], [320, eyes],
      [347, wide], [388, wide], [435, sleeves], [477, sleeves],
      [519, sleeves], [565, sleeves], [593, hands], [608, hands],
      [625, hands], [647, hands], [670, sleeves], [692, sleeves], [715, sleeves], [742, sleeves], [768, wide]
    ].map(([y, columns]) => columns.map((x) => makeVertex(x, y)));

    const triangles = [];
    for (let row = 1; row < rows.length; row++) {
      const hi = rows[row - 1];
      const lo = rows[row];
      let a = 0;
      let b = 0;
      while (a < hi.length - 1 || b < lo.length - 1) {
        if (a < hi.length - 1 && (b === lo.length - 1 || hi[a + 1].x <= lo[b + 1].x)) {
          triangles.push(makeTriangle(hi[a], hi[++a], lo[b]));
        } else {
          triangles.push(makeTriangle(hi[a], lo[++b], lo[b - 1]));
        }
      }
    }
    return {
      vertices: rows.flat(),
      triangles: triangles.filter(intersectsPortrait)
    };
  }

  function world([x, y]) {
    return Object.freeze([originX + x * scale, originY + y * scale]);
  }

  function lerpPosition(x, a, b, pa, pb) {
    return pa + (x - a) * (pb - pa) / (b - a);
  }

  // Deform height first, then warp each horizontal row with ordered anchors.
  // This lets the sleeve extend without pinching the texture back over itself.
  function reachAcross(x, y, pose) {
    const l = leftContact[0];
    const r = rightContact[0];
    const ml = reach(y, pose.leftY) * pose.lx / scale;
    const mr = reach(y, pose.rightY) * pose.rx / scale;
    const gap = Math.max(0, (r + mr) - (l + ml));
    const inner = Math.min(11, gap * .37);

    if (x <= 159 || x >= 629) return x;
    if (x < l - 14) return lerpPosition(x, 159, l - 14, 159, l - 14 + ml);
    if (x < l) return x + ml;
    if (x < l + 11) return lerpPosition(x, l, l + 11, l + ml, l + ml + inner);
    if (x < r - 11) {
      return lerpPosition(x, l + 11, r - 11, l + ml + inner, r + mr - inner);
    }
    if (x < r) return lerpPosition(x, r - 11, r, r + mr - inner, r + mr);
    if (x < r + 14) return x + mr;
    return lerpPosition(x, r + 14, 629, r + 14 + mr, 629);
  }

  function moveVertex(vertex, pose) {
    const { x, y, head, aboveLap, left, right, lift, outerHair, eyeDelta } = vertex;
    const chestX = pose.lean * 8 * aboveLap;
    const angle = pose.lean * .054 - pose.nod * .012;
    const headX = -(y - neck[1]) * angle * head;
    const headY = ((x - neck[0]) * angle + pose.nod * 10) * head;
    const breathingY = pose.breath * -2.7 * aboveLap;
    const hairX = (pose.breath * 3.4 - pose.lean * 4.5) * outerHair;
    const pin = Math.min(1, (left + right) * lift);
    const apron = (1 - smooth(535, 602, y)) * taper(Math.abs(x - 392), 23, 56);
    const elastic = 1 - apron * .87;
    const warpedY = y + elastic * lift * (left * pose.ly + right * pose.ry) / scale;
    const warpedX = x + elastic * (reachAcross(x, warpedY, pose) - x);

    vertex.dx = originX + warpedX * scale + chestX * (1 - pin) + headX + hairX;
    vertex.dy = originY + warpedY * scale + breathingY * (1 - pin) + headY + eyeDelta * pose.blink * scale;
  }

  // Expand each edge by the same distance. Radial growth can leave the long
  // edge of a narrow triangle partly transparent under Canvas antialiasing.
  function edgePadding(ctx, a, b, c, first) {
    const abx = b.dx - a.dx;
    const aby = b.dy - a.dy;
    const bcx = c.dx - b.dx;
    const bcy = c.dy - b.dy;
    const ab = Math.max(.01, Math.hypot(abx, aby));
    const bc = Math.max(.01, Math.hypot(bcx, bcy));
    const nx = aby / ab;
    const ny = -abx / ab;
    const mx = bcy / bc;
    const my = -bcx / bc;
    const denominator = 1 + nx * mx + ny * my;
    const padding = 2.35;

    if (denominator < .23) {
      if (first) ctx.moveTo(b.dx + nx * padding, b.dy + ny * padding);
      else ctx.lineTo(b.dx + nx * padding, b.dy + ny * padding);
      ctx.lineTo(b.dx + mx * padding, b.dy + my * padding);
      return;
    }
    const x = b.dx + (nx + mx) * padding / denominator;
    const y = b.dy + (ny + my) * padding / denominator;
    if (first) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }

  function paintTriangle(ctx, image, triangle, widthRatio, heightRatio) {
    const { a, b, c, inverse, box } = triangle;
    const x2 = b.dx - a.dx;
    const y2 = b.dy - a.dy;
    const x3 = c.dx - a.dx;
    const y3 = c.dy - a.dy;
    const xx = x2 * inverse[0] + x3 * inverse[2];
    const xy = y2 * inverse[0] + y3 * inverse[2];
    const yx = x2 * inverse[1] + x3 * inverse[3];
    const yy = y2 * inverse[1] + y3 * inverse[3];
    if (xx * yy <= xy * yx) return;
    const [x, y, w, h] = box;

    ctx.save();
    ctx.beginPath();
    edgePadding(ctx, c, a, b, true);
    edgePadding(ctx, a, b, c, false);
    edgePadding(ctx, b, c, a, false);
    ctx.closePath();
    ctx.clip();
    ctx.transform(xx, xy, yx, yy, a.dx - xx * a.x - yx * a.y, a.dy - xy * a.x - yy * a.y);
    ctx.drawImage(image, x * widthRatio, y * heightRatio, w * widthRatio, h * heightRatio, x, y, w, h);
    ctx.restore();
  }

  function create(image) {
    const mesh = makeMesh();
    const rest = Object.freeze({ left: world(leftContact), right: world(rightContact) });
    const widthRatio = image.naturalWidth / textureSize;
    const heightRatio = image.naturalHeight / textureSize;
    const pose = {
      lean: 0, nod: 0, breath: 0, blink: 0, lx: 0, ly: 0, rx: 0, ry: 0, leftY: 625, rightY: 625
    };

    function draw(ctx, state = {}) {
      const left = state.left ?? rest.left;
      const right = state.right ?? rest.right;
      pose.lean = state.lean ?? 0;
      pose.nod = state.nod ?? 0;
      pose.breath = state.breath ?? 0;
      pose.blink = state.blink ?? 0;
      pose.lx = left[0] - rest.left[0];
      pose.ly = left[1] - rest.left[1];
      pose.rx = right[0] - rest.right[0];
      pose.ry = right[1] - rest.right[1];
      pose.leftY = leftContact[1] + pose.ly / scale;
      pose.rightY = rightContact[1] + pose.ry / scale;

      for (const vertex of mesh.vertices) moveVertex(vertex, pose);
      for (const triangle of mesh.triangles) paintTriangle(ctx, image, triangle, widthRatio, heightRatio);
    }

    return { rest, draw };
  }

  window.MascotRig = { create };
})();
