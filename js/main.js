/* ============================================
   VILLA AURELIA — Frame Sequence Scroll Engine
   (Apple-style image scrubbing — zero lag)
   ============================================ */

gsap.registerPlugin(ScrollTrigger);

const CHAPTERS = 13;
const EXT_RATIO = 0.38;
const CROSSFADE = 0.05;
const fadeStart = EXT_RATIO - CROSSFADE;
const fadeEnd = EXT_RATIO + CROSSFADE;

const frameCanvas = document.getElementById('frameCanvas');
const ctx = frameCanvas.getContext('2d', { alpha: false });
const loader = document.getElementById('loader');
const loadProgress = document.getElementById('loadProgress');
const scrollTrack = document.getElementById('scrollTrack');
const chapters = document.querySelectorAll('.chapter');
const soundToggle = document.getElementById('soundToggle');
const exploreBtn = document.getElementById('exploreBtn');
const scrollHint = document.getElementById('scrollHint');

const sunrays = document.getElementById('sunrays');
const reflection = document.getElementById('reflection');
const palmsLeft = document.getElementById('palmsLeft');
const palmsRight = document.getElementById('palmsRight');
const poolShimmer = document.getElementById('poolShimmer');

let lenis;
let audioCtx;
let oceanNode;
let soundEnabled = false;
let ready = false;
let canvasW = 0;
let canvasH = 0;

let extCount = 0;
let intCount = 0;
const extCache = new Map();
const intCache = new Map();

// ---- Canvas ----
function resizeCanvas() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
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

function loadFrame(type, index) {
  const cache = type === 'ext' ? extCache : intCache;
  if (cache.has(index)) return Promise.resolve(cache.get(index));

  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => { cache.set(index, img); resolve(img); };
    img.onerror = () => resolve(null);
    img.src = frameSrc(type, index);
  });
}

async function preloadFrames(type, count, progressOffset = 0, progressScale = 50) {
  const BATCH = 50;
  for (let i = 0; i < count; i += BATCH) {
    const jobs = [];
    for (let j = i; j < Math.min(i + BATCH, count); j++) {
      jobs.push(loadFrame(type, j));
    }
    await Promise.all(jobs);
    const done = Math.min(i + BATCH, count);
    loadProgress.style.width = (progressOffset + (done / count) * progressScale) + '%';
  }
}

async function loadManifest() {
  const res = await fetch('assets/frames/manifest.json');
  const data = await res.json();
  extCount = data.ext;
  intCount = data.int;
}

// ---- Draw frame with cover fit ----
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

  for (let d = -2; d <= 4; d++) {
    loadFrame('ext', extIdx + d);
    loadFrame('int', intIdx + d);
  }

  ctx.fillStyle = '#0a0a0a';
  ctx.fillRect(0, 0, canvasW, canvasH);

  if (extA > 0.01) drawImage(extCache.get(extIdx), extA);
  if (intA > 0.01) drawImage(intCache.get(intIdx), intA);

  ctx.globalAlpha = 1;
}

// ---- Scroll ----
function getScrollProgress() {
  const max = scrollTrack.offsetHeight - innerHeight;
  if (max <= 0) return 0;
  return Math.max(0, Math.min(1, lenis.scroll / max));
}

function initLenis() {
  lenis = new Lenis({
    duration: 0.8,
    smoothWheel: true,
    wheelMultiplier: 1.2,
    touchMultiplier: 2
  });

  lenis.on('scroll', ScrollTrigger.update);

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
  if (oceanNode) gsap.to(oceanNode.gain, { value: soundEnabled ? 0.06 : 0, duration: 1.5 });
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

function updateAtmosphere(progress) {
  const idx = Math.min(Math.floor(progress * CHAPTERS), CHAPTERS - 1);
  sunrays.classList.toggle('active', idx <= 4 || idx >= 11);
  if (idx <= 4 || idx >= 11) sunrays.style.transform = `rotate(${progress * 30 - 10}deg) scale(1.1)`;
  reflection.classList.toggle('active', idx >= 5 && idx <= 11);
  palmsLeft.classList.toggle('active', idx <= 3 || idx >= 11);
  palmsRight.classList.toggle('active', idx <= 3 || idx >= 11);
  poolShimmer.classList.toggle('active', idx >= 11);
  if (idx === 3 && soundEnabled) playFootstep();
}

function updateChapters(progress) {
  const w = 1 / CHAPTERS;
  chapters.forEach((ch, i) => {
    const start = i * w;
    const local = (progress - start) / w;
    let opacity = 0;
    if (progress >= start && progress < start + w) {
      if (local < 0.12) opacity = local / 0.12;
      else if (local > 0.82) opacity = (1 - local) / 0.18;
      else opacity = 1;
    }
    ch.style.opacity = opacity;
    ch.style.visibility = opacity > 0.01 ? 'visible' : 'hidden';
    ch.style.pointerEvents = opacity > 0.5 ? 'auto' : 'none';
  });
  if (scrollHint) scrollHint.style.opacity = progress < 0.04 ? 0.5 : Math.max(0, 0.5 - progress * 12);
}

function initRenderLoop() {
  gsap.ticker.add((time) => {
    lenis.raf(time * 1000);
    if (!ready) return;
    const progress = getScrollProgress();
    renderFrames(progress);
    updateAtmosphere(progress);
    updateChapters(progress);
  });
  gsap.ticker.lagSmoothing(0);
}

exploreBtn?.addEventListener('click', () => {
  lenis?.scrollTo(innerHeight * 1.2, { duration: 2.5, easing: (t) => 1 - Math.pow(1 - t, 4) });
});

async function init() {
  await loadManifest();
  await Promise.all([
    preloadFrames('ext', extCount, 0, 50),
    preloadFrames('int', intCount, 50, 50)
  ]);
  loadProgress.style.width = '100%';

  await loadFrame('ext', 0);
  renderFrames(0);
  ready = true;

  initLenis();
  initRenderLoop();
  ScrollTrigger.create({ trigger: scrollTrack, start: 'top top', end: 'bottom bottom' });
  ScrollTrigger.refresh();

  chapters[0].style.opacity = '1';
  chapters[0].style.visibility = 'visible';

  gsap.to(loader, {
    opacity: 0,
    duration: 1,
    delay: 0.2,
    onComplete: () => loader.classList.add('hidden')
  });

  document.addEventListener('click', () => { if (!soundEnabled) toggleSound(); }, { once: true });
}

init();
