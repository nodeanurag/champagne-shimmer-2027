export const VERT_SRC = `#version 300 es
precision highp float;

const vec2 VERTS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);

out vec2 vUv;

void main() {
  vec2 p = VERTS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

export const FRAG_SRC = `#version 300 es
precision highp float;

uniform vec2 uRes;
uniform float uTime;       // 0..4.8 loop seconds
uniform float uReveal;     // 0 = closed fluted curtain, 1 = wide open reveal
uniform float uShimmer;    // 0..1 diagonal golden light sweep
uniform float uPop;        // 0..1 champagne cork-pop effervescence burst
uniform float uDragTilt;   // subtle glass lean when scrubbing
uniform sampler2D uTypeTex;

in vec2 vUv;
out vec4 fragColor;

const float PI = 3.14159265359;
const float TAU = 6.28318530718;

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

// Soft warm studio champagne backdrop with moving golden caustics
vec3 warmBase(vec2 uv, float phase) {
  vec2 c = uv - 0.5;
  c.x *= uRes.x / max(uRes.y, 1.0);
  float d = length(c);

  // True velvety espresso-obsidian in linear space (stays dark & rich after gamma!)
  vec3 col = mix(vec3(0.032, 0.017, 0.007), vec3(0.003, 0.002, 0.001), smoothstep(0.0, 0.98, d));

  // Warm upper chandelier glow
  float topGlow = exp(-pow(uv.x - 0.5, 2.0) * 5.0 - pow(uv.y - 0.94, 2.0) * 6.5);
  col += vec3(0.95, 0.66, 0.24) * topGlow * (0.095 + 0.055 * uReveal);

  // Periodic caustic ribbons drifting softly in the glass
  float w1 = sin(uv.x * 7.0 + sin(uv.y * 4.5 + phase) * 1.4 - phase);
  float w2 = sin(uv.x * 11.0 - cos(uv.y * 6.0 - phase) * 1.2 + phase * 2.0);
  float caustic = pow(max(0.0, 0.5 + 0.5 * (w1 * 0.6 + w2 * 0.4)), 5.0);
  col += vec3(0.98, 0.72, 0.30) * caustic * (0.018 + uReveal * 0.022 + uPop * 0.032);

  // Lower golden wine pool reflection
  float basePool = smoothstep(0.55, 0.0, uv.y) * exp(-pow(uv.x - 0.5, 2.0) * 3.2);
  col += vec3(0.88, 0.56, 0.18) * basePool * (0.042 + uPop * 0.045);

  return col;
}

// Sample typography texture with subtle animated gold sweep
vec3 sampleScene(vec2 uv, float phase, float frostAmt) {
  vec3 bg = warmBase(uv, phase);

  // Slight horizontal + vertical blur approximation when behind frosted glass
  vec2 texUv = vec2(uv.x, 1.0 - uv.y);
  vec4 t = texture(uTypeTex, texUv);
  if (frostAmt > 0.01) {
    vec2 dx = vec2(0.0045 * frostAmt, 0.0);
    vec2 dy = vec2(0.0, 0.0032 * frostAmt);
    t = t * 0.40
      + texture(uTypeTex, texUv + dx) * 0.18
      + texture(uTypeTex, texUv - dx) * 0.18
      + texture(uTypeTex, texUv + dy) * 0.12
      + texture(uTypeTex, texUv - dy) * 0.12;
  }
  // Convert sRGB canvas gold gradient to linear space for rich metallic contrast!
  t.rgb = pow(max(t.rgb, 0.0), vec3(2.2));

  // Animated diagonal shimmer glint across revealed gold lettering
  float diag = uv.x * 0.78 + uv.y * 0.42 - (uShimmer * 1.65 - 0.25);
  float sweep = exp(-diag * diag * 28.0);
  vec3 goldSheen = vec3(1.0, 0.88, 0.58) * sweep * (0.55 + uReveal * 0.95);

  vec3 litType = t.rgb * 1.18 + goldSheen * t.a;
  // Soft luminous bloom directly behind bright letters
  vec3 halo = t.rgb * t.a * (0.14 + uPop * 0.22 + uReveal * 0.10);

  return mix(bg, litType, t.a) + halo;
}

