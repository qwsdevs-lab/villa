/* ============================================
   VILLA AURELIA — Luxury Scroll Engine
   Apple-style camera choreography
   ============================================ */

gsap.registerPlugin(ScrollTrigger);

const CHAPTERS = 13;
const EXT_RATIO = 0.38;
const CROSSFADE = 0.05;
const fadeStart = EXT_RATIO - CROSSFADE;
const fadeEnd = EXT_RATIO + CROSSFADE;

const EASE_LUXURY = 'cubic-bezier(0.22, 1, 0.36, 1)';

const PHASE = {
  EXIT: 0.04,
  TRAVEL: 0.22,
  DWELL: 0.96
};

const LAST_CHAPTER = CHAPTERS - 1;
const IS_MOBILE = matchMedia('(max-width: 768px)').matches || ('ontouchstart' in window && innerWidth < 1024);
const PRELOAD_RADIUS = IS_MOBILE ? 24 : 14;
const MAX_DPR = IS_MOBILE ? 1.25 : 2;

const frameCanvas = document.getElementById('frameCanvas');
const ctx = frameCanvas.getContext('2d', { alpha: false });
const loader = document.getElementById('loader');
const loadProgress = document.getElementById('loadProgress');
const scrollTrack = document.getElementById('scrollTrack');
const chapters = document.querySelectorAll('.chapter');
const soundToggle = document.getElementById('soundToggle');
const exploreBtn = document.getElementById('exploreBtn');
const scrollHint = document.getElementById('scrollHint');
const nav = document.getElementById('nav');
const cursor = document.getElementById('cursor');

const sunrays = document.getElementById('sunrays');
const reflection = document.getElementById('reflection');
const curtains = document.getElementById('curtains');
const palmsLeft = document.getElementById('palmsLeft');
const palmsRight = document.getElementById('palmsRight');
const poolShimmer = document.getElementById('poolShimmer');
const dynamicShadow = document.getElementById('dynamicShadow');

let lenis;
let audioCtx;
let oceanNode;
let soundEnabled = false;
let ready = false;
let canvasW = 0;
let canvasH = 0;
let lastScroll = 0;
let scrollVelocity = 0;

let extCount = 0;
let intCount = 0;
const extCache = new Map();
const intCache = new Map();
const pendingLoads = new Map();

let lastExtImg = null;
let lastIntImg = null;
let lastProgress = 0;

const chapterState = new Map();
let activeChapter = -1;

// ---- Touch detection ----
if ('ontouchstart' in window || navigator.maxTouchPoints > 0) {
  document.body.classList.add('touch-device');
}

// ---- Custom Cursor ----
let cursorX = 0;
let cursorY = 0;
let cursorTargetX = 0;
let cursorTargetY = 0;

function initCursor() {
  if (document.body.classList.contains('touch-device') || !cursor) return;

  document.addEventListener('mousemove', (e) => {
    cursorTargetX = e.clientX;
    cursorTargetY = e.clientY;
  });

  document.querySelectorAll('[data-cursor-hover]').forEach((el) => {
    el.addEventListener('mouseenter', () => cursor.classList.add('is-hover'));
    el.addEventListener('mouseleave', () => cursor.classList.remove('is-hover'));
  });

  gsap.ticker.add(() => {
    cursorX += (cursorTargetX - cursorX) * 0.18;
    cursorY += (cursorTargetY - cursorY) * 0.18;
    cursor.style.left = cursorX + 'px';
    cursor.style.top = cursorY + 'px';
  });
}

// ---- Canvas ----
function resizeCanvas() {
  const dpr = Math.min(devicePixelRatio || 1, MAX_DPR);
  canvasW = innerWidth;
  canvasH = innerHeight;
  frameCanvas.width = canvasW * dpr;
  frameCanvas.height = canvasH * dpr;
  frameCanvas.style.width = canvasW + 'px';
  frameCanvas.style.height = canvasH + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

addEventListener('resize', resizeCanvas);
resizeCanvas();

function frameSrc(type, index) {
  const n = String(index + 1).padStart(4, '0');
  const prefix = type === 'ext' ? 'e' : 'i';
  return `assets/frames/${prefix}_${n}.jpg`;
}

const PRELOAD_EXT = IS_MOBILE ? 64 : 48;
const PRELOAD_INT = IS_MOBILE ? 32 : 24;
const FRAME_TIMEOUT = IS_MOBILE ? 5000 : 3500;
const LOADER_MAX_WAIT = 8000;

function onFrameLoaded(type, index, img) {
  if (!ready || !img) return;
  const { extIdx, intIdx } = mapFrames(lastProgress);
  const near = type === 'ext'
    ? Math.abs(index - extIdx) <= 4
    : Math.abs(index - intIdx) <= 4;
  if (near) renderFrames(lastProgress);
}

function loadFrame(type, index) {
  const cache = type === 'ext' ? extCache : intCache;
  const count = type === 'ext' ? extCount : intCount;
  if (index < 0 || index >= count) return Promise.resolve(null);
  if (cache.has(index)) return Promise.resolve(cache.get(index));

  const key = `${type}:${index}`;
  if (pendingLoads.has(key)) return pendingLoads.get(key);

  const promise = new Promise((resolve) => {
    let settled = false;
    const finish = (img) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cache.set(index, img || null);
      pendingLoads.delete(key);
      if (img) onFrameLoaded(type, index, img);
      resolve(img || null);
    };

    const timer = setTimeout(() => finish(null), FRAME_TIMEOUT);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = frameSrc(type, index);
  });

  pendingLoads.set(key, promise);
  return promise;
}

