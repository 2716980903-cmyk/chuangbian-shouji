(() => {
  const clip = (number) => Math.max(0, Math.min(1, number ?? 0));
  const tipDistance = 28;
  const firstLine = [[546, 533], [550, 531], [553, 535], [559, 532], [563, 535], [569, 532], [576, 535], [584, 533]];
  const secondLine = [[550, 548], [553, 546], [557, 549], [561, 547], [567, 550], [572, 548], [578, 549]];

  function pointOnLine(points, fraction) {
    const distance = clip(fraction) * (points.length - 1);
    const step = Math.min(points.length - 2, Math.floor(distance));
    const start = points[step];
    const end = points[step + 1];
    const local = distance - step;
    return [start[0] + (end[0] - start[0]) * local, start[1] + (end[1] - start[1]) * local];
  }

  function writingPoint(progress) {
    const t = clip(progress);
    if (t <= .43) return pointOnLine(firstLine, t / .43);
    if (t >= .57) return pointOnLine(secondLine, (t - .57) / .43);
    const p = (t - .43) / .14;
    const lift = 10 * Math.sin(Math.PI * p);
    return [584 + (550 - 584) * p, 533 + (548 - 533) * p - lift];
  }

  function penTip({ x, y, angle }) {
    return [x + tipDistance * Math.cos(angle), y + tipDistance * Math.sin(angle)];
  }

  function project(u, v, angle, bend = 0) {
    const centerX = 541 + 8 * v;
    const centerY = 504 + 65 * v;
    const width = 54 + 58 * v;
    const lift = Math.sin(angle);
    return [
      centerX + u * width * Math.cos(angle) + bend * 3 * lift * u * (1 - v),
      centerY + u * (2.2 + 1.8 * v) - lift * (37 * u + bend * 14 * u * (1 - u))
    ];
  }

  function turningAngle(turn) {
    return Math.PI * clip(turn) ** 1.17;
  }

  function pageCorner(turn) {
    return project(.98, .25, turningAngle(turn), 1);
  }

  function sheetPath(ctx, projectPoint) {
    const farSpine = projectPoint(0, 0);
    const farTip = projectPoint(1, 0);
    const nearTip = projectPoint(1, 1);
    const nearSpine = projectPoint(0, 1);
    ctx.beginPath();
    ctx.moveTo(...farSpine);
    ctx.quadraticCurveTo(...projectPoint(.54, -.034), ...farTip);
    ctx.quadraticCurveTo(...projectPoint(1.018, .52), ...nearTip);
    ctx.quadraticCurveTo(...projectPoint(.46, 1.032), ...nearSpine);
    ctx.closePath();
  }

  function drawSheet(ctx, projectPoint, fill, stroke) {
    sheetPath(ctx, projectPoint);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.3;
    ctx.stroke();
  }

  function drawType(ctx, projectPoint, density, isLeft) {
    ctx.save();
    sheetPath(ctx, projectPoint);
    ctx.clip();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#8a7650';
    ctx.lineWidth = 1.05;
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha * (.43 + density * .15);

    for (let row = 0; row < 6; row += 1) {
      const v = .24 + row * .107;
      const irregularEnd = row === 1 || row === 5 ? .65 : .89;
      ctx.beginPath();
      ctx.moveTo(...projectPoint(.12, v));
      ctx.quadraticCurveTo(...projectPoint(.48, v - .005), ...projectPoint(density > .5 ? irregularEnd : .91, v));
      ctx.stroke();
    }

    if (density > .4) {
      ctx.globalAlpha = alpha * density;
      ctx.strokeStyle = isLeft ? '#797c77' : '#736e58';
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.moveTo(...projectPoint(.17, .13));
      ctx.lineTo(...projectPoint(.57, .13));
      ctx.stroke();
    }
    ctx.restore();
  }

  function gradient(ctx, x0, y0, x1, y1, stops) {
    const fill = ctx.createLinearGradient(x0, y0, x1, y1);
    for (const [stop, color] of stops) fill.addColorStop(stop, color);
    return fill;
  }

  function drawShading(ctx, cx, cy, width, height, opacity) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(width, height);
    const wash = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    wash.addColorStop(0, 'rgba(68, 42, 29, ' + opacity + ')');
    wash.addColorStop(.62, 'rgba(68, 42, 29, ' + opacity * .53 + ')');
    wash.addColorStop(1, 'rgba(68, 42, 29, 0)');
    ctx.fillStyle = wash;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }

  function drawShadow(ctx) {
    drawShading(ctx, 534, 553, 202, 18, .43);
    drawShading(ctx, 544, 573, 135, 16, .39);
    drawShading(ctx, 753, 545, 62, 14, .37);
  }

  function drawLineFraction(ctx, points, amount) {
    if (amount <= 0) return;
    const upper = clip(amount) * (points.length - 1);
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (let index = 1; index <= Math.floor(upper); index += 1) ctx.lineTo(...points[index]);
    ctx.lineTo(...pointOnLine(points, amount));
    ctx.stroke();
  }

  function drawWriting(ctx, state, rightPage) {
    const amount = clip(state.ink);
    if (!amount) return;
    ctx.save();
    sheetPath(ctx, rightPage);
    ctx.clip();
    ctx.globalAlpha *= .86 * (1 - clip(state.style) * .86);
    ctx.strokeStyle = '#4b6761';
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    drawLineFraction(ctx, firstLine, amount / .43);
    drawLineFraction(ctx, secondLine, (amount - .57) / .43);
    ctx.restore();
  }

  function drawBook(ctx, state) {
    const open = clip(state.open);
    const turn = clip(state.turn);
    const style = clip(state.style);
    const coverAngle = Math.PI * open;
    const rightPage = (u, v) => project(u, v, 0);
    const leftPage = (u, v) => project(u, v, coverAngle);
    const pageStack = (u, v, angle) => {
      const [x, y] = project(u, v, angle);
      return [x + 3 * Math.cos(angle) * u, y + 7];
    };

    drawSheet(ctx, (u, v) => pageStack(u, v, 0), '#465573', '#283548');
    drawSheet(ctx, (u, v) => {
      const [x, y] = rightPage(u, v);
      return [x, y + 4];
    }, '#cba780', '#946d52');

    const paper = gradient(ctx, 448, 494, 657, 577, [[0, '#ffedcc'], [.47, '#ffedcd'], [.58, '#fffae2'], [1, '#f1d4a3']]);
    drawSheet(ctx, rightPage, paper, '#967952');
    drawType(ctx, rightPage, style, false);
    drawWriting(ctx, state, rightPage);

    const faceUp = open < .5;
    const coverInk = gradient(ctx, 485, 493, 640, 565, [[0, '#6a8093'], [.65, '#455a73'], [1, '#354761']]);
    drawSheet(ctx, (u, v) => pageStack(u, v, coverAngle), '#425274', '#29374d');
    drawSheet(ctx, leftPage, faceUp ? coverInk : paper, faceUp ? '#35455b' : '#92734e');

    if (faceUp) {
      ctx.save();
      ctx.strokeStyle = '#a7b6ba';
      ctx.lineWidth = 1.2;
      ctx.globalAlpha *= .65;
      ctx.beginPath();
      ctx.moveTo(...leftPage(.63, .16));
      ctx.lineTo(...leftPage(.63, .83));
      ctx.stroke();
      ctx.restore();
    } else {
      drawType(ctx, leftPage, style, true);
    }

    if (open > .75 && turn > .003 && turn < .997) {
      const angle = turningAngle(turn);
      const page = (u, v) => project(u, v, angle, 1);
      const movingPaper = gradient(ctx, 470, 465, 641, 562, [[0, '#e8cda3'], [.42, '#f2dfba'], [.69, '#fff5d6'], [1, '#ead2ab']]);
      ctx.save();
      drawShading(ctx, 547 + Math.cos(angle) * 36, 549, 59, 13, .28 * Math.sin(angle));
      drawSheet(ctx, page, movingPaper, '#a08561');
      drawType(ctx, page, style, angle > Math.PI / 2);
      ctx.restore();
    }

    ctx.lineWidth = 1.7;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#8f6e50';
    ctx.beginPath();
    ctx.moveTo(541, 504);
    ctx.quadraticCurveTo(544, 536, 549, 570);
    ctx.stroke();
  }

  function drawBowl(ctx) {
    ctx.save();
    ctx.translate(749, 519);
    const metal = gradient(ctx, -53, 0, 51, 17, [[0, '#646e7a'], [.23, '#d1dbdd'], [.48, '#88929d'], [.7, '#d7d8c9'], [1, '#606b79']]);
    ctx.fillStyle = metal;
    ctx.strokeStyle = '#555e69';
    ctx.lineWidth = 1.55;
    ctx.beginPath();
    ctx.moveTo(-54, 0);
    ctx.bezierCurveTo(-50, 28, -36, 33, 0, 33);
    ctx.bezierCurveTo(36, 33, 52, 25, 54, 0);
    ctx.quadraticCurveTo(10, 9, -54, 0);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#aeb5b5';
    ctx.strokeStyle = '#e3e2da';
    ctx.beginPath();
    ctx.ellipse(0, 0, 54, 10.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const rice = gradient(ctx, 0, -24, 12, 13, [[0, '#fff9df'], [.62, '#fffbef'], [1, '#e3d6b5']]);
    ctx.fillStyle = rice;
    ctx.strokeStyle = '#c7bea3';
    ctx.beginPath();
    ctx.moveTo(-45, 0);
    ctx.bezierCurveTo(-41, -5, -35, -10, -28, -10);
    ctx.bezierCurveTo(-25, -16, -17, -19, -11, -17);
    ctx.bezierCurveTo(-5, -22, 4, -21, 10, -18);
    ctx.bezierCurveTo(20, -20, 27, -16, 31, -11);
    ctx.bezierCurveTo(36, -12, 42, -6, 45, 0);
    ctx.bezierCurveTo(20, 8, -19, 8, -45, 0);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#d2c4a8';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-24, -8);
    ctx.quadraticCurveTo(-20, -10, -16, -8);
    ctx.moveTo(-1, -14);
    ctx.quadraticCurveTo(2, -16, 6, -14);
    ctx.moveTo(12, -5);
    ctx.quadraticCurveTo(17, -8, 21, -6);
    ctx.stroke();
    ctx.restore();
  }

  function drawPencil(ctx, pen) {
    if (!pen) return;
    ctx.save();
    ctx.translate(pen.x, pen.y);
    ctx.rotate(pen.angle);
    ctx.lineJoin = 'round';
    ctx.lineWidth = 1.18;
    ctx.strokeStyle = '#673f34';
    ctx.fillStyle = '#ebac68';
    ctx.beginPath();
    ctx.moveTo(-24, -3.2);
    ctx.lineTo(18, -3.2);
    ctx.lineTo(tipDistance, 0);
    ctx.lineTo(18, 3.2);
    ctx.lineTo(-24, 3.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#6a493e';
    ctx.beginPath();
    ctx.moveTo(24, -1.36);
    ctx.lineTo(tipDistance, 0);
    ctx.lineTo(24, 1.36);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#bd765f';
    ctx.fillRect(-23.5, -2.55, 6, 5.1);
    ctx.fillStyle = '#f9cf92';
    ctx.fillRect(-17, -2.1, 34, 1.15);
    ctx.restore();
  }

  function draw(ctx, state) {
    drawBowl(ctx);
    drawBook(ctx, state);
    drawPencil(ctx, state.pen);
  }

  window.MascotDesk = { draw, drawShadow, pageCorner, penTip, writingPoint };
})();
