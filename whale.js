(() => {
  'use strict';
  const home = document.getElementById('home-pet');
  const desk = document.getElementById('desk-pet');
  const panel = document.getElementById('sketchbook');
  const caption = document.querySelector('.pet-caption');
  const line = document.getElementById('pal-line');
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  const toggle = document.getElementById('pet-motion');
  const artRoot = new URL('assets/whale/', document.baseURI);
  const outfits = [
    {label: '小鲸鱼来陪写啦。', prop: 'jingyu'},
    {label: '戴好眼镜，认真观察。', prop: 'ParamCheek70'},
    {label: '今天系一只紫色蝴蝶结。', prop: 'ParamCheek81'},
    {label: '喵？我是鲸鱼呀。', prop: 'ParamCheek83'},
    {label: '还是最喜欢这对小鱼鳍。', prop: null}
  ];
  let active = home;
  let homeSeen = false;
  let blocked = false;
  let live;
  let loading;
  let failed = false;
  let animation = 0;
  let last = 0;
  let clock = 0;
  let captionTimer;
  let poseTimer;
  let gazeUntil = 0;
  let inkUntil = 0;
  let actionEnds = 0;
  let outfit = 0;
  let left = 0, up = 0, targetX = 0, targetY = 0;
  const looks = new Map(outfits.filter(o => o.prop).map(o => [o.prop, 0]));
  const appearanceKey = 'window-journal:look:' + location.pathname;
  const pauseKey = 'window-journal:pause:' + location.pathname;
  let pause;
  try {
    if (localStorage.getItem(pauseKey) === '1') pause = true;
    const key = Number(localStorage.getItem(appearanceKey));
    if (Number.isInteger(key) && outfits[key]) outfit = key;
  } catch { /* The companion works in private browsing too. */ }
  if (outfits[outfit].prop) looks.set(outfits[outfit].prop, 1);

  // Eight poses rendered from the very same model. Keep touch and keyboard
  // interactions available without starting WebGL in reduced-motion mode.
  const still = document.createElement('span');
  still.className = 'whale-pose';
  still.setAttribute('aria-hidden', 'true');
  const useStill = () => failed || (pause ?? (!motion.matches || !!navigator.connection?.saveData));
  let poseSheet;
  function pose(index = outfit) {
    clearTimeout(poseTimer);
    if (!poseSheet) {
      poseSheet = new Image();
      poseSheet.onload = () => { if (useStill() || !live) active.append(still); };
      poseSheet.src = new URL('poses.webp?v=c51', artRoot).href;
    }
    still.style.backgroundPosition = (index % 4 * 100/3) + '% ' + (index > 3 ? 100 : 0) + '%';
    if (poseSheet.naturalWidth && still.parentElement !== active) active.append(still);
    if (index > 4) poseTimer = setTimeout(() => { if (useStill()) pose(); }, 2200);
  }

  function loadScript(name) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = new URL(name + '?v=1', artRoot).href;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Could not load ' + name));
      document.head.append(script);
    });
  }

  // Purism's v5 API stores render order on the model. A few masks in this
  // particular MOC also contain -1 placeholders, which the renderer can't use.
  function adaptCore(core) {
    return { ...core, Model: class extends core.Model {
      static fromMoc(moc) {
        const model = core.Model.fromMoc(moc);
        if (!model) return null;
        const d = model.drawables;
        d.renderOrders = model.renderOrders;
        d.masks = d.masks.map(mask => mask.filter(id => id >= 0 && id < d.count));
        d.maskCounts = Int32Array.from(d.masks, mask => mask.length);
        return model;
      }
    }};
  }

  // Blob/data URLs also work when index.html is opened directly from a USB drive.
  function unpack(data) {
    const blob = (bytes, type) => URL.createObjectURL(new Blob([bytes], {type}));
    const json = obj => blob(JSON.stringify(obj), 'application/json');
    const moc = Uint8Array.from(atob(data.moc), ch => ch.charCodeAt(0));
    const motions = {};
    for (const [group, track] of Object.entries(data.motions)) {
      motions[group] = [{File: json(track), FadeInTime: track.Meta.FadeInTime, FadeOutTime: track.Meta.FadeOutTime}];
    }
    return {
      url: new URL('WindowWhale.model3.json', artRoot).href, Version: 3, Groups: data.groups,
      motionData: data.motions,
      FileReferences: {
        Moc: blob(moc, 'application/octet-stream'), Textures: data.textures,
        Physics: json(data.physics), Motions: motions
      }
    };
  }

  // Selected in the side-by-side preview: C · 俏皮 at 51%.
  // The last blend runs after physics. A blink can still close the eyes fully.
  function installPlayfulFace(parent, indices) {
    const amount = .51;
    const core = parent.coreModel;
    const {parameters, drawables} = core._model;
    const {values, minimumValues, maximumValues} = parameters;
    const read = key => values[indices[key]];
    const before = new Float32Array(values.length);
    function add(key, delta) {
      const i = indices[key];
      values[i] = Math.max(minimumValues[i], Math.min(maximumValues[i], values[i] + delta));
    }

    const group = names => new Set(names.map(id => drawables.ids.indexOf(id)).filter(i => i >= 0));
    const eyes = group(['TY_eye_L', 'TY_eye_R']);
    const lashes = group(['eyebrow_l', 'eyebrow_r', 'eyebrow_l3', 'eyebrow_r2',
      ...drawables.ids.filter(id => /^(?:bk_)?eye_[lr]_u/.test(id))]);
    const cheeks = group(['blusher_r2', 'blusher_l2']);
    const nose = group(['nose_1', 'nose_2']);
    const mouth = group(['mouth_u1', 'mouth_u2', 'mouth_d1', 'mouth_d2', 'tongue', 'oral_cavity']);
    const cavity = drawables.ids.indexOf('oral_cavity');
    const multiply = core.getMultiplyColor.bind(core);
    const screen = core.getScreenColor.bind(core);
    const opacity = core.getDrawableOpacity.bind(core);
    function tint(c, r, g, b) {
      c.r += (r - c.r) * amount;
      c.g += (g - c.g) * amount;
      c.b += (b - c.b) * amount;
      return c;
    }
    core.getMultiplyColor = i => {
      const color = multiply(i);
      return eyes.has(i) ? tint(color, .925, .74, 1) : color;
    };
    core.getScreenColor = i => {
      const color = screen(i);
      if (eyes.has(i)) return tint(color, .046, .023, .075);
      return lashes.has(i) ? tint(color, .053, .022, .053) : color;
    };
    core.getDrawableOpacity = i => opacity(i) * (1 - amount * (cheeks.has(i) ? .19 : nose.has(i) ? .3 : 0));

    // Move the six mouth meshes together around the animated mouth center.
    // Never change the shared source vertices used by the rest of the model.
    const vertices = core.getDrawableVertices.bind(core);
    const scratch = new Map();
    let lipScale = 1, centerX, centerY;
    core.getDrawableVertices = i => {
      const v = vertices(i);
      if (lipScale === 1 || !mouth.has(i) || cavity < 0) return v;
      if (centerX === undefined) {
        const inner = vertices(cavity);
        let x = 0, y = 0;
        for (let j=0; j<inner.length; j+=2) { x += inner[j]; y += inner[j+1]; }
        centerX = x * 2 / inner.length;
        centerY = y * 2 / inner.length;
      }
      if (!scratch.has(i)) scratch.set(i, new Float32Array(v.length));
      const result = scratch.get(i);
      for (let j=0; j<v.length; j+=2) {
        result[j] = centerX + (v[j] - centerX) * lipScale;
        result[j+1] = centerY + (v[j+1] - centerY) * (.55 + .45 * lipScale);
      }
      return result;
    };

    parent.on('beforeModelUpdate', function playfulExpression() {
      before.set(values);
      const acting = Math.min(1, Math.max(read('phone7'), read('love'), read('chuipaopao'), read('chuipaopao3')));
      const rest = 1 - acting;
      add('ParamEyeLOpen', read('ParamEyeLOpen') * (.825 - 1) * (1 - .7 * acting));
      add('ParamEyeROpen', read('ParamEyeROpen') * (.988 - 1) * (1 - .7 * acting));
      add('ParamBrowLY', .28 * (.75 + .25 * rest));
      add('ParamBrowRY', -.38 * (.75 + .25 * rest));
      add('ParamBrowLAngle', .24 * (.72 + .28 * rest));
      add('ParamBrowRAngle', -.33 * (.72 + .28 * rest));
      const open = Math.min(read('ParamEyeLOpen'), read('ParamEyeROpen'));
      add('Param3', 12 * open);
      add('Param6', -17 * open);
      add('Param7', 6 * open);
      add('ParamEyeBallY', .076 * open);
      add('Paramhh2', .095 * rest);
      // Leave the original mouth in control for gestures and chewing gum.
      const relaxed = Math.min(1, Math.max(0, (1 - read('ParamMouthForm')) / .68));
      add('ParamMouthForm', (.92 - .32) * relaxed * rest);
      add('ParamMouthOpenY', .186 * rest * (1 - read('ParamMouthOpenY')));
      add('ParamBrowRForm2', .8 * rest);
      centerX = undefined;
      lipScale = 1 + ((.94 - 1) * rest) * amount;
      for (let i=0; i<values.length; i++) values[i] = before[i] + amount * (values[i] - before[i]);
    });
  }

  async function mount() {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    if (!window.WebAssembly || !window.WebGLRenderingContext) throw new Error('WebGL unavailable');
    await Promise.all([
      loadScript('window-whale.js'),
      loadScript('purismcore.js').then(() => {
        window.Live2DCubismCore = adaptCore(window.PurismCore);
        return loadScript('pixi-live2d.js');
      })
    ]);
    const api = window.__dshLive2dPetVendor;
    api.extensions.add(api.Live2DPlugin);
    api.Assets.setPreferences({preferWorkers:false});
    const app = new api.Application();
    const size = Math.min(600, Math.ceil(300 * (window.devicePixelRatio || 1)) + 64);
    await app.init({
      canvas, width:size, height:size, backgroundAlpha:0, autoStart:false, preference:'webgl',
      antialias:true, powerPreference:'low-power', autoDensity:false
    });
    const settings = unpack(window.WindowWhaleData);
    delete window.WindowWhaleData;
    const model = await api.Live2DModel.from(settings, {
      autoFocus:false, autoHitTest:false, autoUpdate:false, motionPreload:'ALL',
      textureOptions:{ preferWorkers:false, preferCreateImageBitmap:false }
    });
    const parent = model.internalModel;
    const source = parent.coreModel._model;
    const params = source.parameters;
    const indices = Object.fromEntries(params.ids.map((id, i) => [id,i]));
    // The motion player persists the last keyframe, even when a different
    // action interrupts it. Clear only the channels owned by the four tracks.
    const animated = new Set(Object.values(settings.motionData ?? {}).flatMap(m => m.Curves.map(c => c.Id)));
    const reset = Array.from(animated, key => indices[key]).filter(i => i !== undefined);
    parent.on('beforeMotionUpdate', () => {
      for (const i of reset) params.values[i] = params.defaultValues[i];
    });
    // The v5 compatibility layer clears per-frame change bits before the mask pass.
    parent.coreModel.getDrawableDynamicFlagVertexPositionsDidChange = id => id >= 0 && id < source.drawables.count;
    installPlayfulFace(parent, indices);
    model.anchor.set(.5,.5);
    model.scale.set(size / source.canvasinfo.CanvasWidth);
    model.position.set(size * .449, size * .519);
    app.stage.addChild(model);

    function add(key, value) {
      const i = indices[key];
      params.values[i] = Math.max(params.minimumValues[i], Math.min(params.maximumValues[i], params.values[i] + value));
    }
    // The custom idle supplies its own blink, breath and writing curves. Add
    // gaze here so the model's original hair and ear physics see each movement.
    parent.updateNaturalMovements = () => {
      add('ParamAngleX', left * 12);
      add('ParamAngleY', up * 10);
      add('ParamAngleZ', left * -3.5);
      add('ParamEyeBallX', left * .74);
      add('ParamEyeBallY', up * .75);
      add('ParamBodyAngleX', left * 2.4);
      add('ParamBodyAngleY', up * 1.4);
      if (clock < inkUntil) {
        add('pointX', 6 * left + Math.sin(clock * .014) * 3);
        add('pointY', up * 4);
        add('pointZ', .35);
      }
      for (const [id, value] of looks) params.values[indices[id]] = value;
      // Keep the three clickable ink symbols legible on the paper at night.
      params.values[indices.cc2] = 0;
      params.values[indices.baleite] = looks.get('ParamCheek70');
    };
    canvas.addEventListener('webglcontextlost', () => fallback('绘图暂时休息，贴纸还能用。'));
    live = {app,model,canvas,priority:api.MotionPriority.FORCE};
    await model.motion('Idle', 0, api.MotionPriority.IDLE);
    paint(34);
    canvas.dataset.ready = 'true';
    sync();
  }

  function paint(delta) {
    clock += delta;
    const smooth = 1 - Math.exp(-delta / 200);
    const following = clock < gazeUntil;
    left += ((following ? targetX : 0) - left) * smooth;
    up += ((following ? targetY : 0) - up) * smooth;
    for (const [id, value] of looks) {
      const goal = outfits[outfit].prop === id ? 1 : 0;
      looks.set(id, value + (goal - value) * (1 - Math.exp(-delta/88)));
    }
    live.model.update(delta);
    live.app.render();
  }

  function visible() {
    return !document.hidden && !blocked && (panel.open || (homeSeen && !document.getElementById('home-view').hidden));
  }

  function tick(time) {
    animation = 0;
    if (!visible() || !live || useStill()) return;
    const gap = last ? time - last : 34;
    if (gap >= 1000 / 30 - .6) {
      last = time;
      try { paint(Math.min(gap, 80)); }
      catch (error) { console.warn('Live2D', error); fallback(); return; }
    }
    animation = requestAnimationFrame(tick);
  }

  function fallback(message) {
    failed = true;
    if (animation) cancelAnimationFrame(animation);
    animation = 0;
    live?.canvas.remove();
    live = null;
    document.documentElement.dataset.whale = 'still';
    toggle.hidden = true;
    pose();
    if (panel.open) line.textContent = message || '这里用静态贴纸陪你画。';
  }

  function ensureModel() {
    if (failed) return Promise.resolve();
    if (!loading) {
      document.documentElement.dataset.whale = 'loading';
      // A slower connection may take several seconds to fetch the model.
      // The lightweight version can already respond during that interval.
      const waiting = setTimeout(() => { if (!live && visible()) pose(); }, 650);
      loading = mount().then(() => {
        if (live && !useStill()) document.documentElement.dataset.whale = 'ready';
      }).catch(error => {
        console.warn('Live2D 回退到静态贴纸', error);
        fallback();
      }).finally(() => clearTimeout(waiting));
    }
    return loading;
  }

  function sync() {
    active = panel.open ? desk : home;
    toggle.toggleAttribute('data-still', useStill());
    toggle.title = useStill() ? '开启大肥鱼的动作' : '暂停大肥鱼的动作';
    toggle.setAttribute('aria-label', toggle.title);
    if (useStill()) {
      live?.canvas.remove();
      document.documentElement.dataset.whale = 'still';
      if (visible() && still.parentElement !== active) pose();
    } else {
      if (live) {
        still.remove();
        document.documentElement.dataset.whale = 'ready';
        if (live.canvas.parentElement !== active) active.append(live.canvas);
      } else if (loading) {
        document.documentElement.dataset.whale = 'loading';
        if (still.parentElement && still.parentElement !== active) active.append(still);
      }
    }
    if (!visible() || useStill()) {
      cancelAnimationFrame(animation);
      animation = 0;
      last = 0;
      return;
    }
    if (!live) ensureModel();
    if (live && !animation) animation = requestAnimationFrame(tick);
  }

  function say(message) {
    if (panel.open) { line.textContent = message; return; }
    caption.textContent = message;
    caption.hidden = false;
    clearTimeout(captionTimer);
    captionTimer = setTimeout(() => { caption.hidden = true; }, 2200);
  }

  async function play(name, message) {
    if (message) say(message);
    if (motion.matches) window.JournalPaper.sparkle(active);
    const nextPose = ({TapHead:5, TapBody:6, BubbleGum:7})[name] ?? outfit;
    if (!live && !useStill()) {
      pose(nextPose);
      await ensureModel();
    }
    if (useStill()) {
      pose(nextPose);
      return;
    }
    if (!live || !visible()) return;
    const duration = {TapHead:2560, TapBody:2750, BubbleGum:5000};
    if (!duration[name]) return;
    actionEnds = clock + duration[name];
    try {
      await live.model.motion(name, 0, live.priority, {loop:false});
    } catch (error) { console.warn('Live2D action', error); }
    sync();
  }

  function look(x, y, ink = false) {
    if (!live || !animation) return;
    const clamp = n => Math.max(-1, Math.min(n, 1));
    targetX = clamp(x);
    targetY = clamp(y);
    gazeUntil = clock + (ink ? 650 : 2100);
    if (ink) inkUntil = clock + 460;
  }

  function follow(event) {
    if (!animation || event.pointerType === 'touch' || event.target.id === 'ink-paper') return;
    const rect = active.getBoundingClientRect();
    const radius = Math.max(140, rect.width * 1.5);
    look((event.clientX - rect.left - rect.width * .43) / radius, (rect.top + rect.height * .47 - event.clientY) / radius);
  }
  window.addEventListener('pointermove', follow, {passive:true});
  window.addEventListener('blur', () => { gazeUntil = 0; });
  [desk,home].forEach(target => target.addEventListener('click', event => {
    const rect = target.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    if (event.detail && y > .68 && target === home) {
      document.querySelector('.sketch-invite').click();
    } else if (event.detail && (x > .73 || y > .65)) {
      play('TapBody', '耶，接住这份好心情！');
    } else {
      play('TapHead', '嘿嘿，耳朵有点痒。');
    }
  }));
  document.querySelector('[data-play="bubble"]').addEventListener('click', () => play('BubbleGum', '呼——小心泡泡！'));
  document.querySelector('[data-play="dress"]').addEventListener('click', () => {
    outfit = (outfit + 1) % outfits.length;
    try { localStorage.setItem(appearanceKey, String(outfit)); } catch {}
    play('dress', outfits[outfit].label);
  });

  const visibility = new IntersectionObserver(records => {
    homeSeen = records[records.length - 1].isIntersecting;
    sync();
  });
  visibility.observe(home);
  const dialogs = new MutationObserver(() => {
    blocked = !!document.querySelector('dialog[open]:not(#sketchbook)');
    caption.hidden = true;
    sync();
  });
  document.querySelectorAll('dialog').forEach(d => dialogs.observe(d, {attributes:true,attributeFilter:['open']}));
  const pageStatus = document.getElementById('book-page');
  new MutationObserver(() => {
    if (!live || panel.open || !visible() || clock < actionEnds || useStill()) return;
    play('TapHead');
  }).observe(pageStatus, {childList:true});
  document.addEventListener('visibilitychange', sync);
  document.addEventListener('journal:route', sync);
  toggle.addEventListener('click', () => {
    // An explicit play overrides data-saver or reduced motion for this visit only.
    pause = !useStill();
    try {
      if (pause) localStorage.setItem(pauseKey, '1');
      else localStorage.removeItem(pauseKey);
    } catch {}
    sync();
    say(pause ? '我安静陪你画一会儿。' : '我回来啦，画到哪儿了？');
  });
  function preferenceChanged() {
    if (pause === false && (!motion.matches || navigator.connection?.saveData)) pause = undefined;
    sync();
  }
  motion.addEventListener('change', preferenceChanged);
  navigator.connection?.addEventListener?.('change', preferenceChanged);
  window.addEventListener('pageshow', sync);
  window.WindowPet = {look, play, say, sync};
})();