async function preloadCriticalFrames(onProgress) {
  const extN = Math.min(PRELOAD_EXT, extCount);
  const intN = Math.min(PRELOAD_INT, intCount);
  const total = extN + intN;
  let done = 0;

  const tick = () => {
    done++;
    if (loadProgress) loadProgress.style.width = Math.round((done / total) * 100) + '%';
    onProgress?.(done / total);
  };

  const jobs = [];
  for (let i = 0; i < extN; i++) jobs.push(loadFrame('ext', i).then(tick));
  for (let i = 0; i < intN; i++) jobs.push(loadFrame('int', i).then(tick));
  await Promise.all(jobs);
}

async function loadManifest() {
  try {
    const res = await fetch('assets/frames/manifest.json');
    if (!res.ok) throw new Error('manifest not found');
    const data = await res.json();
    extCount = data.ext || 0;
    intCount = data.int || 0;
  } catch {
    extCount = 353;
    intCount = 287;
  }
}

function drawPlaceholder() {
  ctx.fillStyle = '#111111';
  ctx.fillRect(0, 0, canvasW, canvasH);
}

function findNearestFrame(type, index) {
  const cache = type === 'ext' ? extCache : intCache;
  const count = type === 'ext' ? extCount : intCount;
  const fallback = type === 'ext' ? lastExtImg : lastIntImg;

  const hit = cache.get(index);
  if (hit) return hit;

  for (let d = 1; d <= 20; d++) {
    if (index - d >= 0) {
      const prev = cache.get(index - d);
      if (prev) return prev;
    }
    if (index + d < count) {
      const next = cache.get(index + d);
      if (next) return next;
    }
  }
  return fallback;
}

function prefetchAround(progress) {
  const { extIdx, intIdx } = mapFrames(progress);
  for (let d = -PRELOAD_RADIUS; d <= PRELOAD_RADIUS; d++) {
    loadFrame('ext', extIdx + d);
    loadFrame('int', intIdx + d);
  }
}

let bgPreloadDone = false;
async function backgroundPreloadAll() {
  if (bgPreloadDone) return;
  bgPreloadDone = true;
  const batch = IS_MOBILE ? 6 : 16;

  for (let i = 0; i < extCount; i += batch) {
    const jobs = [];
    for (let j = i; j < Math.min(i + batch, extCount); j++) jobs.push(loadFrame('ext', j));
    await Promise.all(jobs);
    await new Promise((r) => setTimeout(r, IS_MOBILE ? 24 : 8));
  }
  for (let i = 0; i < intCount; i += batch) {
    const jobs = [];
    for (let j = i; j < Math.min(i + batch, intCount); j++) jobs.push(loadFrame('int', j));
    await Promise.all(jobs);
    await new Promise((r) => setTimeout(r, IS_MOBILE ? 24 : 8));
  }
}

function drawImage(img, alpha) {
  if (!img || !img.complete || !img.naturalWidth) return;
  const scale = Math.max(canvasW / img.naturalWidth, canvasH / img.naturalHeight);
  const w = img.naturalWidth * scale;
  const h = img.naturalHeight * scale;
  const x = (canvasW - w) / 2;
  const y = (canvasH - h) / 2;
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, x, y, w, h);
}