// Render 48 strictly periodic rising champagne micro-bubbles + pop rings
vec4 renderBubbles(vec2 p, vec2 cardHalf, float phase, float openDist, float revealEdge) {
  vec3 addCol = vec3(0.0);
  float alpha = 0.0;

  for (int i = 0; i < 48; i++) {
    float fi = float(i);
    float s1 = hash11(fi * 17.31 + 1.1);
    float s2 = hash11(fi * 43.17 + 2.7);
    float s3 = hash11(fi * 71.93 + 5.4);

    // Integer cycles per 4.8s loop guarantees seamless wrap!
    float speed = (s2 < 0.45) ? 1.0 : (s2 < 0.82 ? 2.0 : 3.0);
    float yNorm = fract(s1 + (phase / TAU) * speed);
    float bx = (s3 * 2.0 - 1.0) * (cardHalf.x * 0.92);
    // Gentle periodic horizontal sway
    bx += sin(phase * 2.0 + fi * 1.7 + yNorm * TAU) * (0.012 + 0.016 * s2);
    float by = mix(-cardHalf.y * 0.98, cardHalf.y * 0.98, yNorm);

    // Slightly denser around lower center and edges
    float r = mix(0.0045, 0.018, pow(s2, 1.8));
    // Pop burst swells bubbles near the parting glass edge
    float nearEdge = exp(-pow(abs(bx - (openDist * cardHalf.x)) * 7.5, 2.0));
    float popGrow = 1.0 + uPop * (0.45 + 0.55 * nearEdge);
    float d = length(p - vec2(bx, by)) - r * popGrow;

    // Bright glass bubble meniscus + warm internal specular dot
    float body = smoothstep(0.0035, -0.001, d);
    float rim = exp(-pow(abs(d) * 280.0, 2.0));
    float spec = exp(-length(p - vec2(bx - r * 0.34, by + r * 0.34)) * 260.0);

    vec3 bCol = vec3(1.0, 0.86, 0.54) * (rim * 0.65 + body * 0.14)
              + vec3(1.0, 0.97, 0.88) * spec * 1.35;

    // Effervescent pop ring right as curtain sweeps past
    float popRing = exp(-pow((d - 0.018 * uPop) * 95.0, 2.0)) * uPop * nearEdge;
    bCol += vec3(1.0, 0.90, 0.64) * popRing * 0.85;

    // Softly fade near top & bottom edge of card
    float vFade = smoothstep(0.0, 0.08, yNorm) * smoothstep(1.0, 0.90, yNorm);
    float curtainBoost = mix(0.68, 1.0, smoothstep(-0.08, 0.18, abs(bx) - openDist * cardHalf.x * 0.9));
    float amt = vFade * curtainBoost * (0.35 + 0.65 * (0.4 + 0.6 * revealEdge));

    addCol += bCol * amt;
    alpha = max(alpha, body * amt * 0.5);
  }

  return vec4(addCol, alpha);
}

