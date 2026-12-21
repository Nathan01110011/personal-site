(() => {
  'use strict';
  const appearance = window.NathanAppearance;
  const labels = { windows: 'Windows 98', mac: 'Classic Mac', ubuntu: 'Ubuntu', android: 'Android', ios: 'iOS' };
  const home = document.getElementById('home-window');
  const restore = document.getElementById('restore');
  const maximize = document.getElementById('maximize');
  const menu = document.getElementById('system-menu');
  const toggles = Array.from(document.querySelectorAll('[data-open-menu]'));
  const choices = Array.from(document.querySelectorAll('[data-theme-choice]'));
  const background = Array.from(document.querySelectorAll('[data-menu-background]'));
  const directory = document.querySelector('.directory');
  const profiles = document.querySelector('.profiles');
  // Move the actual shortcuts so keyboard and screen reader order match the grid.
  const desktopIcons = Array.from(profiles.children);
  const mobileIcons = ['#mobile-settings','.app-icon-linkedin','[data-open-profile]',
    '[data-open-cv]','.app-icon-github','[data-open-music]','[data-open-pint]','[data-open-angry]']
    .map(selector=>profiles.querySelector(selector).closest('li'));
  const cvNotes = document.querySelector('.cv-notes');
  const musicPlayer = document.querySelector('.music-player');
  const profileCard = document.querySelector('.profile-card');
  const pintApp = document.querySelector('.pint-app');
  const angryApp = document.querySelector('.angry-app');
  const statusInfo = document.getElementById('status-info');
  let lastToggle = null;
  let activeView = 'home';
  const titleBar = home.querySelector('.title-bar');
  let windowOffset = { x: 0, y: 0 };
  let dragState = null;

  // The title bar tracks the pointer directly. A damped spring lets the
  // opposite edge lag behind and rebound without changing layout coordinates.
  const compiz = document.getElementById('compiz');
  const springs = new WeakMap();
  compiz.addEventListener('click', () => {
    const on = compiz.getAttribute('aria-pressed') !== 'true';
    compiz.setAttribute('aria-pressed',String(on));
    statusInfo.textContent = 'Wobbly Windows ' + (on ? 'enabled' : 'disabled');
  });
  function wobble(shell,dx,dy) {
    if (appearance.theme !== 'ubuntu' || compiz.getAttribute('aria-pressed') !== 'true') return;
    let spring = springs.get(shell);
    if (!spring) {
      spring = {x:0,y:0,vx:0,vy:0,time:performance.now()};
      springs.set(shell,spring);
      requestAnimationFrame(tick);
    }
    const limit = n => Math.max(-65,Math.min(65,n));
    spring.x=limit(spring.x-dx);
    spring.y=limit(spring.y-dy);
    function tick(now) {
      const s=spring, dt=Math.max(0,Math.min(.032,(now-s.time)/1000));
      s.time=now;
      s.vx-=(290*s.x+11*s.vx)*dt;
      s.vy-=(290*s.y+11*s.vy)*dt;
      s.x+=s.vx*dt;
      s.y+=s.vy*dt;
      if (Math.hypot(s.x,s.y,s.vx/15,s.vy/15)<.15 || shell.hidden ||
          shell.classList.contains('maximized') || appearance.theme!=='ubuntu' ||
          compiz.getAttribute('aria-pressed')!=='true') {
        shell.style.removeProperty('--wobble');
        springs.delete(shell);
        return;
      }
      const height=Math.max(320,shell.offsetHeight);
      shell.style.setProperty('--wobble',
        'perspective(1400px) rotateX('+(-s.y*.09)+'deg) skewX('+Math.atan(s.x/height)+'rad) scaleY('+(1+s.y/height)+')');
      requestAnimationFrame(tick);
    }
  }

  const desktopTheme = () => ['windows', 'mac', 'ubuntu'].includes(appearance.theme);
  function applyWindowOffset() {
    if (!desktopTheme() || home.classList.contains('maximized')) {
      home.style.transform = '';
      return;
    }
    home.style.transform = `translate3d(${windowOffset.x}px, ${windowOffset.y}px, 0) var(--wobble, )`;
  }
  function desktopInsets() {
    return {
      top: appearance.theme === 'windows' ? 8 : 43,
      bottom: appearance.theme === 'mac' ? 8 : 50
    };
  }
  function clampWindowOffset() {
    if (!desktopTheme() || home.hidden || home.classList.contains('maximized')) return;
    const previous = home.style.transform;
    home.style.transform = '';
    const base = home.getBoundingClientRect();
    home.style.transform = previous;
    const margin = 8;
    const minX = margin - base.left;
    const maxX = window.innerWidth - margin - base.right;
    const { top, bottom } = desktopInsets();
    // On short screens prioritize the title bar over the bottom edge.
    const minY = top - base.top;
    const maxY = window.innerHeight - bottom - base.bottom;
    windowOffset.x = Math.max(minX, Math.min(windowOffset.x, maxX));
    windowOffset.y = Math.max(minY, Math.min(windowOffset.y, maxY));
    applyWindowOffset();
  }
  function seedWindowOffset() {
    if (window.innerWidth >= 700 && window.innerHeight >= 560 && windowOffset.x === 0 && windowOffset.y === 0) {
      windowOffset = { x: 24, y: -18 };
    }
    clampWindowOffset();
  }

  // App content has one owner: move the existing nodes, without cloning the playlist,
  // between independent desktop windows and the mobile full-screen container.
  const apps = {};
  let frontWindow = home;
  const windowOrder = [home];
  // Hide the stack without moving windows or unloading a playing iframe.
  const desktopButton = document.getElementById('show-desktop');
  function setDesktopVisible(show) {
    document.body.classList.toggle('showing-desktop', show);
    desktopButton.setAttribute('aria-pressed', String(show));
    desktopButton.title = show ? 'Restore windows' : 'Show desktop';
    for (const shell of windowOrder) {
      const task = shell === home ? restore : apps[shell.dataset.app].task;
      task.classList.toggle('active-task', !show && shell === frontWindow);
      task.setAttribute('aria-expanded', String(!show && !shell.hidden));
    }
  }
  desktopButton.addEventListener('click', () => {
    setDesktopVisible(!document.body.classList.contains('showing-desktop'));
  });
  function focusWindow(shell) {
    if (document.body.classList.contains('showing-desktop')) setDesktopVisible(false);
    frontWindow = shell;
    restore.classList.toggle('active-task', shell === home);
    for (const app of Object.values(apps)) {
      app.task.classList.toggle('active-task', shell === app.shell);
    }
    if (!shell) {
      windowOrder.forEach(item => item.classList.remove('active-window'));
      return;
    }
    // Raise only the selected window; keep every other window in its current order.
    const previousIndex = windowOrder.indexOf(shell);
    if (previousIndex !== -1) windowOrder.splice(previousIndex, 1);
    windowOrder.push(shell);
    windowOrder.forEach((item, index) => {
      item.style.zIndex = String(index + 1);
      item.classList.toggle('active-window', item === shell);
    });
  }
  function enableTitleZoom(bar, button) {
    bar.addEventListener('dblclick', event => {
      if (desktopTheme() && !event.target.closest('button')) button.click();
    });
  }
  enableTitleZoom(titleBar, maximize);
  home.addEventListener('pointerdown', () => focusWindow(home));
  home.addEventListener('focusin', () => focusWindow(home));
  for (const [view, article] of Object.entries({ cv: cvNotes, music: musicPlayer, profile: profileCard })) {
    const shell = document.createElement('section');
    shell.id = view + '-window';
    shell.className = 'window app-window ' + view + '-window';
    shell.dataset.app = view;
    shell.hidden = true;
    shell.tabIndex = -1;
    shell.setAttribute('aria-labelledby', view + '-window-title');
    shell.setAttribute('data-menu-background', '');
    const bar = titleBar.cloneNode(true);
    bar.querySelectorAll('[id]').forEach(element => {
      if (['minimize', 'maximize', 'close'].includes(element.id)) element.dataset.windowAction = element.id;
      element.removeAttribute('id');
    });
    bar.querySelector('.window-title-text').id = view + '-window-title';
    const pathBar = home.querySelector('.path-bar').cloneNode(true);
    const content = document.createElement('div');
    content.className = 'window-content';
    shell.append(bar, pathBar, content);
    home.after(shell);
    windowOrder.push(shell);
    background.push(shell);
    const task = document.createElement('button');
    task.className = 'bevel-button task-button app-task';
    task.type = 'button';
    task.dataset.restoreApp = view;
    task.textContent = { cv: 'CV Notes', music: 'Music', profile: 'Profile' }[view];
    task.setAttribute('aria-controls', shell.id);
    task.hidden = true;
    restore.after(task);
    const app = apps[view] = { shell, article, content, task, opened: false, x: 0, y: 0, placed: false };
    task.addEventListener('click', () => launchApp(view));
    shell.addEventListener('pointerdown', () => focusWindow(shell));
    shell.addEventListener('focusin', () => focusWindow(shell));
    bar.querySelector('[data-window-action="minimize"]').addEventListener('click', () => {
      shell.hidden = true;
      task.setAttribute('aria-expanded', 'false');
      openWindow();
    });
    bar.querySelector('[data-window-action="close"]').addEventListener('click', () => closeApp(view));
    const zoom = bar.querySelector('[data-window-action="maximize"]');
    enableTitleZoom(bar, zoom);
    zoom.addEventListener('click', () => {
      const expanded = shell.classList.toggle('maximized');
      zoom.setAttribute('aria-pressed', String(expanded));
      zoom.setAttribute('aria-label', expanded ? 'Restore window size' : 'Maximize window');
      zoom.title = expanded ? 'Restore size' : 'Maximize';
      placeApp(app);
    });
    let drag;
    bar.addEventListener('pointerdown', event => {
      if (!desktopTheme() || shell.classList.contains('maximized') || event.button !== 0 || event.target.closest('button')) return;
      event.preventDefault();
      focusWindow(shell);
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, originX: app.x, originY: app.y };
      bar.setPointerCapture(event.pointerId);
      shell.classList.add('dragging');
    });
    bar.addEventListener('pointermove', event => {
      if (!drag || event.pointerId !== drag.id) return;
      const {x,y} = app;
      app.x = drag.originX + event.clientX - drag.x;
      app.y = drag.originY + event.clientY - drag.y;
      placeApp(app);
      wobble(shell,app.x-x,app.y-y);
    });
    function finishDrag(event) {
      if (!drag || event.pointerId !== drag.id) return;
      drag = null;
      shell.classList.remove('dragging');
      if (bar.hasPointerCapture(event.pointerId)) bar.releasePointerCapture(event.pointerId);
    }
    bar.addEventListener('pointerup', finishDrag);
    bar.addEventListener('pointercancel', finishDrag);
    bar.addEventListener('lostpointercapture', finishDrag);
  }
  function placeApp(app) {
    if (!desktopTheme() || app.shell.hidden) return;
    if (app.shell.classList.contains('maximized')) {
      // Desktop insets own the maximized position; retain x/y for restore.
      app.shell.style.removeProperty('left');
      app.shell.style.removeProperty('top');
      return;
    }
    const { top, bottom } = desktopInsets();
    const bounds = {width:app.shell.offsetWidth,height:app.shell.offsetHeight};
    if (!app.placed) {
      app.x = (window.innerWidth - bounds.width) / 2 + (app === apps.music ? 110 : -100);
      app.y = top + (app === apps.music ? 34 : 70);
      app.placed = true;
    }
    app.x = Math.max(8, Math.min(app.x, window.innerWidth - bounds.width - 8));
    app.y = Math.max(top, Math.min(app.y, window.innerHeight - bottom - bounds.height));
    app.shell.style.left = app.x + 'px';
    app.shell.style.top = app.y + 'px';
  }
  function launchApp(view) {
    if (!desktopTheme()) { openWindow(); showView(view); return; }
    const app = apps[view];
    app.opened = true;
    app.article.hidden = false;
    app.shell.hidden = false;
    app.task.hidden = false;
    app.task.setAttribute('aria-expanded', 'true');
    placeApp(app);
    focusWindow(app.shell);
    if (view === 'music') document.dispatchEvent(new CustomEvent('nathan:musicopen'));
    app.shell.focus({ preventScroll: true });
  }
  function closeApp(view) {
    const app = apps[view];
    app.opened = false;
    app.shell.hidden = true;
    app.task.hidden = true;
    app.task.setAttribute('aria-expanded', 'false');
    if (view === 'music') document.dispatchEvent(new CustomEvent('nathan:musicclose'));
    openWindow();
    profiles.querySelector('[data-open-' + view + ']').focus({ preventScroll: true });
  }
  function arrangeApps() {
    for (const [view, app] of Object.entries(apps)) {
      app.shell.querySelector('.window-title-text').textContent = themeTitle(view);
      app.shell.querySelector('.path').textContent = themePath(view);
      app.shell.querySelector('.path-label').textContent = appearance.theme === 'windows' ? 'Address' : 'Location';
      if (desktopTheme()) {
        if (app.article.parentElement !== app.content) app.content.appendChild(app.article);
        app.article.hidden = !app.opened;
        app.shell.hidden = !app.opened;
        app.task.hidden = !app.opened;
        app.task.setAttribute('aria-expanded', String(app.opened));
        placeApp(app);
      } else {
        if (app.article.parentElement !== directory) directory.appendChild(app.article);
        app.shell.hidden = true;
        app.task.hidden = true;
      }
    }
  }

  const mobileTheme = () => ['android', 'ios'].includes(appearance.theme);
  function launchControl() {
    if (mobileTheme()) return document.getElementById('mobile-settings');
    if (appearance.theme === 'mac') return document.getElementById('mac-appearance');
    if (appearance.theme === 'ubuntu') return document.getElementById('ubuntu-system');
    return document.getElementById('start');
  }
  function openWindow() {
    home.hidden = false;
    restore.setAttribute('aria-expanded', 'true');
    document.dispatchEvent(new CustomEvent('nathan:windowopen'));
    focusWindow(home);
    clampWindowOffset();
    if (!desktopTheme() && activeView === 'music') document.dispatchEvent(new CustomEvent('nathan:musicopen'));
    home.focus({ preventScroll: true });
  }
  function hideWindow() {
    closeMenu(false);
    home.hidden = true;
    focusWindow(windowOrder.findLast(item => !item.hidden) || null);
    restore.setAttribute('aria-expanded', 'false');
    const target = appearance.theme === 'mac' ? document.getElementById('mac-home') : restore;
    target.focus({ preventScroll: true });
  }
  function resetWindowSize() {
    home.classList.remove('maximized');
    maximize.setAttribute('aria-pressed', 'false');
    maximize.setAttribute('aria-label', 'Maximize window');
    maximize.title = 'Maximize';
    applyWindowOffset();
  }
  function themePath(view = activeView) {
    const paths = {
      profile: { windows: 'Address Book › Nathan Orr', mac: 'Macintosh HD › Nathan › My Card', ubuntu: '/home/nathan/Contacts/nathan.vcf' },
      home: { windows: 'C:\\WINDOWS\\Desktop\\Nathan', mac: 'Macintosh HD › Nathan › Home', ubuntu: '/home/nathan' },
      cv: { windows: 'C:\\My Documents\\CV Notes.txt', mac: 'Macintosh HD › Nathan › Documents › CV Notes', ubuntu: '/home/nathan/Documents/cv-notes.txt' },
      music: { windows: 'C:\\Program Files\\Winamp\\nathan.m3u', mac: 'Macintosh HD › Nathan › Music', ubuntu: '/home/nathan/Music' }
    };
    return (paths[view] || paths.home)[appearance.theme] || ({ cv: 'CV Notes', music: 'Music', profile: 'Profile' }[view] || 'Nathan');
  }
  function themeTitle(view = activeView) {
    if (view === 'pint') return 'Pocket Pint';
    if (view === 'angry') return 'Angry Nathan';
    if (view === 'profile') return { windows: 'Nathan Orr — Address Book', mac: 'Nathan Orr — Contact Card', ubuntu: 'Nathan Orr — Address Book', android: 'Contacts', ios: 'Contacts' }[appearance.theme];
    if (view === 'cv') return appearance.theme === 'ubuntu' ? 'cv-notes.txt — Text Editor' : 'CV Notes';
    if (view === 'music') return { windows: "Winamp — Nathan's Playlist", mac: "QuickTime Player — Nathan's Playlist", ubuntu: "Rhythmbox — Nathan's Playlist", android: 'Music', ios: 'Music' }[appearance.theme];
    return appearance.theme === 'ubuntu' ? 'nathan — File Browser' : "Nathan's home page";
  }
  function showView(view, focusTarget = true) {
    const previousView = activeView;
    activeView = ['cv', 'music', 'profile', ...(mobileTheme() ? ['pint', 'angry'] : [])].includes(view) ? view : 'home';
    document.body.dataset.view = activeView;
    directory.dataset.view = activeView;
    profiles.hidden = activeView !== 'home';
    if (!desktopTheme()) {
      cvNotes.hidden = activeView !== 'cv';
      musicPlayer.hidden = activeView !== 'music';
      profileCard.hidden = activeView !== 'profile';
    }
    pintApp.hidden = activeView !== 'pint' || !mobileTheme();
    angryApp.hidden = activeView !== 'angry' || !mobileTheme();
    if (mobileTheme()) {
      window.scrollTo(0, 0);
      home.scrollTop = 0;
    }
    document.querySelector('.path').textContent = themePath();
    document.querySelector('.window-title-text').textContent = themeTitle();
    restore.textContent = { cv: 'CV Notes', music: 'Music', profile: 'Profile' }[activeView] || "Nathan's home page";
    restore.title = 'Open ' + ({ cv: 'CV notes', music: 'music player', profile: 'profile card' }[activeView] || 'home page');
    statusInfo.textContent = { cv: 'CV · Work experience and education', music: 'Music · Spotify playlist', profile: 'Profile · My card' }[activeView] || (mobileTheme() ? '8 shortcuts' : '5 shortcuts');
    if (!desktopTheme()) document.dispatchEvent(new CustomEvent('nathan:viewchange', { detail: { view: activeView } }));
    window.requestAnimationFrame(clampWindowOffset);
    if (!focusTarget) return;
    const target = activeView === 'angry' ? angryApp.querySelector('.angry-back') : activeView === 'pint' ? pintApp.querySelector('.pint-back') : activeView === 'profile' ? profileCard.querySelector('.contact-back') : activeView === 'cv' ? cvNotes.querySelector('.cv-back') : activeView === 'music' ? musicPlayer.querySelector('.music-back') : directory.querySelector('[data-open-' + (['cv', 'music', 'profile', 'pint', 'angry'].includes(previousView) ? previousView : 'cv') + ']');
    target?.focus({ preventScroll: true });
  }
  function positionMenu() {
    if (!lastToggle || mobileTheme()) return;
    const left = lastToggle.getBoundingClientRect().left;
    const width = Math.min(326, window.innerWidth - 12);
    menu.style.setProperty('--menu-left', Math.max(6, Math.min(left, window.innerWidth - width - 6)) + 'px');
  }
  function closeMenu(returnFocus = true) {
    if (menu.hidden) return;
    menu.hidden = true;
    toggles.forEach(toggle => toggle.setAttribute('aria-expanded', 'false'));
    background.forEach(element => { element.inert = false; });
    document.body.classList.remove('menu-open');
    if (returnFocus && lastToggle?.isConnected && lastToggle.getClientRects().length) {
      lastToggle.focus({ preventScroll: true });
    }
  }
  function focusableChoices() {
    return Array.from(menu.querySelectorAll('button:not(:disabled), a[href]'))
      .filter(element => element.getClientRects().length > 0);
  }
  function openMenu(toggle) {
    lastToggle = toggle;
    menu.hidden = false;
    toggles.forEach(element => element.setAttribute('aria-expanded', String(element === toggle)));
    menu.setAttribute('role', mobileTheme() ? 'dialog' : 'region');
    if (mobileTheme()) {
      menu.setAttribute('aria-modal', 'true');
      background.forEach(element => { element.inert = true; });
      document.body.classList.add('menu-open');
    } else {
      menu.removeAttribute('aria-modal');
    }
    positionMenu();
    const selected = choices.find(button => button.getAttribute('aria-pressed') === 'true');
    (selected || focusableChoices()[0] || menu).focus({ preventScroll: true });
  }
  function applyAppearance(choice, announce = true) {
    const mode = appearance.choices.includes(choice) ? choice : 'auto';
    closeMenu(false);
    if (desktopTheme()) activeView = Object.entries(apps).find(([, app]) => app.shell === frontWindow && app.opened)?.[0] || 'home';
    else if (activeView in apps) apps[activeView].opened = true;
    const nextTheme = mode === 'auto' ? appearance.detected : mode;
    if (desktopTheme() !== ['windows', 'mac', 'ubuntu'].includes(nextTheme)) {
      // Moving an iframe to another parent reloads its browsing context.
      document.dispatchEvent(new CustomEvent('nathan:musicclose'));
    }
    appearance.mode = mode;
    appearance.theme = mode === 'auto' ? appearance.detected : mode;
    document.documentElement.dataset.theme = appearance.theme;
    document.documentElement.dataset.themeMode = mode;
    choices.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.themeChoice === mode)));
    document.getElementById('auto-theme-name').textContent = labels[appearance.detected];
    document.querySelector('.menu-brand-name').textContent = labels[appearance.theme];
    setDesktopVisible(false);
    const mobileView = activeView;
    if (desktopTheme()) activeView = 'home';
    const icons = desktopTheme() ? desktopIcons : mobileIcons;
    if (profiles.firstElementChild !== icons[0]) profiles.append(...icons);
    arrangeApps();
    showView(desktopTheme() ? 'home' : mobileView, false);
    document.querySelector('.path').textContent = themePath();
    document.querySelector('.path-label').textContent = appearance.theme === 'windows' ? 'Address' : 'Location';
    document.querySelector('.window-title-text').textContent = themeTitle();
    statusInfo.textContent = { cv: 'CV · Work experience and education', music: 'Music · Spotify playlist', profile: 'Profile · My card' }[activeView] || (mobileTheme() ? '8 shortcuts' : '5 shortcuts');
    profileCard.querySelector('.contact-app-label').textContent = { windows: 'Address Book', mac: 'Contact Card', ubuntu: 'Address Book', android: 'Contacts', ios: 'Contacts' }[appearance.theme];
    document.dispatchEvent(new CustomEvent('nathan:themechange', { detail: { theme: appearance.theme } }));
    document.querySelector('meta[name="theme-color"]').content = { windows: '#008080', mac: '#959595', ubuntu: '#75482e', android: '#111111', ios: '#364451' }[appearance.theme];
    resetWindowSize();
    home.hidden = false;
    restore.setAttribute('aria-expanded', 'true');
    if (desktopTheme()) focusWindow(apps[mobileView]?.shell || home);
    syncPreferences();
    if (desktopTheme() && apps.music.opened) document.dispatchEvent(new CustomEvent('nathan:musicopen'));
    window.requestAnimationFrame(() => {
      if (desktopTheme()) seedWindowOffset();
      else home.style.transform = '';
    });
    if (announce) {
      document.getElementById('theme-announcement').textContent = 'Appearance: ' + labels[appearance.theme];
      const launcher = launchControl();
      const focusTarget = launcher.getClientRects().length ? launcher : (activeView === 'profile' ? profileCard.querySelector('.contact-back') : activeView === 'music' ? musicPlayer.querySelector('.music-back') : cvNotes.querySelector('.cv-back'));
      focusTarget?.focus({ preventScroll: true });
    }
  }
  toggles.forEach(toggle => toggle.addEventListener('click', () => {
    if (!menu.hidden && lastToggle === toggle) closeMenu();
    else { closeMenu(false); openMenu(toggle); }
  }));
  choices.forEach(button => button.addEventListener('click', () => {
    const choice = button.dataset.themeChoice;
    try {
      if (choice === 'auto') window.localStorage.removeItem(appearance.storageKey);
      else window.localStorage.setItem(appearance.storageKey, choice);
    } catch (_) { /* The choice still works for this visit with storage blocked. */ }
    applyAppearance(choice);
  }));
  document.getElementById('menu-done').addEventListener('click', () => closeMenu());
  document.querySelectorAll('[data-open-home]').forEach(button => button.addEventListener('click', () => {
    closeMenu(false);
    openWindow();
    showView('home', false);
  }));
  document.querySelectorAll('[data-open-cv]').forEach(button => button.addEventListener('click', () => {
    closeMenu(false);
    launchApp('cv');
  }));
  document.querySelectorAll('[data-open-profile]').forEach(button => button.addEventListener('click', () => {
    closeMenu(false);
    launchApp('profile');
  }));
  document.querySelectorAll('[data-open-music]').forEach(button => button.addEventListener('click', () => {
    closeMenu(false);
    launchApp('music');
  }));
  document.querySelectorAll('[data-open-home-view]').forEach(button => button.addEventListener('click', () => {
    if (desktopTheme()) closeApp(button.closest('[data-view]').dataset.view);
    else showView('home');
  }));
  document.querySelector('[data-open-pint]').addEventListener('click', () => {
    if (mobileTheme()) { openWindow(); showView('pint'); }
  });
  document.querySelector('[data-open-angry]').addEventListener('click', () => {
    if (mobileTheme()) { openWindow(); showView('angry'); }
  });
  restore.addEventListener('click', openWindow);
  document.getElementById('minimize').addEventListener('click', hideWindow);
  document.getElementById('close').addEventListener('click', () => {
    if (!desktopTheme()) document.dispatchEvent(new CustomEvent('nathan:musicclose'));
    hideWindow();
  });
  maximize.addEventListener('click', () => {
    const expanded = home.classList.toggle('maximized');
    maximize.setAttribute('aria-pressed', String(expanded));
    maximize.setAttribute('aria-label', expanded ? 'Restore window size' : 'Maximize window');
    maximize.title = expanded ? 'Restore size' : 'Maximize';
    statusInfo.textContent = expanded ? (appearance.theme === 'ubuntu' ? '7 items' : '6 items') : '5 shortcuts';
    applyWindowOffset();
    if (!expanded) window.requestAnimationFrame(clampWindowOffset);
  });

  titleBar.addEventListener('pointerdown', event => {
    if (!desktopTheme() || home.classList.contains('maximized') || event.button !== 0 || event.target.closest('.window-actions')) return;
    event.preventDefault();
    dragState = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, originX: windowOffset.x, originY: windowOffset.y };
    titleBar.setPointerCapture(event.pointerId);
    home.classList.add('dragging');
  });
  titleBar.addEventListener('pointermove', event => {
    if (!dragState || event.pointerId !== dragState.pointerId) return;
    const {x,y} = windowOffset;
    windowOffset.x = dragState.originX + event.clientX - dragState.startX;
    windowOffset.y = dragState.originY + event.clientY - dragState.startY;
    clampWindowOffset();
    wobble(home,windowOffset.x-x,windowOffset.y-y);
  });
  function endDrag(event) {
    if (!dragState || event.pointerId !== dragState.pointerId) return;
    dragState = null;
    home.classList.remove('dragging');
    if (titleBar.hasPointerCapture(event.pointerId)) titleBar.releasePointerCapture(event.pointerId);
  }
  titleBar.addEventListener('pointerup', endDrag);
  titleBar.addEventListener('pointercancel', endDrag);
  titleBar.addEventListener('lostpointercapture', endDrag);
  document.addEventListener('pointerdown', event => {
    if (!menu.hidden && !menu.contains(event.target) && !toggles.some(toggle => toggle.contains(event.target))) closeMenu(false);
  });
  document.addEventListener('focusin', event => {
    if (!menu.hidden && !mobileTheme() && !menu.contains(event.target) && !toggles.includes(event.target)) closeMenu(false);
  });
  document.addEventListener('keydown', event => {
    if (menu.hidden) return;
    if (event.key === 'Escape') { event.preventDefault(); closeMenu(); return; }
    if (!menu.contains(document.activeElement)) return;
    const targets = focusableChoices();
    const index = targets.indexOf(document.activeElement);
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? targets.length - 1 :
        (index + (event.key === 'ArrowDown' ? 1 : -1) + targets.length) % targets.length;
      targets[next]?.focus();
    } else if (event.key === 'Tab' && mobileTheme()) {
      if ((event.shiftKey && index <= 0) || (!event.shiftKey && index === targets.length - 1)) {
        event.preventDefault();
        targets[event.shiftKey ? targets.length - 1 : 0]?.focus();
      }
    }
  });
  window.addEventListener('resize', () => {
    positionMenu();
    window.requestAnimationFrame(() => { clampWindowOffset(); Object.values(apps).forEach(placeApp); });
  }, { passive: true });

  const clocks = Array.from(document.querySelectorAll('[data-clock]'));
  const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
  const panelDate = new Intl.DateTimeFormat(undefined, { weekday:'short', month:'short', day:'numeric' });
  const widePanel = matchMedia('(min-width: 540px)');
  let clockTimer;
  function updateClock() {
    clearTimeout(clockTimer);
    if (document.hidden) return;
    const now = new Date();
    clocks.forEach(clock => {
      const showDate = clock.classList.contains('panel-clock') && appearance.theme === 'ubuntu' && widePanel.matches;
      clock.textContent = (showDate ? panelDate.format(now) + ', ' : '') + timeFormat.format(now);
      clock.dateTime = now.toISOString();
      clock.title = now.toLocaleDateString();
      clock.setAttribute('aria-label', clock.textContent);
    });
    clockTimer = setTimeout(updateClock, 60000 - now.getTime() % 60000);
  }
  widePanel.addEventListener('change', updateClock);
  document.addEventListener('nathan:themechange', updateClock);
  document.addEventListener('visibilitychange', updateClock);
  window.addEventListener('pageshow', updateClock);
  updateClock();

  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const checkbox = document.getElementById('trails-enabled');
  const layer = document.getElementById('cursor-trails');
  const cursorUrl = new URL('../artwork/cursor.svg', document.currentScript.src).href;
  const ghosts = Array.from({ length: 8 }, () => {
    const ghost = document.createElement('img');
    ghost.className = 'cursor-trail';
    ghost.src = cursorUrl;
    ghost.alt = '';
    ghost.draggable = false;
    layer.appendChild(ghost);
    return ghost;
  });
  const lifetime = 240;
  let points = [];
  let animation = 0;
  let userWantsTrails = true;
  let enabled = false;

  function clearTrails() {
    if (animation) window.cancelAnimationFrame(animation);
    animation = 0;
    points.length = 0;
    ghosts.forEach(ghost => { ghost.style.opacity = '0'; });
  }
  function syncPreferences() {
    const available = finePointer.matches && !reducedMotion.matches && appearance.theme === 'windows';
    enabled = available && userWantsTrails;
    checkbox.disabled = !available;
    checkbox.checked = enabled;
    checkbox.title = reducedMotion.matches ? 'Disabled by your reduced-motion setting' : 'Show mouse pointer trails';
    if (!enabled) clearTrails();
  }
  function drawTrails(now) {
    animation = 0;
    points = points.filter(point => now - point.time < lifetime);
    ghosts.forEach((ghost, index) => {
      const targetTime = now - (index + 1) * 24;
      let point;
      for (let cursor = points.length - 1; cursor >= 0; cursor--) {
        if (points[cursor].time <= targetTime) { point = points[cursor]; break; }
      }
      if (!point) { ghost.style.opacity = '0'; return; }
      ghost.style.transform = `translate3d(${point.x - 1}px, ${point.y - 1}px, 0)`;
      ghost.style.opacity = String((1 - (now - point.time) / lifetime) * .65);
    });
    if (points.length) animation = window.requestAnimationFrame(drawTrails);
  }
  window.addEventListener('pointermove', event => {
    if (!enabled || event.pointerType !== 'mouse') return;
    points.push({ x: event.clientX, y: event.clientY, time: performance.now() });
    if (points.length > 64) points.shift();
    if (!animation) animation = window.requestAnimationFrame(drawTrails);
  }, { passive: true });
  checkbox.addEventListener('change', () => { userWantsTrails = checkbox.checked; syncPreferences(); });
  finePointer.addEventListener('change', syncPreferences);
  reducedMotion.addEventListener('change', syncPreferences);
  document.documentElement.addEventListener('pointerleave', clearTrails);
  window.addEventListener('blur', clearTrails);
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearTrails(); });
  applyAppearance(appearance.mode, false);
})();