function mapFrames(progress) {
  let extIdx = 0;
  let intIdx = 0;
  let extA = 1;
  let intA = 0;

  if (progress <= fadeStart) {
    extIdx = Math.round((progress / fadeStart) * (extCount - 1));
  } else if (progress <= fadeEnd) {
    extIdx = extCount - 1;
    intIdx = 0;
    const f = (progress - fadeStart) / (fadeEnd - fadeStart);
    extA = 1 - f;
    intA = f;
  } else {
    intIdx = Math.round(((progress - fadeEnd) / (1 - fadeEnd)) * (intCount - 1));
    extA = 0;
    intA = 1;
  }

  return {
    extIdx: Math.max(0, Math.min(extIdx, extCount - 1)),
    intIdx: Math.max(0, Math.min(intIdx, intCount - 1)),
    extA, intA
  };
}

function renderFrames(progress) {
  const { extIdx, intIdx, extA, intA } = mapFrames(progress);
  lastProgress = progress;

  prefetchAround(progress);

  ctx.fillStyle = '#111111';
  ctx.fillRect(0, 0, canvasW, canvasH);

  const extImg = findNearestFrame('ext', extIdx);
  const intImg = findNearestFrame('int', intIdx);
  let drew = false;

  if (extA > 0.01 && extImg) {
    drawImage(extImg, extA);
    drew = true;
    if (cacheHit(extCache, extIdx)) lastExtImg = extCache.get(extIdx);
  }
  if (intA > 0.01 && intImg) {
    drawImage(intImg, intA);
    drew = true;
    if (cacheHit(intCache, intIdx)) lastIntImg = intCache.get(intIdx);
  }
  if (!drew && lastExtImg) { drawImage(lastExtImg, 1); drew = true; }
  if (!drew && lastIntImg) { drawImage(lastIntImg, 1); drew = true; }
  if (!drew) drawPlaceholder();

  ctx.globalAlpha = 1;
}

function cacheHit(cache, index) {
  const img = cache.get(index);
  return img && img.complete && img.naturalWidth;
}

function getMaxScrollProgress() {
  const w = 1 / CHAPTERS;
  const lastStart = LAST_CHAPTER * w;
  return lastStart + w * 0.72;
}

function getMaxScrollPx() {
  const max = scrollTrack.offsetHeight - innerHeight;
  return max * getMaxScrollProgress();
}

function clampScroll() {
  if (!lenis) return;
  const cap = getMaxScrollPx();
  if (lenis.scroll > cap) {
    lenis.scrollTo(cap, { immediate: true });
  }
}

// ---- Apple-style chapter choreography ----
function getChapterPhase(local, chapterIndex) {
  if (chapterIndex === LAST_CHAPTER) {
    if (local < PHASE.TRAVEL) return 'travel';
    return 'dwell';
  }
  if (chapterIndex === 0) {
    if (local < PHASE.DWELL) return 'dwell';
    return 'leave';
  }
  if (local < PHASE.EXIT) return 'exit';
  if (local < PHASE.TRAVEL) return 'travel';
  if (local < PHASE.DWELL) return 'dwell';
  return 'leave';
}

function resetChapterElements(chapter) {
  const items = chapter.querySelectorAll('[data-reveal]');
  gsap.killTweensOf(items);
  const blur = IS_MOBILE ? 'blur(0px)' : 'blur(10px)';
  gsap.set(items, { opacity: 0, y: IS_MOBILE ? 20 : 32, filter: blur, scale: 0.97 });
  items.forEach((el) => el.classList.remove('is-visible'));
}

function revealChapter(chapter) {
  const items = chapter.querySelectorAll('[data-reveal]');
  const delay = parseFloat(chapter.dataset.revealDelay || '0.2');

  gsap.killTweensOf(items);

  const isCard = (el) => el.classList.contains('glass-card') || el.classList.contains('float-card');

  items.forEach((el, i) => {
    const cardAnim = isCard(el);
    gsap.to(el, {
      opacity: 1,
      y: 0,
      filter: 'blur(0px)',
      scale: 1,
      duration: IS_MOBILE ? (cardAnim ? 0.7 : 0.8) : (cardAnim ? 0.9 : 1),
      delay: delay + i * (IS_MOBILE ? 0.05 : 0.08),
      ease: EASE_LUXURY,
      onComplete: () => el.classList.add('is-visible')
    });
  });
}

function hideChapter(chapter) {
  const items = chapter.querySelectorAll('[data-reveal]');
  gsap.killTweensOf(items);
  gsap.to(items, {
    opacity: 0,
    filter: IS_MOBILE ? 'blur(0px)' : 'blur(10px)',
    y: IS_MOBILE ? -8 : -16,
    duration: IS_MOBILE ? 0.45 : 0.6,
    stagger: 0.03,
    ease: 'power2.in',
    onComplete: () => {
      items.forEach((el) => el.classList.remove('is-visible'));
    }
  });
}

