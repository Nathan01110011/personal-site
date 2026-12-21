(() => {
  'use strict';
  // Keep the actual scroll containers for touch momentum, keyboard and wheel input.
  // The controls are ordinary elements so overlay scrollbar preferences cannot replace them.
  const contrast = matchMedia('(forced-colors: active)');
  function install(pane) {
    const menu = pane.matches('.system-menu');
    const bar = document.createElement('div');
    bar.className = 'os-scroll';
    bar.setAttribute('aria-hidden','true');
    bar.innerHTML = '<span class="os-up"></span><div class="os-track"><div class="os-thumb"></div></div><span class="os-down"></span>';
    const track = bar.querySelector('.os-track'), thumb = track.firstElementChild;
    if (menu) pane.append(bar);
    else pane.after(bar);
    if (!pane.hasAttribute('tabindex')) pane.tabIndex = 0;
    let travel = 0, range = 0, drag, repeat, fade;
    function sync() {
      const fraction = range ? Math.min(1,Math.max(0,pane.scrollTop / range)) : 0;
      thumb.style.transform = 'translateY(' + Math.round(fraction * travel) + 'px)';
    }
    function reveal() {
      bar.classList.add('scrolling');
      clearTimeout(fade);
      fade = setTimeout(()=>bar.classList.remove('scrolling'),950);
    }
    function layout() {
      const visible = !contrast.matches && pane.clientHeight > 0 &&
        pane.scrollHeight > pane.clientHeight && /auto|scroll/.test(getComputedStyle(pane).overflowY);
      pane.classList.toggle('os-scrolling',visible);
      bar.hidden = !visible;
      if (!visible) { stop(); return; }
      const box = menu ? pane.getBoundingClientRect() : null;
      bar.style.top = ((menu ? box.top : pane.offsetTop) + pane.clientTop) + 'px';
      bar.style.right = (menu ? innerWidth - box.right + 1 : pane.clientLeft) + 'px';
      bar.style.height = pane.clientHeight + 'px';
      range = pane.scrollHeight - pane.clientHeight;
      const length = track.clientHeight;
      const size = Math.min(length, Math.max(22, Math.round(length * pane.clientHeight / pane.scrollHeight)));
      travel = length - size;
      thumb.style.height = size + 'px';
      sync();
      reveal();
    }
    const resize = new ResizeObserver(layout);
    resize.observe(pane);
    for (const child of pane.children) if (child !== bar) resize.observe(child);
    window.addEventListener('resize',layout);
    document.addEventListener('nathan:themechange',()=>requestAnimationFrame(layout));
    contrast.addEventListener('change',layout);
    pane.addEventListener('scroll',()=>{ sync(); reveal(); },{passive:true});
    if (!menu) bar.addEventListener('wheel',event=>{
      if (event.ctrlKey) return;
      event.preventDefault();
      pane.scrollTop += event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? pane.clientHeight : 1);
    },{passive:false});
    bar.addEventListener('pointerdown',event=>{
      if (event.button !== 0 || !event.isPrimary) return;
      event.preventDefault();
      bar.setPointerCapture(event.pointerId);
      pane.focus({preventScroll:true});
      if (event.target === thumb) {
        drag = {y:event.clientY, top:pane.scrollTop};
        return;
      }
      const page = event.target === track;
      const direction = page ? (event.clientY < thumb.getBoundingClientRect().top ? -1 : 1)
        : event.target === bar.firstElementChild ? -1 : 1;
      function step() {
        if (page) {
          const box = thumb.getBoundingClientRect();
          if (direction < 0 ? box.top <= event.clientY : box.bottom >= event.clientY) return;
        }
        pane.scrollTop += direction * (page ? Math.max(1,pane.clientHeight - 32) : 32);
        sync();
      }
      step();
      repeat = setTimeout(()=>{ repeat = setInterval(step,65); },350);
    });
    bar.addEventListener('pointermove',event=>{
      if (drag && travel && bar.hasPointerCapture(event.pointerId))
        pane.scrollTop = drag.top + (event.clientY - drag.y) * range / travel;
    });
    function stop() {
      clearTimeout(repeat);
      drag = null;
    }
    bar.addEventListener('pointerup',stop);
    bar.addEventListener('pointercancel',stop);
    bar.addEventListener('lostpointercapture',stop);
    window.addEventListener('blur',stop);
    layout();
  }
  document.querySelectorAll('.contact-scroll,.cv-paper,.music-scroll,.system-menu').forEach(install);
})();
