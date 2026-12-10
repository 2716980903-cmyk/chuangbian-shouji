(() => {
  const scene = document.querySelector('#mascot-scene');
  const image = scene?.querySelector('.mascot-actor img');
  const desk = window.MascotDesk;
  if (!image || !desk || !window.MascotRig) return;

  const width = 1000;
  const height = 650;
  const canvas = document.createElement('canvas');
  const actor = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const actorCtx = actor.getContext('2d');
  if (!ctx || !actorCtx) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  function sceneVideo(source, className) {
    const video = document.createElement('video');
    video.className = className;
    video.muted = true;
    video.playsInline = true;
    video.preload = 'none';
    video.hidden = true;
    video.setAttribute('aria-hidden', 'true');
    video.src = source;
    scene.append(video);
    return video;
  }

  function createClip(mode, introFile, idleFile, className, idleClass) {
    const intro = sceneVideo('assets/' + introFile, className);
    const idle = sceneVideo('assets/' + idleFile, className + ' ' + idleClass);
    idle.loop = true;
    const clip = { mode, intro, idle, hold: false };
    intro.addEventListener('loadedmetadata', () => {
      if (activeClip === clip && clip.hold) holdLastFrame(clip);
    });
    intro.addEventListener('ended', () => {
      if (activeClip === clip) {
        markPhase(mode === 'life' ? 'read' : 'experiment');
        playIdle(clip);
      }
    });
    intro.addEventListener('error', () => {
      if (activeClip === clip) selectMode(mode, true);
    });
    // The ended frame stays underneath until the decoder presents the first idle frame.
    idle.addEventListener('playing', () => {
      const reveal = () => {
        if (activeClip === clip && !clip.hold && intro.ended && !idle.paused && !idle.hidden) {
          idle.classList.add('is-playing');
          markPhase('breathing');
        }
      };
      if (idle.requestVideoFrameCallback) idle.requestVideoFrameCallback(reveal);
      else reveal();
    });
    idle.addEventListener('error', () => stopIdle(clip));
    return clip;
  }

  let activeClip = null;
  const clips = new Map([
    ['life', createClip('life', 'life-reading.mp4', 'life-breath.mp4', 'mascot-reading', 'mascot-breath')],
    ['work', createClip('work', 'work-campus.mp4', 'work-campus-idle.mp4', 'mascot-campus', 'mascot-campus-idle')]
  ]);

  const modes = new Set(['work', 'life']);
  const parkedPen = { x: 608, y: 519, angle: .12 };
  const writingAngle = 2.23;
  const handOnBook = [489, 515];
  const mix = (a, b, t) => a + (b - a) * t;
  const point = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
  const ease = (t) => t * t * t * (10 + t * (-15 + 6 * t));
  const arc = (t) => 4 * t * (1 - t);
  let rig;
  let frame = 0;
  let cueStart = 0;
  let state;
  let phases = [];
  let currentMode = null;
  let desired = modes.has(scene.dataset.mode) ? scene.dataset.mode : 'home';
  let visible = modes.has(desired) && !scene.closest('[hidden]');
  let lastRender = 0;

  function stopIdle({ idle }) {
    idle.pause();
    idle.hidden = true;
    idle.classList.remove('is-playing');
    if (idle.currentTime > 0 && !idle.error) idle.currentTime = 0;
  }

  function playIdle(clip) {
    if (document.hidden || activeClip !== clip || !clip.intro.ended || clip.hold || clip.idle.error) return;
    clip.idle.hidden = false;
    clip.idle.play().catch(error => {
      if (error.name !== 'AbortError' && activeClip === clip) stopIdle(clip);
    });
  }

  function holdLastFrame(clip) {
    const { intro } = clip;
    clip.hold = true;
    intro.pause();
    if (Number.isFinite(intro.duration)) {
      intro.currentTime = Math.max(0, intro.duration - 0.01);
      markPhase(clip.mode === 'life' ? 'read' : 'experiment');
    } else {
      intro.preload = 'auto';
    }
  }

  function playIntro(clip) {
    clip.intro.play().catch(error => {
      if (activeClip === clip && error.name === 'NotAllowedError') holdLastFrame(clip);
    });
  }

  function startClip(clip) {
    stopIdle(clip);
    if (clip.mode === 'work' && !clip.intro.hasAttribute('poster')) {
      clip.intro.poster = 'assets/work-poster.webp';
    }
    clip.intro.hidden = false;
    clip.hold = reduced.matches;
    if (clip.hold) {
      holdLastFrame(clip);
      return;
    }
    clip.idle.preload = 'auto';
    clip.intro.currentTime = 0;
    markPhase(clip.mode === 'life' ? 'reading-video' : 'campus-video');
    if (!document.hidden) playIntro(clip);
  }

  function neutral() {
    return {
      left: rig.rest.left,
      right: rig.rest.right,
      nod: 0,
      lean: 0,
      open: 1,
      turn: 0,
      style: .18,
      ink: 0,
      pen: parkedPen,
      contact: ''
    };
  }

  function blend(from, to, t) {
    return {
      left: point(from.left, to.left, t),
      right: point(from.right, to.right, t),
      nod: mix(from.nod, to.nod, t),
      lean: mix(from.lean, to.lean, t),
      open: mix(from.open, to.open, t),
      turn: mix(from.turn, to.turn, t),
      style: mix(from.style, to.style, t),
      ink: mix(from.ink, to.ink, t),
      pen: {
        x: mix(from.pen.x, to.pen.x, t),
        y: mix(from.pen.y, to.pen.y, t),
        angle: mix(from.pen.angle, to.pen.angle, t)
      },
      contact: to.contact
    };
  }

  function writingPose(progress) {
    const tip = desk.writingPoint(progress);
    const angle = writingAngle + .085 * Math.sin(progress * Math.PI * 9);
    const offset = desk.penTip({ x: 0, y: 0, angle });
    const pen = { x: tip[0] - offset[0], y: tip[1] - offset[1], angle };
    return { right: [pen.x, pen.y], pen };
  }

  function holdPencil(pose) {
    pose.right = [pose.pen.x, pose.pen.y];
  }

  function liftPencil(pose, t) {
    pose.pen.y -= 13 * arc(t);
    holdPencil(pose);
  }

  function reach(pose, t) {
    pose.right[1] -= 13 * arc(t);
  }

  function routeMotion(mode) {
    const start = state;
    let end = start;
    phases = [];
    function add(name, duration, changes, guide) {
      const from = end;
      end = { ...from, ...changes };
      phases.push({ name, duration, from, to: end, guide });
    }

    const dock = [parkedPen.x, parkedPen.y];
    const putDown = () => add('set-pencil-down', 375, {
      pen: parkedPen, right: dock, contact: 'pen'
    }, liftPencil);

    if (start.contact === 'pen') putDown();
    if (start.turn > .002 && start.turn < .998) {
      add('settle-page', 245, {
        turn: start.turn < .29 ? 0 : 1,
        right: [551, 495],
        contact: ''
      }, reach);
    }

    if (mode === 'work') {
      add('look-at-notebook', 230, {
        left: handOnBook, right: rig.rest.right, nod: .43, lean: -.18, contact: ''
      });
      add('reach-pencil', 340, { right: dock, nod: .52 }, reach);
      add('grip-pencil', 305, { ...writingPose(0), contact: 'pen', nod: .61 }, liftPencil);
      const existingInk = end.ink;
      add('write', 1680, { ...writingPose(1), ink: 1, nod: .68 }, (pose, t) => {
        Object.assign(pose, writingPose(t));
        pose.ink = Math.max(existingInk, t);
        pose.nod += .065 * Math.sin(t * Math.PI * 5);
      });
      putDown();
      add('rest', 285, { right: [554, 490], nod: .37, lean: 0, contact: '' }, reach);
    } else if (mode === 'life') {
      // The stationary page and the completed turn have the same outline.
      end = { ...end, turn: 0 };
      add('look-at-book', 235, {
        left: [487, 528], right: rig.rest.right, nod: .46, lean: .2, contact: ''
      });
      add('reach-page', 375, { right: desk.pageCorner(0), nod: .59 }, reach);
      add('turn-page', 590, {
        turn: .58, right: desk.pageCorner(.58), nod: .32, lean: .07, contact: 'page'
      }, (pose) => {
        pose.right = desk.pageCorner(pose.turn);
      });
      add('release-page', 375, {
        turn: 1, right: [554, 494], nod: .48, style: .82, contact: ''
      }, reach);
      add('read', 250, { right: [556, 496], nod: .39, lean: .11 });
    } else {
      add('rest', 430, {
        left: rig.rest.left, right: rig.rest.right, nod: 0, lean: 0, contact: ''
      }, reach);
    }

    if (reduced.matches) {
      state = mode === 'work'
        ? { ...end, ...writingPose(.74), ink: 1, contact: 'pen' }
        : end;
      phases = [];
    }
  }

  function markPhase(name) {
    if (scene.dataset.motionPhase !== name) scene.dataset.motionPhase = name;
  }

  function sample(time) {
    let phase = phases[0];
    while (phase && time >= cueStart + phase.duration) {
      state = phase.to;
      cueStart += phase.duration;
      phases.shift();
      phase = phases[0];
    }
    if (!phase) {
      markPhase('idle');
      return state;
    }
    const elapsed = Math.max(0, (time - cueStart) / phase.duration);
    const progress = phase.name === 'write' ? elapsed : ease(elapsed);
    state = blend(phase.from, phase.to, progress);
    phase.guide?.(state, progress);
    markPhase(phase.name);
    return state;
  }

  function copyActor(targetCtx) {
    targetCtx.drawImage(actor, 0, 0, actor.width, actor.height, 0, 0, width, height);
  }

  function layerHands(pose) {
    ctx.save();
    ctx.beginPath();
    for (const [x, y] of [pose.left, pose.right]) {
      ctx.moveTo(x + 15, y);
      ctx.ellipse(x, y - 1, 16, 17, 0, 0, Math.PI * 2);
    }
    ctx.clip();
    copyActor(ctx);
    ctx.restore();
  }

  function paint(time) {
    if (!state || !canvas.width || !canvas.height || activeClip) return;
    const pose = sample(time);
    const blinkTime = ((time - 900) % 4100 + 4100) % 4100;
    const blink = blinkTime < 145 ? Math.sin(Math.PI * (blinkTime / 145)) : 0;
    const breath = .36 * Math.sin(time / 980);
    actorCtx.setTransform(actor.width / width, 0, 0, actor.height / height, 0, 0);
    actorCtx.clearRect(0, 0, width, height);
    rig.draw(actorCtx, { ...pose, blink: reduced.matches ? 0 : blink, breath: reduced.matches ? 0 : breath });
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    ctx.clearRect(0, 0, width, height);
    desk.drawShadow?.(ctx, pose);
    copyActor(ctx);
    desk.draw(ctx, pose);
    layerHands(pose);
  }

  function schedule() {
    if (rig && !frame && visible && !document.hidden && !reduced.matches && !activeClip) {
      frame = requestAnimationFrame(tick);
    }
  }

  function tick(time) {
    frame = 0;
    if (!visible || document.hidden || reduced.matches) return;
    if (time - lastRender >= 14) {
      paint(time);
      lastRender = time;
    }
    schedule();
  }

  function measure() {
    const bounds = scene.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    const density = Math.min(devicePixelRatio || 1, 1.6);
    const pixelWidth = Math.max(1, Math.round(bounds.width * density));
    const pixelHeight = Math.max(1, Math.round(bounds.height * density));
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = actor.width = pixelWidth;
      canvas.height = actor.height = pixelHeight;
    }
    paint(performance.now());
  }

  function selectMode(mode, restart = false) {
    visible = modes.has(mode);
    desired = mode;
    const selected = clips.get(mode);
    const nextClip = selected && !selected.intro.error ? selected : null;
    if (activeClip && activeClip !== nextClip) {
      stopIdle(activeClip);
      activeClip.intro.pause();
      activeClip.intro.hidden = true;
      phases = [];
      currentMode = null;
      if (rig) state = neutral();
    }
    activeClip = nextClip;
    if (activeClip || !visible) {
      cancelAnimationFrame(frame);
      frame = 0;
      if (activeClip && (activeClip.intro.hidden || restart)) startClip(activeClip);
      currentMode = visible ? mode : null;
      return;
    }
    if (!rig) return;
    if (mode !== currentMode || restart) {
      const now = performance.now();
      sample(now);
      routeMotion(mode);
      cueStart = now;
      currentMode = mode;
    }
    measure();
    schedule();
  }

  function start() {
    if (rig || !image.naturalWidth) return;
    rig = window.MascotRig.create(image);
    state = neutral();
    canvas.className = 'mascot-animation';
    canvas.setAttribute('aria-hidden', 'true');
    scene.append(canvas);
    scene.dataset.animated = 'true';
    new ResizeObserver(measure).observe(scene);
    if (visible) selectMode(desired);
  }

  document.addEventListener('journal:route', (event) => selectMode(event.detail?.mode));
  document.addEventListener('visibilitychange', () => {
    if (activeClip && !activeClip.hold) {
      if (document.hidden) {
        activeClip.intro.pause();
        activeClip.idle.pause();
      } else if (activeClip.intro.ended) {
        playIdle(activeClip);
      } else {
        playIntro(activeClip);
      }
    }
    schedule();
  });
  reduced.addEventListener('change', () => {
    if (visible) selectMode(desired, true);
  });
  if (visible) selectMode(desired);
  if (image.complete) start();
  else image.addEventListener('load', start, { once: true });
})();