function updateChapters(progress) {
  const w = 1 / CHAPTERS;
  let currentIdx = -1;

  chapters.forEach((ch, i) => {
    const start = i * w;
    const local = (progress - start) / w;
    const phase = getChapterPhase(local, i);

    if (progress >= start && progress < start + w) {
      currentIdx = i;
    }

    if (!chapterState.has(i)) {
      chapterState.set(i, { phase: null, revealed: false });
    }
    const state = chapterState.get(i);

    if (progress < start || (progress >= start + w && i !== LAST_CHAPTER)) {
      if (state.phase !== 'hidden') {
        ch.style.opacity = '0';
        ch.style.visibility = 'hidden';
        ch.classList.remove('active');
        if (state.revealed) resetChapterElements(ch);
        state.phase = 'hidden';
        state.revealed = false;
      }
      return;
    }

    ch.style.visibility = 'visible';

    if (phase === 'exit' || phase === 'travel') {
      ch.style.opacity = '0';
      ch.classList.remove('active');
      if (state.revealed) {
        hideChapter(ch);
        state.revealed = false;
      }
      state.phase = phase;
    } else if (phase === 'dwell') {
      ch.style.opacity = '1';
      ch.classList.add('active');
      if (!state.revealed) {
        revealChapter(ch);
        state.revealed = true;
      }
      state.phase = 'dwell';
    } else if (phase === 'leave') {
      ch.style.opacity = '1';
      ch.classList.remove('active');
      if (state.revealed) {
        hideChapter(ch);
        state.revealed = false;
      }
      state.phase = 'leave';
    }
  });

  if (currentIdx !== activeChapter) {
    activeChapter = currentIdx;
  }

  if (scrollHint) {
    const heroLocal = progress / w;
    const hintVisible = progress < 0.06 && getChapterPhase(heroLocal, 0) === 'dwell';
    scrollHint.style.opacity = hintVisible ? '1' : '0';
  }

  if (nav) {
    nav.classList.toggle('visible', progress > 0.02);
  }
}

// ---- Parallax & micro-interactions ----
function updateParallax(progress) {
  const w = 1 / CHAPTERS;
  const chapterIdx = Math.min(Math.floor(progress * CHAPTERS), CHAPTERS - 1);
  const local = (progress - chapterIdx * w) / w;

  const travelProgress = local < PHASE.TRAVEL
    ? local / PHASE.TRAVEL
    : local > PHASE.DWELL
      ? (local - PHASE.DWELL) / (1 - PHASE.DWELL)
      : 0;

  const imgScale = 1 + travelProgress * (IS_MOBILE ? 0.02 : 0.04);
  frameCanvas.style.transform = `scale(${imgScale})`;

  if (IS_MOBILE) return;

  const bgParallax = (progress * 15) % 1;
  const fgParallax = progress;

  if (sunrays.classList.contains('active')) {
    sunrays.style.transform = `rotate(${fgParallax * 20 - 8}deg) scale(1.08)`;
  }

  if (reflection.classList.contains('active')) {
    reflection.style.transform = `translateX(${Math.sin(progress * 12) * 12}px) translateY(${bgParallax * 20}px)`;
  }

  if (dynamicShadow) {
    dynamicShadow.style.opacity = 0.4 + Math.abs(scrollVelocity) * 0.02;
    dynamicShadow.style.transform = `translateY(${scrollVelocity * 0.5}px)`;
  }
}

function updateAtmosphere(progress) {
  const idx = Math.min(Math.floor(progress * CHAPTERS), CHAPTERS - 1);
  sunrays.classList.toggle('active', idx <= 4 || idx >= 11);
  reflection.classList.toggle('active', idx >= 5 && idx <= 11);
  curtains.classList.toggle('active', idx >= 6 && idx <= 10);
  palmsLeft.classList.toggle('active', idx <= 3 || idx >= 11);
  palmsRight.classList.toggle('active', idx <= 3 || idx >= 11);
  poolShimmer.classList.toggle('active', idx >= 11);
  if (idx === 3 && soundEnabled) playFootstep();
}

// ---- Scroll ----
function getScrollProgress() {
  const max = scrollTrack.offsetHeight - innerHeight;
  if (max <= 0) return 0;
  const raw = lenis.scroll / max;
  return Math.max(0, Math.min(getMaxScrollProgress(), raw));
}

