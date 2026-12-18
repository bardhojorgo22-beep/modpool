import * as THREE from 'three';

export const COLORS = {
  bg: new THREE.Color('#04060a'),
  cyan: new THREE.Color('#45dbff'),
  gold: new THREE.Color('#ffd98a'),
  refund: new THREE.Color('#ff6a45'),
  violet: new THREE.Color('#8b74ff'),
  metal: new THREE.Color('#121925'),
};

const commonVert = /* glsl */ `
  varying vec3 vN; varying vec3 vW; varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

/** Floating hologram: fresnel rim, moving scanlines, flicker. Additive. */
export function holoMaterial(color: THREE.Color) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: color.clone() }, uOpacity: { value: 1 }, uTime: { value: 0 }, uSeed: { value: Math.random() * 10 } },
    vertexShader: commonVert,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uOpacity; uniform float uTime; uniform float uSeed;
      varying vec3 vN; varying vec3 vW;
      void main() {
        vec3 v = normalize(cameraPosition - vW);
        float f = pow(1.0 - abs(dot(normalize(vN), v)), 2.2);
        float scan = 0.6 + 0.4 * sin(vW.y * 110.0 - uTime * 7.0);
        float sweep = smoothstep(0.92, 1.0, fract(vW.y * 0.55 - uTime * 0.45 + uSeed));
        float flick = 0.86 + 0.14 * sin(uTime * 23.0 + uSeed * 7.0) * sin(uTime * 3.1 + uSeed);
        float a = (0.14 + f * 1.15 + sweep * 0.6) * scan * flick * uOpacity;
        gl_FragColor = vec4(uColor * (0.8 + f * 2.4 + sweep * 1.8), a);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
}

/** Progress ring on the floor: segmented, fills clockwise from the front, glowing head, pulse waves. */
export function ringMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0 }, uTime: { value: 0 }, uPulse: { value: 0 }, uColor: { value: COLORS.cyan.clone() },
      uDraw: { value: 0 }, uInner: { value: 2.2 }, uOuter: { value: 2.52 },
    },
    vertexShader: /* glsl */ `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uProgress, uTime, uPulse, uDraw, uInner, uOuter; uniform vec3 uColor; varying vec3 vP;
      #define PI 3.14159265
      void main() {
        float r = length(vP.xy);
        float t = (r - uInner) / (uOuter - uInner);              // 0..1 across the band
        float ang = atan(vP.x, -vP.y);                            // 0 at front, clockwise from above
        float a = fract(ang / (2.0 * PI) + 1.0);
        if (a > uDraw) discard;
        float seg = fract(a * 72.0);
        float gap = smoothstep(0.0, 0.06, seg) * smoothstep(1.0, 0.94, seg);
        float filled = step(a, uProgress);
        float edgeIn = exp(-pow((t - 0.04) / 0.035, 2.0)), edgeOut = exp(-pow((t - 0.96) / 0.035, 2.0));
        float band = smoothstep(0.18, 0.3, t) * smoothstep(0.82, 0.7, t);
        float head = exp(-pow((a - uProgress) * 90.0, 2.0)) * step(0.001, uProgress);
        float wave = uPulse * exp(-pow(fract(a - uTime * 0.6) - 0.5, 2.0) * 30.0);
        float base = 0.05 + 0.03 * sin(a * 6.283 * 3.0 + uTime);
        float lum = (edgeIn + edgeOut) * (0.25 + 0.75 * filled)
                  + band * gap * mix(base, 1.25, filled)
                  + head * 2.6 * band
                  + wave * band * 1.4 + uPulse * filled * band * 0.6;
        gl_FragColor = vec4(uColor * lum, clamp(lum, 0.0, 1.0));
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}

/** Floor overlay above the mirror: darkens the reflection with distance and draws a fading grid. */
export function floorMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColor: { value: COLORS.cyan.clone() }, uDim: { value: 0 }, uGlow: { value: 1 } },
    vertexShader: /* glsl */ `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uDim, uGlow; uniform vec3 uColor; varying vec3 vW;
      float grid(vec2 p, float s, float w){ vec2 g = abs(fract(p / s - 0.5) - 0.5) / fwidth(p / s); return 1.0 - min(min(g.x, g.y) / w, 1.0); }
      void main() {
        float d = length(vW.xz);
        float g = grid(vW.xz, 1.0, 1.0) * 0.5 + grid(vW.xz, 0.25, 0.6) * 0.18;
        float fade = exp(-d * 0.16);
        float pool = exp(-d * d * 0.18) * uGlow;
        vec3 col = uColor * (g * fade * 0.16 + pool * 0.05);
        col += vec3(0.010, 0.016, 0.026) * smoothstep(7.0, 15.5, d); // haze toward the wall: no hard horizon
        float alpha = mix(0.36, 1.0, smoothstep(0.6, 10.0, d));
        vec3 far = vec3(0.010, 0.013, 0.020);
        gl_FragColor = vec4(far * (1.0 - uDim * 0.5) + col, alpha);
      }`,
    transparent: true, depthWrite: false,
    extensions: { derivatives: true } as any,
  });
}

