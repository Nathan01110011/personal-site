(() => {
  'use strict';
  const app = document.querySelector('.pint-app');
  const canvas = app.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const slider = document.getElementById('pint-tilt');
  const motionButton = app.querySelector('.pint-motion');
  const status = app.querySelector('.pint-status');
  const physics = window.NathanPintPhysics;
  const refillButton = app.querySelector('.pint-refill');
  const motionAvailable = window.isSecureContext && typeof window.DeviceOrientationEvent === 'function';
  const permissionRequired = motionAvailable && typeof DeviceOrientationEvent.requestPermission === 'function';
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mobileLayout = window.matchMedia('(max-width: 767px), (max-height: 500px), (pointer: coarse) and (hover: none)');
  let active = false, frame = 0, lastTime = 0, fill = 1, tilt = 0, targetTilt = 0;
  let motionEnabled = false, motionListening = false, motionTimer = 0, permissionAttempt = 0;
  let width = 0, height = 0, pointer = null, foam = 0, slosh = 0, filling = false, fillPulse = 0, manualTilt = false;
  const bubbles = Array.from({ length: 65 }, (_, i) => ({ x: (i * .6180339) % 1, y: Math.random(), r: 1 + i % 3 * .6, speed: .07 + i % 7 * .017 }));
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

  const picker = app.querySelector('.tap-picker');
  const menu = app.querySelector('#tap-menu');
  const taps = [...menu.querySelectorAll('[data-beer]')];
  const drinks = {
    lager: { colours: ['#ffe47b','#fbbb29','#d88506','#8c4605'], head: ['#fffef0','#e6c987'], bubbles: '#fff1b77a' },
    amber: { colours: ['#ffc04f','#dc6817','#942c07','#4f1006'], head: ['#fff1ce','#d69a56'], bubbles: '#ffc47e88' },
    stout: { colours: ['#472015','#1a0c09','#100907','#451306'], head: ['#fff2d7','#cfab78'], bubbles: '#dbc09942' },
    carling: { colours: ['#a3ac23','#616010','#342c10','#191908'], head: ['#c8db52','#686119'], bubbles: '#ceeb498a' }
  };
  let beerId = 'lager';
  const harp = new Path2D(app.querySelector('#harp-outline').getAttribute('d'));
  const strings = new Path2D(app.querySelector('#harp-strings').getAttribute('d'));
  function drawHarp(cx, cy, size) {
    ctx.save();
    ctx.translate(cx - size / 2, cy - size / 2);
    ctx.scale(size / 100, size / 100);
    const gold = ctx.createLinearGradient(0, 0, 80, 95);
    ['#af722a','#ffdf85','#d6a144','#fff2ac','#a9681e'].forEach((colour, i) => gold.addColorStop(i / 4, colour));
    ctx.strokeStyle = '#321304'; ctx.lineWidth = 2; ctx.stroke(harp);
    ctx.fillStyle = gold; ctx.fill(harp, 'evenodd');
    ctx.lineWidth = 1.6; ctx.strokeStyle = gold; ctx.stroke(strings);
    ctx.restore();
  }

  // Debris is painted inside the liquid clip. It disappears as the glass drains.
  const debris = Array.from({ length: 93 }, () => ({ x: Math.random(), y: Math.random() }));
  // Bake the expensive gradient layers and sediment once at CSS resolution.
  // The live liquid clip still controls which part is visible during a pour.
  let sludgeLayer;
  function makeSludgeLayer(w, h) {
    const layer = document.createElement('canvas');
    layer.width = Math.ceil(w);
    layer.height = Math.ceil(h);
    const ctx = layer.getContext('2d');
    const x = 0, y = 0;
    ctx.fillStyle = beerGradient(ctx, drinks.carling, x, y, w, h);
    ctx.fillRect(x, y, layer.width, layer.height);
    // Suspended pockets of murky brown silt.
    for (let i = 0; i < 12; i++) {
      const px = x + debris[i].x * w, py = y + debris[i].y * h;
      const silt = ctx.createRadialGradient(px, py, 0, px, py, w * .37);
      silt.addColorStop(0, i % 2 ? '#683309c9' : '#1f1604cc');
      silt.addColorStop(1, '#43330900');
      ctx.fillStyle = silt;
      ctx.fillRect(px - w * .38, py - w * .38, w * .76, w * .76);
    }
    for (let i = 0; i < debris.length; i++) {
      const bx = x + w * (.1 + debris[i].x * .8);
      const by = y + h * debris[i].y;
      const r = w * (.005 + i % 5 * .004);
      ctx.fillStyle = ['#1e210ac9','#96731eab','#0b16099c','#b3bb3e77'][i % 4];
      ctx.beginPath();
      for (let j = 0; j < 9; j++) {
        const a = j * 2 * Math.PI / 9, radius = r * (1 + .45 * Math.sin(i + j * 7));
        ctx.lineTo(bx + radius * Math.cos(a), by + radius * Math.sin(a));
      }
      ctx.fill();
    }
    // A sunken fish skeleton.
    ctx.save(); ctx.translate(x + w * .52, y + h * .69); ctx.rotate(-.43); ctx.scale(w / 315, w / 315);
    ctx.fillStyle = ctx.strokeStyle = '#c1b777'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-42, 0); ctx.lineTo(33, 0);
    for (let i = -25; i < 30; i += 11) {
      ctx.moveTo(i - 6, -12); ctx.lineTo(i, 0); ctx.lineTo(i - 6, 12);
    }
    ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-35,0); ctx.lineTo(-54,-12); ctx.lineTo(-54,12); ctx.fill();
    ctx.beginPath(); ctx.moveTo(28,-17); ctx.lineTo(55,0); ctx.lineTo(28,17); ctx.fill();
    ctx.fillStyle = '#211b08'; ctx.beginPath(); ctx.arc(37,-3,3,0,Math.PI*2); ctx.fill(); ctx.restore();
    return layer;
  }

  function drawSludge(x, y, w, h, now, surface) {
    if (!sludgeLayer || sludgeLayer.width !== Math.ceil(w) || sludgeLayer.height !== Math.ceil(h)) {
      sludgeLayer = makeSludgeLayer(w, h);
    }
    ctx.drawImage(sludgeLayer, x, y, w, h);
    const t = reduced.matches ? 0 : now / 1000;
    for (let i = 0; i < debris.length; i += 7) {
      const bx = x + w * (.1 + debris[i].x * .8);
      const by = y + h * (debris[i].y + .012 * Math.sin(t + i));
      ctx.strokeStyle = '#bc9062'; ctx.lineWidth = Math.max(1.5, w / 90); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(bx, by);
      ctx.bezierCurveTo(bx + 16, by - 13, bx - 13, by + 12, bx + 12, by + 13 + Math.sin(t * 4 + i) * 3);
      ctx.stroke();
    }
    // Viscous trails hang from the floating scum and recede with it.
    for (let i = 0; i < 13; i++) {
      const px = x + w * (.05 + .9 * i / 13), py = surface(px);
      const length = h * (.025 + .11 * debris[i].y + .009 * Math.sin(t + i));
      const radius = w * (.008 + .012 * debris[i].x);
      ctx.fillStyle = i % 2 ? '#93a329cc' : '#657318dd';
      ctx.beginPath(); ctx.moveTo(px - radius * 3, py - 4);
      ctx.quadraticCurveTo(px, py, px - radius, py + length);
      ctx.arc(px, py + length, radius, Math.PI, 0, true);
      ctx.quadraticCurveTo(px, py, px + radius * 3, py - 4); ctx.fill();
    }
  }

  function beerGradient(context, drink, x, y, w, h) {
    const gradient = context.createLinearGradient(x, y, x + w, y + h);
    drink.colours.forEach((colour, i) => gradient.addColorStop([0,.24,.7,1][i], colour));
    return gradient;
  }

  function glassPath(x, y, w, h) {
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x + w, y);
    ctx.lineTo(x + w * .87, y + h - 12);
    ctx.quadraticCurveTo(x + w * .86, y + h, x + w * .78, y + h);
    ctx.lineTo(x + w * .22, y + h);
    ctx.quadraticCurveTo(x + w * .14, y + h, x + w * .13, y + h - 12);
    ctx.closePath();
  }
  function vesselSize() {
    if (mobileLayout.matches) return { x: 0, y: 0, w: width, h: height, screen: true };
    const h = Math.min(height * .78, 540);
    const w = Math.min(width * .69, h * .60, 320);
    return { h, w, x: (width - w) / 2, y: height - h - Math.max(16, height * .045), screen: false };
  }
  function beginGlass(x, y, w, h) {
    // Table and the soft shadow beneath the glass.
    const table = ctx.createLinearGradient(0, height - 22, 0, height);
    table.addColorStop(0, '#79502c'); table.addColorStop(1, '#301c10');
    ctx.fillStyle = table; ctx.fillRect(0, height - 20, width, 20);
    ctx.fillStyle = '#0005'; ctx.beginPath(); ctx.ellipse(width / 2, y + h + 5, w * .66, 12, 0, 0, Math.PI * 2); ctx.fill();
    const rotation = manualTilt ? tilt * Math.PI / 180 : 0;
    const rotatedWidth = w * Math.abs(Math.cos(rotation)) + h * Math.abs(Math.sin(rotation));
    const rotatedHeight = h * Math.abs(Math.cos(rotation)) + w * Math.abs(Math.sin(rotation));
    const scale = manualTilt ? Math.min(1, (width - 16) / rotatedWidth, (height - 24) / rotatedHeight) : 1;
    const cx = x + w / 2, cy = y + h / 2;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(rotation); ctx.scale(scale, scale); ctx.translate(-cx, -cy);
    glassPath(x, y, w, h);
    ctx.fillStyle = '#ecf6f51a'; ctx.fill();
    ctx.save(); ctx.clip();
  }
  function finishGlass(x, y, w, h, stout) {
    const cx = x + w / 2;
    ctx.restore();
    if (stout) drawHarp(cx, y + h * .41, Math.min(w * .44, h * .29));
    // Reflections stay fixed on the glass while the contents respond to tilt.
    ctx.save(); glassPath(x, y, w, h); ctx.clip();
    const reflection = ctx.createLinearGradient(x, 0, x + w, 0);
    reflection.addColorStop(0, '#fff5'); reflection.addColorStop(.08, '#fff0'); reflection.addColorStop(.16, '#fff5'); reflection.addColorStop(.25, '#fff0'); reflection.addColorStop(.78, '#fff0'); reflection.addColorStop(.91, '#fff4'); reflection.addColorStop(1, '#fff1');
    ctx.fillStyle = reflection; ctx.fillRect(x, y, w, h);
    ctx.restore(); glassPath(x, y, w, h); ctx.strokeStyle = '#ecf6f5a6'; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(width / 2, y, w / 2, Math.max(3, w * .026), 0, 0, Math.PI * 2); ctx.strokeStyle = '#fff9'; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(width / 2, y + h - 7, w * .32, 4, 0, 0, Math.PI * 2); ctx.strokeStyle = '#fff5'; ctx.lineWidth = 4; ctx.stroke();
    ctx.restore();
  }
  function draw(now, dt, vessel = vesselSize(), liquid = physics.geometry(tilt, vessel.w / vessel.h, fill, vessel.screen)) {
    const { x, y, w, h, screen } = vessel;
    ctx.clearRect(0, 0, width, height);
    if (!screen) beginGlass(x, y, w, h);
    const slope = liquid.slope, level = liquid.level * h;
    const wave = reduced.matches ? 0 : Math.sin(now / 260) * slosh;
    // Decorative waves vanish at the rim so they cannot imply unmodelled spills.
    const surface = xx => y + level + (xx - width / 2) * slope + wave * Math.sin(clamp((xx - x) / w,0,1) * Math.PI) * Math.sin(now / 300);
    const drink = drinks[beerId];
    const stout = beerId === 'stout', sludge = beerId === 'carling';
    ctx.beginPath(); ctx.moveTo(x - 2, y + h + 3);
    for (let i = 0; i <= 40; i++) { const xx = x - 2 + (w + 4) * i / 40; ctx.lineTo(xx, surface(xx)); }
    ctx.lineTo(x + w + 2, y + h + 3); ctx.closePath();
    if (!sludge || fill <= .01) {
      ctx.fillStyle = beerGradient(ctx, drink, x, y, w, h);
      ctx.fill();
    }
    if (fill > .01) {
      ctx.save(); ctx.clip();
      if (sludge) drawSludge(x, y, w, h, now, surface);
      ctx.strokeStyle = drink.bubbles; ctx.lineWidth = .7;
      ctx.beginPath();
      for (const b of bubbles) {
        if (!reduced.matches) b.y = (b.y + dt * b.speed * (stout ? .28 : sludge ? .45 : 1)) % 1;
        const bx = x + w * (.08 + b.x * .84), by = y + h * (1 - b.y);
        const radius = b.r * (stout ? .45 : sludge ? 2.6 : 1);
        ctx.moveTo(bx + radius, by);
        ctx.arc(bx, by, radius, 0, Math.PI * 2);
      }
      ctx.stroke();
      ctx.restore();
      // Creamy foam follows the liquid plane and is clipped by the rim.
      const head = Math.min(h * (stout ? .095 : .07) + foam, h * .16);
      const foamHeight = screen ? Math.max(head, h * .08 + (sludge ? 7 : 3)) : head;
      ctx.beginPath(); ctx.moveTo(x - 2, surface(x - 2));
      for (let i = 0; i <= 40; i++) { const xx = x - 2 + (w + 4) * i / 40; ctx.lineTo(xx, surface(xx) - foamHeight + Math.sin(i * 1.9) * (stout ? .35 : sludge ? 6 : 2)); }
      for (let i = 40; i >= 0; i--) { const xx = x - 2 + (w + 4) * i / 40; ctx.lineTo(xx, surface(xx) + (stout ? h * .035 : 2)); }
      ctx.closePath(); const cream = ctx.createLinearGradient(0, y + level - foamHeight, 0, y + level + 2);
      cream.addColorStop(0, drink.head[0]); cream.addColorStop(1, drink.head[1]); ctx.fillStyle = cream; ctx.fill();
      for (let i = 0; i < 35; i++) {
        const xx = x + w * ((i * .618) % 1);
        const yy = surface(xx) - foamHeight * (.15 + ((i * .37) % .7));
        const radius = stout ? .8 : sludge ? 3 + i % 9 : 1.5 + i % 3;
        ctx.fillStyle = sludge ? ['#384310','#899b29','#5e6120'][i % 3] : '#fff8';
        ctx.beginPath(); ctx.arc(xx, yy, radius, 0, Math.PI * 2); ctx.fill();
        if (sludge) {
          ctx.fillStyle = '#efff98a8';
          ctx.beginPath(); ctx.arc(xx - radius * .3, yy - radius * .3, radius * .23, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    if (!screen) finishGlass(x, y, w, h, stout);
    canvas.dataset.glassRotation = (!screen && manualTilt ? tilt : 0).toFixed(1);
    canvas.dataset.fill = fill.toFixed(3);
    canvas.dataset.tilt = tilt.toFixed(1);
    canvas.dataset.rim = liquid.rim.toFixed(5);
    canvas.dataset.capacity = liquid.capacity.toFixed(5);
    canvas.dataset.filling = String(filling || fillPulse > 0);
  }
  function tick(now) {
    frame = 0;
    if (!active || document.hidden || menu.open) return;
    const dt = lastTime ? Math.min((now - lastTime) / 1000, .05) : 0;
    lastTime = now;
    const difference = targetTilt - tilt;
    const step = difference * (1 - Math.exp(-dt / .28));
    tilt += clamp(step, -80 * dt, 80 * dt);
    const adding = filling || fillPulse > 0;
    fillPulse = Math.max(0, fillPulse - dt);
    if (adding) { fill = Math.min(1, fill + dt * .24); foam = Math.min(12, foam + dt * 5); }
    const vessel = vesselSize();
    const liquid = physics.geometry(tilt, vessel.w / vessel.h, fill, vessel.screen);
    const remaining = physics.retained(fill, liquid.capacity, dt);
    const previous = fill;
    fill = remaining;
    if (fill < .0005 && liquid.capacity === 0) { fill = 0; status.textContent = 'Empty! Hold to fill.'; }
    foam = Math.max(0, foam - dt * 2); slosh = Math.max(0, slosh - dt * 4);
    draw(now, dt, vessel, previous === fill ? liquid : undefined);
    if (!reduced.matches || Math.abs(tilt - targetTilt) > .01 || adding || fill > liquid.capacity + .00001) frame = requestAnimationFrame(tick);
  }
  function animate() { if (active && !menu.open && !document.hidden && !frame) { lastTime = 0; frame = requestAnimationFrame(tick); } }
  function setTilt(value, manual = true) {
    if (!Number.isFinite(value)) return;
    manualTilt = manual;
    foam = clamp(foam + Math.abs(value - targetTilt) * .06, 0, 15);
    slosh = clamp(slosh + Math.abs(value - targetTilt) * .12, 0, 10);
    targetTilt = clamp(Math.abs(value) < .6 ? 0 : value, -95, 95);
    slider.value = String(Math.round(targetTilt));
    slider.style.setProperty('--tilt-progress', ((targetTilt + 95) / 190 * 100) + '%'); animate();
  }
  let refillPointer = null, resumeMotionAt = 0;
  function startFill() {
    if (!active) return;
    if (!manualTilt && targetTilt !== 0) setTilt(0, false);
    filling = true; fillPulse = 0;
    status.textContent = 'Filling… release to stop.'; animate();
  }
  function stopFill() {
    filling = false; fillPulse = 0;
    status.textContent = motionEnabled ? 'Tilt your phone to pour. Hold to fill.' : 'Hold to fill. Drag to pour.';
  }
  function resize() {
    if (!active) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    width = rect.width; height = rect.height;
    // Limit the full-screen bitmap on high-density devices. Controls stay native.
    const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(900000 / (width * height)));
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0); animate();
  }
  function orientation(event) {
    if (!active || document.hidden || menu.open) return;
    if (!Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) return;
    // Existing permission can provide events without another request.
    motionEnabled = true; motionButton.hidden = true; clearTimeout(motionTimer);
    // Manual gestures own the glass through release. Small hand tremors
    // should neither restart pouring nor keep adding foam at a steady angle.
    if (pointer || sliding || filling || fillPulse > 0 || performance.now() < resumeMotionAt ||
        (manualTilt && targetTilt !== 0)) return;
    const angle = window.screen.orientation?.angle ?? window.orientation ?? 0;
    const value = physics.orientationTilt(event.beta, event.gamma, angle);
    if (value === null) return;
    const next = Math.abs(value) < 4 ? 0 : value;
    if (next !== 0 && Math.abs(next - targetTilt) < 1.5) return;
    if (next === targetTilt && !manualTilt) return;
    status.textContent = 'Tilt your phone to pour. Hold to fill.';
    setTilt(next, false);
  }
  function listenMotion() {
    if (!motionAvailable || motionListening || !active || document.hidden) return;
    window.addEventListener('deviceorientation', orientation); motionListening = true;
    motionTimer = window.setTimeout(() => { if (active) status.textContent = 'No tilt data yet. Drag to pour.'; }, 2500);
  }
  function stopMotion() {
    window.removeEventListener('deviceorientation', orientation); motionListening = false; clearTimeout(motionTimer);
  }
  motionButton.addEventListener('click', async () => {
    if (!permissionRequired || motionEnabled) return;
    const attempt = ++permissionAttempt;
    motionButton.disabled = true;
    try {
      const result = typeof DeviceOrientationEvent.requestPermission === 'function' ? await DeviceOrientationEvent.requestPermission() : 'granted';
      if (attempt !== permissionAttempt || !active) return;
      if (result !== 'granted') { status.textContent = 'Tilt permission declined. Drag still works.'; return; }
      motionEnabled = true; motionButton.hidden = true;
      if (document.activeElement === motionButton) slider.focus({ preventScroll: true });
      status.textContent = 'Tilt your phone to pour. Hold to fill.'; listenMotion();
    } catch (_) { if (active) status.textContent = 'Tilt unavailable here. Drag the glass instead.'; }
    finally { motionButton.disabled = false; }
  });
  // Snap a thumb released near upright to neutral so the sensor can resume.
  // Keyboard users can still step through individual degrees.
  let sliding = false;
  slider.addEventListener('pointerdown', () => { sliding = true; });
  slider.addEventListener('input', () => {
    const value = Number(slider.value);
    setTilt(sliding && Math.abs(value) < 4 ? 0 : value);
  });
  function finishSlide() {
    if (!sliding) return;
    sliding = false;
    resumeMotionAt = performance.now() + 200;
  }
  slider.addEventListener('pointerup', finishSlide);
  slider.addEventListener('pointercancel', finishSlide);
  slider.addEventListener('lostpointercapture', finishSlide);
  refillButton.addEventListener('pointerdown', e => {
    if (e.button !== 0 || pointer || filling) return;
    refillPointer = e.pointerId;
    refillButton.setPointerCapture(e.pointerId); startFill();
  });
  function releaseFill(e) {
    if (pointer || !filling || (e.pointerId != null && e.pointerId !== refillPointer)) return;
    refillPointer = null;
    resumeMotionAt = performance.now() + 200;
    stopFill();
  }
  refillButton.addEventListener('pointerup', releaseFill);
  refillButton.addEventListener('pointercancel', releaseFill);
  refillButton.addEventListener('lostpointercapture', releaseFill);
  refillButton.addEventListener('keydown', e => {
    if ([' ', 'Enter'].includes(e.key)) { e.preventDefault(); if (!e.repeat && !pointer && !filling) startFill(); }
  });
  refillButton.addEventListener('keyup', e => { if ([' ', 'Enter'].includes(e.key)) { e.preventDefault(); if (refillPointer === null) releaseFill(e); } });
  refillButton.addEventListener('blur', releaseFill);
  // Screen-reader activation adds a small animated dose rather than snapping full.
  refillButton.addEventListener('click', e => { if (e.detail === 0 && !filling) { fillPulse = .3; animate(); } });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0 || pointer || filling) return;
    pointer = { id: e.pointerId, x: e.clientX, tilt: manualTilt ? targetTilt : 0, moved: false,
      started: performance.now(), threshold: e.pointerType === 'touch' ? 16 : 12, last: 0 };
    canvas.setPointerCapture(e.pointerId);
    startFill();
  });
  canvas.addEventListener('pointermove', e => {
    if (!pointer || e.pointerId !== pointer.id) return;
    const distance = e.clientX - pointer.x;
    // Only horizontal travel can pour. Allow more drift once a hold is established.
    if (!pointer.moved) {
      const threshold = performance.now() - pointer.started > 250 ? 28 : pointer.threshold;
      if (Math.abs(distance) < threshold) return;
      pointer.moved = true;
      stopFill();
    }
    if (Math.abs(distance - pointer.last) < 4) return;
    pointer.last = distance;
    setTilt(pointer.tilt + distance / Math.max(width * .55, 140) * 85);
  });
  function release(e) {
    if (!pointer || pointer.id !== e.pointerId) return;
    const dragged = pointer.moved;
    pointer = null;
    resumeMotionAt = performance.now() + 200;
    stopFill();
    if (dragged) setTilt(0);
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('lostpointercapture', release);
  function endInput() {
    sliding = false;
    if (pointer) release({ pointerId: pointer.id });
    refillPointer = null;
    filling = false;
    fillPulse = 0;
    resumeMotionAt = 0;
  }
  function selectTap(tap) {
    beerId = tap.dataset.beer;
    if (beerId !== 'carling') sludgeLayer = null;
    const name = tap.querySelector('.tap-label').textContent;
    const description = {
      lager: 'golden lager', amber: 'copper amber ale',
      stout: 'dark stout with a creamy head',
      carling: 'Carling, a joke pint of green sludge with worms and fish bones'
    };
    picker.querySelector('span').textContent = name;
    canvas.dataset.beer = beerId;
    canvas.setAttribute('aria-label', 'A virtual pint of ' + description[beerId] + '. Hold to fill or drag to tip.');
    taps.forEach(item => item.setAttribute('aria-pressed', String(item === tap)));
  }
  selectTap(taps[0]);
  picker.addEventListener('click', () => {
    endInput();
    menu.showModal();
    menu.querySelector('[aria-pressed="true"]').focus();
  });
  taps.forEach(tap => tap.addEventListener('click', () => {
    if (tap.dataset.beer !== beerId) {
      selectTap(tap);
      fill = 1;
      tilt = 0;
      setTilt(0, false);
      foam = slosh = 0;
      stopFill();
    }
    menu.close();
  }));
  menu.querySelector('.tap-dismiss').addEventListener('click', () => menu.close());
  menu.addEventListener('close', () => {
    resumeMotionAt = performance.now() + 200;
    animate();
  });
  function sync() {
    const next = ['ios', 'android'].includes(document.documentElement.dataset.theme) && document.body.dataset.view === 'pint' && !document.getElementById('home-window').hidden;
    if (!next) { active = false; if (menu.open) menu.close(); endInput(); permissionAttempt++; stopMotion(); if (frame) cancelAnimationFrame(frame); frame = 0; lastTime = 0; return; }
    active = true; resize(); listenMotion(); animate();
  }
  document.addEventListener('nathan:viewchange', sync); document.addEventListener('nathan:themechange', sync);
  document.addEventListener('nathan:windowopen', sync);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { endInput(); stopMotion(); if (frame) cancelAnimationFrame(frame); frame = 0; lastTime = 0; } else sync(); });
  window.addEventListener('blur', endInput);
  mobileLayout.addEventListener('change', resize);
  window.addEventListener('resize', resize, { passive: true }); reduced.addEventListener('change', animate);
  motionButton.hidden = !permissionRequired;
  sync();
})();