function initLenis() {
  lenis = new Lenis({
    duration: IS_MOBILE ? 1.2 : 1.5,
    easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    smoothWheel: !IS_MOBILE,
    syncTouch: true,
    wheelMultiplier: IS_MOBILE ? 0.4 : 0.56,
    touchMultiplier: IS_MOBILE ? 1.15 : 0.94,
    lerp: IS_MOBILE ? 0.1 : 0.075
  });

  lenis.on('scroll', () => {
    clampScroll();
    ScrollTrigger.update();
  });

  ScrollTrigger.scrollerProxy(document.body, {
    scrollTop(value) {
      if (arguments.length) lenis.scrollTo(value, { immediate: true });
      return lenis.scroll;
    },
    getBoundingClientRect() {
      return { top: 0, left: 0, width: innerWidth, height: innerHeight };
    }
  });

  ScrollTrigger.addEventListener('refresh', () => lenis.resize());
}

// ---- Sound ----
function initOceanSound() {
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const buf = audioCtx.createBuffer(1, audioCtx.sampleRate * 2, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (data[i - 1] || 0) + (Math.random() * 2 - 1) * 0.006;
      data[i] *= 0.998;
    }
    const noise = audioCtx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    const lp = audioCtx.createBiquadFilter();
    lp.frequency.value = 400;
    const gain = audioCtx.createGain();
    gain.gain.value = 0;
    noise.connect(lp);
    lp.connect(gain);
    gain.connect(audioCtx.destination);
    noise.start();
    oceanNode = gain;
  } catch (_) {}
}

function toggleSound() {
  if (!audioCtx) initOceanSound();
  soundEnabled = !soundEnabled;
  if (audioCtx?.state === 'suspended') audioCtx.resume();
  if (oceanNode) gsap.to(oceanNode.gain, { value: soundEnabled ? 0.06 : 0, duration: 1.5, ease: EASE_LUXURY });
  soundToggle.classList.toggle('muted', !soundEnabled);
}

soundToggle.addEventListener('click', toggleSound);

let footstepPlayed = false;
function playFootstep() {
  if (!audioCtx || footstepPlayed) return;
  footstepPlayed = true;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.frequency.value = 120;
  gain.gain.setValueAtTime(0.02, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.15);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + 0.15);
}

function initRenderLoop() {
  gsap.ticker.add((time) => {
    if (lenis) lenis.raf(time * 1000);
    if (!ready) return;

    const progress = getScrollProgress();
    scrollVelocity = lenis.scroll - lastScroll;
    lastScroll = lenis.scroll;

    clampScroll();

    renderFrames(progress);
    updateAtmosphere(progress);
    updateChapters(progress);
    updateParallax(progress);
  });
  gsap.ticker.lagSmoothing(0);
}

exploreBtn?.addEventListener('click', () => {
  const target = innerHeight * 1.5;
  lenis?.scrollTo(target, { duration: 2.8, easing: (t) => 1 - Math.pow(1 - t, 4) });
});

function hideLoader() {
  if (!loader || loader.classList.contains('hidden')) return;
  gsap.to(loader, {
    opacity: 0,
    duration: 0.8,
    ease: EASE_LUXURY,
    onComplete: () => loader.classList.add('hidden')
  });
}

function bootExperience() {
  if (ready) return;
  ready = true;

  renderFrames(0);
  initLenis();
  initRenderLoop();
  ScrollTrigger.create({ trigger: scrollTrack, start: 'top top', end: 'bottom bottom' });
  ScrollTrigger.refresh();

  revealChapter(chapters[0]);
  chapterState.set(0, { phase: 'dwell', revealed: true });
  chapters[0].style.opacity = '1';
  chapters[0].style.visibility = 'visible';
  chapters[0].classList.add('active');

  backgroundPreloadAll();
}

async function init() {
  initCursor();

  chapters.forEach((ch) => {
    ch.querySelectorAll('[data-reveal]').forEach((el) => {
      const blur = IS_MOBILE ? 'blur(0px)' : 'blur(10px)';
      gsap.set(el, { opacity: 0, y: IS_MOBILE ? 20 : 32, filter: blur, scale: 0.97 });
    });
  });

  const loaderTimer = setTimeout(() => {
    bootExperience();
    hideLoader();
  }, LOADER_MAX_WAIT);

  try {
    await loadManifest();
    await preloadCriticalFrames();
    if (loadProgress) loadProgress.style.width = '100%';
    await loadFrame('ext', 0);
  } catch (err) {
    console.warn('Villa Aurelia: preload issue', err);
  } finally {
    clearTimeout(loaderTimer);
    bootExperience();
    hideLoader();
  }

  document.addEventListener('click', () => { if (!soundEnabled) toggleSound(); }, { once: true });
}

init();