/** Back wall: dark gradient with tall soft light strips and a slow scan band. */
export function backdropMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColor: { value: COLORS.cyan.clone() }, uDim: { value: 0 } },
    vertexShader: commonVert,
    fragmentShader: /* glsl */ `
      uniform float uTime, uDim; uniform vec3 uColor; varying vec2 vUv; varying vec3 vW;
      void main() {
        float a = vUv.x * 48.0;
        float strip = smoothstep(0.47, 0.5, abs(fract(a) - 0.5)) ;
        float big = pow(max(0.0, sin(vUv.x * 6.283 * 6.0 + 0.6)), 24.0);
        float h = vUv.y;
        float vfade = smoothstep(0.04, 0.3, h) * smoothstep(1.0, 0.55, h);
        float scan = exp(-pow((h - fract(uTime * 0.05)) * 18.0, 2.0)) * 0.6;
        vec3 base = mix(vec3(0.020, 0.029, 0.046), vec3(0.016, 0.024, 0.04), smoothstep(0.0, 0.6, h));
        vec3 col = base + uColor * (strip * 0.025 + big * 0.10 + scan * 0.03) * vfade;
        gl_FragColor = vec4(col * (1.0 - uDim * 0.65), 1.0);
      }`,
    side: THREE.BackSide, depthWrite: false,
  });
}

/** Fake volumetric beam from above onto the pedestal. */
export function beamMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color('#9fdcff') }, uIntensity: { value: 0.11 }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `varying vec3 vN; varying vec3 vW; varying float vY;
      void main(){ vY = uv.y; vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */ `uniform vec3 uColor; uniform float uIntensity, uTime; varying vec3 vN; varying vec3 vW; varying float vY;
      void main(){ vec3 v = normalize(cameraPosition - vW); float f = pow(abs(dot(normalize(vN), v)), 2.0);
        float shimmer = 0.85 + 0.15 * sin(vW.y * 3.0 + uTime * 0.7);
        float a = f * uIntensity * smoothstep(0.0, 0.35, vY) * smoothstep(1.0, 0.75, vY) * shimmer;
        gl_FragColor = vec4(uColor * a, a); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
}

/** Pedestal projector disk: concentric rings and a rotating radial sweep. */
export function projectorMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColor: { value: COLORS.cyan.clone() }, uLevel: { value: 1 } },
    vertexShader: /* glsl */ `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `uniform float uTime, uLevel; uniform vec3 uColor; varying vec2 vP;
      void main(){ float r = length(vP); float ang = atan(vP.y, vP.x);
        float rings = smoothstep(0.42, 0.5, abs(fract(r * 9.0) - 0.5)) * 0.35;
        float sweep = pow(fract((ang / 6.2831) + uTime * 0.18), 8.0);
        float ticks = step(0.92, fract(ang / 6.2831 * 48.0)) * smoothstep(0.86, 0.9, r) * smoothstep(0.98, 0.94, r);
        float lum = (rings * (0.4 + sweep) + ticks * 0.8 + sweep * 0.25) * smoothstep(1.0, 0.9, r) * uLevel;
        gl_FragColor = vec4(uColor * lum, lum); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}

/** Expanding floor shockwave for the settlement burst. */
export function shockMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uR: { value: 0 }, uA: { value: 0 }, uColor: { value: COLORS.gold.clone() } },
    vertexShader: /* glsl */ `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `uniform float uR, uA; uniform vec3 uColor; varying vec2 vP;
      void main(){ float d = length(vP); float w = exp(-pow((d - uR) / (0.05 + uR * 0.04), 2.0)); float inner = exp(-pow((d - uR * 0.82) / 0.3, 2.0)) * 0.25;
        float a = (w + inner) * uA; gl_FragColor = vec4(uColor * a * 2.0, a); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}

/** Post: vignette + fine grain, applied before tone mapping. */
export const VignetteShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uStrength: { value: 0.62 } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: /* glsl */ `uniform sampler2D tDiffuse; uniform float uTime, uStrength; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv); vec2 d = vUv - 0.5; d.x *= 1.25;
      float v = smoothstep(0.9, 0.15, length(d)); c.rgb *= mix(1.0 - uStrength, 1.0, v);
      float n = fract(sin(dot(vUv * 731.7 + fract(uTime) * 91.3, vec2(12.9898, 78.233))) * 43758.5453);
      c.rgb += (n - 0.5) * 0.018; gl_FragColor = c; }`,
};