void main() {
  float aspect = uRes.x / max(uRes.y, 1.0);
  vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
  float phase = uTime * (TAU / 4.8);

  // Subtle architectural gallery frame outside the fluted glass card
  vec2 cardHalf = vec2(aspect * 0.44, 0.42);
  float cardD = sdRoundBox(p, cardHalf, 0.032);

  // Outer obsidian-espresso backdrop (deep gallery black!)
  vec3 outer = mix(vec3(0.012, 0.007, 0.004), vec3(0.001, 0.001, 0.001), smoothstep(0.0, 0.95, length(p)));
  float outerHalo = exp(-max(cardD, 0.0) * 18.0) * (0.065 + uPop * 0.11 + uReveal * 0.045);
  outer += vec3(0.95, 0.68, 0.26) * outerHalo;

  vec3 col = outer;

  if (cardD < 0.006) {
    // Compute normalized card UV [0..1]
    vec2 cardUv = (p / (cardHalf * 2.0)) + 0.5;
    vec2 clampedUv = clamp(cardUv, 0.0, 1.0);

    // Symmetrical velvet curtain reveal parting from the center outward!
    // uReveal: 0 = glass covers whole card; 1 = glass parted cleanly to side wings
    float absX = abs(clampedUv.x - 0.5) * 2.0; // 0 at center, 1 at left/right edge
    float edgeWave = sin(clampedUv.y * PI * 2.0 + phase) * 0.025 * (1.0 - uReveal);
    float openDist = uReveal * 1.12;
    float glassMask = smoothstep(openDist - 0.09, openDist + 0.04, absX + edgeWave);

    // Ribbed fluted glass reeds (30 vertical cylindrical glass lenses)
    float fluteCount = 30.0;
    float flutePhase = (clampedUv.x + uDragTilt * 0.04) * fluteCount * TAU;
    float nx = sin(flutePhase);          // cylindrical lens X slope
    float ribPeak = cos(flutePhase) * 0.5 + 0.5;

    // Refraction offset + subtle chromatic dispersion inside glass curtain
    float refractAmt = (0.0185 + 0.008 * (1.0 - uReveal)) * glassMask;
    vec2 offG = vec2(nx * refractAmt, sin(clampedUv.y * 12.0 + phase) * 0.0018 * glassMask);
    vec2 disp = vec2(0.0038 * nx * glassMask, 0.0);

    vec3 openScene = sampleScene(clampedUv, phase, 0.0);
    vec3 refrR = sampleScene(clampedUv + offG + disp, phase, 0.85 * glassMask);
    vec3 refrG = sampleScene(clampedUv + offG, phase, 0.85 * glassMask);
    vec3 refrB = sampleScene(clampedUv + offG - disp, phase, 0.85 * glassMask);
    vec3 glassScene = vec3(refrR.r, refrG.g, refrB.b);

    // Rich smoked-champagne tint and crisp flute specular ridges
    glassScene = mix(glassScene, glassScene * vec3(1.06, 0.94, 0.78) + vec3(0.010, 0.006, 0.002), 0.35);
    float specBand = pow(ribPeak, 11.0) * (0.32 + 0.68 * (0.5 + 0.5 * sin(clampedUv.x * 5.0 - phase + clampedUv.y * 2.5)));
    float shadowGroove = pow(1.0 - ribPeak, 4.0) * 0.025;
    glassScene += vec3(1.0, 0.86, 0.54) * specBand * 0.12;
    glassScene -= vec3(0.012, 0.008, 0.004) * shadowGroove;

    // Diagonal light glinting over the fluted reeds
    float glassSweep = exp(-pow((clampedUv.x * 0.9 + clampedUv.y * 0.35) - (uShimmer * 1.5 - 0.15), 2.0) * 24.0);
    glassScene += vec3(1.0, 0.88, 0.62) * glassSweep * (0.08 + 0.18 * ribPeak);

    // Blend revealed center scene vs fluted glass wings
    vec3 cardCol = mix(openScene, glassScene, glassMask);

    // Luminous beveled glass edge highlight right along the moving parting line
    float bevel = exp(-pow((absX + edgeWave - openDist) * 26.0, 2.0));
    float bevelVis = smoothstep(0.01, 0.12, uReveal) * smoothstep(1.10, 0.92, uReveal);
    cardCol += vec3(1.0, 0.88, 0.58) * bevel * (0.48 + uPop * 0.35) * bevelVis;

    // Fine rising champagne micro-bubbles layered over the scene
    vec4 bubbles = renderBubbles(p, cardHalf, phase, openDist, bevelVis);
    cardCol += bubbles.rgb * 0.55;

    // Soft inner champagne bezel highlight on card border
    float innerRim = exp(-abs(cardD + 0.002) * 380.0);
    cardCol += vec3(0.95, 0.76, 0.38) * innerRim * 0.35;

    float mask = smoothstep(0.002, -0.002, cardD);
    col = mix(col, cardCol, mask);
  }

  // Subtle brass frame hairline on the card perimeter
  float frameLine = exp(-pow(abs(cardD) * 440.0, 2.0));
  col += vec3(0.92, 0.72, 0.36) * frameLine * 0.45;

  // Filmic tone mapping + warm velvet vignette + delicate anti-banding grain
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  col = clamp(col, 0.0, 1.0);
  col = pow(col, vec3(1.0 / 2.2));
  float vig = smoothstep(1.22, 0.38, length(p));
  col *= mix(0.68, 1.0, vig);
  float grain = (hash12(vUv * uRes + fract(uTime) * 47.1) - 0.5) * 0.005;
  col = clamp(col + grain, 0.0, 1.0);

  fragColor = vec4(col, 1.0);
}
`;
