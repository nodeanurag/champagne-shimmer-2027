import gsap from 'gsap';
import { FRAG_SRC, VERT_SRC } from './shaders';

export interface ChampagneRevealHandle {
  destroy(): void;
  setFrame(frameIndex: number): void;
  totalFrames: number;
  fps: number;
}

export interface ChampagneRevealOptions {
  filmMode?: boolean;
}

const TOTAL_FRAMES = 288;
const FPS = 60;
const LOOP_DURATION = TOTAL_FRAMES / FPS; // 4.800 s exact

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type);
  if (!s) throw new Error('Failed to create shader');
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error(`Shader error: ${gl.getShaderInfoLog(s)}`);
  }
  return s;
}

function createProgram(gl: WebGL2RenderingContext, vert: string, frag: string): WebGLProgram {
  const p = gl.createProgram();
  if (!p) throw new Error('Failed to create program');
  const vs = compileShader(gl, gl.VERTEX_SHADER, vert);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, frag);
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error(`Link error: ${gl.getProgramInfoLog(p)}`);
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  return p;
}

function drawTypeTexture(canvas: HTMLCanvasElement) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D context unavailable');

  ctx.clearRect(0, 0, w, h);
  const cx = w / 2;
  const cy = h / 2;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Delicate Art-Deco hairline framing arches
  ctx.strokeStyle = 'rgba(238, 200, 120, 0.36)';
  ctx.lineWidth = 2;
  const padX = w * 0.09;
  const padY = h * 0.11;
  ctx.strokeRect(padX, padY, w - padX * 2, h - padY * 2);

  // Corner gold ticks
  const tick = 26;
  ctx.strokeStyle = 'rgba(248, 224, 162, 0.78)';
  ctx.lineWidth = 3;
  const corners = [
    [padX, padY, 1, 1],
    [w - padX, padY, -1, 1],
    [padX, h - padY, 1, -1],
    [w - padX, h - padY, -1, -1],
  ];
  for (const [x, y, sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(x + sx * tick, y);
    ctx.lineTo(x, y);
    ctx.lineTo(x, y + sy * tick);
    ctx.stroke();
  }

  // Top decorative 4-point starburst
  const drawStar = (x: number, y: number, r: number, alpha: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = `rgba(255, 234, 180, ${alpha})`;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const rad = i % 2 === 0 ? r : r * 0.24;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  drawStar(cx, h * 0.23, 20, 0.92);
  drawStar(cx - 190, h * 0.23, 8, 0.55);
  drawStar(cx + 190, h * 0.23, 8, 0.55);

  // Tracked eyebrow
  ctx.font = `600 ${Math.round(h * 0.036)}px "Segoe UI", system-ui, sans-serif`;
  ctx.letterSpacing = '0.42em';
  ctx.fillStyle = 'rgba(248, 224, 168, 0.92)';
  ctx.fillText('HAPPY NEW YEAR', cx + 8, h * 0.315);

  // Hero sculptural serif "2027"
  ctx.font = `700 ${Math.round(h * 0.32)}px "Georgia", "Times New Roman", serif`;
  ctx.letterSpacing = '0.035em';
  const goldGrad = ctx.createLinearGradient(cx - w * 0.28, h * 0.34, cx + w * 0.28, h * 0.68);
  goldGrad.addColorStop(0.0, '#b57e26');
  goldGrad.addColorStop(0.24, '#f6dfa4');
  goldGrad.addColorStop(0.48, '#fff7e0');
  goldGrad.addColorStop(0.72, '#e4b75c');
  goldGrad.addColorStop(1.0, '#8f6019');

  ctx.shadowColor = 'rgba(255, 202, 102, 0.42)';
  ctx.shadowBlur = 32;
  ctx.fillStyle = goldGrad;
  ctx.fillText('2027', cx + 6, cy + h * 0.02);
  ctx.shadowBlur = 0;

  // Fine hairline divider
  ctx.strokeStyle = 'rgba(244, 212, 138, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 210, h * 0.72);
  ctx.lineTo(cx - 28, h * 0.72);
  ctx.moveTo(cx + 28, h * 0.72);
  ctx.lineTo(cx + 210, h * 0.72);
  ctx.stroke();
  drawStar(cx, h * 0.72, 12, 0.85);

  // Sub-line
  ctx.font = `400 ${Math.round(h * 0.027)}px "Georgia", serif`;
  ctx.letterSpacing = '0.26em';
  ctx.fillStyle = 'rgba(244, 224, 182, 0.72)';
  ctx.fillText('CHEERS TO BRIGHTER HORIZONS', cx + 6, h * 0.785);

  ctx.restore();
}

export function mountChampagneReveal(
  canvas: HTMLCanvasElement,
  options: ChampagneRevealOptions = {}
): ChampagneRevealHandle {
  const gl = canvas.getContext('webgl2', {
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  if (!gl) {
    throw new Error('WebGL2 is required for Champagne Fluted-Glass Reveal.');
  }

  const prog = createProgram(gl, VERT_SRC, FRAG_SRC);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const locs = {
    res: gl.getUniformLocation(prog, 'uRes'),
    time: gl.getUniformLocation(prog, 'uTime'),
    reveal: gl.getUniformLocation(prog, 'uReveal'),
    shimmer: gl.getUniformLocation(prog, 'uShimmer'),
    pop: gl.getUniformLocation(prog, 'uPop'),
    dragTilt: gl.getUniformLocation(prog, 'uDragTilt'),
    typeTex: gl.getUniformLocation(prog, 'uTypeTex'),
  };

  // High-res offscreen typography texture
  const typeCanvas = document.createElement('canvas');
  typeCanvas.width = 1408;
  typeCanvas.height = 1056;
  drawTypeTexture(typeCanvas);

  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, typeCanvas);
  gl.generateMipmap(gl.TEXTURE_2D);

  const state = {
    time: 0,
    reveal: 0,
    shimmer: 0,
    pop: 0,
    dragTilt: 0,
  };

  const filmMode = Boolean(options.filmMode);

  // Seamless 4.800s GSAP master timeline (288 frames @ 60fps)
  const tl = gsap.timeline({ repeat: -1, paused: filmMode });
  tl.to(state, { time: LOOP_DURATION, duration: LOOP_DURATION, ease: 'none' }, 0);

  // Shimmer wave crosses closed glass before parting
  tl.fromTo(state, { shimmer: 0.0 }, { shimmer: 1.0, duration: 1.15, ease: 'power1.inOut' }, 0.0);

  // Champagne cork-pop curtain reveal from center outward!
  tl.to(state, { pop: 1.0, duration: 0.36, ease: 'power3.out' }, 0.72);
  tl.to(state, { reveal: 1.0, duration: 1.05, ease: 'back.out(1.2)' }, 0.72);
  tl.to(state, { pop: 0.0, duration: 1.25, ease: 'power2.out' }, 1.12);

  // Second luminous golden sweep gliding over open 2027 serif lettering
  tl.fromTo(
    state,
    { shimmer: 0.0 },
    { shimmer: 1.0, duration: 1.45, ease: 'sine.inOut', immediateRender: false },
    1.95
  );

  // Graceful fluted glass curtain close back to frame 0
  tl.to(state, { reveal: 0.0, duration: 1.18, ease: 'power3.inOut' }, 3.42);
  tl.fromTo(
    state,
    { shimmer: 1.0 },
    { shimmer: 0.0, duration: 1.18, ease: 'power2.inOut', immediateRender: false },
    3.60
  );

  function resize() {
    const dpr = filmMode ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const w = filmMode ? 1280 : Math.max(1, Math.floor(canvas.clientWidth * dpr));
    const h = filmMode ? 960 : Math.max(1, Math.floor(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl!.viewport(0, 0, canvas.width, canvas.height);
  }

  function draw() {
    resize();
    gl!.useProgram(prog);
    gl!.bindVertexArray(vao);
    gl!.uniform2f(locs.res, canvas.width, canvas.height);
    gl!.uniform1f(locs.time, state.time);
    gl!.uniform1f(locs.reveal, state.reveal);
    gl!.uniform1f(locs.shimmer, state.shimmer);
    gl!.uniform1f(locs.pop, state.pop);
    gl!.uniform1f(locs.dragTilt, state.dragTilt);
    gl!.uniform1i(locs.typeTex, 0);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    if (filmMode) gl!.finish();
  }

  // Interactive scrub & uncork button
  let isDragging = false;
  let lastX = 0;
  let userReveal = 0;
  const btnUncork = document.getElementById('btn-uncork');

  const onPointerDown = (e: PointerEvent) => {
    if (filmMode) return;
    isDragging = true;
    lastX = e.clientX;
    userReveal = state.reveal;
    tl.pause();
    canvas.setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent) => {
    if (filmMode || !isDragging) return;
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    userReveal = Math.max(0, Math.min(1, userReveal + (Math.abs(dx) > 0 ? dx / 360 : 0)));
    gsap.to(state, { reveal: userReveal, dragTilt: Math.max(-1, Math.min(1, dx * 0.08)), duration: 0.25, ease: 'power3.out' });
  };

  const onPointerUp = () => {
    if (filmMode || !isDragging) return;
    isDragging = false;
    gsap.to(state, { dragTilt: 0, duration: 0.6, ease: 'elastic.out(1, 0.55)' });
    if (state.reveal > 0.55) {
      gsap.fromTo(state, { pop: 0.65 }, { pop: 0, duration: 1.0, ease: 'power2.out' });
    }
  };

  const onUncork = () => {
    if (filmMode) return;
    tl.restart();
  };

  if (!filmMode) {
    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp);
    btnUncork?.addEventListener('click', onUncork);
  }
  window.addEventListener('resize', resize);

  const onTick = () => {
    if (isDragging) {
      state.time = (state.time + gsap.ticker.deltaRatio() / 60) % LOOP_DURATION;
    }
    draw();
  };

  if (!filmMode) {
    gsap.ticker.add(onTick);
  } else {
    tl.time(0, false);
    draw();
  }

  return {
    totalFrames: TOTAL_FRAMES,
    fps: FPS,
    setFrame(frameIndex: number) {
      const f = ((frameIndex % TOTAL_FRAMES) + TOTAL_FRAMES) % TOTAL_FRAMES;
      const t = f / FPS;
      tl.time(t, true);
      state.time = t;
      draw();
    },
    destroy() {
      gsap.ticker.remove(onTick);
      tl.kill();
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('resize', resize);
      gl.deleteTexture(tex);
      gl.deleteProgram(prog);
      gl.deleteVertexArray(vao);
    },
  };
}
