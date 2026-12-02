(function (root) {
  'use strict';

  const { DATA, STATE, SPRITES, ASSETS3D, WORLD, FARM_MODELS, ANIMAL_MODELS, FOOD_MODELS, RANCH, CART } = root.ValeDourado;
  const HORSE = root.ValeDourado.HORSE || null;
  // Filhotes do rancho são desenhados menores e crescem dia a dia
  function animalGrowth(ani) {
    return RANCH && RANCH.getGrowthScale ? RANCH.getGrowthScale(ani) : 1;
  }
  const { MAP_WIDTH, MAP_HEIGHT, TILES, ITEMS, CROPS, NPCS, ANIMALS } = DATA;
  const VX = DATA.VILLAGE_OFFSET_X || 0;
  const VY = DATA.VILLAGE_OFFSET_Y || 0;
  const MAT = ASSETS3D ? ASSETS3D.PBR_MATERIALS : {
    MATTE_FABRIC:   { roughness: 0.92, metallic: 0.00 },
    ROUGH_WOOD:     { roughness: 0.88, metallic: 0.00 },
    VARNISHED_WOOD: { roughness: 0.68, metallic: 0.02 },
    ROUGH_STONE:    { roughness: 0.90, metallic: 0.00 },
    TERRACOTTA:     { roughness: 0.78, metallic: 0.00 },
    PLASTER_WALL:   { roughness: 0.92, metallic: 0.00 },
    WAXY_FOLIAGE:   { roughness: 0.76, metallic: 1.50 },
    GLOSSY_FRUIT:   { roughness: 0.52, metallic: 0.02 },
    SKIN_SOFT:      { roughness: 0.84, metallic: 0.00 },
    STRAW_WOVEN:    { roughness: 0.90, metallic: 0.00 },
    ROUGH_LEATHER:  { roughness: 0.74, metallic: 0.02 },
    BRUSHED_STEEL:  { roughness: 0.42, metallic: 0.65 },
    BRUSHED_COPPER: { roughness: 0.38, metallic: 0.72 },
    CAST_IRON:      { roughness: 0.54, metallic: 0.55 },
    GLAZED_GLASS:   { roughness: 0.22, metallic: 0.12 }
  };

  // -------------------- ÁLGEBRA 3D & RUÍDO PROCEDURAL --------------------

  function mat4Identity() {
    return new Float32Array([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1
    ]);
  }

  function mat4Multiply(a, b) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      out[c * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
      out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
      out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return out;
  }

  function mat4Perspective(fovyRad, aspect, near, far) {
    const f = 1.0 / Math.tan(fovyRad / 2);
    const nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0
    ]);
  }

  function mat4Ortho(left, right, bottom, top, near, far) {
    const lr = 1 / (left - right);
    const bt = 1 / (bottom - top);
    const nf = 1 / (near - far);
    return new Float32Array([
      -2 * lr, 0, 0, 0,
      0, -2 * bt, 0, 0,
      0, 0, 2 * nf, 0,
      (left + right) * lr, (top + bottom) * bt, (far + near) * nf, 1
    ]);
  }

  function mat4LookAt(eye, target, up) {
    let zx = eye[0] - target[0];
    let zy = eye[1] - target[1];
    let zz = eye[2] - target[2];
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len; zy /= len; zz /= len;

    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len; xy /= len; xz /= len;

    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    return new Float32Array([
      xx, yx, zx, 0,
      xy, yy, zy, 0,
      xz, yz, zz, 0,
      -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
      -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
      -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
      1
    ]);
  }

  function mat4Invert(m) {
    const inv = new Float32Array(16);
    inv[0] = m[5]*m[10]*m[15] - m[5]*m[11]*m[14] - m[9]*m[6]*m[15] + m[9]*m[7]*m[14] + m[13]*m[6]*m[11] - m[13]*m[7]*m[10];
    inv[4] = -m[4]*m[10]*m[15] + m[4]*m[11]*m[14] + m[8]*m[6]*m[15] - m[8]*m[7]*m[14] - m[12]*m[6]*m[11] + m[12]*m[7]*m[10];
    inv[8] = m[4]*m[9]*m[15] - m[4]*m[11]*m[13] - m[8]*m[5]*m[15] + m[8]*m[7]*m[13] + m[12]*m[5]*m[11] - m[12]*m[7]*m[9];
    inv[12] = -m[4]*m[9]*m[14] + m[4]*m[10]*m[13] + m[8]*m[5]*m[14] - m[8]*m[6]*m[13] - m[12]*m[5]*m[10] + m[12]*m[6]*m[9];

    inv[1] = -m[1]*m[10]*m[15] + m[1]*m[11]*m[14] + m[9]*m[2]*m[15] - m[9]*m[3]*m[14] - m[13]*m[2]*m[11] + m[13]*m[3]*m[10];
    inv[5] = m[0]*m[10]*m[15] - m[0]*m[11]*m[14] - m[8]*m[2]*m[15] + m[8]*m[3]*m[14] + m[12]*m[2]*m[11] - m[12]*m[3]*m[10];
    inv[9] = -m[0]*m[9]*m[15] + m[0]*m[11]*m[13] + m[8]*m[1]*m[15] - m[8]*m[3]*m[13] - m[12]*m[1]*m[11] + m[12]*m[3]*m[9];
    inv[13] = m[0]*m[9]*m[14] - m[0]*m[10]*m[13] - m[8]*m[1]*m[14] + m[8]*m[2]*m[13] + m[12]*m[1]*m[10] - m[12]*m[2]*m[9];

    inv[2] = m[1]*m[6]*m[15] - m[1]*m[7]*m[14] - m[5]*m[2]*m[15] + m[5]*m[3]*m[14] + m[13]*m[2]*m[7] - m[13]*m[3]*m[6];
    inv[6] = -m[0]*m[6]*m[15] + m[0]*m[7]*m[14] + m[4]*m[2]*m[15] - m[4]*m[3]*m[14] - m[12]*m[2]*m[7] + m[12]*m[3]*m[6];
    inv[10] = m[0]*m[5]*m[15] - m[0]*m[7]*m[13] - m[4]*m[1]*m[15] + m[4]*m[3]*m[13] + m[12]*m[1]*m[7] - m[12]*m[3]*m[5];
    inv[14] = -m[0]*m[5]*m[14] + m[0]*m[6]*m[13] + m[4]*m[1]*m[14] - m[4]*m[2]*m[13] - m[12]*m[1]*m[6] + m[12]*m[2]*m[5];

    inv[3] = -m[1]*m[6]*m[11] + m[1]*m[7]*m[10] + m[5]*m[2]*m[11] - m[5]*m[3]*m[10] - m[9]*m[2]*m[7] + m[9]*m[3]*m[6];
    inv[7] = m[0]*m[6]*m[11] - m[0]*m[7]*m[10] - m[4]*m[2]*m[11] + m[4]*m[3]*m[10] + m[8]*m[2]*m[7] - m[8]*m[3]*m[6];
    inv[11] = -m[0]*m[5]*m[11] + m[0]*m[7]*m[9] + m[4]*m[1]*m[11] - m[4]*m[3]*m[9] - m[8]*m[1]*m[7] + m[8]*m[3]*m[5];
    inv[15] = m[0]*m[5]*m[10] - m[0]*m[6]*m[9] - m[4]*m[1]*m[10] + m[4]*m[2]*m[9] + m[8]*m[1]*m[6] - m[8]*m[2]*m[5];

    let det = m[0]*inv[0] + m[1]*inv[4] + m[2]*inv[8] + m[3]*inv[12];
    if (Math.abs(det) < 1e-8) return null;
    det = 1.0 / det;
    for (let i = 0; i < 16; i++) inv[i] *= det;
    return inv;
  }

  function transformVec4(m, x, y, z, w) {
    return [
      m[0]*x + m[4]*y + m[8]*z  + m[12]*w,
      m[1]*x + m[5]*y + m[9]*z  + m[13]*w,
      m[2]*x + m[6]*y + m[10]*z + m[14]*w,
      m[3]*x + m[7]*y + m[11]*z + m[15]*w
    ];
  }

  function hexToRgb(hex) {
    const h = hex.replace('#', '');
    return [
      parseInt(h.slice(0, 2), 16) / 255,
      parseInt(h.slice(2, 4), 16) / 255,
      parseInt(h.slice(4, 6), 16) / 255
    ];
  }

  function makeRng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function hash2D(ix, iz) {
    const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  }

  function valueNoise2D(x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uz = fz * fz * (3 - 2 * fz);
    const a = hash2D(ix, iz);
    const b = hash2D(ix + 1, iz);
    const c = hash2D(ix, iz + 1);
    const d = hash2D(ix + 1, iz + 1);
    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
  }

  // -------------------- SHADERS COZY FANTASY + SHADOW MAP --------------------

  const PREC_HEADER = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
      precision highp float;
    #else
      precision mediump float;
    #endif
  `;

  const SHADOW_VS_SRC = PREC_HEADER + `
    attribute vec3 aPos;
    attribute vec2 aUv;        // só nas folhas recortadas (sombra com o formato da folha)
    attribute vec4 aInst;      // instância: (x, y, z, escala)
    attribute vec4 aInstMisc;  // instância: (giro Y, tom R, G, B das folhas)
    uniform float uInstanced;
    varying vec2 vUv;
    uniform mat4 uLightViewProj;
    uniform vec3 uOffset;
    uniform vec3 uScale;
    uniform float uRotY;
    uniform float uRotX;
    uniform float uRotZ;
    uniform float uWindStrength;
    uniform float uTime;

    void main() {
      vec3 p = aPos;
      vUv = aUv;
      if (abs(uRotZ) > 0.001) {
        float cz = cos(uRotZ);
        float sz = sin(uRotZ);
        p = vec3(p.x * cz - p.y * sz, p.x * sz + p.y * cz, p.z);
      }
      p = p * uScale;
      if (uInstanced > 0.5) p *= aInst.w;
      if (abs(uRotX) > 0.001) {
        float cx = cos(uRotX);
        float sx = sin(uRotX);
        p = vec3(p.x, p.y * cx - p.z * sx, p.y * sx + p.z * cx);
      }
      float yaw = uRotY + (uInstanced > 0.5 ? aInstMisc.x : 0.0);
      float cy = cos(yaw);
      float sy = sin(yaw);
      vec3 rp = vec3(p.x * cy - p.z * sy, p.y, p.x * sy + p.z * cy) + uOffset + (uInstanced > 0.5 ? aInst.xyz : vec3(0.0));

      if (uWindStrength > 0.001) {
        float hFactor = clamp(p.y, 0.0, 2.5);
        float gust = sin(uTime * 2.1 + rp.x * 0.75 + rp.z * 0.55)
                   + 0.4 * cos(uTime * 3.4 + rp.z * 1.15);
        rp.x += gust * hFactor * uWindStrength;
        rp.z += gust * hFactor * uWindStrength * 0.45;
      }

      gl_Position = uLightViewProj * vec4(rp, 1.0);
    }
  `;

  const SHADOW_FS_SRC = PREC_HEADER + `
    varying vec2 vUv;
    uniform float uCutout;
    uniform sampler2D uCutTex;
    void main() {
      if (uCutout > 0.5 && texture2D(uCutTex, vUv).a < 0.45) discard;
      float d = clamp(gl_FragCoord.z, 0.0, 0.9999);
      float r = floor(d * 255.0) / 255.0;
      float rem1 = (d - r) * 255.0;
      float g = floor(rem1 * 255.0) / 255.0;
      float b = clamp((rem1 - g) * 255.0, 0.0, 1.0);
      gl_FragColor = vec4(r, g, b, 1.0);
    }
  `;

  const VS_SRC = PREC_HEADER + `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute vec2 aUv;
    attribute vec3 aColor;
    attribute vec2 aMat;
    attribute vec4 aInst;      // instância (árvores/plantas do MegaKit): (x, y, z, escala)
    attribute vec4 aInstMisc;  // instância: (giro Y, tom R, G, B das folhas)
    uniform float uInstanced;

    uniform mat4 uViewProj;
    uniform mat4 uLightViewProj;
    uniform vec3 uOffset;
    uniform vec3 uScale;
    uniform float uRotY;
    uniform float uRotX;
    uniform float uRotZ;
    uniform float uWindStrength;
    uniform float uTime;
    uniform float uIsWater;

    varying vec3 vWorldPos;
    varying vec3 vNorm;
    varying vec2 vUv;
    varying vec3 vColor;
    varying vec2 vMat;
    varying vec4 vLightSpacePos;

    void main() {
      vec3 p = aPos;
      // Lotes do mundo guardam a altura acima do chão no comprimento da normal (|n| = 2 + altura)
      float nLen = length(aNorm);
      vec3 n = aNorm / max(nLen, 0.0001);
      float hEnc = nLen > 1.5 ? nLen - 2.0 : -1.0;

      if (abs(uRotZ) > 0.001) {
        float cz = cos(uRotZ);
        float sz = sin(uRotZ);
        p = vec3(p.x * cz - p.y * sz, p.x * sz + p.y * cz, p.z);
        n = vec3(n.x * cz - n.y * sz, n.x * sz + n.y * cz, n.z);
      }
      p = p * uScale;
      if (uInstanced > 0.5) p *= aInst.w;

      if (abs(uRotX) > 0.001) {
        float cx = cos(uRotX);
        float sx = sin(uRotX);
        p = vec3(p.x, p.y * cx - p.z * sx, p.y * sx + p.z * cx);
        n = vec3(n.x, n.y * cx - n.z * sx, n.y * sx + n.z * cx);
      }

      float yaw = uRotY + (uInstanced > 0.5 ? aInstMisc.x : 0.0);
      float cy = cos(yaw);
      float sy = sin(yaw);
      vec3 rp = vec3(p.x * cy - p.z * sy, p.y, p.x * sy + p.z * cy) + uOffset + (uInstanced > 0.5 ? aInst.xyz : vec3(0.0));
      vec3 rn = vec3(n.x * cy - n.z * sy, n.y, n.x * sy + n.z * cy);

      if (uWindStrength > 0.001) {
        float hFactor = clamp(hEnc >= 0.0 ? hEnc : p.y, 0.0, 2.5);
        float gust = sin(uTime * 2.1 + rp.x * 0.75 + rp.z * 0.55)
                   + 0.4 * cos(uTime * 3.4 + rp.z * 1.15);
        rp.x += gust * hFactor * uWindStrength;
        rp.z += gust * hFactor * uWindStrength * 0.45;
      }

      // Marolinhas na superfície da água (mais fortes no fundo, quase paradas na margem)
      if (uIsWater > 0.5) {
        float amp = 0.004 + 0.009 * clamp(aColor.r, 0.0, 1.0);
        rp.y += (sin(rp.x * 1.35 + rp.z * 0.42 + uTime * 1.5) + sin(rp.z * 1.9 + rp.x * 0.3 - uTime * 1.2)) * amp;
      }

      vWorldPos = rp;
      vNorm = normalize(rn);
      vUv = aUv;
      // Tom por árvore só nas folhas recortadas (bosque dos bordos vermelho, variação suave nas demais)
      vColor = (uInstanced > 0.5 && aMat.y > 1.2) ? aColor * aInstMisc.yzw : aColor;
      vMat = aMat;
      vLightSpacePos = uLightViewProj * vec4(rp, 1.0);
      gl_Position = uViewProj * vec4(rp, 1.0);
    }
  `;

  const FS_SRC = PREC_HEADER + `
    varying vec3 vWorldPos;
    varying vec3 vNorm;
    varying vec2 vUv;
    varying vec3 vColor;
    varying vec2 vMat;
    varying vec4 vLightSpacePos;

    uniform sampler2D uAtlas;
    uniform sampler2D uNature;   // atlas das folhas recortadas do Stylized Nature MegaKit
    uniform sampler2D uSkyTex;   // panorama equiretangular 360° do céu (assets/sky.png)
    uniform vec4 uSkyParams;     // x: força da textura (0..1), y: giro horizontal, z: chuva (0..1), w: dia (0..1)
    uniform sampler2D uShadowMap;
    uniform float uUseShadow;
    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform vec3 uSkyAmbient;
    uniform vec3 uGroundAmbient;
    uniform vec3 uHorizonColor;
    uniform vec3 uZenithColor;
    uniform vec3 uFogColor;
    uniform float uFogNear;
    uniform float uFogFar;
    uniform float uUnlit;
    uniform float uIsSky;
    uniform float uIsWater;
    uniform float uTime;
    uniform float uAlpha;
    uniform float uNearFade;
    uniform vec3 uFallFoam; // (x, z, raio) do ponto onde a cachoeira bate no poço
    uniform vec4 uNearTrees[4]; // (x, z, raio da copa, intensidade) das árvores encostadas na câmera
    uniform vec3 uTint;
    uniform vec3 uMatOverride;
    uniform vec3 uGrassColorA;
    uniform vec3 uGrassColorB;
    uniform vec3 uDirtColorA;
    uniform vec3 uDirtColorB;
    uniform vec3 uPointPos[6];
    uniform vec3 uPointColor;
    uniform float uPointStrength;

    float hash12(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }

    float noise2(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      float a = hash12(i);
      float b = hash12(i + vec2(1.0, 0.0));
      float c = hash12(i + vec2(0.0, 1.0));
      float d = hash12(i + vec2(1.0, 1.0));
      return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    }

    float unpackDepth(vec4 rgba) {
      return rgba.r + rgba.g / 255.0 + rgba.b / 65025.0;
    }

    float computeSoftShadow(vec3 N, vec3 L) {
      if (uUseShadow < 0.5) return 1.0;
      vec3 projCoords = vLightSpacePos.xyz / max(0.0001, vLightSpacePos.w);
      vec2 uv = projCoords.xy * 0.5 + 0.5;
      float currentDepth = projCoords.z * 0.5 + 0.5;

      if (uv.x < 0.02 || uv.x > 0.98 || uv.y < 0.02 || uv.y > 0.98 || currentDepth > 0.995 || currentDepth < 0.0) {
        return 1.0;
      }

      float fadeEdge = smoothstep(0.49, 0.40, max(abs(uv.x - 0.5), abs(uv.y - 0.5)));
      float bias = max(0.0038 * (1.0 - max(dot(N, L), 0.0)), 0.0014);
      float texel = 1.0 / 1536.0;
      float litSum = 0.0;

      for (int dx = -1; dx <= 1; dx++) {
        for (int dy = -1; dy <= 1; dy++) {
          vec2 off = vec2(float(dx), float(dy)) * texel;
          float closest = unpackDepth(texture2D(uShadowMap, uv + off));
          litSum += (currentDepth - bias <= closest) ? 1.0 : 0.0;
        }
      }

      float rawShadow = litSum / 9.0;
      return mix(1.0, rawShadow, fadeEdge);
    }

    // Padrão Bayer 4x4 (transparência por dithering ordenado, sem ruído)
    float bayer2(vec2 a) {
      a = floor(a);
      return fract(dot(a, vec2(0.5, a.y * 0.75)));
    }
    float bayer4(vec2 a) {
      return bayer2(0.5 * a) * 0.25 + bayer2(a);
    }

    // Gradiente de ondulação (normal da água) por diferenças finitas do ruído
    vec2 rippleGrad(vec2 p, float e) {
      float c = noise2(p);
      return vec2(noise2(p + vec2(e, 0.0)) - c, noise2(p + vec2(0.0, e)) - c) / e;
    }

    // Cáusticas: a luz do sol dançando no fundo do rio/lago
    float caustic(vec2 p, float t) {
      vec2 q = p * 2.6;
      float a = sin(q.x + sin(q.y * 1.3 + t * 1.1) * 1.2 + t * 0.9);
      float b = sin(q.y * 1.1 + sin(q.x * 1.7 - t * 0.8) * 1.1 - t * 0.7);
      return pow(1.0 - abs(a * b), 6.0);
    }

    // Amostra o céu 360° (textura equiretangular assets/sky.png adaptada ao horário e clima, com fallback procedural)
    vec3 sampleSkyEnv(vec3 dir) {
      float h = clamp(dir.y, 0.001, 1.0);
      vec3 procSky = mix(uHorizonColor, uZenithColor, pow(h, 0.52));
      if (uSkyParams.x < 0.01) return procSky;

      float safeX = (abs(dir.x) + abs(dir.z)) > 0.0001 ? dir.x : 1.0;
      float u = fract(atan(dir.z, safeX) / 6.2831853 + 0.5 + uSkyParams.y);
      float elev = asin(clamp(dir.y, -1.0, 1.0)) / 1.5707963;
      float v = elev >= 0.0
        ? clamp(0.555 * (1.0 - elev), 0.002, 0.555)
        : clamp(0.555 - elev * 0.443, 0.555, 0.998);
      vec3 texSky = texture2D(uSkyTex, vec2(u, v)).rgb;

      // Chuva: nuvens mais fechadas e acinzentadas
      float rain = uSkyParams.z;
      float day = uSkyParams.w;
      float luma = dot(texSky, vec3(0.299, 0.587, 0.114));
      vec3 rainCol = mix(vec3(luma), texSky, 0.36) * vec3(0.58, 0.65, 0.74);
      texSky = mix(texSky, rainCol, rain);

      // Amanhecer e pôr do sol: aquece nuvens e horizonte
      float sunset = smoothstep(0.0, 0.5, day) * (1.0 - smoothstep(0.5, 1.0, day)) * (1.0 - rain * 0.6);
      texSky = mix(texSky, texSky * vec3(1.12, 0.80, 0.62) + uHorizonColor * 0.14, sunset * 0.62);

      // Noite: azul profundo estrelado mantendo silhuetas suaves das nuvens
      vec3 nightSky = mix(procSky, texSky * vec3(0.14, 0.20, 0.38) + procSky * 0.68, 0.42);
      vec3 env = mix(nightSky, texSky, smoothstep(0.05, 0.55, day));

      // Emenda suave na linha do horizonte com a névoa atmosférica
      float belowHorizon = 1.0 - smoothstep(-0.08, 0.06, dir.y);
      env = mix(env, uFogColor, belowHorizon * 0.78);
      return mix(procSky, env, uSkyParams.x);
    }

    void main() {
      // Folhagem colada na câmera some com dithering em vez de encher a tela de verde:
      // 1) folhas a menos de ~1 bloco da câmera; 2) a copa inteira da árvore em que a câmera está encostada
      if (uNearFade > 0.5 && vMat.y > 1.2) {
        float dither = bayer4(gl_FragCoord.xy);
        if (vWorldPos.y > uCamPos.y - 0.45) {
          float fade = smoothstep(0.42, 0.95, length(vWorldPos - uCamPos));
          if (dither >= fade) discard;
        }
        if (vWorldPos.y > 0.35) {
          for (int i = 0; i < 4; i++) {
            vec4 nt = uNearTrees[i];
            if (nt.w > 0.001 && dither < nt.w && length(vWorldPos.xz - nt.xy) < nt.z) discard;
          }
        }
      }
      if (uIsSky > 0.5) {
        vec3 dir = normalize(vWorldPos - uCamPos);
        float h = clamp(dir.y, 0.001, 1.0);
        vec3 sky = sampleSkyEnv(dir);

        vec3 sDir = normalize(uSunDir);
        float sunDot = max(dot(dir, sDir), 0.0001);
        float procBoost = 1.0 - uSkyParams.x * 0.72;
        sky += uSunColor * pow(sunDot, 5.5) * 0.38 * procBoost;
        sky += uSunColor * pow(sunDot, 48.0) * 0.52 * procBoost;

        float horizonBand = pow(clamp(1.0 - h, 0.001, 1.0), 4.2);
        sky = mix(sky, uHorizonColor * 1.06, horizonBand * 0.52 * (1.0 - uSkyParams.x * 0.82));
        gl_FragColor = vec4(sky, 1.0);
        return;
      }

      // ÁGUA REALISTA: vColor.r = profundidade (0 margem .. 1 fundo), vUv = direção da correnteza
      if (uIsWater > 0.5) {
        float t = uTime;
        vec3 V = normalize(uCamPos - vWorldPos);
        vec3 L = normalize(uSunDir);

        // CACHOEIRA: cortina d'água com filetes descendo rápido e espuma branca na base (vColor.g = 1, vColor.b = altura 0..1)
        if (vColor.g > 0.5) {
          float fallT = clamp(vColor.b, 0.0, 1.0);
          float st1 = noise2(vec2(vUv.x * 11.0, vUv.y * 2.4 - t * 2.7));
          float st2 = noise2(vec2(vUv.x * 23.0 + 3.1, vUv.y * 3.8 - t * 4.1));
          float sMix = smoothstep(0.32, 0.86, st1 * 0.62 + st2 * 0.48);
          vec3 fallCol = mix(vec3(0.38, 0.62, 0.72), vec3(0.95, 0.98, 1.0), sMix);
          fallCol = mix(fallCol, vec3(1.0), smoothstep(0.7, 1.0, fallT) * 0.75);
          float fShadow = computeSoftShadow(normalize(vNorm), L);
          vec3 fLit = fallCol * (uSkyAmbient * 1.15 + uSunColor * 0.6 * mix(0.45, 1.0, fShadow));
          float edge = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
          float fa = clamp(0.5 + sMix * 0.42 + smoothstep(0.78, 1.0, fallT) * 0.35, 0.0, 0.97) * mix(0.3, 1.0, edge);
          float fDist = length(uCamPos - vWorldPos);
          float fFog = clamp((fDist - uFogNear) / max(0.01, (uFogFar - uFogNear)), 0.0, 1.0);
          vec3 fCol = mix(fLit, uFogColor, fFog * fFog * (3.0 - 2.0 * fFog));
          fCol = fCol / (1.0 + fCol * 0.16);
          fCol = pow(clamp(fCol, 0.0001, 1.0), vec3(0.95));
          gl_FragColor = vec4(fCol, fa * uAlpha);
          return;
        }

        float depth = clamp(vColor.r, 0.0, 1.0);
        vec2 flow = vUv;
        vec2 wp = vWorldPos.xz;
        // Flow map em duas fases que se alternam (a correnteza segue as curvas do rio sem esticar as ondas com o tempo)
        float FT = 5.0;
        float ph0 = fract(t / FT);
        float ph1 = fract(t / FT + 0.5);
        float wA = 1.0 - abs(ph0 * 2.0 - 1.0);
        vec2 drift1 = vec2(t * 0.05, -t * 0.04);
        vec2 drift2 = vec2(-t * 0.11, t * 0.08);
        vec2 gA = rippleGrad(wp * 1.6 - flow * ph0 * FT * 0.9 + drift1, 0.07) * 0.15
                + rippleGrad(wp * 3.7 - flow * ph0 * FT * 1.7 + drift2, 0.07) * 0.065;
        vec2 gB = rippleGrad(wp * 1.6 - flow * ph1 * FT * 0.9 + drift1 + vec2(7.3, 2.9), 0.07) * 0.15
                + rippleGrad(wp * 3.7 - flow * ph1 * FT * 1.7 + drift2 + vec2(13.1, 5.7), 0.07) * 0.065;
        vec2 grad = mix(gB, gA, wA);
        // Água agitada onde a cachoeira bate
        float fallD = length(wp - uFallFoam.xy);
        float nearFall = uFallFoam.z > 0.0 ? smoothstep(uFallFoam.z * 1.8, 0.0, fallD) : 0.0;
        grad *= 1.0 + nearFall * 2.6;
        vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));
        vec3 H = normalize(L + V);
        float shadow = computeSoftShadow(N, L);
        float NdotV = clamp(dot(N, V), 0.0, 1.0);

        // Corpo d'água: turquesa clarinho no raso -> azul petróleo no fundo
        vec3 shallowCol = vec3(0.34, 0.70, 0.68);
        vec3 deepCol = vec3(0.04, 0.22, 0.34);
        vec3 body = mix(shallowCol, deepCol, smoothstep(0.0, 0.9, depth));
        vec3 lightCol = uSkyAmbient * 0.95 + uSunColor * clamp(L.y + 0.15, 0.0, 1.0) * mix(0.35, 0.8, shadow);
        vec3 col = body * lightCol;

        // Reflexo do céu (Fresnel): olhando de lado a água vira espelho, olhando de cima fica transparente
        vec3 R = reflect(-V, N);
        vec3 skyRefl = sampleSkyEnv(vec3(R.x, max(R.y, 0.001), R.z));
        // À noite o espelho d'água fica azul profundo (sem o cinza do horizonte noturno)
        // (os lampiões só acendem no fim da tarde: é o melhor sinal de noite, a "lua" usa uSunDir)
        float dayK = 1.0 - smoothstep(0.15, 0.95, uPointStrength);
        skyRefl = mix(skyRefl * vec3(0.30, 0.42, 0.70), skyRefl, dayK);
        float fres = clamp((0.04 + 0.96 * pow(1.0 - NdotV, 5.0)) * 1.3, 0.0, 0.9) * mix(0.75, 1.0, dayK);
        col = mix(col, skyRefl, fres);

        // Brilhos do sol nas marolas
        float nh = max(dot(N, H), 0.0);
        col += uSunColor * (pow(nh, 260.0) * 2.4 + pow(nh, 42.0) * 0.16) * shadow;

        // Espuma suave na beira
        float foamMask = smoothstep(0.28, 0.0, depth);
        vec2 foamDrift = vec2(t * 0.25, -t * 0.1);
        float foamNoise = mix(noise2(wp * 4.4 - flow * ph1 * FT * 1.3 + foamDrift + vec2(3.7, 1.1)),
                              noise2(wp * 4.4 - flow * ph0 * FT * 1.3 + foamDrift), wA);
        float foam = foamMask * smoothstep(0.42, 0.72, foamNoise + foamMask * 0.3);
        // Espuma branca e borbulhante no poço da cachoeira
        float splash = smoothstep(uFallFoam.z, 0.0, fallD) * (0.55 + 0.45 * noise2(wp * 5.2 + vec2(t * 1.7, -t * 2.3)));
        foam = max(foam, uFallFoam.z > 0.0 ? splash : 0.0);
        col = mix(col, vec3(0.95, 0.98, 1.0) * max(lightCol, vec3(0.3)), foam * 0.7);

        // Lampiões refletidos na água à noite: brilho só onde o reflexo aponta para a luz (como num rio de verdade)
        if (uPointStrength > 0.01) {
          vec3 lampGlow = vec3(0.0);
          for (int i = 0; i < 6; i++) {
            vec3 d = uPointPos[i] - vWorldPos;
            float d2 = dot(d, d);
            vec3 ld = d * inversesqrt(max(d2, 0.0001));
            float refl = pow(max(dot(R, ld), 0.0), 36.0) * 2.2 / (1.0 + d2 * 0.035);
            float nearPool = 0.35 / (1.0 + d2 * 0.9);
            lampGlow += vec3(1.0, 0.74, 0.38) * (refl + nearPool);
          }
          col += lampGlow * uPointStrength * 0.6;
        }

        float alpha = mix(0.38, 0.9, smoothstep(0.0, 0.75, depth));
        alpha = max(alpha, fres * 0.95);
        alpha = max(alpha, foam * 0.85);

        float wDist = length(uCamPos - vWorldPos);
        float wFog = clamp((wDist - uFogNear) / max(0.01, (uFogFar - uFogNear)), 0.0, 1.0);
        vec3 wCol = mix(col, uFogColor, wFog * wFog * (3.0 - 2.0 * wFog));
        wCol = wCol / (1.0 + wCol * 0.16);
        wCol = pow(clamp(wCol, 0.0001, 1.0), vec3(0.95));
        gl_FragColor = vec4(wCol, alpha * uAlpha);
        return;
      }

      vec2 uv = vUv;

      // Textura artesanal pintada à mão / Terreno contínuo orgânico sem costura!
      float nMacro = noise2(vWorldPos.xz * 0.42);
      float nDetail = noise2(vWorldPos.xz * 2.85);
      float brushGrain = (nDetail - 0.5) * 0.085 + (nMacro - 0.5) * 0.075;

      vec3 albedo;
      float underwater = 0.0;
      if (vMat.y < -0.5 && vMat.y > -1.5) {
        // Modo Terreno Contínuo Cozy Fantasy: vUv.x = peso Terra, vUv.y = peso Estrada de Pedra
        float organicNoise = (noise2(vWorldPos.xz * 2.3) - 0.5) * 0.38
                           + (noise2(vWorldPos.xz * 6.2) - 0.5) * 0.16;
        float wDirt = smoothstep(0.28, 0.72, vUv.x + organicNoise * 0.75);
        float wPath = smoothstep(0.30, 0.70, vUv.y + organicNoise * 0.65);

        vec3 grassCol = mix(uGrassColorA, uGrassColorB, smoothstep(0.25, 0.78, nMacro + nDetail * 0.35));
        vec3 dirtCol = mix(uDirtColorA, uDirtColorB, smoothstep(0.2, 0.8, nDetail));

        // Calçamento orgânico de pedras arredondadas com musgo nas frestas
        vec2 cellPos = vWorldPos.xz * 3.1;
        vec2 cellId = floor(cellPos);
        vec2 cellUv = fract(cellPos) - 0.5;
        float jitterX = (hash12(cellId) - 0.5) * 0.25;
        float jitterY = (hash12(cellId + vec2(7.3, 2.1)) - 0.5) * 0.25;
        float stoneDist = length(cellUv - vec2(jitterX, jitterY));
        float isStone = smoothstep(0.46, 0.34, stoneDist);
        vec3 stoneTone = mix(vec3(0.68, 0.61, 0.50), vec3(0.80, 0.73, 0.61), hash12(cellId * 1.7));
        vec3 mortarTone = mix(vec3(0.46, 0.40, 0.31), uGrassColorA * 0.85, 0.35);
        vec3 pathCol = mix(mortarTone, stoneTone, isStone);

        albedo = mix(grassCol, dirtCol, wDirt);
        albedo = mix(albedo, pathCol, wPath);

        // Margem de areia molhada + leito de areia e pedrinhas embaixo d'água
        float wetSand = smoothstep(-0.07, -0.125, vWorldPos.y);
        underwater = smoothstep(-0.125, -0.20, vWorldPos.y);
        vec3 sandCol = mix(vec3(0.62, 0.55, 0.40), vec3(0.50, 0.46, 0.36), smoothstep(0.3, 0.7, nDetail));
        albedo = mix(albedo, sandCol * 0.82, wetSand * (1.0 - underwater) * 0.85);
        vec3 bedCol = mix(vec3(0.52, 0.48, 0.36), vec3(0.34, 0.37, 0.33), smoothstep(0.35, 0.75, nMacro));
        float pebble = smoothstep(0.60, 0.70, noise2(vWorldPos.xz * 8.5));
        bedCol = mix(bedCol, vec3(0.64, 0.62, 0.57), pebble * 0.65);
        albedo = mix(albedo, bedCol, underwater);
        albedo *= vColor * uTint;
      } else if (vMat.y > 2.5) {
        // Folhas/flores recortadas (material 3.0): o formato vem do alfa da textura
        vec4 leaf = texture2D(uNature, uv);
        if (leaf.a < 0.45) discard;
        albedo = leaf.rgb * vColor * uTint;
      } else {
        vec4 tex = texture2D(uAtlas, uv);
        albedo = tex.rgb * vColor * uTint;
        albedo *= (1.0 + brushGrain);
      }

      if (uUnlit > 0.5) {
        gl_FragColor = vec4(albedo, uAlpha);
        return;
      }

      // Brilho próprio (material -2: cristais e cogumelos da caverna): não depende de sol nem de sombra
      if (vMat.y < -1.5) {
        float gDist = length(uCamPos - vWorldPos);
        float gFog = clamp((gDist - uFogNear) / max(0.01, (uFogFar - uFogNear)), 0.0, 1.0);
        vec3 glow = albedo * (1.05 + 0.12 * sin(uTime * 1.7 + vWorldPos.x * 2.3 + vWorldPos.z * 1.9));
        glow = mix(glow, uFogColor, gFog * gFog * (3.0 - 2.0 * gFog));
        gl_FragColor = vec4(pow(clamp(glow / (1.0 + glow * 0.16), 0.0001, 1.0), vec3(0.95)), uAlpha);
        return;
      }

      bool isFoliage = (vMat.y > 1.2 && uMatOverride.x < 0.5);
      float rough = uMatOverride.x > 0.5 ? uMatOverride.y : vMat.x;
      float metal = uMatOverride.x > 0.5 ? uMatOverride.z : (vMat.y > 1.0 || vMat.y < 0.0 ? 0.0 : vMat.y);
      rough = clamp(rough, 0.12, 0.98);
      metal = clamp(metal, 0.0, 1.0);

      vec3 N = normalize(vNorm);

      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 L = normalize(uSunDir);
      vec3 H = normalize(L + V);

      float shadow = computeSoftShadow(N, L);

      // Iluminação Cozy Fantasy: Half-Lambert suave + sombra azul/violeta quente artesanal
      float hemi = N.y * 0.5 + 0.5;
      vec3 ambient = mix(uGroundAmbient, uSkyAmbient, hemi);
      float rawNdotL = dot(N, L);
      float wrapNdotL = isFoliage
        ? smoothstep(-0.28, 0.85, rawNdotL)
        : max(rawNdotL, 0.0);

      float directFactor = wrapNdotL * mix(0.26, 1.0, shadow);
      vec3 diffAlbedo = albedo * (1.0 - metal * 0.65);
      vec3 lit = diffAlbedo * (ambient + uSunColor * directFactor);

      // Translucidez solar (Subsurface Scattering) nas copas das árvores, arbustos e grama!
      if (isFoliage) {
        float backSun = pow(clamp(dot(V, -L), 0.001, 1.0), 2.8);
        float topGlow = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 sssCol = mix(albedo, vec3(0.92, 0.96, 0.36), 0.42);
        lit += sssCol * uSunColor * (backSun * 0.48 + topGlow * 0.14) * mix(0.35, 1.0, shadow);
      }

      // Acabamento fosco artesanal: brilho especular contido apenas na água ou metais forjados
      if (metal > 0.12) {
        vec3 specCol = mix(vec3(0.04), albedo, metal);
        float shininess = mix(48.0, 8.0, rough);
        float specM = pow(max(dot(N, H), 0.0001), shininess) * (1.0 - rough * 0.75) * shadow;
        lit += specCol * uSunColor * specM * 0.85;
      }

      // Fundo do rio/lago: cáusticas dançando e luz filtrada azulada pela água
      if (underwater > 0.01) {
        lit += uSunColor * caustic(vWorldPos.xz, uTime) * underwater * (0.25 + 0.55 * shadow) * 0.34;
        lit = mix(lit, lit * vec3(0.60, 0.84, 0.90), underwater * 0.55);
      }

      // Luz de contorno sutil quente (rim light) para destacar volumes artesanais
      float rim = pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0001, 1.0), 3.6);
      lit += uSunColor * rim * 0.09 * clamp(N.y + 0.3, 0.0, 1.0) * shadow;

      // Luzes quentes das janelas medievais e lampiões
      if (uPointStrength > 0.01) {
        float sumAtten = 0.0;
        for (int i = 0; i < 6; i++) {
          vec3 lp = uPointPos[i];
          vec3 d = lp - vWorldPos;
          float dist2 = dot(d, d);
          sumAtten += 1.0 / (1.0 + dist2 * 0.13);
        }
        // Teto suave: vários lampiões juntos (praça) não estouram a cena
        float pointLight = min(sumAtten, 0.85) + max(sumAtten - 0.85, 0.0) * 0.18;
        lit += albedo * uPointColor * pointLight * uPointStrength * 1.55;
      }

      // Profundidade atmosférica dourada/azulada suave + Tone-mapping orgânico
      float dist = length(uCamPos - vWorldPos);
      float fogFactor = clamp((dist - uFogNear) / max(0.01, (uFogFar - uFogNear)), 0.0, 1.0);
      vec3 finalCol = mix(lit, uFogColor, fogFactor * fogFactor * (3.0 - 2.0 * fogFactor));
      finalCol = finalCol / (1.0 + finalCol * 0.16);
      finalCol = pow(clamp(finalCol, 0.0001, 1.0), vec3(0.95));
      gl_FragColor = vec4(finalCol, uAlpha);
    }
  `;

  // -------------------- CONSTRUTOR DE MALHAS COZY FANTASY --------------------

  // Vento a partir do chão nos lotes em coordenadas do mundo: a altura de cada vértice acima da base vai
  // codificada no comprimento da normal (|n| = 2 + altura). O shader normaliza a normal de qualquer jeito.
  // Assim a grama e as pedras em cima de um morro não "deslizam" com o vento (balança só a ponta).
  function windNormal(n, hLocal) {
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    const k = (2 + Math.max(0, hLocal)) / l;
    return [n[0] * k, n[1] * k, n[2] * k];
  }

  class MeshBuilder {
    constructor(defaultMat = MAT.ROUGH_WOOD) {
      this.verts = [];
      this.curMat = defaultMat || { roughness: 0.88, metallic: 0.0 };
      this.windBase = null; // altura do chão do elemento atual (null = sem codificação)
    }

    setMat(mat) {
      if (mat) this.curMat = mat;
      return this;
    }

    pushTri(p1, p2, p3, n, uv1, uv2, uv3, c1, c2, c3) {
      const col1 = c1 || [1, 1, 1];
      const col2 = c2 || col1;
      const col3 = c3 || col1;
      if (this.windBase !== null) {
        this.pushTriCustomNorms(p1, p2, p3, n, n, n, uv1, uv2, uv3, col1, col2, col3);
        return;
      }
      const r = this.curMat.roughness;
      const m = this.curMat.metallic;
      this.verts.push(
        p1[0], p1[1], p1[2], n[0], n[1], n[2], uv1[0], uv1[1], col1[0], col1[1], col1[2], r, m,
        p2[0], p2[1], p2[2], n[0], n[1], n[2], uv2[0], uv2[1], col2[0], col2[1], col2[2], r, m,
        p3[0], p3[1], p3[2], n[0], n[1], n[2], uv3[0], uv3[1], col3[0], col3[1], col3[2], r, m
      );
    }

    pushTriCustomNorms(p1, p2, p3, n1, n2, n3, uv1, uv2, uv3, c1, c2, c3) {
      const r = this.curMat.roughness;
      const m = this.curMat.metallic;
      if (this.windBase !== null) {
        const b = this.windBase;
        n1 = windNormal(n1, p1[1] - b);
        n2 = windNormal(n2, p2[1] - b);
        n3 = windNormal(n3, p3[1] - b);
      }
      this.verts.push(
        p1[0], p1[1], p1[2], n1[0], n1[1], n1[2], uv1[0], uv1[1], c1[0], c1[1], c1[2], r, m,
        p2[0], p2[1], p2[2], n2[0], n2[1], n2[2], uv2[0], uv2[1], c2[0], c2[1], c2[2], r, m,
        p3[0], p3[1], p3[2], n3[0], n3[1], n3[2], uv3[0], uv3[1], c3[0], c3[1], c3[2], r, m
      );
    }

    addQuad(p1, p2, p3, p4, n, uvRect = [0.01, 0.01, 0.03, 0.03], col = [1, 1, 1]) {
      const [u0, v0, u1, v1] = uvRect;
      this.pushTri(p1, p2, p3, n, [u0, v0], [u1, v0], [u1, v1], col);
      this.pushTri(p1, p3, p4, n, [u0, v0], [u1, v1], [u0, v1], col);
    }

    addBox(cx, cy, cz, sx, sy, sz, col = [1, 1, 1], uvTop = null, uvSide = null) {
      const hx = sx / 2, hy = sy / 2, hz = sz / 2;
      const x0 = cx - hx, x1 = cx + hx;
      const y0 = cy - hy, y1 = cy + hy;
      const z0 = cz - hz, z1 = cz + hz;
      const wUv = [0.01, 0.01, 0.04, 0.04];
      const top = uvTop || wUv;
      const side = uvSide || wUv;
      // AO vertical sutil na base das caixas para dar peso artesanal
      const topCol = col;
      const botCol = [col[0] * 0.82, col[1] * 0.82, col[2] * 0.85];

      this.addQuad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], top, topCol);
      this.addQuad([x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], [0, -1, 0], side, botCol);
      this.pushTri([x0, y1, z1], [x1, y1, z1], [x1, y0, z1], [0, 0, 1], [side[0], side[1]], [side[2], side[1]], [side[2], side[3]], topCol, topCol, botCol);
      this.pushTri([x0, y1, z1], [x1, y0, z1], [x0, y0, z1], [0, 0, 1], [side[0], side[1]], [side[2], side[3]], [side[0], side[3]], topCol, botCol, botCol);

      this.pushTri([x1, y1, z0], [x0, y1, z0], [x0, y0, z0], [0, 0, -1], [side[0], side[1]], [side[2], side[1]], [side[2], side[3]], topCol, topCol, botCol);
      this.pushTri([x1, y1, z0], [x0, y0, z0], [x1, y0, z0], [0, 0, -1], [side[0], side[1]], [side[2], side[3]], [side[0], side[3]], topCol, botCol, botCol);

      this.pushTri([x1, y1, z1], [x1, y1, z0], [x1, y0, z0], [1, 0, 0], [side[0], side[1]], [side[2], side[1]], [side[2], side[3]], topCol, topCol, botCol);
      this.pushTri([x1, y1, z1], [x1, y0, z0], [x1, y0, z1], [1, 0, 0], [side[0], side[1]], [side[2], side[3]], [side[0], side[3]], topCol, botCol, botCol);

      this.pushTri([x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [-1, 0, 0], [side[0], side[1]], [side[2], side[1]], [side[2], side[3]], topCol, topCol, botCol);
      this.pushTri([x0, y1, z0], [x0, y0, z1], [x0, y0, z0], [-1, 0, 0], [side[0], side[1]], [side[2], side[3]], [side[0], side[3]], topCol, botCol, botCol);
    }

    // Telhado medieval Cozy Fantasy com curvatura orgânica na cumeeira, beirais e fiadas de telhas
    addStorybookRoof(cx, yBase, cz, widthX, heightY, depthZ, roofCol, gableCol, timberCol, uvSlope = null) {
      const segsX = 6;
      const segsZ = 4;
      const hx = widthX / 2;
      const hz = depthZ / 2;
      const uv = uvSlope || [0.01, 0.01, 0.04, 0.04];
      const wUv = [0.01, 0.01];

      const roofPt = (tx, tz, sideSign) => {
        // tx em [-1..1], tz em [0..1] (0 = cumeeira, 1 = beiral)
        const ridgeSag = (tx * tx - 1.0) * -0.09; // Leve selado acolhedor no centro da cumeeira
        const slopeCurve = Math.pow(tz, 0.88);    // Leve arrebitado charmoso nos beirais
        const px = cx + tx * hx;
        const py = yBase + heightY * (1.0 - slopeCurve) - ridgeSag * (1.0 - tz);
        const pz = cz + sideSign * tz * hz;
        return [px, py, pz];
      };

      for (const side of [1, -1]) {
        const nLen = Math.hypot(heightY, hz) || 1;
        const n = [0, hz / nLen, side * (heightY / nLen)];
        for (let ix = 0; ix < segsX; ix++) {
          const tx0 = -1 + (ix / segsX) * 2;
          const tx1 = -1 + ((ix + 1) / segsX) * 2;
          for (let iz = 0; iz < segsZ; iz++) {
            const tz0 = iz / segsZ;
            const tz1 = (iz + 1) / segsZ;
            const p1 = roofPt(tx0, tz0, side);
            const p2 = roofPt(tx1, tz0, side);
            const p3 = roofPt(tx1, tz1, side);
            const p4 = roofPt(tx0, tz1, side);
            const shade = 1.0 - iz * 0.05 + ((ix + iz) % 2) * 0.03;
            const c = [roofCol[0] * shade, roofCol[1] * shade, roofCol[2] * shade];
            if (side > 0) this.addQuad(p1, p2, p3, p4, n, uv, c);
            else this.addQuad(p2, p1, p4, p3, n, uv, c);
          }
        }
      }

      // Oitões triangulares em estuque + caibros aparentes
      const xL = cx - hx + 0.14, xR = cx + hx - 0.14;
      this.setMat(MAT.PLASTER_WALL);
      this.pushTri([xL, yBase + heightY, cz], [xL, yBase, cz + hz - 0.12], [xL, yBase, cz - hz + 0.12], [-1, 0, 0], wUv, wUv, wUv, gableCol);
      this.pushTri([xR, yBase + heightY, cz], [xR, yBase, cz - hz + 0.12], [xR, yBase, cz + hz - 0.12], [1, 0, 0], wUv, wUv, wUv, gableCol);

      // Cumeeira de madeira entalhada no topo
      this.setMat(MAT.ROUGH_WOOD);
      this.addBox(cx, yBase + heightY + 0.03, cz, widthX + 0.14, 0.13, 0.16, timberCol);
    }

    addCone(cx, yBase, cz, rBottom, rTop, height, segs, col) {
      const wUv = [0.01, 0.01, 0.04, 0.04];
      const botCol = [col[0] * 0.80, col[1] * 0.80, col[2] * 0.82];
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        const x0 = Math.cos(a0), z0 = Math.sin(a0);
        const x1 = Math.cos(a1), z1 = Math.sin(a1);
        const p1 = [cx + x0 * rTop, yBase + height, cz + z0 * rTop];
        const p2 = [cx + x1 * rTop, yBase + height, cz + z1 * rTop];
        const p3 = [cx + x1 * rBottom, yBase, cz + z1 * rBottom];
        const p4 = [cx + x0 * rBottom, yBase, cz + z0 * rBottom];
        const nx = (x0 + x1) * 0.5, nz = (z0 + z1) * 0.5;
        const nLen = Math.hypot(nx, 0.45, nz) || 1;
        const n = [nx / nLen, 0.45 / nLen, nz / nLen];
        this.pushTri(p1, p2, p3, n, [wUv[0], wUv[1]], [wUv[2], wUv[1]], [wUv[2], wUv[3]], col, col, botCol);
        this.pushTri(p1, p3, p4, n, [wUv[0], wUv[1]], [wUv[2], wUv[3]], [wUv[0], wUv[3]], col, botCol, botCol);
      }
    }

    addSphere(cx, cy, cz, rx, ry, rz, rings, segs, col) {
      const wUv = [0.01, 0.01];
      for (let r = 0; r < rings; r++) {
        const phi0 = (r / rings) * Math.PI;
        const phi1 = ((r + 1) / rings) * Math.PI;
        for (let s = 0; s < segs; s++) {
          const th0 = (s / segs) * Math.PI * 2;
          const th1 = ((s + 1) / segs) * Math.PI * 2;
          const pt = (phi, th) => [
            cx + Math.sin(phi) * Math.cos(th) * rx,
            cy + Math.cos(phi) * ry,
            cz + Math.sin(phi) * Math.sin(th) * rz
          ];
          const nm = (phi, th) => [
            Math.sin(phi) * Math.cos(th),
            Math.cos(phi),
            Math.sin(phi) * Math.sin(th)
          ];
          const p1 = pt(phi0, th0), p2 = pt(phi0, th1), p3 = pt(phi1, th1), p4 = pt(phi1, th0);
          const n1 = nm(phi0, th0), n2 = nm(phi0, th1), n3 = nm(phi1, th1), n4 = nm(phi1, th0);
          this.pushTriCustomNorms(p1, p2, p3, n1, n2, n3, wUv, wUv, wUv, col, col, col);
          this.pushTriCustomNorms(p1, p3, p4, n1, n3, n4, wUv, wUv, wUv, col, col, col);
        }
      }
    }

    // Tufo volumoso de copa estilo Ghibli / Cozy Fantasy: normais irradiam suavemente do centro da copa!
    addCanopyPuff(px, py, pz, rx, ry, rz, crownCenter, colShadow, colMid, colSun) {
      this.setMat(MAT.WAXY_FOLIAGE);
      const rings = 6, segs = 9;
      const wUv = [0.01, 0.01];
      for (let r = 0; r < rings; r++) {
        const phi0 = (r / rings) * Math.PI;
        const phi1 = ((r + 1) / rings) * Math.PI;
        for (let s = 0; s < segs; s++) {
          const th0 = (s / segs) * Math.PI * 2;
          const th1 = ((s + 1) / segs) * Math.PI * 2;
          const vert = (phi, th) => {
            // Leve ondulação orgânica para fugir de esferas perfeitas!
            const bumps = 1.0 + 0.11 * Math.sin(phi * 3.0 + th * 2.0) + 0.07 * Math.cos(th * 3.0);
            const vx = px + Math.sin(phi) * Math.cos(th) * rx * bumps;
            const vy = py + Math.cos(phi) * ry * bumps;
            const vz = pz + Math.sin(phi) * Math.sin(th) * rz * bumps;
            // Normal esférica irradiando do centro geral da árvore -> visual fofo pintado à mão!
            let nx = vx - crownCenter[0];
            let ny = (vy - crownCenter[1]) * 1.15 + 0.25;
            let nz = vz - crownCenter[2];
            const nl = Math.hypot(nx, ny, nz) || 1;
            nx /= nl; ny /= nl; nz /= nl;
            const hBlend = Math.max(0, Math.min(1, ny * 0.55 + 0.45));
            const col = hBlend < 0.45
              ? [
                  colShadow[0] + (colMid[0] - colShadow[0]) * (hBlend / 0.45),
                  colShadow[1] + (colMid[1] - colShadow[1]) * (hBlend / 0.45),
                  colShadow[2] + (colMid[2] - colShadow[2]) * (hBlend / 0.45)
                ]
              : [
                  colMid[0] + (colSun[0] - colMid[0]) * ((hBlend - 0.45) / 0.55),
                  colMid[1] + (colSun[1] - colMid[1]) * ((hBlend - 0.45) / 0.55),
                  colMid[2] + (colSun[2] - colMid[2]) * ((hBlend - 0.45) / 0.55)
                ];
            return { p: [vx, vy, vz], n: [nx, ny, nz], c: col };
          };
          const v1 = vert(phi0, th0), v2 = vert(phi0, th1), v3 = vert(phi1, th1), v4 = vert(phi1, th0);
          this.pushTriCustomNorms(v1.p, v2.p, v3.p, v1.n, v2.n, v3.n, wUv, wUv, wUv, v1.c, v2.c, v3.c);
          this.pushTriCustomNorms(v1.p, v3.p, v4.p, v1.n, v3.n, v4.n, wUv, wUv, wUv, v1.c, v3.c, v4.c);
        }
      }
    }

    // Folha curva botânica com volume (para grama densa, samambaias e hortaliças)
    addCurvedLeaf(bx, by, bz, angleY, length, width, archHeight, droop, colBase, colTip) {
      this.setMat(MAT.WAXY_FOLIAGE);
      const c = Math.cos(angleY), s = Math.sin(angleY);
      const hw = width * 0.5;
      const midDist = length * 0.52;
      const p0L = [bx - hw * 0.65 * s, by, bz + hw * 0.65 * c];
      const p0R = [bx + hw * 0.65 * s, by, bz - hw * 0.65 * c];
      const p1L = [bx + c * midDist - hw * s, by + archHeight, bz + s * midDist + hw * c];
      const p1R = [bx + c * midDist + hw * s, by + archHeight, bz + s * midDist - hw * c];
      const pTip = [bx + c * length, by + archHeight - droop, bz + s * length];
      const nUp = [-c * 0.15, 0.96, -s * 0.15];
      const wUv = [0.01, 0.01];
      const colMid = [(colBase[0] + colTip[0]) * 0.5, (colBase[1] + colTip[1]) * 0.5, (colBase[2] + colTip[2]) * 0.5];

      this.pushTriCustomNorms(p0L, p0R, p1R, nUp, nUp, nUp, wUv, wUv, wUv, colBase, colBase, colMid);
      this.pushTriCustomNorms(p0L, p1R, p1L, nUp, nUp, nUp, wUv, wUv, wUv, colBase, colMid, colMid);
      this.pushTriCustomNorms(p1L, p1R, pTip, nUp, nUp, nUp, wUv, wUv, wUv, colMid, colMid, colTip);
    }

    addBlade(bx, by, bz, angleY, tilt, width, height, colBase, colTip) {
      this.setMat(MAT.WAXY_FOLIAGE);
      const c = Math.cos(angleY), s = Math.sin(angleY);
      const hw = width * 0.5;
      const p1 = [bx - hw * c, by, bz - hw * s];
      const p2 = [bx + hw * c, by, bz + hw * s];
      const mid1X = bx - s * tilt * 0.18;
      const mid1Z = bz + c * tilt * 0.18;
      const m1a = [mid1X - hw * 0.72 * c, by + height * 0.36, mid1Z - hw * 0.72 * s];
      const m1b = [mid1X + hw * 0.72 * c, by + height * 0.36, mid1Z + hw * 0.72 * s];
      const mid2X = bx - s * tilt * 0.54;
      const mid2Z = bz + c * tilt * 0.54;
      const m2a = [mid2X - hw * 0.38 * c, by + height * 0.71, mid2Z - hw * 0.38 * s];
      const m2b = [mid2X + hw * 0.38 * c, by + height * 0.71, mid2Z + hw * 0.38 * s];
      const p3 = [bx - s * tilt, by + height, bz + c * tilt];
      const n = [-s * 0.18, 0.96, c * 0.18];
      const wUv = [0.01, 0.01];
      const colMid1 = [
        colBase[0] * 0.62 + colTip[0] * 0.38,
        colBase[1] * 0.62 + colTip[1] * 0.38,
        colBase[2] * 0.62 + colTip[2] * 0.38
      ];
      const colMid2 = [
        colBase[0] * 0.25 + colTip[0] * 0.75,
        colBase[1] * 0.25 + colTip[1] * 0.75,
        colBase[2] * 0.25 + colTip[2] * 0.75
      ];
      this.pushTriCustomNorms(p1, p2, m1b, n, n, n, wUv, wUv, wUv, colBase, colBase, colMid1);
      this.pushTriCustomNorms(p1, m1b, m1a, n, n, n, wUv, wUv, wUv, colBase, colMid1, colMid1);
      this.pushTriCustomNorms(m1a, m1b, m2b, n, n, n, wUv, wUv, wUv, colMid1, colMid1, colMid2);
      this.pushTriCustomNorms(m1a, m2b, m2a, n, n, n, wUv, wUv, wUv, colMid1, colMid2, colMid2);
      this.pushTriCustomNorms(m2a, m2b, p3, n, n, n, wUv, wUv, wUv, colMid2, colMid2, colTip);
    }

    // Tufo denso de grama realista/estilizada (como na referência): dezenas de lâminas finas e pontiagudas,
    // escuras na raiz (ambient occlusion natural), verde-esmeralda vibrante no meio e amarelo-lima translúcido
    // nas pontas altas que se arqueiam para fora em várias alturas.
    addLushGrassTuft(cx, cy, cz, scale, seed, colBase, colMid, colTip, extraTall = false) {
      this.setMat(MAT.WAXY_FOLIAGE);
      const bladeCount = extraTall ? 15 : 12;
      const goldenAngle = 2.399963229728653;
      for (let i = 0; i < bladeCount; i++) {
        // Semente determinística sem alterar o estado do RNG global do mapa
        const h1 = Math.sin(seed * 127.1 + i * 311.7) * 43758.5453;
        const r1 = h1 - Math.floor(h1);
        const h2 = Math.sin(seed * 269.5 + i * 183.3) * 43758.5453;
        const r2 = h2 - Math.floor(h2);
        const h3 = Math.sin(seed * 419.2 + i * 97.1) * 43758.5453;
        const r3 = h3 - Math.floor(h3);

        // Distribuição radial dentro do tufo: núcleo denso + bordas que se abrem
        const ringFrac = i / bladeCount;
        const rad = (0.015 + ringFrac * 0.135) * scale * (0.75 + r1 * 0.45);
        const dirAng = i * goldenAngle + (r2 - 0.5) * 0.45 + seed;
        const dirX = Math.cos(dirAng);
        const dirZ = Math.sin(dirAng);

        const bx = cx + dirX * rad;
        const bz = cz + dirZ * rad;

        // Orientação da face da lâmina perpendicular ao raio de abertura para curvar para fora do tufo
        const bladeYaw = Math.atan2(dirZ, dirX) + Math.PI * 0.5 + (r3 - 0.5) * 0.55;

        // 3 camadas na mesma touceira: base fofa curta, corpo médio denso e fios longos que escapam no topo (wisps)
        const isWisp = (i % 4 === 0) || (extraTall && i % 3 === 0);
        const isShort = !isWisp && (i % 3 === 2);
        const hMult = isWisp
          ? (1.28 + r1 * 0.52)
          : isShort
            ? (0.58 + r1 * 0.25)
            : (0.86 + r1 * 0.32);
        const bh = (0.22 + r2 * 0.10) * scale * hMult;

        // Lâminas bem finas e afiadas
        const bw = (isWisp ? 0.024 : 0.030) * scale * (0.88 + r3 * 0.24);

        // Curvatura natural para fora (as da borda e os fios altos arqueiam mais)
        const outwardLean = (0.045 + ringFrac * 0.095 + (isWisp ? 0.055 : 0)) * scale * (0.8 + r2 * 0.45);

        // Variação sutil de tom entre cada lâmina do mesmo tufo (algumas mais iluminadas pelo sol)
        const sunKiss = isWisp ? 1.10 : (0.90 + r3 * 0.22);
        const bCol = [colBase[0] * 0.72, colBase[1] * 0.76, colBase[2] * 0.70];
        const tCol = [
          Math.min(1.0, (colMid[0] * 0.30 + colTip[0] * 0.70) * sunKiss),
          Math.min(1.0, (colMid[1] * 0.25 + colTip[1] * 0.75) * sunKiss),
          Math.min(1.0, (colMid[2] * 0.35 + colTip[2] * 0.65) * sunKiss)
        ];
        this.addBlade(bx, cy, bz, bladeYaw, outwardLean, bw, bh, bCol, tCol);
      }
    }

    // Travessa (viga) orientada entre dois pontos 3D — acompanha o relevo do terreno (cercas estilo Minecraft)
    addRail(p0, p1, thick, height, col) {
      const dx = p1[0] - p0[0];
      const dz = p1[2] - p0[2];
      const len = Math.hypot(dx, dz) || 1;
      const sx = (-dz / len) * thick * 0.5;
      const sz = (dx / len) * thick * 0.5;
      const hy = height * 0.5;
      const botCol = [col[0] * 0.82, col[1] * 0.82, col[2] * 0.85];
      const A = (p, side, up) => [p[0] + sx * side, p[1] + hy * up, p[2] + sz * side];
      const a0t = A(p0, -1, 1), a1t = A(p0, 1, 1), b0t = A(p1, -1, 1), b1t = A(p1, 1, 1);
      const a0b = A(p0, -1, -1), a1b = A(p0, 1, -1), b0b = A(p1, -1, -1), b1b = A(p1, 1, -1);
      const nS = [sx / (thick * 0.5), 0, sz / (thick * 0.5)];
      const nSn = [-nS[0], 0, -nS[2]];
      const uv = [0.01, 0.01, 0.04, 0.04];
      this.addQuad(a0t, b0t, b1t, a1t, [0, 1, 0], uv, col);
      this.addQuad(a1b, b1b, b0b, a0b, [0, -1, 0], uv, botCol);
      this.pushTri(a1t, b1t, b1b, nS, [0.01, 0.01], [0.04, 0.01], [0.04, 0.04], col, col, botCol);
      this.pushTri(a1t, b1b, a1b, nS, [0.01, 0.01], [0.04, 0.04], [0.01, 0.04], col, botCol, botCol);
      this.pushTri(b0t, a0t, a0b, nSn, [0.01, 0.01], [0.04, 0.01], [0.04, 0.04], col, col, botCol);
      this.pushTri(b0t, a0b, b0b, nSn, [0.01, 0.01], [0.04, 0.04], [0.01, 0.04], col, botCol, botCol);
    }

    // opts.wind: guarda a altura local de cada vértice (vento a partir da base, mesmo em cima de um morro)
    // opts.tint: multiplica as cores dos vértices (útil para itens tintados na caçamba da carroça)
    appendBuilder(other, ox = 0, oy = 0, oz = 0, scale = 1, rotY = 0, opts = null) {
      const v = other.verts;
      const c = Math.cos(rotY), s = Math.sin(rotY);
      const wind = !!(opts && opts.wind);
      const tint = opts && opts.tint ? opts.tint : null;
      const tr = tint ? tint[0] : 1;
      const tg = tint ? tint[1] : 1;
      const tb = tint ? tint[2] : 1;
      for (let i = 0; i < v.length; i += 13) {
        const lx = v[i] * scale, ly = v[i + 1] * scale, lz = v[i + 2] * scale;
        let nx = v[i + 3], ny = v[i + 4], nz = v[i + 5];
        if (wind) {
          const k = (2 + Math.max(0, ly)) / (Math.hypot(nx, ny, nz) || 1);
          nx *= k; ny *= k; nz *= k;
        }
        this.verts.push(
          lx * c - lz * s + ox, ly + oy, lx * s + lz * c + oz,
          nx * c - nz * s, ny, nx * s + nz * c,
          v[i + 6], v[i + 7],
          Math.min(1, v[i + 8] * tr), Math.min(1, v[i + 9] * tg), Math.min(1, v[i + 10] * tb),
          v[i + 11], v[i + 12]
        );
      }
    }

    // Cola outro builder girado por uma matriz 3x3 (linhas) e deslocado: peças inclinadas (raios, aros)
    appendRotated(other, m, ox = 0, oy = 0, oz = 0, scale = 1) {
      const v = other.verts;
      for (let i = 0; i < v.length; i += 13) {
        const x = v[i] * scale, y = v[i + 1] * scale, z = v[i + 2] * scale;
        const nx = v[i + 3], ny = v[i + 4], nz = v[i + 5];
        this.verts.push(
          m[0] * x + m[1] * y + m[2] * z + ox,
          m[3] * x + m[4] * y + m[5] * z + oy,
          m[6] * x + m[7] * y + m[8] * z + oz,
          m[0] * nx + m[1] * ny + m[2] * nz,
          m[3] * nx + m[4] * ny + m[5] * nz,
          m[6] * nx + m[7] * ny + m[8] * nz,
          v[i + 6], v[i + 7],
          v[i + 8], v[i + 9], v[i + 10],
          v[i + 11], v[i + 12]
        );
      }
    }

    build(gl) {
      const data = new Float32Array(this.verts);
      // Caixa delimitadora (AABB) para frustum culling dos chunks do mundo aberto
      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      for (let i = 0; i < data.length; i += 13) {
        const x = data[i], y = data[i + 1], z = data[i + 2];
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      }
      const bounds = data.length ? [minX, minY, minZ, maxX, maxY, maxZ] : null;
      if (!gl) return { buf: null, count: data.length / 13, rawVerts: data, bounds };
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      return { buf, count: data.length / 13, rawVerts: data, bounds };
    }
  }

  // -------------------- MODELOS ARTESANAIS COZY FANTASY --------------------

  function buildTreeSpeciesBuilder(speciesIdx) {
    const mb = new MeshBuilder(MAT.ROUGH_WOOD);

    if (speciesIdx === 0) {
      // Carvalho Frondoso Ghibli: raízes orgânicas, tronco sinuoso, galhos e 11 tufos volumosos!
      const bark = [0.42, 0.27, 0.16];
      mb.addCone(0, 0, 0, 0.30, 0.17, 0.55, 8, bark);
      mb.addCone(0.03, 0.50, 0.02, 0.18, 0.12, 0.72, 8, bark);
      for (let r = 0; r < 4; r++) {
        const a = (r / 4) * Math.PI * 2 + 0.3;
        mb.addCone(Math.cos(a) * 0.22, 0, Math.sin(a) * 0.22, 0.12, 0.04, 0.26, 5, bark);
      }
      mb.addCone(-0.18, 0.96, 0.06, 0.09, 0.04, 0.52, 6, bark);
      mb.addCone(0.20, 0.92, -0.08, 0.09, 0.04, 0.52, 6, bark);

      const center = [0, 1.65, 0];
      const sh = [0.13, 0.34, 0.17], md = [0.24, 0.56, 0.23], sn = [0.46, 0.78, 0.28];
      const puffs = [
        [0, 1.72, 0, 0.72, 0.58, 0.72],
        [-0.46, 1.48, 0.24, 0.52, 0.44, 0.50],
        [0.48, 1.46, -0.20, 0.52, 0.44, 0.50],
        [0.20, 1.50, 0.46, 0.48, 0.40, 0.48],
        [-0.22, 1.52, -0.44, 0.48, 0.42, 0.48],
        [-0.32, 1.88, -0.15, 0.46, 0.40, 0.46],
        [0.32, 1.86, 0.18, 0.46, 0.40, 0.46],
        [0, 2.12, 0.04, 0.50, 0.42, 0.50]
      ];
      for (const [px, py, pz, rx, ry, rz] of puffs) {
        mb.addCanopyPuff(px, py, pz, rx, ry, rz, center, sh, md, sn);
      }
      return mb;
    }

    if (speciesIdx === 1) {
      // Pinheiro Alpino Encantado: saias fofas e orgânicas de agulhas em camadas
      const bark = [0.36, 0.22, 0.13];
      mb.addCone(0, 0, 0, 0.22, 0.10, 1.45, 8, bark);
      const center = [0, 1.55, 0];
      const sh = [0.09, 0.27, 0.16], md = [0.16, 0.45, 0.22], sn = [0.32, 0.65, 0.28];
      const tiers = [
        [0.68, 0.68, 0.36],
        [1.12, 0.58, 0.34],
        [1.54, 0.46, 0.32],
        [1.92, 0.34, 0.30],
        [2.24, 0.20, 0.28]
      ];
      for (const [ty, rad, h] of tiers) {
        mb.addCanopyPuff(0, ty + h * 0.4, 0, rad, h, rad, center, sh, md, sn);
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2 + ty;
          mb.addCanopyPuff(Math.cos(a) * rad * 0.48, ty + 0.05, Math.sin(a) * rad * 0.48, rad * 0.55, h * 0.68, rad * 0.55, center, sh, md, sn);
        }
      }
      return mb;
    }

    // Bétula Dourada / Árvore de Bosque Claro: tronco marfim manchado + copa solar vibrante
    mb.addCone(0, 0, 0, 0.18, 0.10, 1.35, 8, [0.90, 0.87, 0.81]);
    mb.addBox(0, 0.36, 0, 0.27, 0.05, 0.27, [0.28, 0.24, 0.21]);
    mb.addBox(0, 0.74, 0, 0.22, 0.04, 0.22, [0.28, 0.24, 0.21]);
    const center = [0, 1.72, 0];
    const sh = [0.18, 0.40, 0.17], md = [0.34, 0.66, 0.24], sn = [0.62, 0.86, 0.30];
    for (const [px, py, pz, r] of [
      [0, 1.66, 0, 0.58],
      [-0.36, 1.48, 0.20, 0.44],
      [0.36, 1.52, -0.18, 0.44],
      [0.14, 1.88, 0.22, 0.42],
      [-0.12, 1.98, -0.12, 0.40]
    ]) {
      mb.addCanopyPuff(px, py, pz, r, r * 0.92, r, center, sh, md, sn);
    }
    return mb;
  }

  function getFarmMatProps(modelName, matName) {
    if (modelName === 'Windmill' && (matName === 'Grey' || matName === 'DarkGrey')) {
      return MAT.BRUSHED_STEEL;
    }
    if (matName === 'Grey' || matName === 'DarkGrey') return MAT.ROUGH_STONE;
    if (matName === 'RoofBlack') return MAT.TERRACOTTA;
    if (matName === 'Brown' || matName === 'DarkBrown' || matName === 'LightBrown') return MAT.ROUGH_WOOD;
    if (matName === 'Black') return MAT.CAST_IRON;
    return MAT.PLASTER_WALL;
  }

  function appendFarmModelPart(mb, modelName, partName, ox = 0, oy = 0, oz = 0, scale = 1, rotY = 0, season = 'Primavera', opts = null) {
    if (!FARM_MODELS || !FARM_MODELS.models) return false;
    const model = FARM_MODELS.models[modelName];
    const part = model && model.parts && model.parts[partName];
    if (!part) return false;

    const palette = FARM_MODELS.palette || {};
    const verts = part.v;
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    const wUv = [0.01, 0.01];
    const isWinter = season === 'Inverno';
    const isMetalRoof = modelName === 'Silo' || modelName === 'Silo_House' || modelName === 'WaterTower';
    const interiorSpec = opts && opts.interiorSpec ? opts.interiorSpec : null;
    const partMode = (opts && opts.partMode) || 'all';

    for (const [matName, indices] of Object.entries(part.mats)) {
      const baseCol = palette[matName] || [0.85, 0.85, 0.85];
      mb.setMat(getFarmMatProps(modelName, matName));
      const isRoof = matName === 'RoofBlack' || (matName === 'Grey' && isMetalRoof);

      for (let k = 0; k < indices.length; k += 3) {
        const i0 = indices[k] * 3;
        const i1 = indices[k + 1] * 3;
        const i2 = indices[k + 2] * 3;

        if (interiorSpec) {
          const rx0 = verts[i0], ry0 = verts[i0 + 1], rz0 = verts[i0 + 2];
          const rx1 = verts[i1], ry1 = verts[i1 + 1], rz1 = verts[i1 + 2];
          const rx2 = verts[i2], ry2 = verts[i2 + 1], rz2 = verts[i2 + 2];
          const cy = (ry0 + ry1 + ry2) / 3;
          if (partMode === 'base' && cy > interiorSpec.cutY) continue;
          if (partMode === 'roof' && cy <= interiorSpec.cutY) continue;
          if (partMode !== 'roof') {
            const cx = (rx0 + rx1 + rx2) / 3;
            const cz = (rz0 + rz1 + rz2) / 3;
            const minX = Math.min(rx0, rx1, rx2);
            const maxX = Math.max(rx0, rx1, rx2);
            const minY = Math.min(ry0, ry1, ry2);
            const maxY = Math.max(ry0, ry1, ry2);
            let carved = false;
            for (const d of interiorSpec.doors) {
              if (cz >= d.carveZ0 && cz <= d.carveZ1 && minY < d.maxY && maxY > 0.04) {
                if ((Math.abs(cx - d.x) < d.halfW + 0.06 && cy < d.maxY) || (minX < d.x + d.halfW && maxX > d.x - d.halfW && cy < d.maxY)) {
                  carved = true;
                  break;
                }
              }
            }
            if (!carved && interiorSpec.carves && interiorSpec.carves.length) {
              for (const cv of interiorSpec.carves) {
                if (cx >= cv.x0 && cx <= cv.x1 && cy >= cv.y0 && cy <= cv.y1 && cz >= cv.z0 && cz <= cv.z1) {
                  carved = true;
                  break;
                }
              }
            }
            if (carved) continue;
          }
        }

        const tx = (vi) => {
          const lx = verts[vi] * scale;
          const ly = verts[vi + 1] * scale;
          const lz = verts[vi + 2] * scale;
          return [lx * c - lz * s + ox, ly + oy, lx * s + lz * c + oz];
        };
        const p0 = tx(i0);
        const p1 = tx(i1);
        const p2 = tx(i2);

        const e1x = p1[0] - p0[0], e1y = p1[1] - p0[1], e1z = p1[2] - p0[2];
        const e2x = p2[0] - p0[0], e2y = p2[1] - p0[1], e2z = p2[2] - p0[2];
        let nx = e1y * e2z - e1z * e2y;
        let ny = e1z * e2x - e1x * e2z;
        let nz = e1x * e2y - e1y * e2x;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;

        let col = baseCol;
        if (isWinter && isRoof && ny > 0.35) {
          col = [
            baseCol[0] * 0.25 + 0.72,
            baseCol[1] * 0.25 + 0.74,
            baseCol[2] * 0.25 + 0.76
          ];
        }
        mb.pushTri(p0, p1, p2, [nx, ny, nz], wUv, wUv, wUv, col);
      }
    }
    return true;
  }

  // Caixa local orientada pelo modelo da construção (em unidades não-escaladas da construção)
  function pushLocalBuildingBox(mb, ox, oy, oz, scale, rotY, x0, y0, z0, x1, y1, z1, col, mat) {
    if (x1 <= x0 || y1 <= y0 || z1 <= z0) return;
    if (mat) mb.setMat(mat);
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    const pt = (lx, ly, lz) => [
      (lx * c - lz * s) * scale + ox,
      oy + ly * scale,
      (lx * s + lz * c) * scale + oz
    ];
    const nrm = (nx, ny, nz) => [nx * c - nz * s, ny, nx * s + nz * c];
    const uv = [0.01, 0.01, 0.03, 0.03];
    const p000 = pt(x0, y0, z0), p100 = pt(x1, y0, z0), p101 = pt(x1, y0, z1), p001 = pt(x0, y0, z1);
    const p010 = pt(x0, y1, z0), p110 = pt(x1, y1, z0), p111 = pt(x1, y1, z1), p011 = pt(x0, y1, z1);
    mb.addQuad(p011, p111, p110, p010, nrm(0, 1, 0), uv, col);  // topo (+Y)
    mb.addQuad(p000, p100, p101, p001, nrm(0, -1, 0), uv, col); // base (-Y)
    mb.addQuad(p001, p101, p111, p011, nrm(0, 0, 1), uv, col);  // frente (+Z)
    mb.addQuad(p100, p000, p010, p110, nrm(0, 0, -1), uv, col); // fundo (-Z)
    mb.addQuad(p101, p100, p110, p111, nrm(1, 0, 0), uv, col);  // direita (+X)
    mb.addQuad(p000, p001, p011, p010, nrm(-1, 0, 0), uv, col); // esquerda (-X)
  }

  // Malha limpa das paredes fechadas (porta aberta) usada para colisão 3D das construções navegáveis
  function appendBuildingColliderWalls(mb, b, baseY) {
    const spec = WORLD.getBuildingInterior && WORLD.getBuildingInterior(b);
    if (!spec) return false;
    const rotY = b.rotY || 0;
    const sc = b.scale || 1;
    const col = [0.6, 0.5, 0.4];
    for (const w of spec.walls) {
      pushLocalBuildingBox(mb, b.x, baseY, b.z, sc, rotY, w.x0, 0.02, w.z0, w.x1, spec.wallH, w.z1, col, MAT.ROUGH_WOOD);
    }
    return true;
  }

  // Caixa local com rotação própria (yawLocal em XZ, rollLocal em XY) dentro do sistema da construção
  function pushLocalOrientedBox(mb, ox, oy, oz, scale, rotY, cx, cy, cz, sx, sy, sz, yawLocal, rollLocal, col, mat) {
    if (sx <= 0 || sy <= 0 || sz <= 0) return;
    if (mat) mb.setMat(mat);
    const cb = Math.cos(rotY), sb = Math.sin(rotY);
    const cyL = Math.cos(yawLocal || 0), syL = Math.sin(yawLocal || 0);
    const crL = Math.cos(rollLocal || 0), srL = Math.sin(rollLocal || 0);
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const xf = (dx, dy, dz) => {
      // 1. Roll em XY (inclinação de telhado / travessa em X)
      const rx = dx * crL - dy * srL;
      const ry = dx * srL + dy * crL;
      const rz = dz;
      // 2. Yaw em XZ (portas abertas / venezianas)
      const lx = cx + rx * cyL - rz * syL;
      const ly = cy + ry;
      const lz = cz + rx * syL + rz * cyL;
      // 3. Espaço da construção no mundo
      return [
        (lx * cb - lz * sb) * scale + ox,
        oy + ly * scale,
        (lx * sb + lz * cb) * scale + oz
      ];
    };
    const p000 = xf(-hx, -hy, -hz), p100 = xf(hx, -hy, -hz), p101 = xf(hx, -hy, hz), p001 = xf(-hx, -hy, hz);
    const p010 = xf(-hx, hy, -hz),  p110 = xf(hx, hy, -hz),  p111 = xf(hx, hy, hz),  p011 = xf(-hx, hy, hz);
    const uv = [0.01, 0.01, 0.03, 0.03];
    const quad = (a, b, c, d) => {
      const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
      const e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
      let nx = e1y * e2z - e1z * e2y;
      let ny = e1z * e2x - e1x * e2z;
      let nz = e1x * e2y - e1y * e2x;
      const nl = Math.hypot(nx, ny, nz) || 1;
      mb.addQuad(a, b, c, d, [nx / nl, ny / nl, nz / nl], uv, col);
    };
    quad(p011, p111, p110, p010); // topo
    quad(p000, p100, p101, p001); // base
    quad(p001, p101, p111, p011); // frente
    quad(p100, p000, p010, p110); // fundo
    quad(p101, p100, p110, p111); // direita
    quad(p000, p001, p011, p010); // esquerda
  }

  // Celeiro artesanal 3D (fiel às 5 imagens de Pacotes/image-7.png e multiview_0..3):
  // Telhado gambrel em telhas escuras escalonadas, portas duplas escancaradas com travessas em X,
  // janelas reais abertas com venezianas brancas, corredor largo de tábuas de carvalho, baias baixas e feno.
  function buildCustomBarn3D(mbBase, mbRoof, ox, oy, oz, scale, rotY, season) {
    const isWinter = season === 'Inverno';
    const box = (mb, x0, y0, z0, x1, y1, z1, col, mat = MAT.ROUGH_WOOD) =>
      pushLocalBuildingBox(mb, ox, oy, oz, scale, rotY, x0, y0, z0, x1, y1, z1, col, mat);
    const obox = (mb, cx, cy, cz, sx, sy, sz, yawL, rollL, col, mat = MAT.ROUGH_WOOD) =>
      pushLocalOrientedBox(mb, ox, oy, oz, scale, rotY, cx, cy, cz, sx, sy, sz, yawL, rollL, col, mat);

    const cb = Math.cos(rotY), sb = Math.sin(rotY);
    const pt = (lx, ly, lz) => [(lx * cb - lz * sb) * scale + ox, oy + ly * scale, (lx * sb + lz * cb) * scale + oz];
    const pushTriRaw = (mb, a, b, c, col, mat = MAT.ROUGH_WOOD) => {
      mb.setMat(mat);
      const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
      const e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
      let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
      const nl = Math.hypot(nx, ny, nz) || 1;
      const uv = [0.01, 0.01];
      mb.pushTri(a, b, c, [nx / nl, ny / nl, nz / nl], uv, uv, uv, col);
    };

    // Paleta fiel às imagens de referência
    const redMain   = [0.66, 0.21, 0.14];
    const redRib    = [0.55, 0.16, 0.10];
    const cream     = [0.87, 0.78, 0.63];
    const creamShad = [0.78, 0.69, 0.54];
    const shutterW  = [0.92, 0.89, 0.83];
    const plinthCol = [0.43, 0.29, 0.18];
    const oakA      = [0.64, 0.44, 0.24];
    const oakB      = [0.58, 0.39, 0.21];
    const oakSeam   = [0.36, 0.22, 0.12];
    const innerWood = [0.42, 0.26, 0.14];
    const beamWood  = [0.33, 0.20, 0.11];
    const stallWood = [0.53, 0.35, 0.19];
    const stallDark = [0.41, 0.26, 0.14];
    const hayBright = [0.91, 0.76, 0.27];
    const hayWarm   = [0.80, 0.64, 0.21];
    const twineCol  = [0.42, 0.30, 0.15];
    const ironCol   = [0.18, 0.18, 0.20];
    const glassDark = [0.16, 0.19, 0.22];
    const lanternGl = [1.0, 0.88, 0.48];
    const roofA     = isWinter ? [0.80, 0.84, 0.88] : [0.24, 0.16, 0.12];
    const roofB     = isWinter ? [0.72, 0.77, 0.82] : [0.19, 0.12, 0.09];

    const W = 2.82;   // meia-largura da parede externa
    const D = 2.32;   // meia-profundidade da parede externa
    const T = 0.16;   // espessura das paredes
    const WH = 2.24;  // altura da parede até o beiral
    const FY = 0.09;  // altura do piso de tábuas
    const DW = 1.24;  // meia-largura do vão da porta dupla frontal

    // ==================== 1. FUNDAÇÃO & PISO DE TÁBUAS DE CARVALHO ====================
    box(mbBase, -W - 0.05, 0.0, -D - 0.05, W + 0.05, 0.13, -D + 0.10, plinthCol);
    box(mbBase, -W - 0.05, 0.0, D - 0.10, -DW, 0.13, D + 0.05, plinthCol);
    box(mbBase, DW, 0.0, D - 0.10, W + 0.05, 0.13, D + 0.05, plinthCol);
    box(mbBase, -W - 0.05, 0.0, -D - 0.05, -W + 0.10, 0.13, D + 0.05, plinthCol);
    box(mbBase, W - 0.10, 0.0, -D - 0.05, W + 0.05, 0.13, D + 0.05, plinthCol);

    // Piso interno de tábuas longitudinais alternadas (corredor inteiro + baias)
    const plankN = 14;
    const pSpan = (W - T) * 2;
    const pw = pSpan / plankN;
    for (let i = 0; i < plankN; i++) {
      const px0 = -(W - T) + i * pw;
      const px1 = px0 + pw - 0.025;
      box(mbBase, px0, 0.0, -(D - T + 0.04), px1, FY, D + 0.02, i % 2 === 0 ? oakA : oakB);
      box(mbBase, px1, 0.0, -(D - T), px0 + pw, FY - 0.008, D + 0.01, oakSeam);
    }

    // ==================== 2. PAREDES EXTERNAS VERMELHAS + FORRO INTERNO + JANELAS ABERTAS ====================
    // Helper de janela real vazada numa parede paralela a X (frente/fundo) ou paralela a Z (laterais)
    function addWindowWallX(zOut, zIn, xStart, xEnd, winCx, winHalfW, winY0, winY1, shuttersSide) {
      const zMin = Math.min(zOut, zIn), zMax = Math.max(zOut, zIn);
      const zMid = (zMin + zMax) * 0.5;
      const extFace = zOut > zIn ? [zMid, zMax] : [zMin, zMid];
      const intFace = zOut > zIn ? [zMin, zMid] : [zMid, zMax];
      const addWallBlock = (xa, xb, ya, yb) => {
        if (xb - xa < 0.01 || yb - ya < 0.01) return;
        box(mbBase, xa, ya, extFace[0], xb, yb, extFace[1], redMain);
        box(mbBase, xa, ya, intFace[0], xb, yb, intFace[1], innerWood);
      };
      // Abaixo e acima da janela + pilares laterais
      addWallBlock(xStart, xEnd, 0.12, winY0);
      addWallBlock(xStart, xEnd, winY1, WH);
      addWallBlock(xStart, winCx - winHalfW, winY0, winY1);
      addWallBlock(winCx + winHalfW, xEnd, winY0, winY1);
      // Frisos verticais de tábua vermelha do lado externo
      const zRib0 = zOut > zIn ? zMax : zMin - 0.018;
      const zRib1 = zOut > zIn ? zMax + 0.018 : zMin;
      for (let rx = xStart + 0.24; rx < xEnd - 0.12; rx += 0.28) {
        if (rx > winCx - winHalfW - 0.04 && rx < winCx + winHalfW + 0.04) {
          box(mbBase, rx - 0.015, 0.13, zRib0, rx + 0.015, winY0, zRib1, redRib);
          box(mbBase, rx - 0.015, winY1, zRib0, rx + 0.015, WH, zRib1, redRib);
        } else {
          box(mbBase, rx - 0.015, 0.13, zRib0, rx + 0.015, WH, zRib1, redRib);
        }
      }
      // Moldura creme da janela (externa + interna + parapeito saliente)
      const ft = 0.085;
      const zF0 = zMin - 0.04, zF1 = zMax + 0.04;
      box(mbBase, winCx - winHalfW - ft, winY0 - ft, zF0 - 0.02, winCx + winHalfW + ft, winY0, zF1 + 0.02, cream);
      box(mbBase, winCx - winHalfW - ft, winY1, zF0, winCx + winHalfW + ft, winY1 + ft, zF1, cream);
      box(mbBase, winCx - winHalfW - ft, winY0, zF0, winCx - winHalfW, winY1, zF1, cream);
      box(mbBase, winCx + winHalfW, winY0, zF0, winCx + winHalfW + ft, winY1, zF1, cream);
      // Cruz de madeira (4 vidraças abertas)
      box(mbBase, winCx - 0.025, winY0, zMid - 0.02, winCx + 0.025, winY1, zMid + 0.02, creamShad);
      box(mbBase, winCx - winHalfW, (winY0 + winY1) * 0.5 - 0.025, zMid - 0.02, winCx + winHalfW, (winY0 + winY1) * 0.5 + 0.025, zMid + 0.02, creamShad);
      // Venezianas brancas abertas para fora (quando pedido)
      if (shuttersSide) {
        const shW = winHalfW * 0.92;
        const shH = winY1 - winY0;
        const shCy = (winY0 + winY1) * 0.5;
        const dir = zOut > zIn ? 1 : -1;
        const zHinge = zOut + dir * 0.05;
        for (const sgn of shuttersSide) {
          const hx = winCx + sgn * (winHalfW + 0.02);
          const ang = sgn * dir * -1.18; // aberta para fora
          const sxC = hx + Math.cos(ang) * (sgn * shW * 0.5);
          const szC = zHinge + Math.sin(ang) * (sgn * shW * 0.5) * -1;
          // Moldura da veneziana vazada (4 barras + cruz central)
          obox(mbBase, sxC, shCy + shH * 0.44, szC, shW, 0.06, 0.04, ang, 0, shutterW);
          obox(mbBase, sxC, shCy - shH * 0.44, szC, shW, 0.06, 0.04, ang, 0, shutterW);
          obox(mbBase, sxC, shCy, szC, shW, 0.045, 0.035, ang, 0, shutterW);
          obox(mbBase, sxC, shCy, szC, 0.045, shH, 0.035, ang, 0, shutterW);
          const eLx = hx + Math.cos(ang) * (sgn * 0.03);
          const eLz = zHinge - Math.sin(ang) * (sgn * 0.03);
          const eRx = hx + Math.cos(ang) * (sgn * (shW - 0.03));
          const eRz = zHinge - Math.sin(ang) * (sgn * (shW - 0.03));
          obox(mbBase, eLx, shCy, eLz, 0.06, shH, 0.04, ang, 0, shutterW);
          obox(mbBase, eRx, shCy, eRz, 0.06, shH, 0.04, ang, 0, shutterW);
        }
      }
    }

    function addWindowWallZ(xOut, xIn, zStart, zEnd, windows) {
      const xMin = Math.min(xOut, xIn), xMax = Math.max(xOut, xIn);
      const xMid = (xMin + xMax) * 0.5;
      const extFace = xOut > xIn ? [xMid, xMax] : [xMin, xMid];
      const intFace = xOut > xIn ? [xMin, xMid] : [xMid, xMax];
      const addSeg = (za, zb, ya, yb) => {
        if (zb - za < 0.01 || yb - ya < 0.01) return;
        box(mbBase, extFace[0], ya, za, extFace[1], yb, zb, redMain);
        box(mbBase, intFace[0], ya, za, intFace[1], yb, zb, innerWood);
      };
      const sorted = windows.slice().sort((a, b) => a.zc - b.zc);
      let cur = zStart;
      for (const w of sorted) {
        addSeg(cur, w.zc - w.hw, 0.12, WH);
        addSeg(w.zc - w.hw, w.zc + w.hw, 0.12, w.y0);
        addSeg(w.zc - w.hw, w.zc + w.hw, w.y1, WH);
        cur = w.zc + w.hw;

        // Moldura creme + cruz da janela aberta
        const ft = 0.085;
        const xF0 = xMin - 0.04, xF1 = xMax + 0.04;
        box(mbBase, xF0 - 0.02, w.y0 - ft, w.zc - w.hw - ft, xF1 + 0.02, w.y0, w.zc + w.hw + ft, cream);
        box(mbBase, xF0, w.y1, w.zc - w.hw - ft, xF1, w.y1 + ft, w.zc + w.hw + ft, cream);
        box(mbBase, xF0, w.y0, w.zc - w.hw - ft, xF1, w.y1, w.zc - w.hw, cream);
        box(mbBase, xF0, w.y0, w.zc + w.hw, xF1, w.y1, w.zc + w.hw + ft, cream);
        box(mbBase, xMid - 0.02, w.y0, w.zc - 0.025, xMid + 0.02, w.y1, w.zc + 0.025, creamShad);
        box(mbBase, xMid - 0.02, (w.y0 + w.y1) * 0.5 - 0.025, w.zc - w.hw, xMid + 0.02, (w.y0 + w.y1) * 0.5 + 0.025, w.zc + w.hw, creamShad);

        if (w.shutters) {
          const shW = w.hw * 0.92;
          const shH = w.y1 - w.y0;
          const shCy = (w.y0 + w.y1) * 0.5;
          const dir = xOut > xIn ? 1 : -1;
          const xHinge = xOut + dir * 0.05;
          for (const sgn of [-1, 1]) {
            const hz = w.zc + sgn * (w.hw + 0.02);
            const ang = (dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5) + sgn * dir * 1.15;
            const cxS = xHinge + Math.sin(ang) * (sgn * -shW * 0.5) * dir;
            const czS = hz + Math.cos(ang) * (sgn * shW * 0.5) * dir;
            // Venezianas abertas paralelas/levemente anguladas para fora na parede lateral
            const sxOut = xHinge + dir * (shW * 0.38);
            const szOut = hz + sgn * (shW * 0.42);
            const sAng = sgn * dir * 0.72;
            obox(mbBase, sxOut, shCy + shH * 0.44, szOut, 0.04, 0.06, shW, sAng, 0, shutterW);
            obox(mbBase, sxOut, shCy - shH * 0.44, szOut, 0.04, 0.06, shW, sAng, 0, shutterW);
            obox(mbBase, sxOut, shCy, szOut, 0.035, 0.045, shW, sAng, 0, shutterW);
            obox(mbBase, sxOut, shCy, szOut, 0.035, shH, 0.045, sAng, 0, shutterW);
            obox(mbBase, xHinge + dir * 0.03, shCy, hz, 0.04, shH, 0.06, sAng, 0, shutterW);
            obox(mbBase, xHinge + dir * (shW * 0.74), shCy, hz + sgn * (shW * 0.84), 0.04, shH, 0.06, sAng, 0, shutterW);
            void cxS; void czS;
          }
        }
      }
      addSeg(cur, zEnd, 0.12, WH);
      // Frisos verticais na parede lateral
      const xRib0 = xOut > xIn ? xMax : xMin - 0.018;
      const xRib1 = xOut > xIn ? xMax + 0.018 : xMin;
      for (let rz = zStart + 0.25; rz < zEnd - 0.15; rz += 0.30) {
        const hitW = sorted.find((w) => rz > w.zc - w.hw - 0.05 && rz < w.zc + w.hw + 0.05);
        if (hitW) {
          box(mbBase, xRib0, 0.13, rz - 0.015, xRib1, hitW.y0, rz + 0.015, redRib);
          box(mbBase, xRib0, hitW.y1, rz - 0.015, xRib1, WH, rz + 0.015, redRib);
        } else {
          box(mbBase, xRib0, 0.13, rz - 0.015, xRib1, WH, rz + 0.015, redRib);
        }
      }
    }

    // Parede frontal esquerda & direita (com janelas abertas e veneziana branca!)
    addWindowWallX(D, D - T, -W, -DW, -2.06, 0.36, 0.78, 1.54, [-1]);
    addWindowWallX(D, D - T, DW, W, 2.06, 0.36, 0.78, 1.54, [1]);

    // Parede dos fundos (-Z) com janela central de 4 vidraças iluminada
    addWindowWallX(-D, -D + T, -W, W, 0.0, 0.44, 0.88, 1.66, null);

    // Paredes laterais (-X e +X), cada uma com 2 janelas abertas reais (a da frente com venezianas brancas!)
    addWindowWallZ(-W, -W + T, -D + T, D - T, [
      { zc: -0.96, hw: 0.42, y0: 0.80, y1: 1.58, shutters: false },
      { zc: 0.96, hw: 0.44, y0: 0.80, y1: 1.58, shutters: true }
    ]);
    addWindowWallZ(W, W - T, -D + T, D - T, [
      { zc: -0.96, hw: 0.42, y0: 0.80, y1: 1.58, shutters: false },
      { zc: 0.96, hw: 0.44, y0: 0.80, y1: 1.58, shutters: true }
    ]);

    // Pilares creme nos 4 cantos externos + verga creme grossa em cima da porta dupla
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        box(mbBase, sx * W - 0.11, 0.12, sz * D - 0.11, sx * W + 0.11, WH + 0.02, sz * D + 0.11, cream);
      }
    }
    // Batente e grande verga creme sobre o vão da porta dupla
    box(mbBase, -DW - 0.18, WH - 0.10, D - T - 0.04, DW + 0.18, WH + 0.12, D + 0.10, cream);
    box(mbBase, -DW - 0.08, FY, D - T - 0.02, -DW + 0.04, WH - 0.08, D + 0.04, creamShad);
    box(mbBase, DW - 0.04, FY, D - T - 0.02, DW + 0.08, WH - 0.08, D + 0.04, creamShad);

    // ==================== 3. PORTAS DUPLAS FRONTAL ESCANCARADAS EM X ====================
    const doorW = 1.18;
    const doorH = 2.08;
    const doorT = 0.09;
    const doorMidY = FY + doorH * 0.5;
    for (const sgn of [-1, 1]) {
      // Pivô na lateral da porta, aberta ~72° para fora (fiel à image-7.png!)
      const hx = sgn * DW;
      const hz = D + 0.04;
      const openAng = sgn * 1.24; // esquerda gira -71°, direita gira +71° abrindo para +Z
      // Ponto ao longo da largura local u ∈ [0..doorW] saindo do pivô para fora
      const dPt = (u, nOff = 0) => {
        const vx = -sgn * Math.cos(openAng);
        const vz = Math.sin(Math.abs(openAng));
        const nx = sgn * vz;
        const nz = -sgn * vx;
        return [hx + vx * u + nx * nOff, hz + vz * u + nz * nOff];
      };
      const yawD = sgn > 0 ? Math.PI - openAng : -openAng;
      const [dcx, dcz] = dPt(doorW * 0.5, 0);
      // Painel vermelho central da folha da porta
      obox(mbBase, dcx, doorMidY, dcz, doorW - 0.14, doorH - 0.14, doorT * 0.65, yawD, 0, redMain);
      // Moldura creme (topo, base, meio, esquerda, direita)
      obox(mbBase, dcx, FY + doorH - 0.06, dcz, doorW, 0.12, doorT, yawD, 0, cream);
      obox(mbBase, dcx, FY + 0.06, dcz, doorW, 0.12, doorT, yawD, 0, cream);
      obox(mbBase, dcx, doorMidY, dcz, doorW, 0.11, doorT + 0.01, yawD, 0, cream);
      const [h1x, h1z] = dPt(0.06, 0);
      const [h2x, h2z] = dPt(doorW - 0.06, 0);
      obox(mbBase, h1x, doorMidY, h1z, 0.12, doorH, doorT, yawD, 0, cream);
      obox(mbBase, h2x, doorMidY, h2z, 0.12, doorH, doorT, yawD, 0, cream);
      // Travessas diagonais creme (chevron/K igual à image-7.png!)
      const diagLen = Math.hypot(doorW - 0.22, doorH * 0.45);
      const diagAng = Math.atan2(doorH * 0.44, doorW - 0.22);
      obox(mbBase, dcx, FY + doorH * 0.74, dcz, diagLen, 0.095, doorT + 0.008, yawD, -sgn * diagAng, cream);
      obox(mbBase, dcx, FY + doorH * 0.26, dcz, diagLen, 0.095, doorT + 0.008, yawD, sgn * diagAng, cream);
      // 3 dobradiças pretas de ferro forjado no lado do pivô + alça curva preta na ponta
      for (const hy of [FY + 0.28, doorMidY, FY + doorH - 0.28]) {
        const [bx, bz] = dPt(0.11, 0);
        obox(mbBase, bx, hy, bz, 0.22, 0.07, doorT + 0.03, yawD, 0, ironCol, MAT.CAST_IRON);
      }
      const [kx, kz] = dPt(doorW - 0.10, 0);
      obox(mbBase, kx, doorMidY, kz, 0.06, 0.26, doorT + 0.09, yawD, 0, ironCol, MAT.CAST_IRON);
    }

    // ==================== 4. INTERIOR: POSTES, MÃOS-FRANCESAS, BAIAS BAIXAS, COCHOS E FENO ====================
    // Postes estruturais internos + mãos-francesas inclinadas nas duas paredes laterais
    for (const sx of [-1, 1]) {
      const px = sx * (W - T - 0.09);
      for (const pz of [-1.80, -0.60, 0.60, 1.80]) {
        box(mbBase, px - 0.08, FY, pz - 0.08, px + 0.08, WH, pz + 0.08, beamWood);
        // Mão-francesa diagonal subindo para a viga do beiral
        obox(mbBase, px - sx * 0.20, WH - 0.28, pz, 0.52, 0.08, 0.08, 0, sx * 0.78, beamWood);
      }
      // Viga longitudinal do beiral por dentro
      box(mbBase, px - 0.09, WH - 0.14, -D + T, px + 0.09, WH, D - T, beamWood);
    }

    // Baias baixas de madeira ripada correndo nos dois lados (corredor central 2.64 blocos livre!)
    const stallX = 1.32;
    const stallH = 0.84;
    for (const sx of [-1, 1]) {
      const fx = sx * stallX;
      // Cama de palha dourada macia dentro das baias
      box(mbBase, sx > 0 ? fx + 0.06 : -(W - T - 0.05), FY, -D + T + 0.10, sx > 0 ? W - T - 0.05 : fx - 0.06, FY + 0.045, 1.48, hayWarm);
      // Cerca frontal das baias (voltada para o corredor central) — altura baixa para ver todos os animais!
      box(mbBase, fx - 0.045, FY + stallH - 0.09, -D + T + 0.08, fx + 0.045, FY + stallH, 1.50, stallWood);
      box(mbBase, fx - 0.04, FY + 0.44, -D + T + 0.08, fx + 0.04, FY + 0.52, 1.50, stallWood);
      box(mbBase, fx - 0.04, FY + 0.14, -D + T + 0.08, fx + 0.04, FY + 0.22, 1.50, stallDark);
      // Ripas verticais baixas entre os postes das baias
      for (let rz = -D + T + 0.26; rz <= 1.38; rz += 0.26) {
        box(mbBase, fx - 0.03, FY + 0.04, rz - 0.04, fx + 0.03, FY + stallH - 0.06, rz + 0.04, stallDark);
      }
      // Postes principais + divisórias entre as 3 baias de cada lado
      for (const pz of [-1.95, -0.78, 0.36, 1.48]) {
        box(mbBase, fx - 0.075, FY, pz - 0.075, fx + 0.075, FY + stallH + 0.08, pz + 0.075, beamWood);
        if (pz > -1.8) {
          const xA = sx > 0 ? fx : -(W - T);
          const xB = sx > 0 ? W - T : fx;
          box(mbBase, xA, FY + 0.20, pz - 0.04, xB, FY + 0.30, pz + 0.04, stallDark);
          box(mbBase, xA, FY + 0.56, pz - 0.04, xB, FY + 0.66, pz + 0.04, stallWood);
        }
      }
      // Cocho de madeira cheio de feno dourado logo na entrada de cada lado (igual à image-7.png!)
      const tx0 = sx > 0 ? 1.50 : -2.48;
      const tx1 = sx > 0 ? 2.48 : -1.50;
      box(mbBase, tx0, FY, 1.58, tx1, FY + 0.44, 2.06, stallDark);
      box(mbBase, tx0 - 0.04, FY + 0.36, 1.54, tx1 + 0.04, FY + 0.46, 2.10, stallWood);
      box(mbBase, tx0 + 0.06, FY + 0.38, 1.62, tx1 - 0.06, FY + 0.62, 2.02, hayBright);
      box(mbBase, tx0 + 0.14, FY + 0.56, 1.68, tx1 - 0.14, FY + 0.70, 1.96, hayWarm);
    }

    // Fardos dourados de feno empilhados nos cantos do fundo (com cordões escuros)
    const addHayBale = (bx, by, bz, bw, bh, bd) => {
      box(mbBase, bx - bw * 0.5, by, bz - bd * 0.5, bx + bw * 0.5, by + bh, bz + bd * 0.5, hayBright);
      box(mbBase, bx - bw * 0.24, by - 0.005, bz - bd * 0.51, bx - bw * 0.19, by + bh + 0.005, bz + bd * 0.51, twineCol);
      box(mbBase, bx + bw * 0.19, by - 0.005, bz - bd * 0.51, bx + bw * 0.24, by + bh + 0.005, bz + bd * 0.51, twineCol);
    };
    addHayBale(-0.88, FY, -1.78, 0.74, 0.44, 0.52);
    addHayBale(-0.18, FY, -1.82, 0.62, 0.42, 0.48);
    addHayBale(-0.62, FY + 0.43, -1.80, 0.68, 0.42, 0.48);
    addHayBale(0.86, FY, -1.80, 0.70, 0.42, 0.50);

    // 2 Lanternas de ferro penduradas no corredor central
    for (const lz of [-0.90, 0.90]) {
      box(mbBase, -0.025, 2.12, lz - 0.025, 0.025, WH + 0.05, lz + 0.025, ironCol, MAT.CAST_IRON);
      box(mbBase, -0.11, 2.08, lz - 0.11, 0.11, 2.14, lz + 0.11, ironCol, MAT.CAST_IRON);
      box(mbBase, -0.085, 1.90, lz - 0.085, 0.085, 2.08, lz + 0.085, lanternGl, MAT.BRIGHT_SIGN);
      box(mbBase, -0.10, 1.86, lz - 0.10, 0.10, 1.90, lz + 0.10, ironCol, MAT.CAST_IRON);
    }

    // ==================== 5. TELHADO GAMBREL ESCALONADO + EMPENAS + SÓTÃO (mbRoof — cutaway na 3ª pessoa!) ====================
    const targetRoof = mbRoof || mbBase;
    const kneeX = 1.62, kneeY = 3.56;
    const eaveX = 2.34, eaveY = 2.48;
    const outX  = 3.16, outY  = 2.04;
    const peakY = 4.34;
    const roofZ0 = -D - 0.24, roofZ1 = D + 0.24;
    const roofLen = roofZ1 - roofZ0;

    // Empenas gambrel frontal (+Z) e traseira (-Z) — face externa vermelha + interna madeira escura
    const buildGable = (zFace, isFront) => {
      const zOut = isFront ? zFace : zFace - T;
      const zIn  = isFront ? zFace - T : zFace;
      const pushGableFace = (zPos, col, flip) => {
        const vL0 = pt(-W, WH, zPos), vR0 = pt(W, WH, zPos);
        const vL1 = pt(-eaveX, eaveY, zPos), vR1 = pt(eaveX, eaveY, zPos);
        const vL2 = pt(-kneeX, kneeY, zPos), vR2 = pt(kneeX, kneeY, zPos);
        const vPk = pt(0, peakY, zPos);
        const tri = (a, b, c) => (flip ? pushTriRaw(targetRoof, a, c, b, col) : pushTriRaw(targetRoof, a, b, c, col));
        // Faixa inferior do beiral até eaveY
        tri(vL0, vR0, vR1); tri(vL0, vR1, vL1);
        // Trapézio médio de eaveY até kneeY
        tri(vL1, vR1, vR2); tri(vL1, vR2, vL2);
        // Triângulo superior de kneeY até o pico
        tri(vL2, vR2, vPk);
      };
      pushGableFace(zOut, redMain, !isFront);
      pushGableFace(zIn, innerWood, isFront);
    };
    buildGable(D, true);
    buildGable(-D + T, false);

    // Detalhes da empena frontal: portinhola do sótão em X + janela superior com frontão triangular!
    const zFg = D + 0.03;
    // Painel X-brace do sótão logo acima da verga
    box(targetRoof, -0.72, 2.36, zFg - 0.03, 0.72, 3.04, zFg + 0.02, redRib);
    box(targetRoof, -0.74, 2.34, zFg, 0.74, 2.44, zFg + 0.08, cream);
    box(targetRoof, -0.74, 2.96, zFg, 0.74, 3.06, zFg + 0.08, cream);
    box(targetRoof, -0.74, 2.34, zFg, -0.64, 3.06, zFg + 0.08, cream);
    box(targetRoof, 0.64, 2.34, zFg, 0.74, 3.06, zFg + 0.08, cream);
    obox(targetRoof, 0, 2.70, zFg + 0.04, 1.48, 0.095, 0.075, 0, 0.42, cream);
    obox(targetRoof, 0, 2.70, zFg + 0.04, 1.48, 0.095, 0.075, 0, -0.42, cream);

    // Janela superior do sótão (4 vidraças + frontão triangular creme)
    box(targetRoof, -0.46, 3.16, zFg - 0.02, 0.46, 3.90, zFg + 0.04, glassDark, MAT.GLASS_WINDOW);
    box(targetRoof, -0.52, 3.12, zFg, 0.52, 3.22, zFg + 0.09, cream);
    box(targetRoof, -0.52, 3.84, zFg, 0.52, 3.94, zFg + 0.09, cream);
    box(targetRoof, -0.52, 3.12, zFg, -0.42, 3.94, zFg + 0.09, cream);
    box(targetRoof, 0.42, 3.12, zFg, 0.52, 3.94, zFg + 0.09, cream);
    box(targetRoof, -0.03, 3.16, zFg + 0.02, 0.03, 3.90, zFg + 0.07, creamShad);
    box(targetRoof, -0.46, 3.50, zFg + 0.02, 0.46, 3.56, zFg + 0.07, creamShad);
    // Frontão triangular da janela superior + suporte de roldana no pico
    pushTriRaw(targetRoof, pt(-0.52, 3.92, zFg + 0.08), pt(0.52, 3.92, zFg + 0.08), pt(0, 4.10, zFg + 0.08), cream);
    box(targetRoof, -0.08, 4.10, zFg - 0.02, 0.08, 4.26, zFg + 0.16, creamShad);

    // Janela do sótão traseiro
    const zBg = -D - 0.03;
    box(targetRoof, -0.36, 3.16, zBg - 0.03, 0.36, 3.82, zBg + 0.02, glassDark, MAT.GLASS_WINDOW);
    box(targetRoof, -0.42, 3.12, zBg - 0.07, 0.42, 3.20, zBg + 0.01, cream);
    box(targetRoof, -0.42, 3.76, zBg - 0.07, 0.42, 3.84, zBg + 0.01, cream);
    box(targetRoof, -0.42, 3.12, zBg - 0.07, -0.34, 3.84, zBg + 0.01, cream);
    box(targetRoof, 0.34, 3.12, zBg - 0.07, 0.42, 3.84, zBg + 0.01, cream);

    // Rampas do telhado Gambrel (3 segmentos de cada lado) com fileiras escalonadas de telhas escuras + moldura creme!
    const slopes = [
      { xA: outX, yA: outY, xB: eaveX, yB: eaveY, rows: 2 },   // beiral lateral flare
      { xA: eaveX, yA: eaveY, xB: kneeX, yB: kneeY, rows: 5 }, // rampa íngreme inferior
      { xA: kneeX, yA: kneeY, xB: 0.0, yB: peakY, rows: 4 }    // rampa suave superior
    ];
    for (const sgn of [-1, 1]) {
      for (const sl of slopes) {
        const ax = sgn * sl.xA, ay = sl.yA;
        const bx = sgn * sl.xB, by = sl.yB;
        const dx = bx - ax, dy = by - ay;
        const segLen = Math.hypot(dx, dy);
        const ang = Math.atan2(dy, dx);
        const mx = (ax + bx) * 0.5, my = (ay + by) * 0.5;
        // Forro interno do telhado (madeira quente vista por dentro em 1ª pessoa!)
        obox(targetRoof, mx, my - 0.05, 0, segLen + 0.06, 0.09, roofLen - 0.14, 0, ang, innerWood);
        // Fileiras de telhas escuras escalonadas por cima
        for (let r = 0; r < sl.rows; r++) {
          const t0 = r / sl.rows;
          const t1 = (r + 1) / sl.rows;
          const tm = (t0 + t1) * 0.5;
          const rx = ax + dx * tm;
          const ry = ay + dy * tm + 0.045;
          const stepLen = segLen / sl.rows + 0.05;
          const col = r % 2 === 0 ? roofA : roofB;
          obox(targetRoof, rx, ry, 0, stepLen, 0.075, roofLen + 0.02, 0, ang - sgn * 0.04, col, MAT.ROOF_THATCH);
        }
        // Moldura creme acompanhando exatamente o contorno gambrel na frente e atrás!
        obox(targetRoof, mx, my - 0.02, roofZ1 - 0.03, segLen + 0.12, 0.15, 0.12, 0, ang, cream);
        obox(targetRoof, mx, my - 0.02, roofZ0 + 0.03, segLen + 0.12, 0.15, 0.12, 0, ang, cream);
      }
      // Caibros de madeira internos expostos sob o teto (visíveis olhando para cima em 1ª pessoa!)
      for (const rz of [-1.80, -0.60, 0.60, 1.80]) {
        const dx1 = sgn * (kneeX - eaveX), dy1 = kneeY - eaveY;
        obox(targetRoof, sgn * (eaveX + kneeX) * 0.5, (eaveY + kneeY) * 0.5 - 0.14, rz, Math.hypot(dx1, dy1), 0.11, 0.11, 0, Math.atan2(dy1, dx1), beamWood);
        const dx2 = -sgn * kneeX, dy2 = peakY - kneeY;
        obox(targetRoof, sgn * kneeX * 0.5, (kneeY + peakY) * 0.5 - 0.14, rz, Math.hypot(dx2, dy2), 0.11, 0.11, 0, Math.atan2(dy2, dx2), beamWood);
      }
    }
    // Cumeeira escura no topo do telhado + viga central interna
    box(targetRoof, -0.11, peakY - 0.04, roofZ0 - 0.02, 0.11, peakY + 0.11, roofZ1 + 0.02, roofB, MAT.ROOF_THATCH);
    box(targetRoof, -0.09, peakY - 0.24, -D + T, 0.09, peakY - 0.08, D - T, beamWood);

    return true;
  }

  // Interior 3D aconchegante de cada construção rural (piso, forro de paredes, batente da porta, lanterna e mobiliário temático)
  function appendBuildingInterior(mb, modelName, ox, oy, oz, scale, rotY) {
    const spec = WORLD.BUILDING_INTERIORS && WORLD.BUILDING_INTERIORS[modelName];
    if (!spec) return false;
    const box = (x0, y0, z0, x1, y1, z1, col, mat = MAT.ROUGH_WOOD) =>
      pushLocalBuildingBox(mb, ox, oy, oz, scale, rotY, x0, y0, z0, x1, y1, z1, col, mat);

    const theme = spec.theme;
    const isStone = theme === 'windmill' || theme === 'silo';
    const wallCol = theme === 'coop'
      ? [0.78, 0.62, 0.40]
      : theme === 'windmill'
        ? [0.76, 0.72, 0.64]
        : theme === 'silo' || theme === 'silo_house'
          ? [0.66, 0.48, 0.34]
          : [0.68, 0.50, 0.34];
    const outerFillCol = (theme === 'barn' || theme === 'big_barn' || theme === 'open_barn' || theme === 'silo')
      ? [0.60, 0.29, 0.25]
      : theme === 'windmill'
        ? [0.70, 0.66, 0.58]
        : theme === 'silo_house'
          ? [0.84, 0.80, 0.72]
          : [0.66, 0.33, 0.28];
    const floorCol = isStone ? [0.54, 0.52, 0.48] : [0.56, 0.39, 0.24];
    const trimCol = [0.40, 0.25, 0.14];
    const hayCol = [0.88, 0.74, 0.30];
    const hayDark = [0.76, 0.60, 0.22];
    const sackCol = [0.80, 0.71, 0.52];
    const woodDark = [0.46, 0.29, 0.16];
    const woodMid = [0.62, 0.43, 0.25];
    const lanternGlow = [1.0, 0.88, 0.48];
    const ironCol = [0.24, 0.25, 0.28];

    // 1. Piso sólido cobrindo cada cômodo + soleira da porta
    for (const r of spec.rooms) {
      box(r.x0 - 0.08, 0.0, r.z0 - 0.08, r.x1 + 0.08, spec.floorY, r.z1 + 0.08, floorCol, isStone ? MAT.STONE_MASONRY : MAT.ROUGH_WOOD);
      // Tábuas sutis de madeira no chão
      if (!isStone) {
        const planks = Math.max(3, Math.round((r.z1 - r.z0) * 1.4));
        const dz = (r.z1 - r.z0) / planks;
        for (let i = 1; i < planks; i++) {
          const pz = r.z0 + i * dz;
          box(r.x0, spec.floorY, pz - 0.02, r.x1, spec.floorY + 0.012, pz + 0.02, woodDark);
        }
      }
    }

    // 2. Paredes perimetrais sólidas (visíveis por dentro e preenchendo eventuais frestas da porta recortada)
    for (const w of spec.walls) {
      // Lado interno acolhedor (ligeiramente recuado do lado externo Quaternius)
      const isFront = spec.doors.some((d) => Math.abs((w.z0 + w.z1) * 0.5 - d.z) < 0.35);
      box(w.x0, 0.02, w.z0, w.x1, spec.wallH, w.z1, isFront ? outerFillCol : wallCol, isStone ? MAT.STONE_MASONRY : MAT.ROUGH_WOOD);
      // Rodapé de madeira escuro por dentro
      box(w.x0 + 0.02, spec.floorY, w.z0 + 0.02, w.x1 - 0.02, spec.floorY + 0.24, w.z1 - 0.02, trimCol);
    }

    // 3. Batente completo de madeira em volta de cada porta aberta
    for (const d of spec.doors) {
      const jt = 0.14;
      const zA = d.z - 0.22;
      const zB = d.z + 0.22;
      box(d.x - d.halfW - jt, 0.02, zA, d.x - d.halfW + 0.03, d.maxY + 0.14, zB, trimCol);
      box(d.x + d.halfW - 0.03, 0.02, zA, d.x + d.halfW + jt, d.maxY + 0.14, zB, trimCol);
      box(d.x - d.halfW - jt, d.maxY - 0.04, zA - 0.04, d.x + d.halfW + jt, d.maxY + 0.18, zB + 0.04, trimCol);
      box(d.x - d.halfW, 0.0, zA, d.x + d.halfW, spec.floorY + 0.015, zB, woodMid);
    }

    // 4. Lanterna pendurada no teto (ilumina o interior aconchegante)
    if (spec.light) {
      const lx = spec.light.x, ly = spec.light.y, lz = spec.light.z;
      box(lx - 0.03, ly + 0.16, lz - 0.03, lx + 0.03, spec.wallH + 0.08, lz + 0.03, ironCol, MAT.CAST_IRON);
      box(lx - 0.13, ly + 0.12, lz - 0.13, lx + 0.13, ly + 0.18, lz + 0.13, ironCol, MAT.CAST_IRON);
      box(lx - 0.10, ly - 0.06, lz - 0.10, lx + 0.10, ly + 0.12, lz + 0.10, lanternGlow, MAT.BRIGHT_SIGN);
      box(lx - 0.12, ly - 0.10, lz - 0.12, lx + 0.12, ly - 0.06, lz + 0.12, ironCol, MAT.CAST_IRON);
    }

    // 5. Mobiliário e detalhes temáticos de cada tipo de construção
    const fy = spec.floorY;
    if (theme === 'barn' || theme === 'big_barn') {
      const r = spec.room;
      // Divisórias de baias nas laterais + cama de palha
      const stallD = theme === 'big_barn' ? 1.15 : 0.82;
      box(r.x0 + 0.08, fy, r.z0 + 0.25, r.x0 + stallD, fy + 0.06, r.z1 - 0.55, hayCol);
      box(r.x1 - stallD, fy, r.z0 + 0.25, r.x1 - 0.08, fy + 0.06, r.z1 - 0.55, hayCol);
      for (const zDiv of [r.z0 + (r.z1 - r.z0) * 0.35, r.z0 + (r.z1 - r.z0) * 0.68]) {
        box(r.x0 + 0.05, fy, zDiv - 0.06, r.x0 + stallD, fy + 0.92, zDiv + 0.06, woodMid);
        box(r.x1 - stallD, fy, zDiv - 0.06, r.x1 - 0.05, fy + 0.92, zDiv + 0.06, woodMid);
      }
      // Cocho de feno no fundo
      box(r.x0 + 0.95, fy, r.z0 + 0.12, r.x1 - 0.95, fy + 0.48, r.z0 + 0.58, woodDark);
      box(r.x0 + 1.04, fy + 0.34, r.z0 + 0.18, r.x1 - 1.04, fy + 0.62, r.z0 + 0.52, hayCol);
      // Fardos de feno empilhados nos cantos do fundo
      box(r.x0 + 0.14, fy, r.z0 + 0.14, r.x0 + 0.88, fy + 0.52, r.z0 + 0.78, hayCol);
      box(r.x0 + 0.20, fy + 0.52, r.z0 + 0.18, r.x0 + 0.82, fy + 0.96, r.z0 + 0.72, hayDark);
      box(r.x1 - 0.88, fy, r.z0 + 0.14, r.x1 - 0.14, fy + 0.52, r.z0 + 0.78, hayCol);
      // Escada de madeira para o sótão
      const ladX = r.x1 - 0.52;
      box(ladX - 0.28, fy, r.z1 - 0.36, ladX - 0.20, spec.wallH - 0.08, r.z1 - 0.28, trimCol);
      box(ladX + 0.20, fy, r.z1 - 0.36, ladX + 0.28, spec.wallH - 0.08, r.z1 - 0.28, trimCol);
      for (let ry = fy + 0.36; ry < spec.wallH - 0.2; ry += 0.38) {
        box(ladX - 0.22, ry, r.z1 - 0.35, ladX + 0.22, ry + 0.07, r.z1 - 0.29, woodMid);
      }
      // Balde de leite + banquinho perto da entrada
      box(r.x0 + 0.25, fy, r.z1 - 0.55, r.x0 + 0.55, fy + 0.36, r.z1 - 0.25, [0.76, 0.79, 0.84], MAT.METAL_TOOL);
    } else if (theme === 'open_barn') {
      const r = spec.room;
      // Pilha de fardos de feno na lateral oeste
      box(r.x0 + 0.14, fy, -1.25, r.x0 + 0.96, fy + 0.54, -0.35, hayCol);
      box(r.x0 + 0.14, fy, -0.25, r.x0 + 0.96, fy + 0.54, 0.65, hayDark);
      box(r.x0 + 0.20, fy + 0.54, -0.90, r.x0 + 0.90, fy + 1.02, 0.15, hayCol);
      // Bancada de ferramentas na lateral leste
      box(r.x1 - 0.85, fy, -0.95, r.x1 - 0.14, fy + 0.78, 0.85, woodMid);
      box(r.x1 - 0.72, fy + 0.78, -0.55, r.x1 - 0.28, fy + 1.05, -0.05, sackCol);
      box(r.x1 - 0.68, fy + 0.78, 0.15, r.x1 - 0.26, fy + 1.02, 0.58, woodDark);
    } else if (theme === 'coop') {
      const r = spec.room;
      // Camada de palha fofinha no centro
      box(r.x0 + 0.12, fy, r.z0 + 0.16, r.x1 - 0.12, fy + 0.04, r.z1 - 0.12, hayCol);
      // 3 caixas de ninho no fundo com ovinhos brancos
      for (let i = 0; i < 3; i++) {
        const nx0 = r.x0 + 0.10 + i * 0.47;
        const nx1 = nx0 + 0.42;
        box(nx0, fy, r.z0 + 0.06, nx1, fy + 0.28, r.z0 + 0.36, woodMid);
        box(nx0 + 0.05, fy + 0.22, r.z0 + 0.10, nx1 - 0.05, fy + 0.31, r.z0 + 0.32, hayDark);
        box((nx0 + nx1) * 0.5 - 0.05, fy + 0.30, r.z0 + 0.17, (nx0 + nx1) * 0.5 + 0.05, fy + 0.39, r.z0 + 0.26, [0.98, 0.96, 0.90], MAT.CLAY_POT);
      }
      // Poleiros na parede oeste e comedouro na parede leste
      box(r.x0 + 0.06, fy + 0.36, -0.35, r.x0 + 0.24, fy + 0.42, 0.32, trimCol);
      box(r.x0 + 0.06, fy + 0.64, -0.35, r.x0 + 0.24, fy + 0.70, 0.32, trimCol);
      box(r.x1 - 0.26, fy, -0.25, r.x1 - 0.08, fy + 0.18, 0.28, woodDark);
      box(r.x1 - 0.23, fy + 0.15, -0.20, r.x1 - 0.11, fy + 0.22, 0.23, hayCol);
    } else if (theme === 'windmill') {
      const r = spec.room;
      // Eixo central do moinho + pedra de moagem giratória (visual) + funil de grãos
      box(-0.22, fy, -0.22, 0.22, spec.wallH, 0.22, trimCol);
      box(-0.68, fy, -0.68, 0.68, fy + 0.34, 0.68, [0.66, 0.64, 0.60], MAT.STONE_MASONRY);
      box(-0.52, fy + 0.34, -0.52, 0.52, fy + 0.56, 0.52, [0.76, 0.74, 0.70], MAT.STONE_MASONRY);
      box(-0.34, fy + 0.56, -0.34, 0.34, fy + 0.88, 0.34, woodMid);
      box(-0.28, fy + 0.85, -0.28, 0.28, fy + 0.94, 0.28, hayCol);
      // Sacos de farinha e barris de trigo nos cantos
      box(r.x0 + 0.14, fy, r.z0 + 0.14, r.x0 + 0.62, fy + 0.55, r.z0 + 0.62, sackCol);
      box(r.x0 + 0.20, fy + 0.55, r.z0 + 0.18, r.x0 + 0.58, fy + 0.96, r.z0 + 0.56, [0.88, 0.82, 0.66]);
      box(r.x1 - 0.62, fy, r.z0 + 0.14, r.x1 - 0.14, fy + 0.68, r.z0 + 0.62, woodDark);
      box(r.x1 - 0.56, fy + 0.65, r.z0 + 0.20, r.x1 - 0.20, fy + 0.74, r.z0 + 0.56, [0.95, 0.92, 0.84]);
    } else if (theme === 'silo_house' || theme === 'silo') {
      const r = theme === 'silo_house' ? spec.rooms[1] : spec.room;
      // Grande monte dourado de feno/grãos no fundo do silo + sacos de grãos
      box(r.x0 + 0.25, fy, r.z0 + 0.12, r.x1 - 0.16, fy + 0.62, r.z0 + 0.88, hayCol);
      box(r.x0 + 0.52, fy + 0.62, r.z0 + 0.18, r.x1 - 0.26, fy + 1.12, r.z0 + 0.72, hayDark);
      box(r.x0 + 0.85, fy + 1.12, r.z0 + 0.24, r.x1 - 0.42, fy + 1.48, r.z0 + 0.58, hayCol);
      // Barris e sacos na lateral
      box(r.x1 - 0.60, fy, r.z1 - 0.60, r.x1 - 0.14, fy + 0.62, r.z1 - 0.16, woodDark);
      box(r.x0 + 0.16, fy, r.z1 - 0.56, r.x0 + 0.58, fy + 0.46, r.z1 - 0.16, sackCol);
      if (theme === 'silo_house') {
        // Bancada com ferramentas e sacos no paiol branco
        const p = spec.rooms[0];
        box(p.x0 + 0.12, fy, p.z0 + 0.10, p.x0 + 0.92, fy + 0.52, p.z0 + 0.48, woodMid);
        box(p.x0 + 0.22, fy + 0.52, p.z0 + 0.14, p.x0 + 0.62, fy + 0.82, p.z0 + 0.44, sackCol);
      }
    }
    return true;
  }

  function appendAnimalModel(mb, species, scale = 1, ox = 0, oy = 0, oz = 0, rotY = 0) {
    if (!ANIMAL_MODELS || !ANIMAL_MODELS[species]) return false;
    const def = ANIMAL_MODELS[species];
    const verts = def.v;
    const norms = def.n;
    const cols = def.c;
    const tris = def.t;
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    const wUv = [0.01, 0.01];
    mb.setMat(MAT.MATTE_FABRIC);
    for (let k = 0; k < tris.length; k += 3) {
      const i0 = tris[k] * 3;
      const i1 = tris[k + 1] * 3;
      const i2 = tris[k + 2] * 3;
      const pt = (i) => {
        const lx = verts[i] * scale, ly = verts[i + 1] * scale, lz = verts[i + 2] * scale;
        return [lx * c - lz * s + ox, ly + oy, lx * s + lz * c + oz];
      };
      const nm = (i) => [norms[i] * c - norms[i + 2] * s, norms[i + 1], norms[i] * s + norms[i + 2] * c];
      const cl = (i) => [cols[i], cols[i + 1], cols[i + 2]];
      mb.pushTriCustomNorms(
        pt(i0), pt(i1), pt(i2),
        nm(i0), nm(i1), nm(i2),
        wUv, wUv, wUv,
        cl(i0), cl(i1), cl(i2)
      );
    }
    return true;
  }

  // -------------------- KENNEY FOOD KIT (CC0): colheitas, pratos e utensílios --------------------
  // Cores por vértice já vêm assadas do colormap (scripts/build_food_models.py).
  function isLeafGreen(col) {
    return col[1] > col[0] + 0.15 && col[1] > col[2] + 0.05;
  }

  // Encaixa um modelo do kit com a base no chão (y=0) e centro em x/z.
  // opts: fit (maior dimensão final) ou scale, x/y/z, rotY, mat,
  //       tint (multiplica todas as cores), recolor (pinta só o que não é folha verde, preservando o sombreado)
  function appendFoodModel(mb, name, opts = {}) {
    const def = FOOD_MODELS && FOOD_MODELS.models ? FOOD_MODELS.models[name] : null;
    if (!def) return false;
    const lo = def.min;
    const hi = def.max;
    const maxDim = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
    const scale = typeof opts.scale === 'number' ? opts.scale : (opts.fit ? opts.fit / maxDim : 1);
    const cx = (lo[0] + hi[0]) * 0.5;
    const cz = (lo[2] + hi[2]) * 0.5;
    const ox = opts.x || 0, oy = opts.y || 0, oz = opts.z || 0;
    const rotY = opts.rotY || 0;
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    const tint = opts.tint || null;
    const recolor = opts.recolor || null;

    const colCache = new Map();
    const colorOf = (ci) => {
      let col = colCache.get(ci);
      if (col) return col;
      col = FOOD_MODELS.palette[ci] || [0.8, 0.8, 0.8];
      if (recolor && !isLeafGreen(col)) {
        const k = (0.3 * col[0] + 0.59 * col[1] + 0.11 * col[2]) / 0.8;
        col = [recolor[0] * k, recolor[1] * k, recolor[2] * k];
      }
      if (tint) col = [col[0] * tint[0], col[1] * tint[1], col[2] * tint[2]];
      col = [Math.min(1, col[0]), Math.min(1, col[1]), Math.min(1, col[2])];
      colCache.set(ci, col);
      return col;
    };

    const v = def.v, n = def.n, ci = def.c, t = def.t;
    const wUv = [0.01, 0.01];
    const pt = (i) => {
      const lx = (v[i * 3] - cx) * scale;
      const ly = (v[i * 3 + 1] - lo[1]) * scale;
      const lz = (v[i * 3 + 2] - cz) * scale;
      return [lx * c - lz * s + ox, ly + oy, lx * s + lz * c + oz];
    };
    const nm = (i) => [n[i * 3] * c - n[i * 3 + 2] * s, n[i * 3 + 1], n[i * 3] * s + n[i * 3 + 2] * c];
    mb.setMat(opts.mat || MAT.GLOSSY_FRUIT);
    for (let k = 0; k < t.length; k += 3) {
      const a = t[k], b = t[k + 1], d = t[k + 2];
      mb.pushTriCustomNorms(pt(a), pt(b), pt(d), nm(a), nm(b), nm(d), wUv, wUv, wUv, colorOf(ci[a]), colorOf(ci[b]), colorOf(ci[d]));
    }
    return true;
  }

  // Item do jogo -> modelo(s) do Food Kit (mão em 1ª pessoa e Estúdio 3D).
  // fit = tamanho de exibição (mundo); na mão em 1ª pessoa tudo é multiplicado por FOOD_HAND_SCALE.
  const FOOD_HAND_SCALE = 0.55;
  const FOOD_ITEM_MODELS = {
    pumpkin: [{ model: 'pumpkin', fit: 0.30 }],
    corn: [{ model: 'corn', fit: 0.28 }],
    strawberry: [{ model: 'strawberry', fit: 0.20 }],
    melon: [{ model: 'watermelon', fit: 0.27 }],
    parsnip: [{ model: 'radish', fit: 0.32, recolor: hexToRgb(CROPS.parsnip.color) }],
    winter_root: [{ model: 'beet', fit: 0.30, recolor: hexToRgb(CROPS.winter_root.color) }],
    cranberry: [{ model: 'cherries', fit: 0.22 }],
    wild_berry: [{ model: 'grapes', fit: 0.26 }],
    sardine: [{ model: 'fish', fit: 0.30, tint: [1.0, 1.02, 1.08] }],
    trout: [{ model: 'fish', fit: 0.32, tint: [1.32, 1.12, 0.98] }],
    catfish: [{ model: 'fish', fit: 0.34, tint: [1.08, 0.94, 0.66] }],
    golden_carp: [{ model: 'fish', fit: 0.32, tint: [2.3, 1.75, 0.5] }],
    coffee: [{ model: 'cup-coffee', fit: 0.20 }],
    berry_pie: [{ model: 'pie', fit: 0.30, mat: MAT.STRAW_WOVEN }],
    pumpkin_pie: [{ model: 'mincemeat-pie', fit: 0.30, mat: MAT.STRAW_WOVEN }],
    veggie_soup: [{ model: 'bowl-soup', fit: 0.28 }],
    mushroom_stew: [{ model: 'bowl-broth', fit: 0.28 }],
    corn_bread: [{ model: 'loaf', fit: 0.26, mat: MAT.STRAW_WOVEN, tint: [1.12, 1.08, 0.82] }],
    roasted_fish: [
      { model: 'plate', fit: 0.32 },
      { model: 'fish', fit: 0.24, y: 0.032, rotY: Math.PI / 2, tint: [1.9, 1.2, 0.55] }
    ],
    // Rancho: produtos e pratos com ovo/leite
    egg: [{ model: 'egg', fit: 0.13 }],
    duck_egg: [{ model: 'egg', fit: 0.155, tint: [0.92, 1.0, 1.04] }],
    milk: [{ model: 'carton', fit: 0.24 }],
    cheese: [{ model: 'cheese', fit: 0.26 }],
    wheat_flour: [{ model: 'bag', fit: 0.24, recolor: [0.97, 0.95, 0.90] }],
    sugar: [{ model: 'bag-flat', fit: 0.26, recolor: [1.0, 1.0, 1.0] }],
    fried_egg: [{ model: 'plate', fit: 0.30 }, { model: 'egg-cooked', fit: 0.19, y: 0.026 }],
    omelette: [{ model: 'plate', fit: 0.32 }, { model: 'egg-cooked', fit: 0.24, y: 0.026, tint: [1.0, 0.92, 0.55] }],
    truffle_omelette: [{ model: 'plate', fit: 0.32 }, { model: 'egg-cooked', fit: 0.24, y: 0.026, tint: [0.92, 0.80, 0.48] }],
    pancakes: [{ model: 'pancakes', fit: 0.28 }],
    pudding: [{ model: 'pudding', fit: 0.22 }],
    corn_cake: [{ model: 'cake', fit: 0.28, tint: [1.12, 1.0, 0.62] }],
    doce_de_abobora: [{ model: 'pudding', fit: 0.22, tint: [1.25, 0.72, 0.32] }],
    moqueca: [{ model: 'pot-stew', fit: 0.28, tint: [1.2, 0.78, 0.5] }],
    cha_luminoso: [{ model: 'cup-coffee', fit: 0.2, tint: [0.55, 1.15, 1.3] }],
    pao_de_queijo: [
      { model: 'plate', fit: 0.30 },
      { model: 'loaf-round', fit: 0.10, x: -0.055, y: 0.02, z: 0.02, mat: MAT.STRAW_WOVEN, tint: [1.25, 1.12, 0.7] },
      { model: 'loaf-round', fit: 0.10, x: 0.055, y: 0.02, z: 0.03, rotY: 1.2, mat: MAT.STRAW_WOVEN, tint: [1.25, 1.12, 0.7] },
      { model: 'loaf-round', fit: 0.10, x: 0.0, y: 0.02, z: -0.055, rotY: 2.3, mat: MAT.STRAW_WOVEN, tint: [1.25, 1.12, 0.7] }
    ]
  };

  function appendFoodItem(mb, itemId, scaleMul = 1, ox = 0, oy = 0, oz = 0, rotY = 0) {
    const parts = FOOD_ITEM_MODELS[itemId];
    if (!parts) return false;
    let ok = false;
    const c = Math.cos(rotY), s = Math.sin(rotY);
    for (const p of parts) {
      const lx = (p.x || 0) * scaleMul, lz = (p.z || 0) * scaleMul;
      ok = appendFoodModel(mb, p.model, {
        fit: p.fit * scaleMul,
        x: lx * c - lz * s + ox,
        y: (p.y || 0) * scaleMul + oy,
        z: lx * s + lz * c + oz,
        rotY: (p.rotY || 0) + rotY,
        tint: p.tint,
        recolor: p.recolor,
        mat: p.mat
      }) || ok;
    }
    return ok;
  }

  function buildIsolatedAssetBuilder(assetId) {
    const mb = new MeshBuilder();

    if (assetId === 'oak_tree') return buildTreeSpeciesBuilder(0);

    if (assetId === 'farmer') {
      mb.setMat(MAT.ROUGH_LEATHER);
      mb.addBox(-0.13, 0.07, 0.02, 0.14, 0.14, 0.19, [0.32, 0.19, 0.10]);
      mb.addBox(0.13, 0.07, 0.02, 0.14, 0.14, 0.19, [0.32, 0.19, 0.10]);
      mb.setMat(MAT.MATTE_FABRIC);
      mb.addBox(-0.12, 0.25, 0, 0.13, 0.24, 0.13, [0.22, 0.35, 0.58]);
      mb.addBox(0.12, 0.25, 0, 0.13, 0.24, 0.13, [0.22, 0.35, 0.58]);
      mb.addBox(0, 0.50, 0, 0.36, 0.36, 0.22, [0.78, 0.32, 0.23]);
      mb.addBox(0, 0.66, 0.02, 0.28, 0.07, 0.24, [0.88, 0.72, 0.32]); // Lenço dourado no pescoço
      mb.setMat(MAT.ROUGH_LEATHER);
      mb.addBox(0, 0.50, -0.16, 0.26, 0.28, 0.12, [0.46, 0.28, 0.14]); // Mochila camponesa
      mb.addBox(0, 0.36, 0, 0.38, 0.07, 0.24, [0.34, 0.20, 0.10]);
      mb.setMat(MAT.BRUSHED_COPPER);
      mb.addBox(0, 0.36, 0.125, 0.08, 0.06, 0.03, [0.94, 0.76, 0.28]);
      mb.setMat(MAT.MATTE_FABRIC);
      mb.addBox(-0.27, 0.52, 0, 0.13, 0.26, 0.12, [0.78, 0.32, 0.23]);
      mb.addBox(0.27, 0.52, 0, 0.13, 0.26, 0.12, [0.78, 0.32, 0.23]);
      mb.setMat(MAT.SKIN_SOFT);
      mb.addSphere(-0.30, 0.37, 0, 0.065, 0.065, 0.065, 5, 8, [0.96, 0.79, 0.64]);
      mb.addSphere(0.30, 0.37, 0, 0.065, 0.065, 0.065, 5, 8, [0.96, 0.79, 0.64]);
      mb.addSphere(0, 0.82, 0, 0.19, 0.19, 0.19, 7, 12, [0.96, 0.79, 0.64]);
      mb.setMat(MAT.ROUGH_WOOD);
      mb.addSphere(0, 0.86, -0.02, 0.205, 0.16, 0.205, 6, 10, [0.33, 0.19, 0.09]);
      mb.setMat(MAT.STRAW_WOVEN);
      mb.addCone(0, 0.94, 0, 0.36, 0.35, 0.045, 14, [0.90, 0.73, 0.36]);
      mb.addCone(0, 0.97, 0, 0.20, 0.14, 0.17, 14, [0.90, 0.73, 0.36]);
      mb.setMat(MAT.MATTE_FABRIC);
      mb.addCone(0, 0.97, 0, 0.205, 0.195, 0.04, 14, [0.74, 0.24, 0.18]);
      return mb;
    }

    if (assetId === 'farmhouse') {
      mb.setMat(MAT.ROUGH_STONE);
      mb.addBox(0, 0.11, 0, 2.28, 0.22, 1.88, [0.56, 0.54, 0.50]);
      mb.setMat(MAT.PLASTER_WALL);
      mb.addBox(0, 0.72, 0, 2.08, 1.04, 1.68, [0.95, 0.88, 0.74]);
      // Vigas enxaimel medievais em relevo 3D
      mb.setMat(MAT.ROUGH_WOOD);
      for (const sx of [-1.04, 1.04]) {
        for (const sz of [-0.84, 0.84]) mb.addBox(sx, 0.72, sz, 0.10, 1.08, 0.10, [0.36, 0.21, 0.11]);
      }
      mb.addBox(0, 1.20, 0.85, 2.14, 0.09, 0.07, [0.36, 0.21, 0.11]);
      mb.addBox(0, 0.46, 0.86, 0.42, 0.76, 0.07, [0.50, 0.29, 0.14]);
      mb.setMat(MAT.GLAZED_GLASS);
      mb.addBox(-0.64, 0.72, 0.86, 0.36, 0.34, 0.05, [0.98, 0.84, 0.48]);
      mb.addBox(0.64, 0.72, 0.86, 0.36, 0.34, 0.05, [0.98, 0.84, 0.48]);
      mb.setMat(MAT.TERRACOTTA);
      mb.addStorybookRoof(0, 1.22, 0, 2.48, 0.98, 2.08, [0.74, 0.30, 0.21], [0.93, 0.85, 0.70], [0.36, 0.21, 0.11]);
      mb.setMat(MAT.ROUGH_STONE);
      mb.addBox(0.72, 1.82, -0.35, 0.36, 0.88, 0.36, [0.58, 0.52, 0.48]);
      return mb;
    }

    if (assetId === 'well') {
      mb.setMat(MAT.ROUGH_STONE);
      // Pedras individuais empilhadas em anel 3D para visual artesanal
      for (let ring = 0; ring < 3; ring++) {
        const segs = 10;
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * Math.PI * 2 + ring * 0.31;
          const col = (i + ring) % 3 === 0 ? [0.48, 0.54, 0.44] : [0.58, 0.56, 0.53];
          mb.addSphere(Math.cos(a) * 0.43, 0.10 + ring * 0.16, Math.sin(a) * 0.43, 0.15, 0.10, 0.15, 4, 6, col);
        }
      }
      mb.setMat(MAT.GLAZED_GLASS);
      mb.addCone(0, 0.46, 0, 0.36, 0.36, 0.02, 12, [0.22, 0.56, 0.82]);
      mb.setMat(MAT.ROUGH_WOOD);
      mb.addBox(-0.38, 0.82, 0, 0.10, 0.78, 0.10, [0.42, 0.25, 0.12]);
      mb.addBox(0.38, 0.82, 0, 0.10, 0.78, 0.10, [0.42, 0.25, 0.12]);
      mb.addBox(0, 0.90, 0, 0.72, 0.08, 0.08, [0.52, 0.32, 0.15]);
      mb.setMat(MAT.CAST_IRON);
      mb.addBox(0.47, 0.90, 0, 0.09, 0.18, 0.04, [0.26, 0.28, 0.30]);
      mb.setMat(MAT.VARNISHED_WOOD);
      mb.addCone(0, 0.58, 0, 0.10, 0.12, 0.17, 8, [0.54, 0.33, 0.16]);
      mb.setMat(MAT.TERRACOTTA);
      mb.addStorybookRoof(0, 1.16, 0, 1.12, 0.52, 0.96, [0.72, 0.30, 0.21], [0.88, 0.80, 0.65], [0.36, 0.21, 0.11]);
      return mb;
    }

    if (assetId === 'pumpkin_ripe') {
      for (let i = 0; i < 6; i++) {
        mb.addCurvedLeaf(0, 0.03, 0, (i / 6) * 6.28 + 0.2, 0.42, 0.24, 0.12, 0.07, [0.18, 0.46, 0.17], [0.36, 0.68, 0.24]);
      }
      mb.setMat(MAT.GLOSSY_FRUIT);
      for (let g = 0; g < 8; g++) {
        const a = (g / 8) * Math.PI * 2;
        const shade = g % 2 === 0 ? 1.0 : 0.92;
        mb.addSphere(Math.cos(a) * 0.10, 0.24, Math.sin(a) * 0.10, 0.18, 0.22, 0.18, 6, 8, [0.94 * shade, 0.47 * shade, 0.13]);
      }
      mb.setMat(MAT.ROUGH_WOOD);
      mb.addCone(0, 0.43, 0, 0.055, 0.025, 0.15, 7, [0.30, 0.48, 0.18]);
      return mb;
    }

    if (assetId === 'watering_can_3d') return buildToolMeshBuilder('watering_can');

    if (assetId === 'hand_cart') {
      // Parada, com a ponteira dos varais no chão (mesma pose do jogo), centrada no pedestal
      const G = CART_GEOM;
      const S = 1.15;
      const tipR = Math.hypot(CART_TIP_BOTTOM_Y, G.tipZ);
      const restPitch = Math.atan2(CART_TIP_BOTTOM_Y, G.tipZ) - Math.asin(-G.wheelR / tipR);
      const cz = -(G.tipZ + G.bedZ0) * 0.5 * S;
      mb.appendRotated(buildCartBodyBuilder(), rotXMat(restPitch), 0, G.wheelR * S, cz, S);
      mb.appendRotated(buildCartWheelBuilder(-1), rotXMat(0.3), -G.track * S, G.wheelR * S, cz, S);
      mb.appendRotated(buildCartWheelBuilder(1), rotXMat(0.3), G.track * S, G.wheelR * S, cz, S);
      return mb;
    }

    if (assetId === 'sprinkler_3d') {
      mb.setMat(MAT.ROUGH_STONE);
      mb.addCone(0, 0, 0, 0.22, 0.17, 0.14, 8, [0.56, 0.55, 0.52]);
      mb.setMat(MAT.BRUSHED_COPPER);
      mb.addCone(0, 0.12, 0, 0.10, 0.08, 0.22, 8, [0.88, 0.54, 0.26]);
      mb.addBox(0, 0.31, 0, 0.54, 0.065, 0.075, [0.88, 0.54, 0.26]);
      mb.addBox(0, 0.31, 0, 0.075, 0.065, 0.54, [0.88, 0.54, 0.26]);
      mb.setMat(MAT.GLAZED_GLASS);
      mb.addSphere(0, 0.38, 0, 0.075, 0.075, 0.075, 6, 10, [0.42, 0.84, 1.0]);
      return mb;
    }

    if (assetId === 'scarecrow_3d') {
      mb.setMat(MAT.ROUGH_WOOD);
      mb.addBox(0, 0.52, 0, 0.09, 1.04, 0.09, [0.44, 0.27, 0.13]);
      mb.addBox(0, 0.76, 0, 0.86, 0.08, 0.08, [0.50, 0.31, 0.15]);
      mb.setMat(MAT.MATTE_FABRIC);
      mb.addCone(0, 0.34, 0, 0.25, 0.14, 0.48, 9, [0.78, 0.32, 0.22]);
      mb.addBox(0, 0.80, 0.02, 0.26, 0.08, 0.22, [0.88, 0.68, 0.26]);
      mb.setMat(MAT.STRAW_WOVEN);
      mb.addSphere(0, 0.98, 0, 0.16, 0.16, 0.16, 6, 10, [0.90, 0.80, 0.56]);
      mb.addCone(0, 1.07, 0, 0.36, 0.34, 0.04, 12, [0.52, 0.34, 0.18]);
      mb.addCone(0, 1.10, 0, 0.21, 0.03, 0.32, 10, [0.52, 0.34, 0.18]);
      return mb;
    }

    const STUDIO_FARM_MAP = {
      quaternius_big_barn: 'BigBarn',
      quaternius_chicken_coop: 'ChickenCoop',
      quaternius_tower_windmill: 'TowerWindmill',
      quaternius_silo_house: 'Silo_House'
    };

    if (STUDIO_FARM_MAP[assetId] && FARM_MODELS && FARM_MODELS.models[STUDIO_FARM_MAP[assetId]]) {
      const mName = STUDIO_FARM_MAP[assetId];
      const spec = WORLD.BUILDING_INTERIORS && WORLD.BUILDING_INTERIORS[mName];
      if (spec && spec.customBarn) {
        buildCustomBarn3D(mb, mb, 0, 0, 0, 0.36, 0, 'Primavera');
        return mb;
      }
      const mDef = FARM_MODELS.models[mName];
      const sz = mDef.size || [4, 4, 4];
      const fitScale = Math.min(2.15 / Math.max(1, sz[0], sz[2]), 2.0 / Math.max(1, sz[1]));
      appendFarmModelPart(mb, mName, 'body', 0, 0, 0, fitScale, 0, 'Primavera');
      if (mDef.parts && mDef.parts.blades && mDef.bladePivot) {
        const pv = mDef.bladePivot;
        appendFarmModelPart(mb, mName, 'blades', pv[0] * fitScale, pv[1] * fitScale, pv[2] * fitScale, fitScale, 0, 'Primavera');
      }
      return mb;
    }

    if (assetId.startsWith('animal_') && ANIMAL_MODELS) {
      const sp = assetId.slice('animal_'.length);
      const aDef = ANIMAL_MODELS[sp];
      if (aDef) {
        const sz = aDef.size || [0.6, 0.7, 0.9];
        const fitScale = Math.min(1.65 / Math.max(0.3, sz[0], sz[2]), 1.35 / Math.max(0.3, sz[1]));
        appendAnimalModel(mb, sp, fitScale, 0, 0, 0, 0);
        return mb;
      }
    }

    // Kenney Food Kit no Estúdio 3D: pratos e colheitas em escala de vitrine
    const STUDIO_FOOD_MAP = {
      kenney_pumpkin: { item: 'pumpkin' },
      kenney_berry_pie: { item: 'berry_pie' },
      kenney_roasted_fish: { item: 'roasted_fish' },
      kenney_stew_pot: { model: 'pot-stew', mat: MAT.CAST_IRON }
    };
    const foodStudio = STUDIO_FOOD_MAP[assetId];
    if (foodStudio && FOOD_MODELS) {
      const STUDIO_FIT = 1.55;
      if (foodStudio.item) {
        const parts = FOOD_ITEM_MODELS[foodStudio.item] || [];
        const maxFit = Math.max(0.01, ...parts.map((p) => p.fit));
        appendFoodItem(mb, foodStudio.item, STUDIO_FIT / maxFit);
      } else {
        appendFoodModel(mb, foodStudio.model, { fit: STUDIO_FIT, mat: foodStudio.mat });
      }
      return mb;
    }

    return mb;
  }

  function buildToolMeshBuilder(toolType) {
    const mb = new MeshBuilder();
    if (toolType === 'milk_pail') {
      // Balde de lata com aro e alça de arame
      mb.setMat(MAT.BRUSHED_STEEL);
      mb.addCone(0, 0.04, 0, 0.115, 0.15, 0.25, 12, [0.80, 0.83, 0.86]);
      mb.addCone(0, 0.285, 0, 0.155, 0.155, 0.025, 12, [0.62, 0.66, 0.70]);
      mb.setMat(MAT.CAST_IRON);
      mb.addBox(-0.15, 0.36, 0, 0.018, 0.15, 0.018, [0.30, 0.30, 0.32]);
      mb.addBox(0.15, 0.36, 0, 0.018, 0.15, 0.018, [0.30, 0.30, 0.32]);
      mb.addBox(0, 0.44, 0, 0.30, 0.018, 0.018, [0.30, 0.30, 0.32]);
      mb.setMat(MAT.ROUGH_WOOD);
      mb.addBox(0, 0.44, 0, 0.11, 0.04, 0.04, [0.56, 0.35, 0.17]);
      return mb;
    }
    if (toolType === 'shears') {
      // Tesoura de tosa: duas lâminas pontudas + cabos vermelhos
      mb.setMat(MAT.BRUSHED_STEEL);
      mb.addCone(-0.028, 0.24, 0, 0.032, 0.004, 0.30, 4, [0.84, 0.88, 0.92]);
      mb.addCone(0.028, 0.24, 0, 0.032, 0.004, 0.30, 4, [0.76, 0.80, 0.86]);
      mb.addSphere(0, 0.24, 0, 0.03, 0.03, 0.03, 4, 6, [0.62, 0.64, 0.66]);
      mb.setMat(MAT.MATTE_FABRIC);
      mb.addBox(-0.05, 0.13, 0, 0.045, 0.20, 0.05, [0.80, 0.22, 0.18]);
      mb.addBox(0.05, 0.13, 0, 0.045, 0.20, 0.05, [0.80, 0.22, 0.18]);
      mb.addBox(0, 0.035, 0, 0.145, 0.035, 0.05, [0.80, 0.22, 0.18]);
      return mb;
    }
    if (toolType === 'watering_can') {
      mb.setMat(MAT.BRUSHED_STEEL);
      mb.addCone(0, 0.04, 0, 0.16, 0.14, 0.28, 10, [0.38, 0.62, 0.82]);
      mb.addCone(0, 0.16, 0.18, 0.045, 0.03, 0.22, 8, [0.38, 0.62, 0.82]);
      mb.setMat(MAT.BRUSHED_COPPER);
      mb.addSphere(0, 0.36, 0.22, 0.065, 0.045, 0.065, 5, 8, [0.90, 0.56, 0.26]);
      mb.setMat(MAT.CAST_IRON);
      mb.addBox(0, 0.36, -0.02, 0.04, 0.08, 0.22, [0.26, 0.44, 0.62]);
      mb.addBox(0, 0.20, -0.17, 0.04, 0.22, 0.04, [0.26, 0.44, 0.62]);
      return mb;
    }

    mb.setMat(MAT.ROUGH_WOOD);
    mb.addBox(0, 0.26, 0, 0.055, 0.52, 0.055, [0.56, 0.35, 0.17]);

    if (toolType === 'hoe') {
      mb.setMat(MAT.BRUSHED_STEEL);
      mb.addBox(0, 0.50, 0.10, 0.08, 0.06, 0.24, [0.74, 0.78, 0.84]);
      mb.addBox(0, 0.43, 0.20, 0.10, 0.14, 0.04, [0.68, 0.73, 0.80]);
    } else if (toolType === 'axe') {
      mb.setMat(MAT.BRUSHED_STEEL);
      mb.addBox(0, 0.46, 0.09, 0.05, 0.18, 0.22, [0.76, 0.80, 0.86]);
      mb.addBox(0, 0.46, 0.20, 0.02, 0.24, 0.06, [0.88, 0.92, 0.96]);
    } else if (toolType === 'pickaxe') {
      mb.setMat(MAT.BRUSHED_STEEL);
      mb.addBox(0, 0.50, 0, 0.07, 0.07, 0.38, [0.72, 0.76, 0.82]);
      mb.addCone(0, 0.46, 0.20, 0.04, 0.01, 0.08, 5, [0.84, 0.88, 0.92]);
      mb.addCone(0, 0.46, -0.20, 0.04, 0.01, 0.08, 5, [0.84, 0.88, 0.92]);
    } else if (toolType === 'scythe') {
      mb.setMat(MAT.BRUSHED_STEEL);
      mb.addBox(0.14, 0.50, 0.04, 0.32, 0.03, 0.09, [0.80, 0.85, 0.90]);
    } else if (toolType === 'fishing_rod') {
      mb.setMat(MAT.VARNISHED_WOOD);
      mb.addBox(0, 0.56, 0.04, 0.03, 0.46, 0.03, [0.68, 0.45, 0.20]);
      mb.setMat(MAT.GLOSSY_FRUIT);
      mb.addSphere(0, 0.42, 0.16, 0.045, 0.045, 0.045, 5, 8, [0.90, 0.26, 0.20]);
    }
    return mb;
  }

  // -------------------- CARROÇA DE MÃO (referência: Pacotes/image.png) --------------------
  // Carcaça com origem no meio do eixo das rodas (na altura do eixo) e +Z apontando para os varais.
  // Cada roda tem origem no próprio centro e o eixo em X; a tampa do cubo fica sempre para fora.
  // As medidas vêm de CART.GEOM (mesma geometria da física e da colisão).
  const CART_GEOM = (CART && CART.GEOM) || {
    wheelR: 0.30, track: 0.46, wheelW: 0.07, bedHalfW: 0.37, bedZ0: -0.52, bedZ1: 0.44,
    shaftX: 0.21, tipZ: 1.28, handleZ: 1.16, holdZ: 1.40
  };
  const CART_SHAFT_Y = 0.06;       // meio dos varais, acima do eixo
  const CART_TIP_BOTTOM_Y = 0.025; // fundo da ponteira de ferro (encosta no chão com a carroça parada)
  const CART_HAND_H = 0.42;        // altura das mãos de quem segura
  const CART_WOOD = [0.56, 0.35, 0.18];
  const CART_WOOD_DARK = [0.42, 0.25, 0.13];
  const CART_WOOD_LIGHT = [0.65, 0.43, 0.24];
  const CART_IRON = [0.29, 0.30, 0.32];
  const CART_RIVET = [0.52, 0.53, 0.55];
  const CART_LEATHER = [0.36, 0.21, 0.11];

  function rotXMat(a) {
    const c = Math.cos(a), s = Math.sin(a);
    return [1, 0, 0, 0, c, -s, 0, s, c];
  }

  function rotZMat(a) {
    const c = Math.cos(a), s = Math.sin(a);
    return [c, -s, 0, s, c, 0, 0, 0, 1];
  }

  function buildCartBodyBuilder() {
    const G = CART_GEOM;
    const mb = new MeshBuilder(MAT.ROUGH_WOOD);
    const W = G.bedHalfW;
    const z0 = G.bedZ0, z1 = G.bedZ1;
    const len = z1 - z0, zc = (z0 + z1) / 2;

    // Eixo de ferro e mancais presos nos varais
    mb.setMat(MAT.CAST_IRON);
    mb.addBox(0, 0, 0, G.track * 2 - 0.03, 0.045, 0.045, CART_IRON);
    for (const sx of [-1, 1]) mb.addBox(sx * G.shaftX, 0.025, 0, 0.085, 0.05, 0.10, CART_IRON);

    // Varais: correm por baixo da caçamba e saem na frente (pegada de couro e ponteira de ferro)
    const shaftZ0 = z0 + 0.02, shaftZ1 = G.tipZ - 0.06;
    for (const sx of [-1, 1]) {
      const x = sx * G.shaftX;
      mb.setMat(MAT.VARNISHED_WOOD);
      mb.addBox(x, CART_SHAFT_Y, (shaftZ0 + shaftZ1) / 2, 0.055, 0.055, shaftZ1 - shaftZ0, CART_WOOD_DARK);
      mb.setMat(MAT.ROUGH_LEATHER);
      mb.addBox(x, CART_SHAFT_Y, G.handleZ - 0.01, 0.066, 0.066, 0.14, CART_LEATHER);
      mb.setMat(MAT.CAST_IRON);
      mb.addBox(x, CART_SHAFT_Y, G.tipZ - 0.035, 0.07, 0.07, 0.07, CART_IRON);
      mb.addBox(x, CART_SHAFT_Y, z1 + 0.10, 0.064, 0.064, 0.03, CART_IRON);
      mb.addBox(x, CART_SHAFT_Y, 0.80, 0.064, 0.064, 0.03, CART_IRON);
    }

    // Barra de ferro entre os varais com a argola de engate
    mb.setMat(MAT.CAST_IRON);
    mb.addBox(0, CART_SHAFT_Y + 0.004, 0.98, G.shaftX * 2, 0.028, 0.028, CART_IRON);
    const ringSeg = new MeshBuilder(MAT.CAST_IRON);
    ringSeg.addBox(0, 0.036, 0, 0.014, 0.012, 0.03, CART_IRON);
    for (let i = 0; i < 10; i++) {
      mb.appendRotated(ringSeg, rotXMat((i / 10) * Math.PI * 2), 0, CART_SHAFT_Y - 0.03, 1.0);
    }

    // Assoalho de tábuas (alternando o tom da madeira) e travessas por baixo
    mb.setMat(MAT.ROUGH_WOOD);
    const planks = 5, pw = (W * 2) / planks;
    for (let i = 0; i < planks; i++) {
      mb.addBox(-W + pw * (i + 0.5), 0.11, zc, pw - 0.008, 0.04, len - 0.01, i % 2 ? CART_WOOD : CART_WOOD_LIGHT);
    }
    for (const z of [z0 + 0.06, z1 - 0.06]) mb.addBox(0, 0.075, z, W * 2, 0.03, 0.06, CART_WOOD_DARK);

    // Laterais: duas tábuas cheias + corrimão no alto, preso nos postes (o vão dá o ar de grade)
    const boardH = 0.088;
    const sideBoards = [0.18, 0.285];
    for (const sx of [-1, 1]) {
      const x = sx * (W - 0.0175);
      sideBoards.forEach((y, k) => mb.addBox(x, y, zc, 0.035, boardH, len, k ? CART_WOOD : CART_WOOD_LIGHT));
      mb.addBox(x, 0.43, zc, 0.04, 0.045, len + 0.02, CART_WOOD_DARK);
    }
    // Traseira fechada e frente mais baixa
    for (const y of [0.18, 0.285, 0.39]) mb.addBox(0, y, z0 + 0.0175, W * 2 - 0.07, boardH, 0.035, CART_WOOD);
    for (const y of sideBoards) mb.addBox(0, y, z1 - 0.0175, W * 2 - 0.07, boardH, 0.035, CART_WOOD_LIGHT);

    // Postes (passam um pouco do corrimão) nos cantos e no meio de cada lado
    const posts = [z0 + 0.02, zc, z1 - 0.02];
    for (const sx of [-1, 1]) {
      for (const z of posts) mb.addBox(sx * (W + 0.018), 0.30, z, 0.04, 0.42, 0.05, CART_WOOD_DARK);
    }

    // Ferragens: cinta na base das laterais, cantoneiras nos cantos e rebites
    mb.setMat(MAT.CAST_IRON);
    for (const sx of [-1, 1]) {
      mb.addBox(sx * (W + 0.004), 0.135, zc, 0.012, 0.03, len + 0.02, CART_IRON);
      for (const z of [z0 + 0.02, z1 - 0.02]) {
        const inward = z < zc ? 1 : -1;
        for (const y of [0.18, 0.36]) {
          mb.addBox(sx * (W + 0.041), y, z + inward * 0.03, 0.008, 0.05, 0.13, CART_IRON);
          mb.addBox(sx * (W - 0.06), y, z - inward * 0.028, 0.12, 0.05, 0.008, CART_IRON);
        }
      }
      for (const z of posts) {
        mb.addBox(sx * (W + 0.041), 0.43, z, 0.008, 0.06, 0.07, CART_IRON);
      }
    }
    mb.setMat(MAT.BRUSHED_STEEL);
    for (const sx of [-1, 1]) {
      for (const z of [z0 + 0.06, z1 - 0.06]) {
        for (const y of [0.18, 0.36]) mb.addBox(sx * (W + 0.047), y, z, 0.008, 0.014, 0.014, CART_RIVET);
      }
    }
    return mb;
  }

  // outward = +1 roda direita (tampa em +X), -1 roda esquerda
  function buildCartWheelBuilder(outward) {
    const G = CART_GEOM;
    const R = G.wheelR, W = G.wheelW;
    const mb = new MeshBuilder(MAT.ROUGH_WOOD);
    const SEG = 18;

    // Aro de ferro por fora e cambota de madeira por dentro
    const tire = new MeshBuilder(MAT.CAST_IRON);
    tire.addBox(0, R - 0.016, 0, W, 0.032, ((2 * Math.PI * R) / SEG) * 1.06, CART_IRON);
    const felloeR = R - 0.058;
    const felloe = new MeshBuilder(MAT.ROUGH_WOOD);
    felloe.addBox(0, felloeR, 0, W * 0.86, 0.056, ((2 * Math.PI * felloeR) / SEG) * 1.1, CART_WOOD);
    for (let i = 0; i < SEG; i++) {
      const m = rotXMat((i / SEG) * Math.PI * 2);
      mb.appendRotated(tire, m);
      mb.appendRotated(felloe, m);
    }

    // 12 raios
    const hubR = 0.058;
    const spokeIn = hubR - 0.01, spokeOut = felloeR - 0.02;
    const spoke = new MeshBuilder(MAT.ROUGH_WOOD);
    spoke.addBox(0, (spokeIn + spokeOut) / 2, 0, 0.026, spokeOut - spokeIn, 0.032, CART_WOOD_LIGHT);
    for (let i = 0; i < 12; i++) mb.appendRotated(spoke, rotXMat((i / 12) * Math.PI * 2 + 0.13));

    // Rebites na cambota (lado de fora)
    const rivet = new MeshBuilder(MAT.BRUSHED_STEEL);
    rivet.addBox(outward * (W * 0.43 + 0.004), felloeR, 0, 0.01, 0.016, 0.016, CART_RIVET);
    for (let i = 0; i < 9; i++) mb.appendRotated(rivet, rotXMat((i / 9) * Math.PI * 2 + 0.2));

    // Cubo de madeira (tubo deitado em X) com tampa e anel de ferro do lado de fora
    const hub = new MeshBuilder(MAT.ROUGH_WOOD);
    hub.addCone(0, -0.055, 0, hubR, hubR * 0.92, 0.11, 10, CART_WOOD_DARK);
    mb.appendRotated(hub, rotZMat(-Math.PI / 2));
    mb.setMat(MAT.ROUGH_WOOD);
    mb.addSphere(-outward * 0.055, 0, 0, 0.012, hubR, hubR, 3, 10, CART_WOOD_DARK);
    mb.setMat(MAT.CAST_IRON);
    const band = new MeshBuilder(MAT.CAST_IRON);
    band.addCone(0, 0, 0, hubR + 0.006, hubR + 0.006, 0.018, 10, CART_IRON);
    mb.appendRotated(band, rotZMat(-Math.PI / 2), outward > 0 ? 0.03 : -0.048, 0, 0);
    mb.addSphere(outward * 0.06, 0, 0, 0.03, 0.04, 0.04, 4, 8, CART_IRON);
    return mb;
  }

  // -------------------- CAVALO 3D ESTILIZADO (referência: Pacotes/multiview_0..3_*.jpeg) --------------------
  // Cavalo baio-dourado low-poly facetado com crina e cauda pretas, estrela branca na testa, patas escuras,
  // manta verde-oliva com losangos bege e sela western marrom com pito, barrigueira e estribos.
  // Convenção: +Z = frente (peito/cabeça), Y = 0 no solo, centro do tronco na origem (x=0, z=0).
  const HORSE_COAT = [0.84, 0.61, 0.24];
  const HORSE_COAT_LIGHT = [0.89, 0.67, 0.30];
  const HORSE_COAT_DARK = [0.71, 0.49, 0.18];
  const HORSE_LEG_MID = [0.40, 0.28, 0.14];
  const HORSE_BLACK = [0.11, 0.10, 0.10];
  const HORSE_BLACK_HL = [0.18, 0.17, 0.17];
  const HORSE_HOOF = [0.24, 0.22, 0.19];
  const HORSE_SADDLE = [0.49, 0.23, 0.11];
  const HORSE_SADDLE_DARK = [0.34, 0.15, 0.07];
  const HORSE_BLANKET = [0.35, 0.44, 0.28];
  const HORSE_BLANKET_TRIM = [0.86, 0.82, 0.70];
  const HORSE_BLAZE = [0.96, 0.94, 0.88];
  const HORSE_METAL = [0.78, 0.75, 0.70];

  function buildHorseBodyBuilder() {
    const mb = new MeshBuilder(MAT.MATTE_FABRIC);
    // Tronco musculoso (peito largo, barriga firme, lombo suave e garupa arredondada)
    mb.addSphere(0, 0.80, 0.02, 0.27, 0.24, 0.56, 7, 10, HORSE_COAT);
    mb.addSphere(0, 0.82, 0.36, 0.26, 0.23, 0.26, 6, 9, HORSE_COAT_LIGHT);
    mb.addSphere(0, 0.83, -0.34, 0.265, 0.245, 0.30, 6, 9, HORSE_COAT);
    mb.addSphere(0, 0.67, 0.04, 0.21, 0.12, 0.38, 5, 8, HORSE_COAT_DARK);
    // Cernelha (base do pescoço) e ombros definidos
    mb.addSphere(0, 0.96, 0.34, 0.17, 0.15, 0.19, 5, 8, HORSE_COAT);
    for (const sx of [-1, 1]) {
      mb.addSphere(sx * 0.17, 0.78, 0.36, 0.12, 0.17, 0.15, 5, 7, HORSE_COAT_LIGHT);
      mb.addSphere(sx * 0.17, 0.80, -0.36, 0.13, 0.19, 0.18, 5, 7, HORSE_COAT);
    }

    // Manta verde-oliva com barra creme e detalhes geométricos nas laterais
    mb.setMat(MAT.MATTE_FABRIC);
    mb.addBox(0, 1.005, -0.02, 0.50, 0.045, 0.58, HORSE_BLANKET);
    for (const sx of [-1, 1]) {
      const mSide = new MeshBuilder(MAT.MATTE_FABRIC);
      mSide.addBox(0, -0.13, 0, 0.032, 0.30, 0.58, HORSE_BLANKET);
      // Borda creme inferior e laterais
      mSide.addBox(sx * 0.008, -0.272, 0, 0.026, 0.032, 0.59, HORSE_BLANKET_TRIM);
      mSide.addBox(sx * 0.008, -0.13, 0.278, 0.026, 0.29, 0.032, HORSE_BLANKET_TRIM);
      mSide.addBox(sx * 0.008, -0.13, -0.278, 0.026, 0.29, 0.032, HORSE_BLANKET_TRIM);
      // Losangos bordados em bege
      for (const lz of [-0.18, 0.18]) {
        mSide.addBox(sx * 0.014, -0.17, lz, 0.016, 0.11, 0.075, HORSE_BLANKET_TRIM);
        mSide.addBox(sx * 0.018, -0.17, lz, 0.012, 0.055, 0.036, HORSE_BLANKET);
      }
      mb.appendRotated(mSide, rotZMat(sx * 0.18), sx * 0.25, 0.99, -0.02);
    }

    // Sela Western em couro marrom-castanho (assento, cabeçada/pommel, pito, cantle, abas, barrigueira e estribos)
    mb.setMat(MAT.ROUGH_LEATHER);
    mb.addBox(0, 1.045, -0.02, 0.36, 0.055, 0.42, HORSE_SADDLE);
    // Pommel elevado + Pito (saddle horn) na frente
    mb.addSphere(0, 1.095, 0.145, 0.155, 0.085, 0.085, 5, 8, HORSE_SADDLE);
    mb.addCone(0, 1.155, 0.165, 0.032, 0.026, 0.075, 8, HORSE_SADDLE_DARK);
    mb.addSphere(0, 1.235, 0.165, 0.044, 0.018, 0.044, 4, 8, HORSE_SADDLE);
    // Cantle (encosto traseiro curvado)
    mb.addSphere(0, 1.105, -0.195, 0.175, 0.075, 0.075, 5, 8, HORSE_SADDLE);
    mb.addBox(0, 1.08, -0.185, 0.32, 0.06, 0.07, HORSE_SADDLE_DARK);
    // Barrigueira (cinch) passando por baixo do peito
    mb.addBox(0, 0.565, 0.04, 0.44, 0.04, 0.10, HORSE_SADDLE_DARK);
    for (const sx of [-1, 1]) {
      // Aba da sela (skirt + fender)
      mb.addBox(sx * 0.245, 0.94, 0.00, 0.045, 0.16, 0.36, HORSE_SADDLE);
      mb.addBox(sx * 0.272, 0.78, 0.04, 0.036, 0.34, 0.11, HORSE_SADDLE_DARK);
      // Rebites metálicos (conchos)
      mb.setMat(MAT.BRUSHED_STEEL);
      mb.addSphere(sx * 0.268, 0.98, 0.10, 0.018, 0.018, 0.018, 4, 6, HORSE_METAL);
      mb.addSphere(sx * 0.268, 0.98, -0.09, 0.018, 0.018, 0.018, 4, 6, HORSE_METAL);
      // Estribo pendurado (arco + base)
      mb.setMat(MAT.ROUGH_LEATHER);
      mb.addBox(sx * 0.285, 0.56, 0.04, 0.024, 0.13, 0.024, HORSE_SADDLE);
      mb.addBox(sx * 0.285, 0.48, 0.00, 0.022, 0.11, 0.022, HORSE_SADDLE_DARK);
      mb.addBox(sx * 0.285, 0.48, 0.08, 0.022, 0.11, 0.022, HORSE_SADDLE_DARK);
      mb.addBox(sx * 0.285, 0.43, 0.04, 0.042, 0.024, 0.11, HORSE_SADDLE);
    }
    return mb;
  }

  // Pescoço, cabeça, crina preta e estrela branca na testa (pivô na cernelha: y=0.90, z=0.40)
  function buildHorseNeckHeadBuilder() {
    const mb = new MeshBuilder(MAT.MATTE_FABRIC);
    // Pescoço musculoso inclinado para frente e cima
    const neck = new MeshBuilder(MAT.MATTE_FABRIC);
    neck.addCone(0, 0, 0, 0.175, 0.125, 0.56, 8, HORSE_COAT);
    neck.addSphere(0, 0.26, 0.05, 0.135, 0.24, 0.135, 5, 8, HORSE_COAT_LIGHT);
    mb.appendRotated(neck, rotXMat(0.46), 0, -0.02, 0.02);

    // Cabeça do cavalo (têmporas, mandíbula arredondada, chanfro e focinho preto)
    const head = new MeshBuilder(MAT.MATTE_FABRIC);
    head.addSphere(0, 0.02, 0.02, 0.128, 0.132, 0.155, 6, 9, HORSE_COAT);
    head.addSphere(0, -0.055, 0.00, 0.108, 0.095, 0.115, 5, 8, HORSE_COAT_LIGHT);
    // Chanfro alongado até o focinho
    const snout = new MeshBuilder(MAT.MATTE_FABRIC);
    snout.addCone(0, 0, 0, 0.112, 0.068, 0.24, 8, HORSE_COAT);
    head.appendRotated(snout, rotXMat(1.56), 0, 0.015, 0.06);
    // Focinho escuro aveludado (preto-café) + narinas
    head.setMat(MAT.ROUGH_LEATHER);
    head.addSphere(0, -0.005, 0.31, 0.072, 0.068, 0.072, 5, 8, HORSE_BLACK);
    head.addSphere(0, -0.052, 0.27, 0.056, 0.036, 0.058, 4, 7, HORSE_BLACK_HL);
    // Estrela branca em losango na testa (multiview_0)
    head.setMat(MAT.MATTE_FABRIC);
    head.addSphere(0, 0.072, 0.158, 0.024, 0.044, 0.012, 4, 6, HORSE_BLAZE);
    // Olhos expressivos nas laterais
    for (const sx of [-1, 1]) {
      head.setMat(MAT.GLOSSY_FRUIT);
      head.addSphere(sx * 0.104, 0.052, 0.095, 0.022, 0.026, 0.026, 5, 7, [0.16, 0.09, 0.05]);
      head.addSphere(sx * 0.116, 0.058, 0.106, 0.007, 0.007, 0.007, 3, 5, [0.98, 0.98, 0.98]);
      // Orelhas pontudas atentas
      head.setMat(MAT.MATTE_FABRIC);
      const ear = new MeshBuilder(MAT.MATTE_FABRIC);
      ear.addCone(0, 0, 0, 0.034, 0.008, 0.135, 6, HORSE_COAT);
      ear.addCone(0, 0.015, 0.012, 0.018, 0.005, 0.095, 5, HORSE_BLACK_HL);
      head.appendRotated(ear, rotZMat(-sx * 0.16), sx * 0.072, 0.125, -0.03);
    }
    mb.appendRotated(head, rotXMat(0.62), 0, 0.50, 0.26);

    // Crina preta volumosa em mechas descendo pela crista do pescoço + topete (multiview_1..3)
    mb.setMat(MAT.MATTE_FABRIC);
    for (let i = 0; i < 8; i++) {
      const t = i / 7;
      const my = 0.06 + t * 0.48;
      const mz = -0.10 + t * 0.24;
      const w = 0.058 + (1 - Math.abs(t - 0.45)) * 0.032;
      mb.addSphere(0, my, mz, w, 0.085, 0.095, 5, 7, i % 2 === 0 ? HORSE_BLACK : HORSE_BLACK_HL);
      mb.addSphere(-0.045, my - 0.03, mz + 0.015, 0.042, 0.075, 0.065, 4, 6, HORSE_BLACK);
    }
    // Topete preto caindo entre as orelhas sobre a testa
    mb.addSphere(0, 0.59, 0.30, 0.062, 0.048, 0.085, 5, 7, HORSE_BLACK);
    mb.addSphere(-0.025, 0.555, 0.36, 0.042, 0.036, 0.065, 4, 6, HORSE_BLACK_HL);
    return mb;
  }

  // Perna do cavalo (pivô no ombro/quadril: y=0.68): coxa dourada -> canela preta -> boleto -> casco largo
  function buildHorseLegBuilder(isFront) {
    const mb = new MeshBuilder(MAT.MATTE_FABRIC);
    const upperR = isFront ? 0.095 : 0.112;
    // Parte superior dourada (antebraço / coxa)
    mb.addSphere(0, -0.02, 0, upperR, 0.12, upperR * 1.08, 5, 8, HORSE_COAT);
    mb.addCone(0, -0.26, isFront ? 0 : -0.03, 0.064, upperR * 0.92, 0.25, 8, HORSE_COAT);
    // Joelho / jarrete em transição marrom-escuro
    mb.addSphere(0, -0.29, isFront ? 0.008 : -0.045, 0.066, 0.064, 0.068, 5, 7, HORSE_LEG_MID);
    // Canela preta esguia
    mb.addCone(0, -0.56, isFront ? 0.005 : -0.018, 0.048, 0.056, 0.27, 8, HORSE_BLACK);
    // Boleto (fetlock)
    mb.addSphere(0, -0.57, isFront ? -0.002 : -0.022, 0.054, 0.046, 0.056, 4, 7, HORSE_BLACK_HL);
    // Casco largo cinza-escuro pousado em y = -0.68
    mb.setMat(MAT.ROUGH_STONE);
    mb.addCone(0, -0.68, isFront ? 0.012 : -0.008, 0.072, 0.052, 0.105, 8, HORSE_HOOF);
    return mb;
  }

  // Cauda preta cheia em camadas (pivô na garupa: y=0.88, z=-0.58)
  function buildHorseTailBuilder() {
    const mb = new MeshBuilder(MAT.MATTE_FABRIC);
    mb.addSphere(0, -0.02, -0.04, 0.075, 0.095, 0.085, 5, 7, HORSE_BLACK);
    mb.addCone(0, -0.34, -0.10, 0.105, 0.072, 0.34, 8, HORSE_BLACK);
    mb.addCone(0, -0.62, -0.12, 0.045, 0.098, 0.30, 8, HORSE_BLACK_HL);
    mb.addCone(0, -0.74, -0.12, 0.014, 0.045, 0.14, 6, HORSE_BLACK);
    return mb;
  }

  // Tira unitária de couro para atrelar o cavalo aos varais da carroça
  function buildHorseStrapBuilder() {
    const mb = new MeshBuilder(MAT.ROUGH_LEATHER);
    mb.addBox(0, 0, 0, 0.036, 0.036, 1.0, HORSE_SADDLE_DARK);
    return mb;
  }

  // -------------------- ATLAS DE TEXTURAS ARTESANAL --------------------

  const ATLAS_SLOTS = {
    WHITE: 0,
    GRASS: 1,
    GRASS_FLOWER: 2,
    DIRT: 3,
    PATH: 4,
    WATER: 5,
    WOOD: 6,
    HOUSE_ROOF: 7,
    HOUSE_WALL: 8,
    DOOR: 9,
    SHOP_ROOF_A: 10,
    SHOP_ROOF_B: 11,
    SHOP_WALL: 12,
    TILLED: 13,
    WATERED: 14,
    RIVERBED: 15
  };

  function slotUv(slotIdx, pad = 0.002) {
    const col = slotIdx % 4;
    const row = Math.floor(slotIdx / 4);
    const u0 = col * 0.25 + pad;
    const v0 = row * 0.25 + pad;
    const u1 = (col + 1) * 0.25 - pad;
    const v1 = (row + 1) * 0.25 - pad;
    return [u0, v0, u1, v1];
  }

  // Balcão da loja e caixa de entregas: a mesma geometria serve para o desenho e para a mira
  function appendLampPost(mb, cx, baseY, cz) {
    mb.setMat(MAT.ROUGH_STONE);
    mb.addCone(cx, baseY, cz, 0.24, 0.18, 0.20, 8, [0.52, 0.51, 0.49]);
    mb.setMat(MAT.CAST_IRON);
    mb.addBox(cx, baseY + 0.68, cz, 0.10, 1.08, 0.10, [0.22, 0.24, 0.28]);
    mb.addBox(cx + 0.10, baseY + 1.24, cz, 0.26, 0.06, 0.06, [0.22, 0.24, 0.28]);
    mb.setMat(MAT.GLAZED_GLASS);
    mb.addBox(cx + 0.18, baseY + 1.08, cz, 0.22, 0.26, 0.22, [1.0, 0.90, 0.52]);
    mb.setMat(MAT.CAST_IRON);
    mb.addCone(cx + 0.18, baseY + 1.21, cz, 0.20, 0.02, 0.16, 4, [0.20, 0.22, 0.26]);
  }

  // -------------------- HITBOX DINÂMICA: corte dos modelos na altura do corpo --------------------
  // A colisão sai da própria geometria: cada triângulo é recortado na faixa de altura do corpo do jogador,
  // os pedaços que se tocam viram um grupo e cada grupo vira um contorno convexo (no plano do chão).
  const COLLIDER_STRIDE = 13;
  const BODY_BAND = [0.02, 0.85]; // do pé ao ombro do jogador, acima do chão (a copa das árvores fica acima)
  // Folhagem é macia (folhas, agulhas, arbustos, musgo): o jogador atravessa, bate só no tronco/madeira/pedra
  function isSoftFoliageTri(verts, i) {
    return verts[i + 12] > 1.2 && verts[i + 25] > 1.2 && verts[i + 38] > 1.2;
  }

  function clipPolyAxis(poly, axis, value, keepGreater) {
    const out = [];
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      const da = keepGreater ? a[axis] - value : value - a[axis];
      const db = keepGreater ? b[axis] - value : value - b[axis];
      if (da >= 0) out.push(a);
      if ((da >= 0) !== (db >= 0)) {
        const t = da / (da - db);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
      }
    }
    return out;
  }

  // Contorno convexo (cadeia monótona) de pontos [x, z, x, z, ...] -> anti-horário, sem colineares
  function convexHullXZ(flat) {
    const pts = [];
    for (let i = 0; i < flat.length; i += 2) pts.push([Math.round(flat[i] * 1000) / 1000, Math.round(flat[i + 1] * 1000) / 1000]);
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const uniq = pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
    if (uniq.length <= 2) return uniq.flat();
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [], upper = [];
    for (const p of uniq) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 1e-9) lower.pop();
      lower.push(p);
    }
    for (let i = uniq.length - 1; i >= 0; i--) {
      const p = uniq[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 1e-9) upper.pop();
      upper.push(p);
    }
    lower.pop();
    upper.pop();
    return lower.concat(upper).flat();
  }

  // Recorta um triângulo na caixa (faixa de altura + retângulo opcional no chão) e devolve o pedaço em XZ
  function clipTriangleToBox(a, b, c, y0, y1, rect) {
    let poly = [a, b, c];
    poly = clipPolyAxis(poly, 1, y0, true); if (poly.length < 1) return null;
    poly = clipPolyAxis(poly, 1, y1, false); if (poly.length < 1) return null;
    if (rect) {
      poly = clipPolyAxis(poly, 0, rect[0], true); if (poly.length < 1) return null;
      poly = clipPolyAxis(poly, 0, rect[2], false); if (poly.length < 1) return null;
      poly = clipPolyAxis(poly, 2, rect[1], true); if (poly.length < 1) return null;
      poly = clipPolyAxis(poly, 2, rect[3], false); if (poly.length < 1) return null;
    }
    const flat = [];
    for (const p of poly) flat.push(p[0], p[2]);
    return flat;
  }

  // Contorno de um protótipo (árvore, pedra...) na faixa de altura, no espaço do próprio modelo (sem folhagem)
  function colliderProfileFromVerts(verts, y0, y1) {
    const pts = [];
    for (let i = 0; i + COLLIDER_STRIDE * 3 <= verts.length; i += COLLIDER_STRIDE * 3) {
      if (isSoftFoliageTri(verts, i)) continue;
      const a = [verts[i], verts[i + 1], verts[i + 2]];
      const b = [verts[i + 13], verts[i + 14], verts[i + 15]];
      const c = [verts[i + 26], verts[i + 27], verts[i + 28]];
      if (Math.max(a[1], b[1], c[1]) < y0 || Math.min(a[1], b[1], c[1]) > y1) continue;
      const piece = clipTriangleToBox(a, b, c, y0, y1, null);
      if (piece) for (const v of piece) pts.push(v);
    }
    return convexHullXZ(pts);
  }

  // Recorta uma malha (já deslocada por ox/oy/oz) por tile do mapa. bandFn(tx, tz) -> [y0, y1] ou null.
  // Os pedaços vão para pieces (Map 'x,y' -> [[x, z, ...], ...]) em coordenadas do jogador (centro do tile = inteiro).
  function sliceVertsIntoTiles(verts, ox, oy, oz, bandFn, pieces) {
    for (let i = 0; i + COLLIDER_STRIDE * 3 <= verts.length; i += COLLIDER_STRIDE * 3) {
      if (isSoftFoliageTri(verts, i)) continue;
      const a = [verts[i] + ox, verts[i + 1] + oy, verts[i + 2] + oz];
      const b = [verts[i + 13] + ox, verts[i + 14] + oy, verts[i + 15] + oz];
      const c = [verts[i + 26] + ox, verts[i + 27] + oy, verts[i + 28] + oz];
      const minY = Math.min(a[1], b[1], c[1]), maxY = Math.max(a[1], b[1], c[1]);
      const tx0 = Math.floor(Math.min(a[0], b[0], c[0])), tx1 = Math.floor(Math.max(a[0], b[0], c[0]) - 1e-6);
      const tz0 = Math.floor(Math.min(a[2], b[2], c[2])), tz1 = Math.floor(Math.max(a[2], b[2], c[2]) - 1e-6);
      for (let tz = tz0; tz <= Math.max(tz0, tz1); tz++) {
        for (let tx = tx0; tx <= Math.max(tx0, tx1); tx++) {
          const band = bandFn(tx, tz);
          if (!band || maxY < band[0] || minY > band[1]) continue;
          const piece = clipTriangleToBox(a, b, c, band[0], band[1], [tx, tz, tx + 1, tz + 1]);
          if (!piece) continue;
          for (let k = 0; k < piece.length; k++) piece[k] -= 0.5;
          const key = `${tx},${tz}`;
          let list = pieces.get(key);
          if (!list) pieces.set(key, (list = []));
          list.push(piece);
        }
      }
    }
  }

  // Junta pedaços que se tocam (mesmo móvel/parede) e devolve um contorno convexo por grupo
  function clusterPiecesToHulls(list) {
    const n = list.length;
    const boxes = list.map((p) => {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (let i = 0; i < p.length; i += 2) {
        x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]);
        z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]);
      }
      return [x0, z0, x1, z1];
    });
    const parent = list.map((_, i) => i);
    const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    const order = boxes.map((_, i) => i).sort((i, j) => boxes[i][0] - boxes[j][0]);
    const TOL = 0.03;
    for (let oi = 0; oi < n; oi++) {
      const i = order[oi];
      for (let oj = oi + 1; oj < n; oj++) {
        const j = order[oj];
        if (boxes[j][0] > boxes[i][2] + TOL) break;
        if (boxes[j][1] > boxes[i][3] + TOL || boxes[i][1] > boxes[j][3] + TOL) continue;
        const ri = find(i), rj = find(j);
        if (ri !== rj) parent[ri] = rj;
      }
    }
    const groups = new Map();
    for (let i = 0; i < n; i++) {
      const r = find(i);
      let g = groups.get(r);
      if (!g) groups.set(r, (g = []));
      for (const v of list[i]) g.push(v);
    }
    const hulls = [];
    for (const g of groups.values()) {
      const h = convexHullXZ(g);
      if (h.length >= 2) hulls.push(h);
    }
    return hulls;
  }

  function appendShopCounter(mb, cx, cz) {
    mb.setMat(MAT.VARNISHED_WOOD);
    const woodUv = slotUv(ATLAS_SLOTS.WOOD);
    mb.addBox(cx, 0.38, cz + 0.55, 0.98, 0.76, 0.78, [1, 1, 1], woodUv, woodUv);
    mb.setMat(MAT.GLOSSY_FRUIT);
    mb.addSphere(cx - 0.20, 0.82, cz + 0.55, 0.10, 0.08, 0.10, 4, 6, [0.90, 0.28, 0.20]);
    mb.addSphere(cx + 0.16, 0.82, cz + 0.55, 0.10, 0.08, 0.10, 4, 6, [0.96, 0.82, 0.22]);
  }

  function appendShippingBin(mb, cx, cz) {
    mb.setMat(MAT.VARNISHED_WOOD);
    const woodUv = slotUv(ATLAS_SLOTS.WOOD);
    mb.addBox(cx, 0.32, cz, 0.86, 0.64, 0.74, [0.86, 0.68, 0.50], woodUv, woodUv);
    mb.setMat(MAT.ROUGH_WOOD);
    mb.addStorybookRoof(cx, 0.62, cz, 0.94, 0.22, 0.84, [0.58, 0.35, 0.17], [0.58, 0.35, 0.17], [0.36, 0.21, 0.11]);
    mb.setMat(MAT.BRUSHED_COPPER);
    mb.addBox(cx, 0.54, cz + 0.39, 0.18, 0.15, 0.06, [0.94, 0.76, 0.26]);
  }

  // -------------------- DECORAÇÃO EXTERNA (colocável pelo jogador) --------------------
  // Frente dos modelos = +z (o jogo gira para ficar de frente para quem colocou)
  function buildGardenLamp() {
    const mb = new MeshBuilder(MAT.ROUGH_STONE);
    mb.addCone(0, 0, 0, 0.17, 0.13, 0.12, 8, [0.56, 0.55, 0.52]);
    mb.setMat(MAT.CAST_IRON);
    mb.addBox(0, 0.62, 0, 0.07, 1.0, 0.07, [0.2, 0.22, 0.26]);
    mb.addBox(0, 1.12, 0, 0.2, 0.03, 0.2, [0.2, 0.22, 0.26]);
    for (const [ox, oz] of [[-0.085, -0.085], [0.085, -0.085], [-0.085, 0.085], [0.085, 0.085]]) {
      mb.addBox(ox, 1.27, oz, 0.025, 0.28, 0.025, [0.18, 0.2, 0.24]);
    }
    mb.setMat(MAT.GLAZED_GLASS);
    mb.addBox(0, 1.27, 0, 0.15, 0.26, 0.15, [1.0, 0.86, 0.46]);
    mb.setMat(MAT.CAST_IRON);
    mb.addCone(0, 1.41, 0, 0.17, 0.02, 0.14, 4, [0.18, 0.2, 0.24]);
    mb.addSphere(0, 1.57, 0, 0.03, 0.03, 0.03, 3, 6, [0.18, 0.2, 0.24]);
    return mb;
  }
  function buildWoodenBench() {
    const mb = new MeshBuilder(MAT.VARNISHED_WOOD);
    const plank = [0.66, 0.42, 0.22], dark = [0.45, 0.27, 0.13];
    for (const z of [-0.12, 0.0, 0.12]) mb.addBox(0, 0.42, z, 1.12, 0.045, 0.1, plank);
    for (const y of [0.64, 0.8]) mb.addBox(0, y, -0.2, 1.12, 0.09, 0.035, plank);
    mb.setMat(MAT.ROUGH_WOOD);
    for (const x of [-0.48, 0.48]) {
      mb.addBox(x, 0.2, 0.13, 0.07, 0.4, 0.07, dark);
      mb.addBox(x, 0.44, -0.18, 0.07, 0.88, 0.07, dark);
      mb.addBox(x, 0.58, -0.02, 0.07, 0.05, 0.36, dark);
      mb.addBox(x, 0.5, 0.13, 0.05, 0.16, 0.05, dark);
    }
    return mb;
  }
  function buildFlowerArch() {
    const mb = new MeshBuilder(MAT.ROUGH_WOOD);
    const wood = [0.56, 0.36, 0.19];
    const R = 0.5, top = 1.75;
    for (const x of [-R, R]) {
      mb.addBox(x, top / 2, 0, 0.1, top, 0.1, wood);
      mb.addBox(x, 0.04, 0, 0.18, 0.08, 0.18, [0.42, 0.26, 0.13]);
    }
    // Arco em semicírculo (blocos de madeira encostados)
    for (let i = 0; i <= 14; i++) {
      const a = Math.PI * (i / 14);
      mb.addBox(Math.cos(a) * R, top + Math.sin(a) * R * 0.75, 0, 0.11, 0.11, 0.1, wood);
    }
    // Trepadeira e flores (folhagem é macia: não bloqueia)
    mb.setMat(MAT.WAXY_FOLIAGE);
    const leaf = [0.26, 0.56, 0.22], leaf2 = [0.34, 0.66, 0.26];
    const flowers = [[1.0, 0.47, 0.66], [1.0, 0.83, 0.23], [0.98, 0.55, 0.72], [0.44, 0.84, 1.0], [1.0, 0.95, 0.95]];
    let fi = 0;
    for (let i = 0; i <= 12; i++) {
      const a = Math.PI * (i / 12);
      const x = Math.cos(a) * R, y = top + Math.sin(a) * R * 0.75;
      mb.addSphere(x, y, 0, 0.11, 0.09, 0.11, 3, 6, i % 2 ? leaf : leaf2);
      if (i % 2 === 0) mb.addSphere(x, y + 0.06, 0.07, 0.05, 0.05, 0.05, 3, 6, flowers[fi++ % flowers.length]);
    }
    for (const x of [-R, R]) {
      for (let k = 0; k < 5; k++) {
        const y = 0.35 + k * 0.3;
        const ox = (k % 2 ? 0.05 : -0.05);
        mb.addSphere(x + ox, y, 0.04, 0.08, 0.1, 0.08, 3, 6, k % 2 ? leaf : leaf2);
        if (k % 2 === 1) mb.addSphere(x + ox, y + 0.04, 0.09, 0.045, 0.045, 0.045, 3, 6, flowers[fi++ % flowers.length]);
      }
    }
    return mb;
  }
  function buildStonePath() {
    const mb = new MeshBuilder(MAT.ROUGH_STONE);
    const stones = [[-0.22, -0.2, 0.2, 0.16, 0.62], [0.2, -0.18, 0.18, 0.15, 0.68], [-0.18, 0.2, 0.19, 0.17, 0.6], [0.22, 0.22, 0.17, 0.15, 0.66], [0.02, 0.0, 0.12, 0.1, 0.7]];
    for (const [x, z, rx, rz, g] of stones) mb.addSphere(x, 0.0, z, rx, 0.035, rz, 2, 7, [g, g * 0.97, g * 0.92]);
    return mb;
  }

  // -------------------- CAVERNA CRISTALINA: cristais e cogumelos que brilham --------------------
  const GLOW_MAT = { roughness: 0.3, metallic: -2.0 }; // shader: cor própria, sem sombra
  function buildCrystalCluster() {
    const mb = new MeshBuilder(MAT.ROUGH_STONE);
    mb.addSphere(0, 0.06, 0, 0.36, 0.14, 0.3, 4, 8, [0.3, 0.27, 0.33]);
    mb.setMat(GLOW_MAT);
    const prisms = [[0, 0, 0.13, 0.78, [0.78, 0.42, 1.0]], [0.17, 0.08, 0.09, 0.52, [0.62, 0.32, 0.98]],
      [-0.16, 0.06, 0.1, 0.6, [0.88, 0.56, 1.0]], [0.05, -0.17, 0.08, 0.44, [0.7, 0.4, 1.0]], [-0.06, 0.18, 0.07, 0.38, [0.95, 0.7, 1.0]]];
    for (const [x, z, r, h, col] of prisms) {
      mb.addCone(x, 0.08, z, r, r * 0.55, h * 0.78, 6, col);
      mb.addCone(x, 0.08 + h * 0.78, z, r * 0.55, 0.01, h * 0.22, 6, [Math.min(1, col[0] * 1.15), Math.min(1, col[1] * 1.2), 1.0]);
    }
    return mb;
  }
  function buildGlowMushrooms() {
    const mb = new MeshBuilder(GLOW_MAT);
    for (const [x, z, s] of [[0, 0, 1], [0.16, 0.1, 0.7], [-0.14, 0.12, 0.6], [0.05, -0.16, 0.55]]) {
      mb.addCone(x, 0, z, 0.035 * s, 0.03 * s, 0.2 * s, 6, [0.62, 0.86, 0.92]);
      mb.addSphere(x, 0.2 * s, z, 0.11 * s, 0.06 * s, 0.11 * s, 4, 8, [0.18, 0.82, 1.0]);
      mb.addSphere(x + 0.03 * s, 0.24 * s, z + 0.02 * s, 0.025 * s, 0.015 * s, 0.025 * s, 2, 5, [0.75, 1.0, 1.0]);
    }
    return mb;
  }

  // Caixa de correio: poste de madeira e caixa azul com a portinha virada para o caminho (+x).
  // A bandeirinha vermelha é desenhada à parte (levanta quando chega carta).
  const MAILBOX_FLAG_HINGE = [-0.12, 0.98, 0.17];
  function appendMailbox(mb, cx, cz) {
    mb.setMat(MAT.ROUGH_STONE);
    mb.addCone(cx, 0, cz, 0.16, 0.12, 0.08, 7, [0.55, 0.54, 0.5]);
    mb.setMat(MAT.ROUGH_WOOD);
    mb.addBox(cx, 0.44, cz, 0.1, 0.8, 0.1, [0.47, 0.3, 0.17]);
    mb.addBox(cx, 0.83, cz, 0.2, 0.04, 0.2, [0.4, 0.25, 0.14]);
    mb.setMat(MAT.BRUSHED_STEEL);
    mb.addBox(cx, 0.97, cz, 0.46, 0.22, 0.3, [0.27, 0.47, 0.7]);
    mb.addSphere(cx, 1.07, cz, 0.23, 0.1, 0.15, 3, 10, [0.3, 0.52, 0.76]);
    mb.setMat(MAT.VARNISHED_WOOD);
    mb.addBox(cx + 0.235, 0.98, cz, 0.025, 0.24, 0.26, [0.88, 0.8, 0.62]);
    mb.setMat(MAT.BRUSHED_COPPER);
    mb.addBox(cx + 0.252, 1.0, cz, 0.02, 0.04, 0.06, [0.95, 0.78, 0.3]);
  }
  function buildMailboxFlag() {
    const mb = new MeshBuilder(MAT.CAST_IRON);
    mb.addBox(0, 0.15, 0, 0.025, 0.3, 0.02, [0.25, 0.26, 0.3]);
    mb.setMat(MAT.MATTE_FABRIC);
    mb.addBox(0.06, 0.26, 0, 0.12, 0.08, 0.016, [0.9, 0.16, 0.12]);
    return mb;
  }

  function buildAtlasTexture(gl, season) {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 1024;
    const ctx = c.getContext('2d');
    const cell = 256;

    const drawCell = (slot, fn) => {
      const cx = (slot % 4) * cell;
      const cy = Math.floor(slot / 4) * cell;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.beginPath();
      ctx.rect(0, 0, cell, cell);
      ctx.clip();
      fn(ctx, cell);
      ctx.restore();
    };

    drawCell(ATLAS_SLOTS.WHITE, (x) => {
      x.fillStyle = '#ffffff';
      x.fillRect(0, 0, cell, cell);
    });

    const tileMapping = [
      [ATLAS_SLOTS.GRASS, TILES.GRASS, 0],
      [ATLAS_SLOTS.GRASS_FLOWER, TILES.GRASS_FLOWER, 0],
      [ATLAS_SLOTS.DIRT, TILES.DIRT, 0],
      [ATLAS_SLOTS.PATH, TILES.PATH, 0],
      [ATLAS_SLOTS.HOUSE_ROOF, TILES.HOUSE_ROOF, 0],
      [ATLAS_SLOTS.HOUSE_WALL, TILES.HOUSE_WALL, 6],
      [ATLAS_SLOTS.DOOR, TILES.DOOR, 7],
      [ATLAS_SLOTS.SHOP_ROOF_A, TILES.SHOP_ROOF, 0],
      [ATLAS_SLOTS.SHOP_WALL, TILES.SHOP_WALL, 6]
    ];
    for (const [slot, tileType, gy] of tileMapping) {
      drawCell(slot, (x) => {
        const tmp = document.createElement('canvas');
        tmp.width = 48; tmp.height = 48;
        const tctx = tmp.getContext('2d');
        const gx = slot === ATLAS_SLOTS.SHOP_ROOF_A ? 2 : 1;
        // drawTile desenha na posição do mapa (gx*48, gy*48): desloca para cair dentro desta telinha 48x48
        // (antes caía fora e a textura ficava vazia/preta — telhado e porta da casa saíam pretos)
        if (tctx.translate) tctx.translate(-gx * 48, -gy * 48);
        SPRITES.drawTile(tctx, tileType, gx, gy, season, 0);
        x.drawImage(tmp, 0, 0, cell, cell);
      });
    }

    drawCell(ATLAS_SLOTS.SHOP_ROOF_B, (x) => {
      const tmp = document.createElement('canvas');
      tmp.width = 48; tmp.height = 48;
      const tctxB = tmp.getContext('2d');
      if (tctxB.translate) tctxB.translate(-48, -4 * 48);
      SPRITES.drawTile(tctxB, TILES.SHOP_ROOF, 1, 4, season, 0);
      x.drawImage(tmp, 0, 0, cell, cell);
    });

    drawCell(ATLAS_SLOTS.WATER, (x) => {
      const pal = SPRITES.SEASON_PALETTES[season] || SPRITES.SEASON_PALETTES.Primavera;
      const g = x.createLinearGradient(0, 0, cell, cell);
      g.addColorStop(0, pal.waterShallow);
      g.addColorStop(1, pal.waterDeep);
      x.fillStyle = g;
      x.fillRect(0, 0, cell, cell);
      x.strokeStyle = 'rgba(235, 252, 255, 0.34)';
      x.lineWidth = 6;
      for (let i = 28; i < cell; i += 52) {
        x.beginPath();
        x.moveTo(12, i);
        x.quadraticCurveTo(75, i - 16, 138, i);
        x.quadraticCurveTo(200, i + 16, 244, i);
        x.stroke();
      }
    });

    drawCell(ATLAS_SLOTS.RIVERBED, (x) => {
      const rng = makeRng(88123);
      x.fillStyle = '#9c8565';
      x.fillRect(0, 0, cell, cell);
      for (let i = 0; i < 42; i++) {
        const px = rng() * cell, py = rng() * cell, pr = 6 + rng() * 14;
        x.fillStyle = i % 2 === 0 ? '#857054' : '#b59e7d';
        x.beginPath();
        x.arc(px, py, pr, 0, Math.PI * 2);
        x.fill();
      }
    });

    drawCell(ATLAS_SLOTS.WOOD, (x) => {
      x.fillStyle = '#8d5528';
      x.fillRect(0, 0, cell, cell);
      for (let i = 0; i < 4; i++) {
        x.fillStyle = i % 2 ? '#9e6332' : '#7f4a20';
        x.fillRect(i * 64 + 3, 0, 58, cell);
        x.fillStyle = '#3f2008';
        x.fillRect(i * 64, 0, 3, cell);
      }
    });

    drawCell(ATLAS_SLOTS.TILLED, (x) => {
      const tmp = document.createElement('canvas');
      tmp.width = 48; tmp.height = 48;
      const tctx = tmp.getContext('2d');
      tctx.fillStyle = '#7a4d24';
      tctx.fillRect(0, 0, 48, 48);
      SPRITES.drawTilledAndCrop(tctx, 0, 0, { watered: false, crop: null }, 0);
      x.drawImage(tmp, 0, 0, cell, cell);
    });
    drawCell(ATLAS_SLOTS.WATERED, (x) => {
      const tmp = document.createElement('canvas');
      tmp.width = 48; tmp.height = 48;
      const tctx = tmp.getContext('2d');
      tctx.fillStyle = '#3b1f0b';
      tctx.fillRect(0, 0, 48, 48);
      SPRITES.drawTilledAndCrop(tctx, 0, 0, { watered: true, crop: null }, 0);
      x.drawImage(tmp, 0, 0, cell, cell);
    });

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  // -------------------- COMPILAÇÃO SHADERS & SHADOW FBO --------------------

  function compileShaderPair(gl, vsSrc, fsSrc) {
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(s));
      }
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(p));
    }
    return p;
  }

  function compileMainProgram(gl) {
    const prog = compileShaderPair(gl, VS_SRC, FS_SRC);
    gl.useProgram(prog);
    const loc = {
      aPos: gl.getAttribLocation(prog, 'aPos'),
      aNorm: gl.getAttribLocation(prog, 'aNorm'),
      aUv: gl.getAttribLocation(prog, 'aUv'),
      aColor: gl.getAttribLocation(prog, 'aColor'),
      aMat: gl.getAttribLocation(prog, 'aMat'),
      aInst: gl.getAttribLocation(prog, 'aInst'),
      aInstMisc: gl.getAttribLocation(prog, 'aInstMisc'),
      uInstanced: gl.getUniformLocation(prog, 'uInstanced'),
      uNature: gl.getUniformLocation(prog, 'uNature'),
      uSkyTex: gl.getUniformLocation(prog, 'uSkyTex'),
      uSkyParams: gl.getUniformLocation(prog, 'uSkyParams'),
      uViewProj: gl.getUniformLocation(prog, 'uViewProj'),
      uLightViewProj: gl.getUniformLocation(prog, 'uLightViewProj'),
      uOffset: gl.getUniformLocation(prog, 'uOffset'),
      uScale: gl.getUniformLocation(prog, 'uScale'),
      uRotY: gl.getUniformLocation(prog, 'uRotY'),
      uRotX: gl.getUniformLocation(prog, 'uRotX'),
      uRotZ: gl.getUniformLocation(prog, 'uRotZ'),
      uWindStrength: gl.getUniformLocation(prog, 'uWindStrength'),
      uCamPos: gl.getUniformLocation(prog, 'uCamPos'),
      uSunDir: gl.getUniformLocation(prog, 'uSunDir'),
      uSunColor: gl.getUniformLocation(prog, 'uSunColor'),
      uSkyAmbient: gl.getUniformLocation(prog, 'uSkyAmbient'),
      uGroundAmbient: gl.getUniformLocation(prog, 'uGroundAmbient'),
      uHorizonColor: gl.getUniformLocation(prog, 'uHorizonColor'),
      uZenithColor: gl.getUniformLocation(prog, 'uZenithColor'),
      uFogColor: gl.getUniformLocation(prog, 'uFogColor'),
      uFogNear: gl.getUniformLocation(prog, 'uFogNear'),
      uFogFar: gl.getUniformLocation(prog, 'uFogFar'),
      uUnlit: gl.getUniformLocation(prog, 'uUnlit'),
      uIsSky: gl.getUniformLocation(prog, 'uIsSky'),
      uIsWater: gl.getUniformLocation(prog, 'uIsWater'),
      uTime: gl.getUniformLocation(prog, 'uTime'),
      uAlpha: gl.getUniformLocation(prog, 'uAlpha'),
      uNearFade: gl.getUniformLocation(prog, 'uNearFade'),
      uFallFoam: gl.getUniformLocation(prog, 'uFallFoam'),
      uNearTrees: gl.getUniformLocation(prog, 'uNearTrees'),
      uTint: gl.getUniformLocation(prog, 'uTint'),
      uMatOverride: gl.getUniformLocation(prog, 'uMatOverride'),
      uGrassColorA: gl.getUniformLocation(prog, 'uGrassColorA'),
      uGrassColorB: gl.getUniformLocation(prog, 'uGrassColorB'),
      uDirtColorA: gl.getUniformLocation(prog, 'uDirtColorA'),
      uDirtColorB: gl.getUniformLocation(prog, 'uDirtColorB'),
      uPointPos: gl.getUniformLocation(prog, 'uPointPos'),
      uPointColor: gl.getUniformLocation(prog, 'uPointColor'),
      uPointStrength: gl.getUniformLocation(prog, 'uPointStrength'),
      uAtlas: gl.getUniformLocation(prog, 'uAtlas'),
      uShadowMap: gl.getUniformLocation(prog, 'uShadowMap'),
      uUseShadow: gl.getUniformLocation(prog, 'uUseShadow')
    };
    return { prog, loc };
  }

  function createShadowFBO(gl, size = 1536) {
    if (!gl.createFramebuffer || !gl.createRenderbuffer) return null;
    try {
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);

      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      const rb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, size, size);

      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);

      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (!ok) return null;

      const sProg = compileShaderPair(gl, SHADOW_VS_SRC, SHADOW_FS_SRC);
      const sLoc = {
        aPos: gl.getAttribLocation(sProg, 'aPos'),
        aUv: gl.getAttribLocation(sProg, 'aUv'),
        aInst: gl.getAttribLocation(sProg, 'aInst'),
        aInstMisc: gl.getAttribLocation(sProg, 'aInstMisc'),
        uInstanced: gl.getUniformLocation(sProg, 'uInstanced'),
        uCutout: gl.getUniformLocation(sProg, 'uCutout'),
        uCutTex: gl.getUniformLocation(sProg, 'uCutTex'),
        uLightViewProj: gl.getUniformLocation(sProg, 'uLightViewProj'),
        uOffset: gl.getUniformLocation(sProg, 'uOffset'),
        uScale: gl.getUniformLocation(sProg, 'uScale'),
        uRotY: gl.getUniformLocation(sProg, 'uRotY'),
        uRotX: gl.getUniformLocation(sProg, 'uRotX'),
        uRotZ: gl.getUniformLocation(sProg, 'uRotZ'),
        uWindStrength: gl.getUniformLocation(sProg, 'uWindStrength'),
        uTime: gl.getUniformLocation(sProg, 'uTime')
      };
      return { fbo, tex, size, sProg, sLoc };
    } catch (_) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return null;
    }
  }

  // -------------------- CONSTRUÇÃO ARQUITETÔNICA MEDIEVAL COZY FANTASY --------------------

  // Casa da fazenda ampliada (8x8 blocos) com interior navegável.
  // parts.base: piso, paredes até meia altura, móveis (sempre visível)
  // parts.upper: metade de cima das paredes, forro e lustre (some na vista em corte, 3ª pessoa dentro de casa)
  // parts.roof: telhado, mansarda e alpendre (também some na vista em corte); parts.fol: floreiras e vasos
  // Coordenadas locais do vale original: tiles x 2..9, z 0..7; porta no tile (7,7).
  const HOUSE_FLOOR_Y = 0.30;
  // Caixas de mira dos móveis (altura acima do assoalho) -> tipo de interação
  const FURNITURE_PICK = {
    [TILES.BED]: { kind: 'bed', h: 0.62 },
    [TILES.DESK]: { kind: 'desk', h: 0.9 },
    [TILES.STORAGE]: { kind: 'storage', h: 0.72 },
    [TILES.STOVE]: { kind: 'stove', h: 0.95 },
    [TILES.KITCHEN]: { kind: 'stove', h: 0.95 },
    [TILES.FIREPLACE]: { kind: 'fireplace', h: 1.25 },
    [TILES.BOOKSHELF]: { kind: 'bookshelf', h: 1.6 },
    [TILES.WARDROBE]: { kind: 'wardrobe', h: 1.72 },
    [TILES.TABLE]: { kind: 'table', h: 0.75 }
  };
  function buildEnterableFarmhouse(parts, season) {
    const { base, upper, roof, fol } = parts;
    const stone = [0.55, 0.53, 0.49];
    const stucco = [0.95, 0.89, 0.76];
    const oak = [0.35, 0.21, 0.11];
    const warmWood = [0.54, 0.33, 0.16];
    const plank = [0.78, 0.56, 0.34];
    const shutter = [0.28, 0.48, 0.34];
    const glassWarm = [0.98, 0.86, 0.52];
    const roofCol = season === 'Inverno' ? [0.92, 0.96, 1.0] : [0.74, 0.31, 0.21];
    const woodUv = slotUv(ATLAS_SLOTS.WOOD);
    const roofUv = slotUv(ATLAS_SLOTS.HOUSE_ROOF);

    const X0 = 2.5, X1 = 9.5, Z0 = 0.5, Z1 = 7.5; // linhas centrais das paredes
    const T = 0.30;                                // espessura das paredes
    const FLOOR = HOUSE_FLOOR_Y, TOP = 2.15, CUT = 1.15;

    // Caixa que se divide na altura de corte: embaixo vai para a base, em cima para a parte que some na vista em corte
    const box = (x0, x1, y0, y1, z0, z1, col, mat, uvTop = null, uvSide = null) => {
      const emit = (mb, a, b2) => {
        if (b2 - a < 0.004) return;
        mb.setMat(mat);
        mb.addBox((x0 + x1) / 2, (a + b2) / 2, (z0 + z1) / 2, x1 - x0, b2 - a, z1 - z0, col, uvTop, uvSide);
      };
      emit(base, y0, Math.min(y1, CUT));
      emit(upper, Math.max(y0, CUT), y1);
    };
    // Paredes com aberturas (porta/janelas): along = 'x' (z fixo) ou 'z' (x fixo)
    const wall = (along, fixed, from, to, openings) => {
      const seg = (a, b2, y0, y1) => {
        if (b2 - a < 0.004 || y1 - y0 < 0.004) return;
        if (along === 'x') box(a, b2, y0, y1, fixed - T / 2, fixed + T / 2, stucco, MAT.PLASTER_WALL);
        else box(fixed - T / 2, fixed + T / 2, y0, y1, a, b2, stucco, MAT.PLASTER_WALL);
      };
      let cursor = from;
      for (const op of openings.slice().sort((p1, p2) => p1.a - p2.a)) {
        seg(cursor, op.a, 0, TOP);
        seg(op.a, op.b, 0, op.y0);
        seg(op.a, op.b, op.y1, TOP);
        cursor = op.b;
      }
      seg(cursor, to, 0, TOP);
    };
    // Janela: vidro aquecido + moldura + venezianas por fora (+ floreira opcional)
    const windowAt = (along, fixed, a, b2, y0, y1, outward, withFlowers) => {
      const mid = (a + b2) / 2;
      const w = b2 - a;
      const glass = (x0, x1, yy0, yy1, z0, z1) => box(x0, x1, yy0, yy1, z0, z1, glassWarm, MAT.GLAZED_GLASS);
      const frame = (x0, x1, yy0, yy1, z0, z1) => box(x0, x1, yy0, yy1, z0, z1, oak, MAT.ROUGH_WOOD);
      const d = T / 2 + 0.03;
      if (along === 'x') {
        glass(a, b2, y0, y1, fixed - 0.02, fixed + 0.02);
        frame(a - 0.05, b2 + 0.05, y0 - 0.06, y0, fixed - d, fixed + d);
        frame(a - 0.05, b2 + 0.05, y1, y1 + 0.06, fixed - d, fixed + d);
        frame(mid - 0.03, mid + 0.03, y0, y1, fixed - 0.04, fixed + 0.04);
        const zo = fixed + outward * (T / 2 + 0.03);
        box(a - 0.26, a - 0.04, y0, y1, zo - 0.025, zo + 0.025, shutter, MAT.VARNISHED_WOOD);
        box(b2 + 0.04, b2 + 0.26, y0, y1, zo - 0.025, zo + 0.025, shutter, MAT.VARNISHED_WOOD);
        if (withFlowers) {
          const zf = fixed + outward * (T / 2 + 0.11);
          box(a - 0.02, b2 + 0.02, y0 - 0.24, y0 - 0.08, zf - 0.09, zf + 0.09, warmWood, MAT.ROUGH_WOOD);
          fol.addCanopyPuff(mid, y0 - 0.02, zf, w * 0.45, 0.12, 0.12, [mid, y0 - 0.1, zf], [0.16, 0.42, 0.18], [0.28, 0.62, 0.24], [0.45, 0.78, 0.28]);
          if (season !== 'Inverno') {
            base.setMat(MAT.GLOSSY_FRUIT);
            base.addSphere(mid - w * 0.22, y0 + 0.06, zf + outward * 0.04, 0.055, 0.045, 0.055, 4, 6, [1.0, 0.52, 0.68]);
            base.addSphere(mid + w * 0.2, y0 + 0.06, zf + outward * 0.04, 0.055, 0.045, 0.055, 4, 6, [1.0, 0.86, 0.28]);
          }
        }
      } else {
        glass(fixed - 0.02, fixed + 0.02, y0, y1, a, b2);
        frame(fixed - d, fixed + d, y0 - 0.06, y0, a - 0.05, b2 + 0.05);
        frame(fixed - d, fixed + d, y1, y1 + 0.06, a - 0.05, b2 + 0.05);
        frame(fixed - 0.04, fixed + 0.04, y0, y1, mid - 0.03, mid + 0.03);
        const xo = fixed + outward * (T / 2 + 0.03);
        box(xo - 0.025, xo + 0.025, y0, y1, a - 0.26, a - 0.04, shutter, MAT.VARNISHED_WOOD);
        box(xo - 0.025, xo + 0.025, y0, y1, b2 + 0.04, b2 + 0.26, shutter, MAT.VARNISHED_WOOD);
        if (withFlowers) {
          const xf = fixed + outward * (T / 2 + 0.11);
          box(xf - 0.09, xf + 0.09, y0 - 0.24, y0 - 0.08, a - 0.02, b2 + 0.02, warmWood, MAT.ROUGH_WOOD);
          fol.addCanopyPuff(xf, y0 - 0.02, mid, 0.12, 0.12, w * 0.45, [xf, y0 - 0.1, mid], [0.16, 0.42, 0.18], [0.28, 0.62, 0.24], [0.45, 0.78, 0.28]);
        }
      }
    };

    // 1. Alicerce de pedra + assoalho de tábuas
    base.setMat(MAT.ROUGH_STONE);
    base.addBox(6.0, FLOOR / 2, 4.0, 7.6, FLOOR, 7.6, stone);
    base.setMat(MAT.VARNISHED_WOOD);
    base.addBox(6.0, FLOOR + 0.006, 4.0, 6.72, 0.012, 6.72, plank, woodUv, woodUv);

    // 2. Paredes com porta e janelas
    const winS = { a: 3.8, b: 4.8, y0: 0.95, y1: 1.65 };
    const door = { a: 7.05, b: 7.95, y0: 0, y1: 1.8 };
    const winN = { a: 3.5, b: 4.5, y0: 1.0, y1: 1.65 };
    const winW = { a: 4.05, b: 4.95, y0: 0.95, y1: 1.65 };
    const winE = { a: 5.05, b: 5.95, y0: 0.95, y1: 1.65 };
    wall('x', Z1, X0 - T / 2, X1 + T / 2, [winS, door]);
    wall('x', Z0, X0 - T / 2, X1 + T / 2, [winN]);
    wall('z', X0, Z0 + T / 2, Z1 - T / 2, [winW]);
    wall('z', X1, Z0 + T / 2, Z1 - T / 2, [winE]);
    windowAt('x', Z1, winS.a, winS.b, winS.y0, winS.y1, 1, true);
    windowAt('x', Z0, winN.a, winN.b, winN.y0, winN.y1, -1, false);
    windowAt('z', X0, winW.a, winW.b, winW.y0, winW.y1, -1, false);
    windowAt('z', X1, winE.a, winE.b, winE.y0, winE.y1, 1, true);

    // Lambri de madeira por dentro (parte baixa das paredes)
    const ins = T / 2 + 0.016;
    box(X0 + T / 2, door.a, FLOOR, 0.86, Z1 - ins - 0.015, Z1 - ins + 0.015, warmWood, MAT.VARNISHED_WOOD);
    box(door.b, X1 - T / 2, FLOOR, 0.86, Z1 - ins - 0.015, Z1 - ins + 0.015, warmWood, MAT.VARNISHED_WOOD);
    box(X0 + T / 2, X1 - T / 2, FLOOR, 0.86, Z0 + ins - 0.015, Z0 + ins + 0.015, warmWood, MAT.VARNISHED_WOOD);
    box(X0 + ins - 0.015, X0 + ins + 0.015, FLOOR, 0.86, Z0 + T / 2, Z1 - T / 2, warmWood, MAT.VARNISHED_WOOD);
    box(X1 - ins - 0.015, X1 - ins + 0.015, FLOOR, 0.86, Z0 + T / 2, Z1 - T / 2, warmWood, MAT.VARNISHED_WOOD);

    // 3. Enxaimel por fora: pilares de canto, montantes e vigas
    const ox = T / 2 + 0.02;
    for (const [px, pz] of [[X0 - T / 2, Z0 - T / 2], [X1 + T / 2, Z0 - T / 2], [X0 - T / 2, Z1 + T / 2], [X1 + T / 2, Z1 + T / 2]]) {
      box(px - 0.08, px + 0.08, 0.2, TOP, pz - 0.08, pz + 0.08, oak, MAT.ROUGH_WOOD);
    }
    for (const sx of [5.6, 6.95, 8.05]) box(sx - 0.05, sx + 0.05, 0.2, TOP, Z1 + ox - 0.04, Z1 + ox + 0.04, oak, MAT.ROUGH_WOOD);
    for (const sx of [5.9, 8.7]) box(sx - 0.05, sx + 0.05, 0.2, TOP, Z0 - ox - 0.04, Z0 - ox + 0.04, oak, MAT.ROUGH_WOOD);
    for (const sz of [2.4, 6.2]) {
      box(X0 - ox - 0.04, X0 - ox + 0.04, 0.2, TOP, sz - 0.05, sz + 0.05, oak, MAT.ROUGH_WOOD);
      box(X1 + ox - 0.04, X1 + ox + 0.04, 0.2, TOP, sz - 0.05, sz + 0.05, oak, MAT.ROUGH_WOOD);
    }
    for (const by of [0.88, TOP - 0.05]) {
      if (by < 1.0) {
        box(X0 - T / 2, door.a - 0.06, by - 0.05, by + 0.05, Z1 + ox - 0.04, Z1 + ox + 0.04, oak, MAT.ROUGH_WOOD);
        box(door.b + 0.06, X1 + T / 2, by - 0.05, by + 0.05, Z1 + ox - 0.04, Z1 + ox + 0.04, oak, MAT.ROUGH_WOOD);
      } else {
        box(X0 - T / 2, X1 + T / 2, by - 0.05, by + 0.05, Z1 + ox - 0.04, Z1 + ox + 0.04, oak, MAT.ROUGH_WOOD);
      }
      box(X0 - T / 2, X1 + T / 2, by - 0.05, by + 0.05, Z0 - ox - 0.04, Z0 - ox + 0.04, oak, MAT.ROUGH_WOOD);
      box(X0 - ox - 0.04, X0 - ox + 0.04, by - 0.05, by + 0.05, Z0 - T / 2, Z1 + T / 2, oak, MAT.ROUGH_WOOD);
      box(X1 + ox - 0.04, X1 + ox + 0.04, by - 0.05, by + 0.05, Z0 - T / 2, Z1 + T / 2, oak, MAT.ROUGH_WOOD);
    }

    // 4. Batente da porta + porta aberta para dentro + degraus + alpendre
    box(door.a - 0.08, door.a, 0, door.y1 + 0.06, Z1 - T / 2 - 0.03, Z1 + T / 2 + 0.03, oak, MAT.ROUGH_WOOD);
    box(door.b, door.b + 0.08, 0, door.y1 + 0.06, Z1 - T / 2 - 0.03, Z1 + T / 2 + 0.03, oak, MAT.ROUGH_WOOD);
    box(door.a - 0.08, door.b + 0.08, door.y1, door.y1 + 0.08, Z1 - T / 2 - 0.03, Z1 + T / 2 + 0.03, oak, MAT.ROUGH_WOOD);
    box(door.a, door.a + 0.07, FLOOR, door.y1 - 0.04, Z1 - T / 2 - 0.86, Z1 - T / 2 - 0.02, warmWood, MAT.VARNISHED_WOOD);
    for (const py of [0.7, 1.35]) box(door.a + 0.07, door.a + 0.09, py - 0.04, py + 0.04, Z1 - T / 2 - 0.8, Z1 - T / 2 - 0.08, oak, MAT.ROUGH_WOOD);
    base.setMat(MAT.BRUSHED_COPPER);
    base.addSphere(door.a + 0.1, 0.98, Z1 - T / 2 - 0.72, 0.04, 0.04, 0.04, 4, 6, [0.95, 0.78, 0.28]);
    base.setMat(MAT.ROUGH_STONE);
    base.addBox(7.5, 0.1, Z1 + 0.6, 1.4, 0.2, 0.5, stone);
    base.addBox(7.5, 0.05, Z1 + 0.98, 1.16, 0.1, 0.3, stone);
    for (const px of [6.82, 8.18]) box(px - 0.06, px + 0.06, 0, 1.92, Z1 + 0.9, Z1 + 1.02, oak, MAT.ROUGH_WOOD);
    roof.setMat(MAT.TERRACOTTA);
    roof.addStorybookRoof(7.5, 1.9, Z1 + 0.62, 1.75, 0.46, 1.0, roofCol, stucco, oak, roofUv);
    roof.setMat(MAT.GLAZED_GLASS);
    roof.addSphere(8.32, 1.56, Z1 + 0.62, 0.11, 0.13, 0.11, 5, 8, glassWarm);

    // 5. Forro de madeira com vigas + lustre de lampião (por dentro)
    upper.setMat(MAT.VARNISHED_WOOD);
    upper.addBox(6.0, TOP - 0.03, 4.0, X1 - X0, 0.06, Z1 - Z0, [0.62, 0.44, 0.27], woodUv, woodUv);
    upper.setMat(MAT.ROUGH_WOOD);
    for (const bz of [2.3, 4.0, 5.7]) upper.addBox(6.0, TOP - 0.12, bz, X1 - X0 - 0.1, 0.12, 0.14, oak);
    upper.setMat(MAT.CAST_IRON);
    upper.addBox(6.0, TOP - 0.17, 4.0, 0.03, 0.2, 0.03, [0.2, 0.2, 0.22]);
    upper.addCone(6.0, TOP - 0.3, 4.0, 0.12, 0.05, 0.05, 8, [0.2, 0.2, 0.22]);
    upper.setMat(MAT.GLAZED_GLASS);
    upper.addSphere(6.0, TOP - 0.36, 4.0, 0.085, 0.1, 0.085, 5, 8, glassWarm);

    // 6. Telhado grande + mansarda sobre a porta
    roof.setMat(MAT.TERRACOTTA);
    roof.addStorybookRoof(6.0, TOP, 4.0, 8.0, 2.3, 8.3, roofCol, stucco, oak, roofUv);
    roof.setMat(MAT.PLASTER_WALL);
    roof.addBox(7.5, TOP + 0.62, 6.45, 1.1, 0.75, 1.0, stucco);
    roof.setMat(MAT.GLAZED_GLASS);
    roof.addBox(7.5, TOP + 0.62, 6.97, 0.46, 0.4, 0.05, glassWarm);
    roof.setMat(MAT.TERRACOTTA);
    roof.addStorybookRoof(7.5, TOP + 0.95, 6.48, 1.32, 0.5, 1.2, roofCol, stucco, oak, roofUv);

    // 7. Chaminé de pedra (por fora da parede norte, sobre a lareira)
    base.setMat(MAT.ROUGH_STONE);
    base.addBox(7.5, CUT / 2, Z0 - T / 2 - 0.2, 0.8, CUT, 0.5, [0.52, 0.48, 0.45]);
    roof.setMat(MAT.ROUGH_STONE);
    roof.addBox(7.5, (CUT + 5.0) / 2, Z0 - T / 2 - 0.2, 0.8, 5.0 - CUT, 0.5, [0.52, 0.48, 0.45]);
    roof.setMat(MAT.TERRACOTTA);
    roof.addCone(7.36, 5.0, Z0 - T / 2 - 0.2, 0.12, 0.14, 0.26, 7, [0.68, 0.32, 0.22]);
    roof.addCone(7.64, 5.0, Z0 - T / 2 - 0.2, 0.12, 0.14, 0.26, 7, [0.68, 0.32, 0.22]);

    // 8. Detalhes de fora: lenha empilhada e barril
    base.setMat(MAT.VARNISHED_WOOD);
    base.addCone(2.2, 0, Z1 + 0.55, 0.22, 0.2, 0.48, 9, warmWood);
    base.setMat(MAT.ROUGH_WOOD);
    for (let l = 0; l < 3; l++) base.addBox(9.6, 0.1 + l * 0.12, Z1 + 0.5, 0.42, 0.11, 0.22, [0.46, 0.28, 0.14]);

    // -------------------- MÓVEIS (todos na base) --------------------
    const F = FLOOR;
    // Tapete trançado
    base.setMat(MAT.MATTE_FABRIC);
    base.addBox(6.1, F + 0.02, 4.7, 2.5, 0.02, 2.9, [0.62, 0.22, 0.18]);
    base.addBox(6.1, F + 0.032, 4.7, 2.1, 0.02, 2.5, [0.86, 0.68, 0.36]);
    base.addBox(6.1, F + 0.044, 4.7, 1.5, 0.02, 1.9, [0.30, 0.44, 0.56]);

    // Cama de casal (tiles 3,1 e 4,1)
    base.setMat(MAT.VARNISHED_WOOD);
    base.addBox(3.84, F + 0.12, 1.34, 2.22, 0.24, 1.22, warmWood);
    base.addBox(2.78, F + 0.45, 1.34, 0.1, 0.9, 1.28, oak);
    base.addBox(4.95, F + 0.24, 1.34, 0.08, 0.48, 1.24, oak);
    base.setMat(MAT.MATTE_FABRIC);
    base.addBox(3.84, F + 0.31, 1.34, 2.08, 0.14, 1.12, [0.96, 0.93, 0.86]);
    base.addBox(4.25, F + 0.39, 1.34, 1.34, 0.06, 1.18, [0.74, 0.24, 0.20]);
    base.addBox(4.25, F + 0.425, 1.34, 1.1, 0.012, 0.96, [0.93, 0.80, 0.46]);
    base.addBox(3.12, F + 0.43, 1.06, 0.42, 0.12, 0.44, [1, 1, 1]);
    base.addBox(3.12, F + 0.43, 1.62, 0.42, 0.12, 0.44, [1, 1, 1]);

    // Estante de livros (6,1)
    base.setMat(MAT.ROUGH_WOOD);
    base.addBox(6.5, F + 0.78, 0.92, 0.86, 1.56, 0.44, oak);
    const bookCols = [[0.62, 0.18, 0.16], [0.20, 0.36, 0.58], [0.26, 0.48, 0.24], [0.78, 0.58, 0.22], [0.48, 0.24, 0.44]];
    for (let shelf = 0; shelf < 3; shelf++) {
      const sy = F + 0.12 + shelf * 0.48;
      base.setMat(MAT.VARNISHED_WOOD);
      base.addBox(6.5, sy, 1.13, 0.8, 0.03, 0.06, warmWood);
      base.setMat(MAT.MATTE_FABRIC);
      for (let k = 0; k < 6; k++) {
        const bh = 0.26 + ((k * 7 + shelf * 3) % 5) * 0.03;
        base.addBox(6.17 + k * 0.13, sy + 0.03 + bh / 2, 1.08, 0.1, bh, 0.26, bookCols[(k + shelf) % bookCols.length]);
      }
    }

    // Lareira de pedra (7,1)
    base.setMat(MAT.ROUGH_STONE);
    base.addBox(7.5, F + 0.55, 0.94, 1.02, 1.1, 0.56, [0.58, 0.55, 0.51]);
    base.setMat(MAT.CAST_IRON);
    base.addBox(7.5, F + 0.32, 1.13, 0.62, 0.56, 0.22, [0.10, 0.08, 0.07]);
    base.setMat(MAT.VARNISHED_WOOD);
    base.addBox(7.5, F + 1.14, 1.0, 1.14, 0.09, 0.66, warmWood);
    base.setMat(MAT.ROUGH_WOOD);
    base.addBox(7.42, F + 0.08, 1.12, 0.5, 0.08, 0.1, [0.42, 0.25, 0.12]);
    base.addBox(7.58, F + 0.15, 1.1, 0.46, 0.08, 0.1, [0.36, 0.21, 0.1]);
    base.setMat(MAT.GLOSSY_FRUIT);
    base.addSphere(7.22, F + 1.25, 1.0, 0.06, 0.08, 0.06, 4, 6, [0.82, 0.30, 0.22]);
    base.addSphere(7.78, F + 1.24, 1.0, 0.05, 0.06, 0.05, 4, 6, [0.92, 0.82, 0.40]);

    // Guarda-roupa (8,1)
    base.setMat(MAT.VARNISHED_WOOD);
    base.addBox(8.7, F + 0.82, 0.95, 1.12, 1.64, 0.56, [0.50, 0.30, 0.15]);
    base.setMat(MAT.ROUGH_WOOD);
    base.addBox(8.7, F + 0.82, 1.235, 0.02, 1.5, 0.02, oak);
    base.addBox(8.7, F + 1.68, 0.95, 1.18, 0.08, 0.6, oak);
    base.setMat(MAT.BRUSHED_COPPER);
    base.addSphere(8.62, F + 0.9, 1.25, 0.03, 0.03, 0.03, 4, 6, [0.95, 0.78, 0.28]);
    base.addSphere(8.78, F + 0.9, 1.25, 0.03, 0.03, 0.03, 4, 6, [0.95, 0.78, 0.28]);

    // Escrivaninha com livro aberto, pena e vela (3,3)
    base.setMat(MAT.VARNISHED_WOOD);
    base.addBox(3.08, F + 0.62, 3.5, 0.76, 0.06, 0.84, warmWood);
    for (const [lx, lz] of [[2.76, 3.14], [3.4, 3.14], [2.76, 3.86], [3.4, 3.86]]) base.addBox(lx, F + 0.3, lz, 0.06, 0.6, 0.06, oak);
    base.setMat(MAT.MATTE_FABRIC);
    base.addBox(3.1, F + 0.66, 3.42, 0.34, 0.02, 0.26, [0.96, 0.94, 0.88]);
    base.addBox(3.1, F + 0.67, 3.42, 0.02, 0.012, 0.26, [0.42, 0.25, 0.12]);
    base.setMat(MAT.GLAZED_GLASS);
    base.addCone(2.9, F + 0.65, 3.8, 0.04, 0.035, 0.14, 6, [0.98, 0.95, 0.85]);
    base.addSphere(2.9, F + 0.83, 3.8, 0.025, 0.04, 0.025, 4, 6, [1.0, 0.82, 0.38]);
    // Xícara de café ao lado do livro (Kenney Food Kit)
    appendFoodModel(base, 'cup-coffee', { fit: 0.12, x: 3.3, y: F + 0.65, z: 3.76, rotY: -0.6 });
    base.setMat(MAT.ROUGH_WOOD);
    base.addBox(3.75, F + 0.32, 3.5, 0.34, 0.05, 0.34, warmWood);
    for (const [lx, lz] of [[3.62, 3.37], [3.88, 3.37], [3.62, 3.63], [3.88, 3.63]]) base.addBox(lx, F + 0.16, lz, 0.04, 0.32, 0.04, oak);
    base.addBox(3.92, F + 0.55, 3.5, 0.04, 0.46, 0.34, oak);

    // Baú com ferragens (8,3)
    base.setMat(MAT.VARNISHED_WOOD);
    base.addBox(8.85, F + 0.27, 3.5, 0.84, 0.54, 0.74, [0.55, 0.34, 0.16]);
    base.addBox(8.85, F + 0.58, 3.5, 0.88, 0.1, 0.78, [0.48, 0.29, 0.13]);
    base.setMat(MAT.BRUSHED_COPPER);
    for (const bz of [3.22, 3.78]) base.addBox(8.85, F + 0.32, bz, 0.9, 0.62, 0.05, [0.78, 0.56, 0.24]);
    base.addBox(8.42, F + 0.46, 3.5, 0.04, 0.14, 0.12, [0.95, 0.78, 0.28]);

    // Mesa redonda com banquinhos, pão e vaso de flores (5,4)
    base.setMat(MAT.VARNISHED_WOOD);
    base.addCone(5.5, F + 0.6, 4.5, 0.46, 0.46, 0.06, 14, warmWood);
    base.addCone(5.5, F, 4.5, 0.16, 0.07, 0.6, 8, oak);
    for (const sx of [4.92, 6.08]) {
      base.addCone(sx, F + 0.36, 4.5, 0.17, 0.17, 0.05, 10, warmWood);
      base.addCone(sx, F, 4.5, 0.06, 0.05, 0.36, 6, oak);
    }
    // Pão caseiro num prato (Kenney Food Kit) — esfera de pão como reserva se o kit não carregar
    if (!appendFoodModel(base, 'plate', { fit: 0.30, x: 5.34, y: F + 0.66, z: 4.4 })) {
      base.setMat(MAT.GLOSSY_FRUIT);
      base.addSphere(5.36, F + 0.72, 4.4, 0.12, 0.07, 0.08, 5, 8, [0.86, 0.62, 0.32]);
    } else {
      appendFoodModel(base, 'loaf-round', { fit: 0.20, x: 5.34, y: F + 0.69, z: 4.4, rotY: 0.5, mat: MAT.STRAW_WOVEN });
    }
    appendFoodModel(base, 'cup-coffee', { fit: 0.11, x: 5.66, y: F + 0.66, z: 4.3, rotY: 2.2 });
    base.setMat(MAT.TERRACOTTA);
    base.addCone(5.64, F + 0.66, 4.62, 0.07, 0.05, 0.16, 7, [0.64, 0.34, 0.22]);
    fol.addCanopyPuff(5.64, F + 0.88, 4.62, 0.12, 0.09, 0.12, [5.64, F + 0.8, 4.62], [0.16, 0.42, 0.18], [0.28, 0.62, 0.24], [0.45, 0.78, 0.28]);
    if (season !== 'Inverno') {
      base.setMat(MAT.GLOSSY_FRUIT);
      base.addSphere(5.6, F + 0.98, 4.6, 0.04, 0.035, 0.04, 4, 6, [1.0, 0.52, 0.68]);
      base.addSphere(5.69, F + 0.96, 4.66, 0.04, 0.035, 0.04, 4, 6, [1.0, 0.86, 0.28]);
    }

    // Fogão a lenha de ferro com panela e chaminé (3,5)
    base.setMat(MAT.CAST_IRON);
    base.addBox(3.1, F + 0.36, 5.5, 0.78, 0.72, 0.8, [0.18, 0.18, 0.2]);
    base.addBox(3.51, F + 0.3, 5.5, 0.03, 0.34, 0.5, [0.32, 0.3, 0.3]);
    base.addBox(3.1, F + 0.735, 5.5, 0.82, 0.03, 0.84, [0.12, 0.12, 0.13]);
    // Panela de ensopado e frigideira (Kenney Food Kit) — panela de cobre como reserva
    if (!appendFoodModel(base, 'pot-stew', { fit: 0.36, x: 3.15, y: F + 0.75, z: 5.62, rotY: Math.PI / 2, mat: MAT.CAST_IRON })) {
      base.setMat(MAT.BRUSHED_COPPER);
      base.addCone(3.18, F + 0.75, 5.62, 0.16, 0.15, 0.18, 10, [0.80, 0.48, 0.24]);
    }
    appendFoodModel(base, 'frying-pan', { fit: 0.32, x: 3.24, y: F + 0.75, z: 5.3, rotY: Math.PI / 2, mat: MAT.CAST_IRON });
    box(2.88, 2.98, F + 0.75, TOP, 5.24, 5.34, [0.16, 0.16, 0.18], MAT.CAST_IRON);

    // Bancada da cozinha com tábua e cesta de legumes (3,6)
    base.setMat(MAT.VARNISHED_WOOD);
    base.addBox(3.1, F + 0.34, 6.68, 0.8, 0.68, 1.22, warmWood);
    base.addBox(3.12, F + 0.7, 6.68, 0.86, 0.05, 1.28, [0.66, 0.47, 0.28]);
    // Tábua de corte, faqueiro e cesta de legumes (Kenney Food Kit) — formas simples como reserva
    const hasKitchenKit = appendFoodModel(base, 'cutting-board', { fit: 0.40, x: 3.16, y: F + 0.725, z: 6.4, mat: MAT.VARNISHED_WOOD });
    if (!hasKitchenKit) {
      base.setMat(MAT.ROUGH_WOOD);
      base.addBox(3.15, F + 0.735, 6.4, 0.38, 0.025, 0.28, [0.78, 0.6, 0.38]);
    } else {
      appendFoodModel(base, 'knife-block', { fit: 0.22, x: 2.86, y: F + 0.725, z: 6.16, rotY: Math.PI / 2, mat: MAT.VARNISHED_WOOD });
      appendFoodModel(base, 'cheese', { fit: 0.13, x: 3.2, y: F + 0.755, z: 6.46, rotY: 0.7 });
    }
    base.setMat(MAT.MATTE_FABRIC);
    base.addCone(3.12, F + 0.725, 6.95, 0.17, 0.2, 0.12, 9, [0.66, 0.50, 0.28]);
    if (hasKitchenKit) {
      appendFoodModel(base, 'apple', { fit: 0.10, x: 3.05, y: F + 0.80, z: 6.9 });
      appendFoodModel(base, 'carrot', { fit: 0.20, x: 3.2, y: F + 0.79, z: 7.0, rotY: 0.8 });
      appendFoodModel(base, 'cabbage', { fit: 0.12, x: 3.12, y: F + 0.80, z: 6.82, rotY: 1.9 });
    } else {
      base.setMat(MAT.GLOSSY_FRUIT);
      for (const [vx, vz, vc] of [[3.06, 6.92, [0.95, 0.35, 0.2]], [3.18, 6.99, [0.95, 0.82, 0.3]], [3.12, 6.86, [0.42, 0.7, 0.26]]]) {
        base.addSphere(vx, F + 0.88, vz, 0.06, 0.05, 0.06, 4, 6, vc);
      }
    }

    // Quadro na parede leste e vaso de planta no canto
    base.setMat(MAT.ROUGH_WOOD);
    box(X1 - T / 2 - 0.03, X1 - T / 2, 1.05, 1.55, 2.2, 2.9, oak, MAT.ROUGH_WOOD);
    box(X1 - T / 2 - 0.035, X1 - T / 2 - 0.02, 1.1, 1.5, 2.25, 2.85, [0.42, 0.64, 0.78], MAT.MATTE_FABRIC);
    base.setMat(MAT.TERRACOTTA);
    base.addCone(9.05, F, 7.05, 0.17, 0.2, 0.26, 9, [0.68, 0.36, 0.22]);
    fol.addCanopyPuff(9.05, F + 0.48, 7.05, 0.26, 0.28, 0.26, [9.05, F + 0.3, 7.05], [0.14, 0.38, 0.16], [0.25, 0.58, 0.22], [0.44, 0.76, 0.28]);
  }

  function buildMerchantGuildShop(mb, mbFol, season) {
    const cx = 31.0, cz = 6.0; // Ocupa x:28..34, z:4..8
    const stone = [0.56, 0.54, 0.50];
    const stucco = [0.94, 0.86, 0.70];
    const oak = [0.34, 0.20, 0.10];
    const slateRoof = season === 'Inverno' ? [0.90, 0.95, 1.0] : [0.24, 0.46, 0.36];

    mb.setMat(MAT.ROUGH_STONE);
    mb.addBox(cx, 0.18, cz, 6.14, 0.36, 4.14, stone);
    mb.setMat(MAT.PLASTER_WALL);
    mb.addBox(cx, 1.04, cz, 5.94, 1.42, 3.94, stucco);

    mb.setMat(MAT.ROUGH_WOOD);
    mb.addBox(cx, 1.70, cz, 6.12, 0.12, 4.12, oak);
    for (const px of [28.04, 29.8, 32.2, 33.96]) {
      mb.addBox(px, 1.04, 7.99, 0.11, 1.42, 0.08, oak);
      mb.addBox(px, 1.04, 4.01, 0.11, 1.42, 0.08, oak);
    }

    // Janelas iluminadas da loja
    for (const wx of [28.9, 33.1]) {
      mb.setMat(MAT.ROUGH_WOOD);
      mb.addBox(wx, 1.08, 8.02, 0.76, 0.68, 0.08, oak);
      mb.setMat(MAT.GLAZED_GLASS);
      mb.addBox(wx, 1.08, 8.04, 0.58, 0.52, 0.06, [1.0, 0.88, 0.54]);
    }

    // Telhado íngreme de ardósia verde-musgo + placa pendurada artesanal
    mb.setMat(MAT.TERRACOTTA);
    mb.addStorybookRoof(cx, 1.72, cz, 6.65, 1.88, 4.68, slateRoof, stucco, oak);

    // Toldo listrado mercantil inclinado sobre o balcão de frutas
    mb.setMat(MAT.MATTE_FABRIC);
    for (let sx = 28; sx <= 33; sx++) {
      const col = sx % 2 === 0 ? [0.22, 0.56, 0.36] : [0.96, 0.91, 0.78];
      mb.addQuad(
        [sx, 1.56, 7.95], [sx + 1, 1.56, 7.95],
        [sx + 1, 1.18, 8.85], [sx, 1.18, 8.85],
        [0, 0.85, 0.52], slotUv(ATLAS_SLOTS.WHITE), col
      );
    }
    mb.setMat(MAT.ROUGH_WOOD);
    mb.addBox(28.15, 0.65, 8.75, 0.10, 1.25, 0.10, oak);
    mb.addBox(33.85, 0.65, 8.75, 0.10, 1.25, 0.10, oak);

    // Caixotes de colheitas frescas e sacas de grãos na frente do Armazém
    mb.setMat(MAT.VARNISHED_WOOD);
    mb.addBox(28.6, 0.22, 8.45, 0.62, 0.38, 0.52, [0.58, 0.36, 0.17]);
    mb.addBox(33.4, 0.22, 8.45, 0.62, 0.38, 0.52, [0.58, 0.36, 0.17]);
    // Maçãs, abóboras e sacas do Kenney Food Kit nos caixotes (esferas como reserva)
    if (FOOD_MODELS) {
      for (const [ax, az, ar] of [[28.45, 8.36, 0.2], [28.68, 8.4, 1.4], [28.56, 8.58, 2.8], [28.78, 8.6, 4.1]]) {
        appendFoodModel(mb, 'apple', { fit: 0.17, x: ax, y: 0.41, z: az, rotY: ar });
      }
      appendFoodModel(mb, 'pumpkin', { fit: 0.36, x: 33.28, y: 0.41, z: 8.42, rotY: 0.5 });
      appendFoodModel(mb, 'pumpkin', { fit: 0.24, x: 33.58, y: 0.41, z: 8.56, rotY: 2.0 });
      appendFoodModel(mb, 'bag', { fit: 0.42, x: 28.12, y: 0, z: 8.78, rotY: 0.35, mat: MAT.MATTE_FABRIC });
    } else {
      mb.setMat(MAT.GLOSSY_FRUIT);
      mb.addSphere(28.5, 0.45, 8.45, 0.11, 0.10, 0.11, 5, 7, [0.90, 0.26, 0.20]);
      mb.addSphere(28.7, 0.45, 8.45, 0.11, 0.10, 0.11, 5, 7, [0.96, 0.78, 0.20]);
      mb.addSphere(33.4, 0.46, 8.45, 0.15, 0.13, 0.15, 5, 7, [0.94, 0.48, 0.14]);
    }
    mbFol.addCanopyPuff(33.9, 0.32, 8.3, 0.28, 0.22, 0.28, [33.9, 0.2, 8.3], [0.16, 0.42, 0.18], [0.28, 0.62, 0.24], [0.46, 0.78, 0.28]);
  }

  // -------------------- MOTOR PRINCIPAL DO MUNDO 3D --------------------

  // -------------------- DECODIFICAÇÃO DOS MODELOS GERADOS (base64, sem atob para rodar também no Node) --------------------
  const B64_LUT = (() => {
    const t = new Uint8Array(128);
    const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    for (let i = 0; i < 64; i++) t[A.charCodeAt(i)] = i;
    return t;
  })();
  function decodeB64(str) {
    let len = str.length;
    while (len > 0 && str.charCodeAt(len - 1) === 61) len--; // '='
    const out = new Uint8Array(Math.floor((len * 3) / 4));
    let o = 0;
    for (let i = 0; i < len; i += 4) {
      const n = (B64_LUT[str.charCodeAt(i)] << 18) | (B64_LUT[str.charCodeAt(i + 1)] << 12) |
        ((i + 2 < len ? B64_LUT[str.charCodeAt(i + 2)] : 0) << 6) | (i + 3 < len ? B64_LUT[str.charCodeAt(i + 3)] : 0);
      if (o < out.length) out[o++] = (n >> 16) & 255;
      if (o < out.length) out[o++] = (n >> 8) & 255;
      if (o < out.length) out[o++] = n & 255;
    }
    return out;
  }
  // Parte de um modelo do Stylized Nature MegaKit -> MeshBuilder do jogo (já na escala base)
  const NATURE_CUTOUT_MAT = { roughness: 0.8, metallic: 3.0 }; // folhas recortadas (shader usa o atlas uNature)
  function decodeNaturePart(part, mat, s, gain = 1) {
    if (!part) return null;
    const pos = decodeB64(part.pos), nrm = decodeB64(part.nrm), uv = decodeB64(part.uv), col = decodeB64(part.col), idx = decodeB64(part.idx);
    const dp = new DataView(pos.buffer, pos.byteOffset, pos.byteLength);
    const du = new DataView(uv.buffer, uv.byteOffset, uv.byteLength);
    const di = new DataView(idx.buffer, idx.byteOffset, idx.byteLength);
    const sb = (v) => (v > 127 ? v - 256 : v) / 127;
    const k = part.scale * s;
    const V = (i) => ({
      p: [dp.getInt16(i * 6, true) * k, dp.getInt16(i * 6 + 2, true) * k, dp.getInt16(i * 6 + 4, true) * k],
      n: [sb(nrm[i * 3]), sb(nrm[i * 3 + 1]), sb(nrm[i * 3 + 2])],
      uv: [du.getUint16(i * 4, true) / 65535, du.getUint16(i * 4 + 2, true) / 65535],
      c: [Math.min(1, (col[i * 3] / 255) * gain), Math.min(1, (col[i * 3 + 1] / 255) * gain), Math.min(1, (col[i * 3 + 2] / 255) * gain)]
    });
    const mb = new MeshBuilder(mat);
    const tris = idx.length / 6;
    for (let t = 0; t < tris; t++) {
      const a = V(di.getUint16(t * 6, true)), b = V(di.getUint16(t * 6 + 2, true)), c = V(di.getUint16(t * 6 + 4, true));
      mb.pushTriCustomNorms(a.p, b.p, c.p, a.n, b.n, c.n, a.uv, b.uv, c.uv, a.c, b.c, c.c);
    }
    return mb;
  }

  function createRenderer3D(canvasEl) {
    const gl = canvasEl.getContext('webgl', { antialias: true, alpha: false }) ||
               canvasEl.getContext('experimental-webgl', { antialias: true, alpha: false });
    if (!gl) return null;

    let progInfo;
    try {
      progInfo = compileMainProgram(gl);
    } catch (err) {
      console.error('Falha ao compilar shaders Cozy Fantasy:', err);
      return null;
    }
    const { prog, loc } = progInfo;
    const shadowFBO = createShadowFBO(gl, 1536);

    // -------------------- OTIMIZAÇÕES DE ALTO FPS --------------------
    // VAOs: cada malha guarda seu layout de atributos (1 bind por draw em vez de 10 chamadas)
    const vaoExt = gl.getExtension && gl.getExtension('OES_vertex_array_object');
    function bindVao(vao) {
      if (vaoExt) vaoExt.bindVertexArrayOES(vao);
    }
    // Cache de uniforms por draw: só envia para a GPU quando o valor muda
    const uCache = new Map();
    function setU1(location, v) {
      if (!location) return;
      if (uCache.get(location) === v) return;
      uCache.set(location, v);
      gl.uniform1f(location, v);
    }
    function setU3(location, v) {
      if (!location) return;
      const c = uCache.get(location);
      if (c && c[0] === v[0] && c[1] === v[1] && c[2] === v[2]) return;
      if (c) { c[0] = v[0]; c[1] = v[1]; c[2] = v[2]; } else uCache.set(location, [v[0], v[1], v[2]]);
      gl.uniform3fv(location, v);
    }

    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const meshes = {};
    // Mundo aberto dividido em chunks 16x16: só o que está no campo de visão é desenhado
    const CHUNK = 16;
    const CHUNKS_X = Math.ceil(MAP_WIDTH / CHUNK);
    const CHUNKS_Z = Math.ceil(MAP_HEIGHT / CHUNK);
    const CHUNK_COUNT = CHUNKS_X * CHUNKS_Z;
    let worldChunks = [];        // [{ staticMesh, foliageMesh, waterMesh }]
    let objectChunks = [];       // [{ mesh, hash }]  árvores, pedras, mato, coletas, aspersores...
    let fenceChunks = [];        // [{ mesh, sig }]   cercas conectadas (borda + colocadas)
    let farmChunks = [];         // [{ mesh, hash }]  canteiros arados + plantas em crescimento
    const chunkHashes = new Int32Array(CHUNKS_X * CHUNKS_Z);
    let fenceTilesByChunk = [];  // [[x, y], ...] por chunk (cerca da borda do mundo)
    let worldLights = [];        // lampiões do mundo (os 6 mais próximos iluminam a cena)
    let horizonMesh = null;
    let outerTreeGroups = [];
    let mailFlagAngle = -Math.PI / 2;
    let placedLamps = [];   // [x, y, z] dos lampiões de jardim colocados pelo jogador
    let placedLampSig = 0; // bosques de fora da cerca (MegaKit instanciado), por trecho da borda
    let meadowMesh = null;
    let houseUpperMesh = null;  // metade de cima das paredes + forro da casa
    let houseRoofMesh = null;   // telhado da casa (some na vista em corte)
    let shopRoofMesh = null;    // telhado da Vendinha (some na vista em corte quando dentro)
    let buildingRoofMeshes = []; // telhados das construções rurais navegáveis (some em 3ª pessoa quando dentro)
    let caveRoofMesh = null;    // teto da Caverna Cristalina (some na vista em corte, mas faz sombra)
    let caveMassifMesh = null;  // rochedo em volta da caverna (fica baixinho na vista em corte)
    let worldSpinners = [];     // pás giratórias de moinhos e cataventos
    let bladeMeshCache = {};
    let objectsBatchKey = '';
    let skyDomeMesh = null;
    let starFieldMesh = null;
    let cloudClusterMesh = null;
    let atlasTex = null;
    let builtSeason = null;
    let cartCargoMesh = null;
    let cartCargoKey = '';

    const protoBuilders = {};
    const fpBuilders = {};

    // -------------------- STYLIZED NATURE MEGAKIT (Quaternius, CC0): árvores instanciadas com LOD --------------------
    // Cada modelo vai uma vez só para a GPU e é desenhado N vezes numa chamada (instancing). Perto da câmera:
    // modelo completo; longe: LOD1 leve (tronco em cone + 1/3 dos cartões de folha). Sombras usam o LOD1.
    const NATURE = root.ValeDourado.NATURE_MODELS || null;
    const instExt = gl.getExtension ? gl.getExtension('ANGLE_instanced_arrays') : null;
    const TREE_MODELS = WORLD.TREE_MODELS || [];
    const ROCK_MODELS = WORLD.ROCK_MODELS || [];
    const ROCK_BASE = [0.2, 0.21, 0.15];
    const natureGpu = {};      // modelo -> { full: [parte GPU], lod1: [parte GPU], height, radius }
    const natureBuilders = {}; // modelo -> { full: MeshBuilder, lod1: MeshBuilder } (colisão e mira)
    let natureTex = null;
    let skyTex = null;
    let skyTexReady = false;
    const INST_STRIDE = 8;     // x, y, z, escala, giro, tom R, G, B

    function loadSkyTexture() {
      skyTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, skyTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([110, 175, 235, 255]));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (typeof Image === 'undefined') return;
      const isPot = (n) => n > 0 && (n & (n - 1)) === 0;
      const tryLoad = (src, fallback) => {
        const img = new Image();
        img.onload = () => {
          gl.bindTexture(gl.TEXTURE_2D, skyTex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
          const pot = isPot(img.width) && isPot(img.height);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, pot ? gl.REPEAT : gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          skyTexReady = true;
        };
        img.onerror = () => {
          if (fallback) tryLoad(fallback, null);
        };
        img.src = src;
      };
      tryLoad('assets/sky.png?v=1', 'Pacotes/sky.png?v=1');
    }

    function loadNatureAtlas() {
      natureTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, natureTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      if (!NATURE || typeof Image === 'undefined') return;
      const img = new Image();
      img.onload = () => {
        gl.bindTexture(gl.TEXTURE_2D, natureTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      };
      img.src = `${NATURE.atlas.file}?v=1`;
    }

    // Monta os protótipos (colisão/mira) e as partes de GPU de um modelo do pacote
    function setupNatureModel(name, baseScale, opaqueMat) {
      const m = NATURE && NATURE.models[name];
      if (!m) return null;
      const lodBuilders = {};
      const gpu = { full: [], lod1: [], height: m.height * baseScale, radius: m.radius * baseScale };
      for (const lod of ['full', 'lod1']) {
        const src = m[lod];
        if (!src) continue;
        const merged = new MeshBuilder();
        for (const [partName, mat] of [['opaque', opaqueMat], ['cutout', NATURE_CUTOUT_MAT]]) {
          const mb = decodeNaturePart(src[partName], mat, baseScale);
          if (!mb || !mb.verts.length) continue;
          merged.appendBuilder(mb, 0, 0, 0, 1, 0);
          const mesh = mb.build(gl);
          mesh.rawVerts = null; // a GPU já tem os vértices
          gpu[lod].push({ mesh, cutout: partName === 'cutout', inst: new Float32Array(64 * INST_STRIDE), count: 0, ibuf: null, vao: null, svao: null });
        }
        lodBuilders[lod] = merged;
      }
      // Colisão: só o tronco (triângulos da casca colados no eixo); galhos e folhas são macios como antes
      const trunk = new MeshBuilder(opaqueMat);
      const fullB = lodBuilders.full;
      if (fullB) {
        const v = fullB.verts;
        for (let i = 0; i + 39 <= v.length; i += 39) {
          if (v[i + 12] > 1.2) continue; // folhagem
          let ok = true;
          for (let k = 0; k < 3 && ok; k++) ok = Math.hypot(v[i + k * 13], v[i + k * 13 + 2]) < 0.34;
          if (ok) for (let k = 0; k < 39; k++) trunk.verts.push(v[i + k]);
        }
      }
      lodBuilders.trunk = trunk.verts.length ? trunk : fullB;
      if (!m.lod1) gpu.lod1 = gpu.full; // plantas pequenas: o mesmo modelo de perto e de longe
      natureGpu[name] = gpu;
      natureBuilders[name] = lodBuilders;
      return lodBuilders;
    }

    // Cópia de um modelo com as folhas apontando para outra fatia do atlas (mesma geometria; só a GPU muda)
    function addLeafVariant(name, alias, baseScale, du) {
      const m = NATURE && NATURE.models[name], src = natureGpu[name];
      if (!m || !src) return;
      const gpu = { full: [], lod1: [], height: src.height, radius: src.radius };
      for (const lod of ['full', 'lod1']) {
        if (!m[lod]) continue;
        for (const gp of src[lod]) {
          let mesh = gp.mesh;
          if (gp.cutout) {
            const mb = decodeNaturePart(m[lod].cutout, NATURE_CUTOUT_MAT, baseScale);
            const v = mb.verts;
            for (let i = 0; i + 13 <= v.length; i += 13) if (v[i + 6] < 0.25) v[i + 6] += du;
            mesh = mb.build(gl);
            mesh.rawVerts = null;
          }
          gpu[lod].push({ mesh, cutout: gp.cutout, inst: new Float32Array(64 * INST_STRIDE), count: 0, ibuf: null, vao: null, svao: null });
        }
      }
      if (!m.lod1) gpu.lod1 = gpu.full;
      natureGpu[alias] = gpu;
    }

    // -------------------- MODELOS GERADOS NA TRIPO AI (vagalume) --------------------
    // Corpo e asas usam a textura do próprio modelo (no lugar do atlas do MegaKit, só durante o desenho);
    // a lanterna tem brilho próprio. Sem o arquivo, o jogo segue só com as partículas de vagalume.
    const TRIPO = root.ValeDourado.TRIPO_MODELS || null;
    const tripoGpu = {};
    function setupTripoModel(name) {
      const m = TRIPO && TRIPO.models && TRIPO.models[name];
      if (!m) return null;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([110, 70, 40, 255]));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      if (typeof Image !== 'undefined') {
        const img = new Image();
        img.onload = () => {
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        };
        img.src = `${m.texture}?v=1`;
      }
      const g = { tex };
      for (const [part, mat] of [['body', NATURE_CUTOUT_MAT], ['wings', NATURE_CUTOUT_MAT], ['glow', GLOW_MAT]]) {
        const mb = m.parts[part] ? decodeNaturePart(m.parts[part], mat, 1) : null;
        if (mb && mb.verts.length) g[part] = mb.build(gl);
      }
      tripoGpu[name] = g;
      return g;
    }
    // Vagalumes da noite (posições simuladas no game.js): corpo com textura, asas batendo e lanterna acesa
    function drawFireflies(list, planes, eye, maxDist) {
      const g = tripoGpu.vagalume;
      if (!g || !g.body || !list || !list.length) return 0;
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, g.tex);
      gl.activeTexture(gl.TEXTURE0);
      let drawn = 0;
      for (const f of list) {
        const s = f.size * (f.fade === undefined ? 1 : f.fade);
        if (s < 0.01) continue;
        if (Math.hypot(f.x - eye[0], f.z - eye[2]) > maxDist) continue;
        if (!isBoxVisible(f.x - s, f.y - s * 0.2, f.z - s, f.x + s, f.y + s * 1.2, f.z + s, planes, null, 0)) continue;
        const opts = { rotX: f.tilt || 0 };
        bindAttribAndDraw(g.body, [f.x, f.y, f.z], [s, s, s], f.rotY || 0, [1, 1, 1], opts);
        if (g.wings) {
          const flap = 0.3 + 0.7 * Math.abs(Math.sin(f.wing || 0));
          bindAttribAndDraw(g.wings, [f.x, f.y, f.z], [s * flap, s, s], f.rotY || 0, [1, 1, 1], opts);
        }
        if (g.glow) {
          const pulse = 0.75 + 0.45 * (f.glow === undefined ? 1 : f.glow);
          bindAttribAndDraw(g.glow, [f.x, f.y, f.z], [s, s, s], f.rotY || 0, [pulse, pulse, pulse * 0.9], opts);
        }
        drawn++;
      }
      if (natureTex) {
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, natureTex);
        gl.activeTexture(gl.TEXTURE0);
      }
      return drawn;
    }

    function resetNatureCounts() {
      for (const name in natureGpu) {
        for (const gp of natureGpu[name].full) gp.count = 0;
        for (const gp of natureGpu[name].lod1) gp.count = 0;
      }
    }
    function pushInstance(gp, t) {
      if ((gp.count + 1) * INST_STRIDE > gp.inst.length) {
        const bigger = new Float32Array(gp.inst.length * 2);
        bigger.set(gp.inst);
        gp.inst = bigger;
      }
      const o = gp.count * INST_STRIDE;
      gp.inst[o] = t.x; gp.inst[o + 1] = t.y; gp.inst[o + 2] = t.z; gp.inst[o + 3] = t.s;
      gp.inst[o + 4] = t.rot; gp.inst[o + 5] = t.tint[0]; gp.inst[o + 6] = t.tint[1]; gp.inst[o + 7] = t.tint[2];
      gp.count++;
    }
    // Junta as árvores visíveis; lodNear = até onde vai o modelo completo (0 = só LOD1, ex.: sombras)
    function gatherTreeGroup(trees, b, planes, eye, maxDist, max2, near2) {
      if (!trees || !trees.length) return 0;
      if (!isBoxVisible(b[0], b[1], b[2], b[3], b[4], b[5], planes, eye, maxDist)) return 0;
      let drawn = 0;
      for (const t of trees) {
        const dx = t.x - eye[0], dz = t.z - eye[2];
        const d2 = dx * dx + dz * dz;
        if (d2 > max2) continue;
        if (!isBoxVisible(t.x - t.r, t.y, t.z - t.r, t.x + t.r, t.y + t.h, t.z + t.r, planes, null, 0)) continue;
        const gpu = natureGpu[t.model];
        if (!gpu) continue;
        for (const gp of (d2 < near2 ? gpu.full : gpu.lod1)) pushInstance(gp, t);
        drawn++;
      }
      return drawn;
    }
    // Árvores do mapa (por chunk) + bosques de fora da cerca (por trecho da borda)
    function gatherTrees(planes, eye, maxDist, lodNear) {
      const max2 = maxDist * maxDist, near2 = lodNear * lodNear;
      let drawn = 0;
      for (let ci = 0; ci < CHUNK_COUNT; ci++) {
        const oc = objectChunks[ci];
        if (oc) drawn += gatherTreeGroup(oc.trees, oc.treeBounds, planes, eye, maxDist, max2, near2);
      }
      for (const g of outerTreeGroups) drawn += gatherTreeGroup(g.trees, g.bounds, planes, eye, maxDist, max2, near2);
      return drawn;
    }
    const ZERO3 = [0, 0, 0], ONE3 = [1, 1, 1];
    const WIND_LOCAL = { wind: true }; // lotes no mundo: vento a partir da base de cada objeto
    function bindInstanceAttribs(gp, aInst, aInstMisc, divisor) {
      gl.bindBuffer(gl.ARRAY_BUFFER, gp.ibuf);
      gl.enableVertexAttribArray(aInst);
      gl.vertexAttribPointer(aInst, 4, gl.FLOAT, false, INST_STRIDE * 4, 0);
      gl.enableVertexAttribArray(aInstMisc);
      gl.vertexAttribPointer(aInstMisc, 4, gl.FLOAT, false, INST_STRIDE * 4, 16);
      instExt.vertexAttribDivisorANGLE(aInst, divisor);
      instExt.vertexAttribDivisorANGLE(aInstMisc, divisor);
    }
    function unbindInstanceAttribs(aInst, aInstMisc) {
      instExt.vertexAttribDivisorANGLE(aInst, 0);
      instExt.vertexAttribDivisorANGLE(aInstMisc, 0);
      gl.disableVertexAttribArray(aInst);
      gl.disableVertexAttribArray(aInstMisc);
    }
    function uploadInstances(gp) {
      if (!gp.ibuf) gp.ibuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, gp.ibuf);
      gl.bufferData(gl.ARRAY_BUFFER, gp.inst.subarray(0, gp.count * INST_STRIDE), gl.DYNAMIC_DRAW);
    }
    // Passe principal: uma chamada por parte de modelo (sem instancing: uma por árvore)
    function drawNatureInstances(wind, tint) {
      for (const name in natureGpu) {
        const g = natureGpu[name];
        for (const gp of (g.lod1 === g.full ? g.full : g.full.concat(g.lod1))) {
          if (!gp.count) continue;
          if (!instExt) {
            for (let i = 0; i < gp.count; i++) {
              const o = i * INST_STRIDE, s3 = gp.inst[o + 3];
              const tt = gp.cutout ? [tint[0] * gp.inst[o + 5], tint[1] * gp.inst[o + 6], tint[2] * gp.inst[o + 7]] : tint;
              bindAttribAndDraw(gp.mesh, [gp.inst[o], gp.inst[o + 1], gp.inst[o + 2]], [s3, s3, s3], gp.inst[o + 4], tt, { wind });
            }
            continue;
          }
          uploadInstances(gp);
          if (vaoExt) {
            if (!gp.vao) {
              gp.vao = vaoExt.createVertexArrayOES();
              vaoExt.bindVertexArrayOES(gp.vao);
              setupMainAttribs(gp.mesh);
              bindInstanceAttribs(gp, loc.aInst, loc.aInstMisc, 1);
            } else vaoExt.bindVertexArrayOES(gp.vao);
          } else {
            setupMainAttribs(gp.mesh);
            bindInstanceAttribs(gp, loc.aInst, loc.aInstMisc, 1);
          }
          setU3(loc.uOffset, ZERO3); setU3(loc.uScale, ONE3);
          setU1(loc.uRotY, 0); setU1(loc.uRotX, 0); setU1(loc.uRotZ, 0);
          setU1(loc.uWindStrength, wind); setU3(loc.uTint, tint);
          setU1(loc.uUnlit, 0); setU1(loc.uIsSky, 0); setU1(loc.uIsWater, 0); setU1(loc.uAlpha, 1);
          setU1(loc.uInstanced, 1);
          instExt.drawArraysInstancedANGLE(gl.TRIANGLES, 0, gp.mesh.count, gp.count);
          setU1(loc.uInstanced, 0);
          if (!vaoExt) unbindInstanceAttribs(loc.aInst, loc.aInstMisc);
        }
      }
      bindVao(null);
    }
    // Passe de sombra: LOD1 instanciado, folhas com recorte (sombra com formato de folha)
    function drawNatureShadows(sLoc, wind) {
      for (const name in natureGpu) {
        for (const gp of natureGpu[name].lod1) {
          if (!gp.count) continue;
          if (!instExt) {
            if (gp.cutout) continue; // sem instancing: só o tronco projeta sombra
            for (let i = 0; i < gp.count; i++) {
              const o = i * INST_STRIDE, s3 = gp.inst[o + 3];
              bindShadowAndDraw(gp.mesh, sLoc, [gp.inst[o], gp.inst[o + 1], gp.inst[o + 2]], [s3, s3, s3], gp.inst[o + 4], wind);
            }
            continue;
          }
          uploadInstances(gp);
          const setupShadow = () => {
            gl.bindBuffer(gl.ARRAY_BUFFER, gp.mesh.buf);
            gl.enableVertexAttribArray(sLoc.aPos);
            gl.vertexAttribPointer(sLoc.aPos, 3, gl.FLOAT, false, 13 * 4, 0);
            if (gp.cutout && sLoc.aUv >= 0) {
              gl.enableVertexAttribArray(sLoc.aUv);
              gl.vertexAttribPointer(sLoc.aUv, 2, gl.FLOAT, false, 13 * 4, 24);
            }
            bindInstanceAttribs(gp, sLoc.aInst, sLoc.aInstMisc, 1);
          };
          if (vaoExt) {
            if (!gp.svao) {
              gp.svao = vaoExt.createVertexArrayOES();
              vaoExt.bindVertexArrayOES(gp.svao);
              setupShadow();
            } else vaoExt.bindVertexArrayOES(gp.svao);
          } else setupShadow();
          setU3(sLoc.uOffset, ZERO3); setU3(sLoc.uScale, ONE3);
          setU1(sLoc.uRotY, 0); setU1(sLoc.uRotX, 0); setU1(sLoc.uRotZ, 0);
          setU1(sLoc.uWindStrength, wind);
          setU1(sLoc.uInstanced, 1);
          setU1(sLoc.uCutout, gp.cutout ? 1 : 0);
          instExt.drawArraysInstancedANGLE(gl.TRIANGLES, 0, gp.mesh.count, gp.count);
          setU1(sLoc.uInstanced, 0);
          setU1(sLoc.uCutout, 0);
          if (!vaoExt) {
            unbindInstanceAttribs(sLoc.aInst, sLoc.aInstMisc);
            if (gp.cutout && sLoc.aUv >= 0) gl.disableVertexAttribArray(sLoc.aUv);
          }
        }
      }
      bindVao(null);
    }
    // -------------------- VEGETAÇÃO RASTEIRA POR BIOMA (Stylized Nature MegaKit, instanciada) --------------------
    // [modelo, escala base, material da parte opaca]
    const GROUND_MODELS = {
      grassShort: ['Grass_Common_Short', 0.24, MAT.WAXY_FOLIAGE], grassTall: ['Grass_Common_Tall', 0.22, MAT.WAXY_FOLIAGE],
      wispyShort: ['Grass_Wispy_Short', 0.3, MAT.WAXY_FOLIAGE], wispyTall: ['Grass_Wispy_Tall', 0.24, MAT.WAXY_FOLIAGE],
      fern: ['Fern_1', 0.36, MAT.WAXY_FOLIAGE], clover1: ['Clover_1', 0.24, MAT.WAXY_FOLIAGE], clover2: ['Clover_2', 0.22, MAT.WAXY_FOLIAGE],
      plant1: ['Plant_1', 0.34, MAT.WAXY_FOLIAGE], plant1Big: ['Plant_1_Big', 0.22, MAT.WAXY_FOLIAGE],
      plant7: ['Plant_7', 0.5, MAT.WAXY_FOLIAGE], plant7Big: ['Plant_7_Big', 0.42, MAT.WAXY_FOLIAGE],
      flower3: ['Flower_3_Single', 0.2, MAT.WAXY_FOLIAGE], flower3g: ['Flower_3_Group', 0.19, MAT.WAXY_FOLIAGE],
      flower4: ['Flower_4_Single', 0.19, MAT.WAXY_FOLIAGE], flower4g: ['Flower_4_Group', 0.18, MAT.WAXY_FOLIAGE],
      bush: ['Bush_Common', 0.42, MAT.WAXY_FOLIAGE], bushFlowers: ['Bush_Common_Flowers', 0.42, MAT.WAXY_FOLIAGE],
      mushroom: ['Mushroom_Common', 0.26, MAT.MATTE_FABRIC],
      pebble1: ['Pebble_Round_1', 0.75, MAT.ROUGH_STONE], pebble2: ['Pebble_Round_3', 0.7, MAT.ROUGH_STONE],
      pebble3: ['Pebble_Square_1', 0.65, MAT.ROUGH_STONE], pebble4: ['Pebble_Square_2', 0.7, MAT.ROUGH_STONE]
    };
    // O que nasce em cada bioma: [chave, chance por bloco]; o primeiro sorteio que acertar ganha
    const GROUND_RULES = {
      valley: [['grassShort', 0.16], ['clover1', 0.05], ['flower3', 0.04], ['plant7', 0.03]],
      meadow: [['grassTall', 0.18], ['wispyTall', 0.12], ['flower4g', 0.1], ['flower3g', 0.08], ['clover2', 0.06], ['bushFlowers', 0.025]],
      pine: [['fern', 0.24], ['wispyShort', 0.12], ['plant7', 0.06], ['mushroom', 0.035], ['pebble1', 0.04]],
      birch: [['fern', 0.14], ['grassShort', 0.16], ['flower3', 0.06], ['plant1', 0.06], ['clover1', 0.05]],
      oak: [['bush', 0.07], ['fern', 0.12], ['plant1', 0.05], ['plant1Big', 0.03], ['clover1', 0.05], ['grassShort', 0.12], ['mushroom', 0.035]],
      maple: [['bush', 0.06], ['fern', 0.08], ['plant7Big', 0.06], ['grassShort', 0.12], ['mushroom', 0.03]],
      quarry: [['pebble2', 0.16], ['pebble3', 0.12], ['pebble4', 0.08], ['wispyShort', 0.12], ['plant7', 0.04]]
    };
    // Tom da vegetação por estação (multiplica folhas e capim)
    function groundSeasonTint(season, key) {
      if (season === 'Inverno') return key.startsWith('pebble') || key === 'mushroom' ? [1, 1, 1] : [0.86, 0.9, 0.98];
      if (season === 'Outono') return key.startsWith('pebble') || key === 'mushroom' ? [1, 1, 1] : [1.25, 0.86, 0.5];
      if (season === 'Verão') return [1.04, 1.02, 0.9];
      return [1, 1, 1];
    }
    function setupLushProceduralGrassModel(name, scale, tall) {
      const mbFull = new MeshBuilder(MAT.WAXY_FOLIAGE);
      const mbLod = new MeshBuilder(MAT.WAXY_FOLIAGE);
      mbFull.windBase = 0;
      mbLod.windBase = 0;
      const colBase = [0.10, 0.33, 0.07];
      const colMid  = [0.26, 0.64, 0.14];
      const colTip  = [0.56, 0.88, 0.24];
      // Aglomerado de 3 sub-touceiras para formar uma moita larga, densa e natural igual à imagem de referência
      const subTufts = tall
        ? [[0, 0, 1.08, 1.1], [-0.11, 0.06, 0.92, 2.7], [0.11, -0.05, 0.95, 4.3], [0.02, 0.09, 0.88, 5.9]]
        : [[0, 0, 0.96, 1.3], [-0.09, 0.05, 0.84, 3.1], [0.09, -0.04, 0.86, 4.8]];
      for (let idx = 0; idx < subTufts.length; idx++) {
        const [ox, oz, sc, sd] = subTufts[idx];
        mbFull.addLushGrassTuft(ox * scale, 0, oz * scale, scale * sc, sd, colBase, colMid, colTip, tall);
        if (idx < 2) {
          mbLod.addLushGrassTuft(ox * scale, 0, oz * scale, scale * sc, sd, colBase, colMid, colTip, false);
        }
      }
      mbFull.windBase = null;
      mbLod.windBase = null;
      const meshFull = mbFull.build(gl);
      const meshLod = mbLod.build(gl);
      meshFull.rawVerts = null;
      meshLod.rawVerts = null;
      const gpu = {
        full: [{ mesh: meshFull, cutout: false, inst: new Float32Array(64 * INST_STRIDE), count: 0, ibuf: null, vao: null, svao: null }],
        lod1: [{ mesh: meshLod,  cutout: false, inst: new Float32Array(64 * INST_STRIDE), count: 0, ibuf: null, vao: null, svao: null }],
        height: (tall ? 0.55 : 0.40) * scale,
        radius: 0.32 * scale
      };
      natureGpu[name] = gpu;
      natureBuilders[name] = { full: mbFull, lod1: mbLod, trunk: mbFull };
    }

    function setupGroundModels() {
      for (const [, [name, base, mat]] of Object.entries(GROUND_MODELS)) {
        if (name === 'Grass_Common_Short') {
          setupLushProceduralGrassModel(name, 1.05, false);
        } else if (name === 'Grass_Common_Tall') {
          setupLushProceduralGrassModel(name, 1.22, true);
        } else if (name === 'Grass_Wispy_Short') {
          setupLushProceduralGrassModel(name, 0.98, true);
        } else if (name === 'Grass_Wispy_Tall') {
          setupLushProceduralGrassModel(name, 1.32, true);
        } else if (!natureGpu[name]) {
          setupNatureModel(name, base, mat);
        }
      }
    }
    let groundChunks = [];
    function buildGroundChunk(state, ci, season) {
      const tiles = state.tiles;
      const list = [];
      const x0 = (ci % CHUNKS_X) * CHUNK, z0 = Math.floor(ci / CHUNKS_X) * CHUNK;
      for (let y = z0; y < Math.min(MAP_HEIGHT, z0 + CHUNK); y++) {
        for (let x = x0; x < Math.min(MAP_WIDTH, x0 + CHUNK); x++) {
          const t = tiles[y][x];
          if (t !== TILES.GRASS && t !== TILES.GRASS_FLOWER && t !== TILES.DIRT) continue;
          const key = `${x},${y}`;
          if (state.tilled[key]) continue; // canteiro arado: nada brotando na terra
          const legacy = WORLD.isInLegacyValley(x, y);
          if (legacy && t === TILES.DIRT) continue; // terra da fazenda clássica limpa
          if (WORLD.isStructureTile && WORLD.isStructureTile(x, y)) continue;
          const biome = WORLD.getBiomeAt(x, y);
          const rules = GROUND_RULES[biome] || GROUND_RULES.valley;
          const hasObj = !!state.objects[key];
          const roll = WORLD.hash2i(x, y, 3301);
          let acc = 0, pick = null;
          for (const [k, p] of rules) {
            // flores ficam nas manchas floridas; nos blocos com objeto só capim/seixos rasteiros
            const pp = (k.startsWith('flower') && t !== TILES.GRASS_FLOWER) ? p * 0.25 : p;
            acc += pp;
            if (roll < acc) { pick = k; break; }
          }
          if (!pick) continue;
          // Inverno: a neve cobre flores, capim e trevos; ficam seixos, arbustos e parte das samambaias do pinheiral
          if (season === 'Inverno' && !(pick.startsWith('pebble') || pick === 'bush' ||
            (pick === 'fern' && biome === 'pine' && WORLD.hash2i(x, y, 3901) < 0.4))) continue;
          if (hasObj && !(pick.startsWith('grass') || pick.startsWith('wispy') || pick.startsWith('pebble'))) continue;
          if (legacy && (pick === 'bush' || pick === 'bushFlowers' || pick === 'plant1Big')) continue;
          const def = GROUND_MODELS[pick];
          const gpu = natureGpu[def[0]];
          if (!gpu) continue;
          const px = x + 0.2 + WORLD.hash2i(x, y, 3401) * 0.6, pz = y + 0.2 + WORLD.hash2i(x, y, 3501) * 0.6;
          const py = getTileWeightsAndHeight(px, pz, tiles).h - 0.02;
          if (py < -0.09) continue; // beira d'água
          const sc = 0.8 + WORLD.hash2i(x, y, 3601) * 0.45;
          const tint = groundSeasonTint(season, pick);
          const b = 0.9 + WORLD.hash2i(x, y, 3701) * 0.2;
          list.push({ model: def[0], x: px, y: py, z: pz, s: sc, rot: WORLD.hash2i(x, y, 3801) * 6.2832, tint: [tint[0] * b, tint[1] * b, tint[2] * b], h: gpu.height * sc, r: gpu.radius * sc });
        }
      }
      let mnx = Infinity, mny = Infinity, mnz = Infinity, mxx = -Infinity, mxy = -Infinity, mxz = -Infinity;
      for (const g of list) {
        mnx = Math.min(mnx, g.x - g.r); mny = Math.min(mny, g.y); mnz = Math.min(mnz, g.z - g.r);
        mxx = Math.max(mxx, g.x + g.r); mxy = Math.max(mxy, g.y + g.h); mxz = Math.max(mxz, g.z + g.r);
      }
      return { list, bounds: [mnx, mny, mnz, mxx, mxy, mxz] };
    }
    let groundSeason = null;
    // Refeito por chunk só quando os canteiros/objetos daquele chunk mudam (reaproveita os hashes dos lotes
    // de objetos e de canteiros, já calculados no quadro; aqui é só uma lista de posições)
    function ensureGroundCover(state, season) {
      if (groundSeason !== season) { groundChunks = []; groundSeason = season; }
      for (let ci = 0; ci < CHUNK_COUNT; ci++) {
        const oc = objectChunks[ci], fc = farmChunks[ci];
        const h = Math.imul((oc ? oc.hash : 1) ^ 0x5bd1e995, 31) ^ (fc ? fc.hash : 7);
        const cur = groundChunks[ci];
        if (cur && cur.hash === h) continue;
        const built = buildGroundChunk(state, ci, season);
        groundChunks[ci] = { hash: h, list: built.list, bounds: built.bounds };
      }
    }
    function gatherGround(planes, eye, maxDist) {
      const max2 = maxDist * maxDist;
      const fadeFrom = maxDist - 7;
      let drawn = 0;
      const tmp = { model: '', x: 0, y: 0, z: 0, s: 1, rot: 0, tint: null };
      for (let ci = 0; ci < CHUNK_COUNT; ci++) {
        const gc = groundChunks[ci];
        if (!gc || !gc.list.length) continue;
        const b = gc.bounds;
        if (!isBoxVisible(b[0], b[1], b[2], b[3], b[4], b[5], planes, eye, maxDist)) continue;
        for (const g of gc.list) {
          const dx = g.x - eye[0], dz = g.z - eye[2];
          const d2 = dx * dx + dz * dz;
          if (d2 > max2) continue;
          const gpu = natureGpu[g.model];
          if (!gpu) continue;
          const d = Math.sqrt(d2);
          // encolhe até sumir nos últimos metros (sem linha de "pop-in")
          const fade = d > fadeFrom ? Math.max(0, (maxDist - d) / 7) : 1;
          if (fade <= 0.02) continue;
          tmp.x = g.x; tmp.y = g.y; tmp.z = g.z; tmp.s = g.s * fade; tmp.rot = g.rot; tmp.tint = g.tint;
          for (const gp of gpu.full) pushInstance(gp, tmp);
          drawn++;
        }
      }
      return drawn;
    }

    // Instância de uma árvore do mapa (mesma variação usada pela colisão em state.js)
    function treeInstance(state, ox, oy) {
      const v = WORLD.getObjectVariant(ox, oy);
      const def = TREE_MODELS[v.treeSpecies] || TREE_MODELS[0];
      const gpu = def && natureGpu[def.model];
      if (!gpu) return null;
      const x = ox + 0.5 + (v.treeDx || 0), z = oy + 0.5 + (v.treeDy || 0);
      const s = v.treeScale;
      const look = treeLook(def.model, v.biome, v.leafTint, ox, oy);
      return { model: look.model, x, y: getTileWeightsAndHeight(x, z, state.tiles).h - 0.03, z, s, rot: v.rot, tint: look.tint, h: gpu.height * s, r: gpu.radius * s };
    }
    // Bosque dos Bordos: maioria de copas vermelhas a laranja, o resto dourado (o tom do bioma)
    function treeLook(model, biome, tint, hx, hy) {
      if (biome === 'maple' && natureGpu[`${model}@red`] && WORLD.hash2i(hx, hy, 4111) < 0.62) {
        const t = WORLD.hash2i(hx, hy, 4127);
        return { model: `${model}@red`, tint: [1.2 + 0.3 * t, 1.05 + 2.4 * t, 1.0 + 0.2 * t] };
      }
      return { model, tint };
    }
    // Modelos usados só pela mira (a mesma geometria que o mundo desenha para esses tiles)
    const pickProtos = {};

    function initSharedMeshes() {
      const mbSph = new MeshBuilder(MAT.GLOSSY_FRUIT);
      mbSph.addSphere(0, 0, 0, 1, 1, 1, 8, 12, [1, 1, 1]);
      meshes.sphere = mbSph.build(gl);

      const mbSky = new MeshBuilder();
      mbSky.addSphere(0, 0, 0, 145, 145, 145, 14, 24, [1, 1, 1]);
      skyDomeMesh = mbSky.build(gl);

      const mbStars = new MeshBuilder();
      const rngStars = makeRng(202699);
      const starCols = [[1, 0.97, 0.88], [0.84, 0.92, 1], [1, 0.88, 0.78]];
      for (let i = 0; i < 180; i++) {
        const theta = rngStars() * Math.PI * 2;
        const phi = 0.08 + rngStars() * 1.25;
        const r = 120;
        const sx = Math.cos(theta) * Math.sin(phi) * r;
        const sy = Math.cos(phi) * r;
        const sz = Math.sin(theta) * Math.sin(phi) * r;
        const szStar = 0.24 + rngStars() * 0.28;
        mbStars.addSphere(sx, sy, sz, szStar, szStar, szStar, 3, 4, starCols[i % 3]);
      }
      starFieldMesh = mbStars.build(gl);

      // Nuvens fofas estilo Ghibli no céu
      const mbCloud = new MeshBuilder();
      mbCloud.addSphere(0, 0, 0, 3.1, 1.25, 2.1, 6, 10, [1, 1, 1]);
      mbCloud.addSphere(-2.2, -0.2, 0.3, 2.2, 0.95, 1.6, 6, 9, [0.96, 0.97, 1]);
      mbCloud.addSphere(2.3, -0.18, -0.2, 2.3, 0.98, 1.7, 6, 9, [0.96, 0.97, 1]);
      mbCloud.addSphere(0.4, 0.62, 0.2, 1.9, 1.0, 1.5, 6, 9, [1, 1, 1]);
      cloudClusterMesh = mbCloud.build(gl);

      // Canteiros orgânicos esculpidos em 3D (leiras arredondadas de solo fértil!)
      for (const [key, isWet] of [['tilledDry', false], ['tilledWet', true]]) {
        const mb = new MeshBuilder(MAT.ROUGH_WOOD);
        const baseCol = isWet ? [0.27, 0.16, 0.09] : [0.54, 0.36, 0.20];
        const ridgeCol = isWet ? [0.33, 0.20, 0.11] : [0.62, 0.42, 0.24];
        mb.addSphere(0, 0.02, 0, 0.48, 0.055, 0.48, 5, 10, baseCol);
        for (const rz of [-0.22, 0, 0.22]) {
          mb.addSphere(0, 0.05, rz, 0.42, 0.055, 0.11, 4, 8, ridgeCol);
        }
        meshes[key] = mb.build(gl);
      }

      // Anel de ondinhas na superfície da água (jogador nadando)
      const mbRipple = new MeshBuilder(MAT.GLAZED_GLASS);
      const RSEG = 28;
      for (let i = 0; i < RSEG; i++) {
        const a0 = (i / RSEG) * Math.PI * 2, a1 = ((i + 1) / RSEG) * Math.PI * 2;
        const ri = 0.30, ro = 0.40;
        const p0 = [Math.cos(a0) * ri, 0, Math.sin(a0) * ri], p1 = [Math.cos(a1) * ri, 0, Math.sin(a1) * ri];
        const p2 = [Math.cos(a1) * ro, 0, Math.sin(a1) * ro], p3 = [Math.cos(a0) * ro, 0, Math.sin(a0) * ro];
        const uvr = [0.01, 0.01];
        mbRipple.pushTri(p0, p1, p2, [0, 1, 0], uvr, uvr, uvr, [0.92, 0.97, 1.0]);
        mbRipple.pushTri(p0, p2, p3, [0, 1, 0], uvr, uvr, uvr, [0.92, 0.97, 1.0]);
      }
      meshes.ripple = mbRipple.build(gl);

      // Protótipos para batching rápido de objetos do mapa!
      // Céu panorâmico 360° (assets/sky.png) + árvores e pedras do Stylized Nature MegaKit
      loadSkyTexture();
      loadNatureAtlas();
      if (NATURE) {
        TREE_MODELS.forEach((def, i) => {
          const b = setupNatureModel(def.model, def.base, MAT.ROUGH_WOOD);
          if (b) protoBuilders[`tree_${i}`] = b.trunk; // colisão no tamanho real do tronco
          // Bordos: a mesma copa com as folhas vermelhas do pacote (fatia da árvore retorcida no atlas)
          if (b && /^CommonTree/.test(def.model)) addLeafVariant(def.model, `${def.model}@red`, def.base, 0.5);
        });
      }
      for (let i = 0; i < 3; i++) if (!protoBuilders[`tree_${i}`]) protoBuilders[`tree_${i}`] = buildTreeSpeciesBuilder(i);
      if (NATURE) setupGroundModels();
      setupTripoModel('vagalume');

      const r0 = new MeshBuilder(MAT.ROUGH_STONE);
      r0.addSphere(0, 0.20, 0, 0.38, 0.27, 0.33, 5, 7, [0.58, 0.57, 0.55]);
      r0.addSphere(0.18, 0.12, 0.14, 0.23, 0.16, 0.20, 4, 6, [0.48, 0.48, 0.47]);
      r0.addCanopyPuff(-0.10, 0.28, 0.08, 0.20, 0.08, 0.18, [0, 0, 0], [0.18, 0.42, 0.18], [0.28, 0.58, 0.22], [0.42, 0.72, 0.26]);
      protoBuilders.rock_0 = r0;

      const r1 = new MeshBuilder(MAT.ROUGH_STONE);
      r1.addCone(-0.05, 0, -0.04, 0.36, 0.14, 0.42, 6, [0.54, 0.54, 0.52]);
      r1.addSphere(0.18, 0.12, 0.12, 0.20, 0.13, 0.19, 4, 6, [0.38, 0.56, 0.32]);
      protoBuilders.rock_1 = r1;

      const r2 = new MeshBuilder(MAT.ROUGH_STONE);
      r2.addSphere(-0.08, 0.17, 0.04, 0.30, 0.23, 0.27, 5, 7, [0.55, 0.54, 0.52]);
      r2.setMat(MAT.BRUSHED_COPPER);
      r2.addSphere(0.14, 0.23, -0.06, 0.12, 0.12, 0.12, 4, 6, [0.88, 0.54, 0.26]);
      protoBuilders.rock_2 = r2;
      if (NATURE) {
        ROCK_MODELS.forEach((name, i) => {
          const m = NATURE.models[name];
          // (textura da pedra é escura para PBR; clareada para a luz aconchegante do jogo)
          const mb = m && decodeNaturePart(m.full.opaque, MAT.ROUGH_STONE, ROCK_BASE[i] || 0.2, 1.7);
          if (mb && mb.verts.length) protoBuilders[`rock_${i}`] = mb;
        });
      }

      const mbWeed = new MeshBuilder(MAT.WAXY_FOLIAGE);
      mbWeed.windBase = 0;
      const wBase = [0.09, 0.30, 0.06], wMid = [0.25, 0.62, 0.13], wTip = [0.58, 0.90, 0.25];
      mbWeed.addLushGrassTuft(0, 0, 0, 1.35, 1.7, wBase, wMid, wTip, true);
      mbWeed.addLushGrassTuft(-0.12, 0, 0.07, 1.15, 3.4, wBase, wMid, wTip, true);
      mbWeed.addLushGrassTuft(0.12, 0, -0.06, 1.18, 5.1, wBase, wMid, wTip, false);
      mbWeed.windBase = null;
      protoBuilders.weed = mbWeed;

      protoBuilders.sprinkler = buildIsolatedAssetBuilder('sprinkler_3d');
      protoBuilders.scarecrow = buildIsolatedAssetBuilder('scarecrow_3d');
      protoBuilders.garden_lamp = buildGardenLamp();
      protoBuilders.wooden_bench = buildWoodenBench();
      protoBuilders.flower_arch = buildFlowerArch();
      protoBuilders.stone_path_item = buildStonePath();
      protoBuilders.crystal = buildCrystalCluster();
      protoBuilders.glow_mushroom = buildGlowMushrooms();

      // Item de cerca na mão: poste central com travessas para os dois lados (estilo Minecraft)
      const mbFence = new MeshBuilder(MAT.ROUGH_WOOD);
      mbFence.addBox(0, 0.37, 0, 0.18, 0.86, 0.18, [0.46, 0.28, 0.14]);
      mbFence.addBox(0, 0.82, 0, 0.22, 0.06, 0.22, [0.40, 0.24, 0.12]);
      for (const railY of [0.30, 0.62]) {
        mbFence.addRail([-0.5, railY, 0], [0.5, railY, 0], 0.07, 0.10, [0.60, 0.37, 0.18]);
      }
      protoBuilders.wood_fence = mbFence;

      const mbBerry = new MeshBuilder(MAT.WAXY_FOLIAGE);
      mbBerry.addCanopyPuff(0, 0.24, 0, 0.32, 0.25, 0.32, [0, 0.1, 0], [0.14, 0.38, 0.16], [0.24, 0.56, 0.22], [0.40, 0.74, 0.26]);
      mbBerry.setMat(MAT.GLOSSY_FRUIT);
      for (const [bx, by, bz] of [[-0.16, 0.28, 0.16], [0.16, 0.26, -0.12], [0.04, 0.38, 0.12], [-0.10, 0.34, -0.14]]) {
        mbBerry.addSphere(bx, by, bz, 0.065, 0.065, 0.065, 4, 6, [0.52, 0.22, 0.74]);
      }
      protoBuilders.wild_berry = mbBerry;

      const mbFl = new MeshBuilder(MAT.WAXY_FOLIAGE);
      for (let l = 0; l < 4; l++) mbFl.addCurvedLeaf(0, 0.02, 0, l * 1.57, 0.24, 0.10, 0.10, 0.03, [0.18, 0.48, 0.18], [0.34, 0.68, 0.24]);
      mbFl.addBox(0, 0.18, 0, 0.04, 0.32, 0.04, [0.24, 0.58, 0.20]);
      mbFl.setMat(MAT.GLOSSY_FRUIT);
      for (let p = 0; p < 6; p++) {
        const a = (p / 6) * Math.PI * 2;
        mbFl.addSphere(Math.cos(a) * 0.10, 0.35, Math.sin(a) * 0.10, 0.075, 0.03, 0.075, 4, 6, [1.0, 0.84, 0.22]);
      }
      mbFl.addSphere(0, 0.37, 0, 0.065, 0.045, 0.065, 4, 6, [0.78, 0.40, 0.08]);
      protoBuilders.golden_flower = mbFl;

      const mbMu = new MeshBuilder(MAT.MATTE_FABRIC);
      mbMu.addCone(0, 0, 0, 0.10, 0.075, 0.23, 8, [0.94, 0.88, 0.76]);
      mbMu.setMat(MAT.GLOSSY_FRUIT);
      mbMu.addSphere(0, 0.25, 0, 0.24, 0.14, 0.24, 5, 10, [0.84, 0.24, 0.20]);
      mbMu.addSphere(-0.09, 0.33, 0.07, 0.045, 0.025, 0.045, 3, 5, [0.98, 0.95, 0.88]);
      mbMu.addSphere(0.10, 0.31, -0.05, 0.045, 0.025, 0.045, 3, 5, [0.98, 0.95, 0.88]);
      protoBuilders.mushroom = mbMu;

      // Produtos do rancho no chão: ovo num ninho de palha e trufa na terra revirada
      const makeEggProto = (fit, tint) => {
        const mbEgg = new MeshBuilder(MAT.STRAW_WOVEN);
        mbEgg.addCone(0, 0, 0, 0.17, 0.14, 0.05, 10, [0.84, 0.70, 0.38]);
        mbEgg.addCone(0, 0.0, 0, 0.12, 0.10, 0.055, 9, [0.70, 0.56, 0.28]);
        if (!appendFoodModel(mbEgg, 'egg', { fit, y: 0.035, tint })) {
          mbEgg.setMat(MAT.GLOSSY_FRUIT);
          mbEgg.addSphere(0, 0.10, 0, 0.055, 0.075, 0.055, 6, 8, tint ? [0.9 * tint[0], 0.9 * tint[1], 0.84 * tint[2]] : [0.97, 0.93, 0.84]);
        }
        return mbEgg;
      };
      protoBuilders.egg = makeEggProto(0.15, null);
      protoBuilders.duck_egg = makeEggProto(0.18, [0.92, 1.0, 1.04]);
      const mbTruffle = new MeshBuilder(MAT.ROUGH_STONE);
      mbTruffle.addSphere(0, 0.0, 0, 0.22, 0.05, 0.20, 4, 9, [0.38, 0.25, 0.14]);
      mbTruffle.setMat(MAT.MATTE_FABRIC);
      for (const [bx, by, bz, br] of [[0, 0.07, 0, 0.075], [0.06, 0.09, 0.03, 0.05], [-0.05, 0.065, 0.045, 0.055], [0.02, 0.11, -0.04, 0.04]]) {
        mbTruffle.addSphere(bx, by, bz, br, br * 0.9, br, 4, 6, [0.22, 0.15, 0.10]);
      }
      protoBuilders.truffle = mbTruffle;

      // Veios de cobre reluzentes das pedras ricas da pedreira (relativos ao centro do tile, sem giro)
      const mbVein = new MeshBuilder(MAT.BRUSHED_COPPER);
      mbVein.addSphere(0.12, 0.26, -0.08, 0.08, 0.06, 0.08, 4, 6, [0.92, 0.52, 0.26]);
      mbVein.addSphere(-0.14, 0.18, 0.10, 0.06, 0.05, 0.06, 4, 6, [0.86, 0.46, 0.22]);
      protoBuilders.rock_vein = mbVein;

      const mbCounterPick = new MeshBuilder();
      appendShopCounter(mbCounterPick, 0, 0);
      pickProtos.shop_counter = mbCounterPick;
      const mbBinPick = new MeshBuilder();
      appendShippingBin(mbBinPick, 0, 0);
      pickProtos.shipping_bin = mbBinPick;
      const mbMailPick = new MeshBuilder();
      appendMailbox(mbMailPick, 0, 0);
      pickProtos.mailbox = mbMailPick;
      pickProtos.well = buildIsolatedAssetBuilder('well');

      // Hitbox dinâmica dos objetos do mapa: contorno de cada protótipo na altura do corpo do jogador
      // (abaixo da copa das árvores; pega tronco, raízes, saia do pinheiro, pedra, braços do espantalho...)
      if (STATE && STATE.registerColliderGeometry) {
        const objectProfiles = {};
        const treeIds = Object.keys(protoBuilders).filter((k) => /^tree_\d+$/.test(k));
        for (const id of treeIds.concat(['rock_0', 'rock_1', 'rock_2', 'sprinkler', 'scarecrow', 'garden_lamp', 'wooden_bench'])) {
          if (!protoBuilders[id]) continue;
          const hull = colliderProfileFromVerts(protoBuilders[id].verts, BODY_BAND[0], BODY_BAND[1]);
          if (hull.length >= 2) objectProfiles[id] = hull;
        }
        STATE.registerColliderGeometry({ objects: objectProfiles });
      }

      // Aresta do contorno de seleção: cubo unitário esticado para cada uma das 12 arestas
      const mbEdge = new MeshBuilder();
      mbEdge.addBox(0, 0, 0, 1, 1, 1, [0.10, 0.09, 0.07]);
      meshes.selector_edge = mbEdge.build(gl);

      // Ferramentas 3D
      for (const tType of ['hoe', 'watering_can', 'scythe', 'axe', 'pickaxe', 'fishing_rod', 'milk_pail', 'shears']) {
        meshes[`tool_${tType}`] = buildToolMeshBuilder(tType).build(gl);
      }

      // Estágios detalhados de crescimento das plantações (folhas curvas volumosas!)
      const mbS0 = new MeshBuilder(MAT.STRAW_WOVEN);
      for (const [dx, dz] of [[-0.12, -0.08], [0.13, 0.06], [-0.03, 0.14], [0.04, -0.14]]) {
        mbS0.addSphere(dx, 0.08, dz, 0.042, 0.032, 0.042, 4, 6, [0.90, 0.80, 0.50]);
      }
      meshes.crop_0 = mbS0.build(gl);

      const mbS1 = new MeshBuilder(MAT.WAXY_FOLIAGE);
      for (let i = 0; i < 3; i++) {
        mbS1.addCurvedLeaf(0, 0.06, 0, (i / 3) * 6.28 + 0.4, 0.22, 0.10, 0.16, 0.03, [0.20, 0.54, 0.18], [0.46, 0.82, 0.30]);
      }
      meshes.crop_1 = mbS1.build(gl);

      const mbS2 = new MeshBuilder(MAT.WAXY_FOLIAGE);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * 6.28;
        mbS2.addCurvedLeaf(0, 0.06, 0, a, 0.34, 0.16, 0.22 + (i % 2) * 0.06, 0.06, [0.16, 0.46, 0.17], [0.38, 0.74, 0.26]);
      }
      mbS2.addCanopyPuff(0, 0.20, 0, 0.18, 0.14, 0.18, [0, 0.1, 0], [0.16, 0.44, 0.17], [0.28, 0.62, 0.23], [0.44, 0.78, 0.28]);
      meshes.crop_2 = mbS2.build(gl);

      const mbLeafBed = new MeshBuilder(MAT.WAXY_FOLIAGE);
      for (let i = 0; i < 6; i++) {
        mbLeafBed.addCurvedLeaf(0, 0.05, 0, (i / 6) * 6.28 + 0.3, 0.38, 0.18, 0.16, 0.07, [0.16, 0.44, 0.17], [0.36, 0.70, 0.24]);
      }
      meshes.crop_3_leaf = mbLeafBed.build(gl);

      protoBuilders.ripe_pumpkin = buildIsolatedAssetBuilder('pumpkin_ripe');
      meshes.ripe_pumpkin = protoBuilders.ripe_pumpkin.build(gl);

      const mbCorn = new MeshBuilder(MAT.WAXY_FOLIAGE);
      mbCorn.addCone(0, 0.04, 0, 0.075, 0.045, 0.88, 7, [0.24, 0.58, 0.20]);
      for (let i = 0; i < 5; i++) {
        mbCorn.addCurvedLeaf(0, 0.18 + i * 0.13, 0, i * 1.9, 0.36, 0.13, 0.14, 0.10, [0.20, 0.52, 0.18], [0.40, 0.74, 0.26]);
      }
      mbCorn.setMat(MAT.GLOSSY_FRUIT);
      mbCorn.addSphere(0.09, 0.52, 0.04, 0.095, 0.20, 0.095, 6, 8, [0.98, 0.84, 0.22]);
      mbCorn.addSphere(-0.08, 0.38, -0.04, 0.085, 0.17, 0.085, 6, 8, [0.98, 0.84, 0.22]);
      protoBuilders.ripe_corn = mbCorn;
      meshes.ripe_corn = mbCorn.build(gl);

      const mbBerries = new MeshBuilder(MAT.GLOSSY_FRUIT);
      for (const [bx, by, bz] of [[-0.12, 0.24, 0.10], [0.13, 0.26, -0.08], [0.02, 0.34, 0.06], [-0.06, 0.22, -0.12], [0.10, 0.22, 0.12]]) {
        mbBerries.addSphere(bx, by, bz, 0.105, 0.115, 0.105, 5, 8, [1, 1, 1]);
      }
      meshes.ripe_berries = mbBerries.build(gl);

      const mbRoot = new MeshBuilder(MAT.GLOSSY_FRUIT);
      mbRoot.addCone(0, 0.04, 0, 0.17, 0.07, 0.26, 9, [1, 1, 1]);
      for (let i = 0; i < 6; i++) {
        mbRoot.addCurvedLeaf(0, 0.24, 0, (i / 6) * 6.28, 0.32, 0.11, 0.20, 0.06, [0.20, 0.54, 0.18], [0.46, 0.82, 0.30]);
      }
      meshes.ripe_root = mbRoot.build(gl);

      const mbFrost = new MeshBuilder(MAT.GLAZED_GLASS);
      for (let p = 0; p < 6; p++) {
        const a = (p / 6) * Math.PI * 2;
        mbFrost.addSphere(Math.cos(a) * 0.15, 0.32, Math.sin(a) * 0.15, 0.11, 0.045, 0.11, 5, 7, [0.52, 0.90, 1.0]);
      }
      mbFrost.addSphere(0, 0.35, 0, 0.095, 0.065, 0.095, 5, 7, [1.0, 0.96, 0.68]);
      protoBuilders.ripe_frost = mbFrost;
      meshes.ripe_frost = mbFrost.build(gl);

      const mbMelon = new MeshBuilder(MAT.GLOSSY_FRUIT);
      mbMelon.addSphere(0, 0.27, 0, 0.24, 0.21, 0.24, 7, 10, [1, 1, 1]);
      meshes.crop_3_fruit = mbMelon.build(gl);

      // Personagem 3D estilizado (fiel às artes de referência em Pacotes/image-3..5.png:
      // camisa de botões com gola e bolso, cinto de couro com fivela dourada, rosto com olhos grandes,
      // sobrancelhas, nariz, orelhas e sorriso, cabelo em mechas, chapéu de palha com fita vermelha e folhinhas,
      // mangas dobradas com mãos articuladas e calça jeans com botas de cano alto)
      const skinCol = [0.96, 0.75, 0.56];
      const skinDeep = [0.89, 0.65, 0.46];
      const denimCol = [0.16, 0.34, 0.58];
      const denimStitch = [0.22, 0.42, 0.68];
      const bootCol = [0.34, 0.21, 0.12];
      const bootSole = [0.20, 0.12, 0.07];
      const beltCol = [0.38, 0.23, 0.12];
      const goldBuckle = [0.88, 0.72, 0.34];
      const buttonCol = [0.82, 0.64, 0.42];

      // Torso da camisa (tingido por opts.shirt para suportar troca de cor no guarda-roupa e NPCs)
      const mbBody = new MeshBuilder(MAT.MATTE_FABRIC);
      mbBody.addSphere(0, 0.45, 0, 0.165, 0.155, 0.115, 7, 12, [1, 1, 1]);
      mbBody.addCone(0, 0.31, 0, 0.138, 0.156, 0.25, 12, [1, 1, 1]);
      // Gola aberta em V da camisa
      mbBody.addBox(-0.058, 0.582, 0.048, 0.065, 0.042, 0.085, [0.92, 0.90, 0.90]);
      mbBody.addBox(0.058, 0.582, 0.048, 0.065, 0.042, 0.085, [0.92, 0.90, 0.90]);
      // Vista frontal e bolso no peito esquerdo
      mbBody.addBox(0, 0.445, 0.112, 0.028, 0.24, 0.014, [0.93, 0.91, 0.91]);
      mbBody.addBox(-0.062, 0.465, 0.110, 0.056, 0.064, 0.014, [0.90, 0.88, 0.88]);
      meshes.char_torso = mbBody.build(gl);

      // Detalhes fixos do tronco (pescoço, botões de madeira, quadril do jeans e cinto com fivela dourada)
      const mbPack = new MeshBuilder(MAT.SKIN_SOFT);
      mbPack.addCone(0, 0.575, 0.005, 0.056, 0.052, 0.075, 10, skinCol);
      mbPack.addSphere(0, 0.58, 0.032, 0.048, 0.032, 0.042, 5, 8, skinDeep);
      // 3 botões na vista frontal da camisa
      mbPack.setMat(MAT.ROUGH_WOOD);
      for (const by of [0.515, 0.445, 0.375]) {
        mbPack.addSphere(0, by, 0.120, 0.013, 0.013, 0.007, 4, 6, buttonCol);
      }
      // Quadril da calça jeans
      mbPack.setMat(MAT.MATTE_FABRIC);
      mbPack.addCone(0, 0.245, 0, 0.136, 0.142, 0.085, 12, denimCol);
      mbPack.addSphere(0, 0.255, 0, 0.138, 0.055, 0.106, 6, 10, denimCol);
      // Cinto de couro marrom com passantes e fivela dourada
      mbPack.setMat(MAT.ROUGH_LEATHER);
      mbPack.addCone(0, 0.295, 0, 0.145, 0.145, 0.044, 12, beltCol);
      for (const lx of [-0.095, 0.095, -0.138, 0.138]) {
        mbPack.addBox(lx, 0.317, 0.065, 0.018, 0.048, 0.025, [0.30, 0.17, 0.08]);
      }
      mbPack.setMat(MAT.BRUSHED_COPPER);
      mbPack.addBox(0, 0.317, 0.114, 0.054, 0.048, 0.018, goldBuckle);
      mbPack.setMat(MAT.ROUGH_LEATHER);
      mbPack.addBox(0.006, 0.317, 0.118, 0.032, 0.028, 0.016, beltCol);
      meshes.char_pack = mbPack.build(gl);

      // Mochila de couro opcional (mantida sutil e bem ajustada às costas)
      const mbScarf = new MeshBuilder(MAT.ROUGH_LEATHER);
      mbScarf.addBox(0, 0.44, -0.13, 0.20, 0.21, 0.085, [0.46, 0.28, 0.14]);
      mbScarf.setMat(MAT.BRUSHED_COPPER);
      mbScarf.addBox(0, 0.44, -0.175, 0.04, 0.035, 0.015, goldBuckle);
      meshes.char_scarf = mbScarf.build(gl);

      // Cabeça e rosto expressivo (formato arredondado suave, orelhas, olhos grandes castanhos, brilho, nariz e sorriso)
      const mbHead = new MeshBuilder(MAT.SKIN_SOFT);
      mbHead.addSphere(0, 0.775, 0, 0.182, 0.188, 0.176, 10, 14, skinCol);
      // Bochechas levemente coradas e queixo suave
      mbHead.addSphere(-0.095, 0.735, 0.125, 0.052, 0.038, 0.035, 5, 8, [0.97, 0.69, 0.52]);
      mbHead.addSphere(0.095, 0.735, 0.125, 0.052, 0.038, 0.035, 5, 8, [0.97, 0.69, 0.52]);
      // Orelhas laterais
      mbHead.addSphere(-0.182, 0.765, -0.005, 0.032, 0.048, 0.028, 5, 8, skinCol);
      mbHead.addSphere(0.182, 0.765, -0.005, 0.032, 0.048, 0.028, 5, 8, skinCol);
      mbHead.addSphere(-0.186, 0.765, 0.004, 0.018, 0.028, 0.015, 4, 6, skinDeep);
      mbHead.addSphere(0.186, 0.765, 0.004, 0.018, 0.028, 0.015, 4, 6, skinDeep);
      // Nariz fofo arredondado
      mbHead.addSphere(0, 0.752, 0.176, 0.026, 0.022, 0.026, 5, 8, [0.95, 0.71, 0.52]);
      // Olhos grandes expressivos (esclera branca + íris castanha + pupila escura + brilho branco)
      for (const side of [-1, 1]) {
        const ex = side * 0.064;
        mbHead.setMat(MAT.LIME_PLASTER);
        mbHead.addSphere(ex, 0.782, 0.152, 0.038, 0.042, 0.022, 6, 10, [0.99, 0.99, 0.99]);
        mbHead.setMat(MAT.GLOSSY_FRUIT);
        mbHead.addSphere(ex, 0.781, 0.163, 0.025, 0.029, 0.015, 6, 10, [0.34, 0.19, 0.09]);
        mbHead.addSphere(ex, 0.781, 0.170, 0.014, 0.017, 0.010, 5, 8, [0.08, 0.05, 0.04]);
        mbHead.addSphere(ex - side * 0.008, 0.791, 0.174, 0.0065, 0.0065, 0.005, 4, 6, [1.0, 1.0, 1.0]);
      }
      // Sorriso simpático
      mbHead.setMat(MAT.ROUGH_LEATHER);
      for (let i = -2; i <= 2; i++) {
        const mx = i * 0.017;
        const my = 0.706 + (i * i) * 0.0028;
        mbHead.addSphere(mx, my, 0.164 - (i * i) * 0.0015, 0.011, 0.0055, 0.008, 4, 6, [0.58, 0.30, 0.20]);
      }
      meshes.char_head = mbHead.build(gl);

      // Cabelo esculpido em mechas volumosas + costeletas + sobrancelhas expressivas (tingido por opts.hair)
      const mbHair = new MeshBuilder(MAT.ROUGH_WOOD);
      mbHair.addSphere(0, 0.835, -0.018, 0.192, 0.148, 0.188, 8, 12, [1, 1, 1]);
      mbHair.addSphere(0, 0.785, -0.055, 0.178, 0.125, 0.148, 7, 10, [0.92, 0.92, 0.92]);
      // Franja repartida em mechas na testa (como na referência image-4.png)
      for (const [fx, fy, fz, rx, ry, rz] of [
        [-0.085, 0.875, 0.105, 0.065, 0.042, 0.075],
        [-0.025, 0.882, 0.122, 0.062, 0.040, 0.078],
        [0.038, 0.885, 0.120, 0.064, 0.042, 0.076],
        [0.095, 0.872, 0.098, 0.060, 0.040, 0.070],
        [-0.135, 0.845, 0.065, 0.048, 0.052, 0.062],
        [0.135, 0.845, 0.065, 0.048, 0.052, 0.062]
      ]) {
        mbHair.addSphere(fx, fy, fz, rx, ry, rz, 5, 8, [1, 1, 1]);
      }
      // Costeletas junto às orelhas
      mbHair.addBox(-0.168, 0.795, 0.035, 0.026, 0.072, 0.045, [0.94, 0.94, 0.94]);
      mbHair.addBox(0.168, 0.795, 0.035, 0.026, 0.072, 0.045, [0.94, 0.94, 0.94]);
      // Sobrancelhas arqueadas
      mbHair.addBox(-0.064, 0.826, 0.158, 0.054, 0.015, 0.018, [0.85, 0.85, 0.85]);
      mbHair.addBox(0.064, 0.826, 0.158, 0.054, 0.015, 0.018, [0.85, 0.85, 0.85]);
      meshes.char_hair = mbHair.build(gl);

      // Chapéu de palha com aba larga, copa arredondada, fita vermelha e broto de folhinhas verdes (image-3.png)
      const strawCol = [0.91, 0.76, 0.45];
      const strawUnder = [0.80, 0.64, 0.35];
      const ribbonCol = [0.78, 0.19, 0.16];
      const mbHat = new MeshBuilder(MAT.STRAW_WOVEN);
      // Aba larga com leve espessura e anéis concêntricos
      mbHat.addCone(0, 0.868, -0.008, 0.365, 0.355, 0.022, 18, strawUnder);
      mbHat.addCone(0, 0.886, -0.008, 0.365, 0.215, 0.026, 18, strawCol);
      // Copa de palha com topo suavemente abaulado
      mbHat.addCone(0, 0.895, -0.008, 0.205, 0.168, 0.145, 16, strawCol);
      mbHat.addSphere(0, 1.032, -0.008, 0.166, 0.038, 0.166, 6, 14, strawCol);
      // Fita vermelha ao redor da base da copa
      mbHat.setMat(MAT.MATTE_FABRIC);
      mbHat.addCone(0, 0.898, -0.008, 0.209, 0.199, 0.044, 16, ribbonCol);
      // Duas folhinhas verdes presas na lateral da fita (lado esquerdo do chapéu, visível de frente)
      mbHat.setMat(MAT.WAXY_FOLIAGE);
      mbHat.addSphere(-0.188, 0.924, 0.068, 0.024, 0.036, 0.016, 5, 7, [0.28, 0.68, 0.22]);
      mbHat.addSphere(-0.202, 0.912, 0.045, 0.028, 0.020, 0.018, 5, 7, [0.22, 0.58, 0.18]);
      meshes.char_hat = mbHat.build(gl);

      // Braço com manga da camisa, punho dobrado na altura do cotovelo (tingidos por opts.shirt)
      // + antebraço e mão com polegar em cor de pele
      const mbArm = new MeshBuilder(MAT.MATTE_FABRIC);
      mbArm.addSphere(0, -0.015, 0, 0.056, 0.052, 0.056, 6, 9, [1, 1, 1]);
      mbArm.addCone(0, -0.135, 0, 0.048, 0.054, 0.125, 10, [1, 1, 1]);
      // Punho dobrado (cuff) da manga
      mbArm.addCone(0, -0.152, 0, 0.055, 0.056, 0.034, 10, [0.92, 0.90, 0.90]);
      // Antebraço e mão (SKIN_SOFT ignora o tint da camisa no shader? Não: uTint multiplica tudo no draw call!
      // Por isso separamos o antebraço/mão em `meshes.char_hand` para manter a pele natural qualquer que seja a cor da camisa!)
      meshes.char_arm = mbArm.build(gl);

      const mbHand = new MeshBuilder(MAT.SKIN_SOFT);
      mbHand.addCone(0, -0.235, 0, 0.036, 0.044, 0.090, 10, skinCol);
      mbHand.addSphere(0, -0.255, 0.004, 0.042, 0.046, 0.032, 6, 9, skinCol);
      mbHand.addSphere(0, -0.248, 0.026, 0.016, 0.022, 0.016, 4, 6, skinDeep);
      meshes.char_hand = mbHand.build(gl);

      // Perna com calça jeans azul e bota de couro marrom de cano alto e sola escura (image-3/5.png)
      const mbLeg = new MeshBuilder(MAT.MATTE_FABRIC);
      mbLeg.addCone(0, -0.135, 0, 0.058, 0.066, 0.155, 10, denimCol);
      mbLeg.addSphere(0, -0.06, 0.005, 0.062, 0.045, 0.060, 5, 8, denimStitch);
      // Bota de couro marrom de cano alto
      mbLeg.setMat(MAT.ROUGH_LEATHER);
      mbLeg.addCone(0, -0.245, 0, 0.060, 0.065, 0.125, 10, bootCol);
      mbLeg.addCone(0, -0.132, 0, 0.067, 0.067, 0.018, 10, [0.42, 0.26, 0.15]);
      // Pé arredondado da bota + sola
      mbLeg.addSphere(0, -0.248, 0.032, 0.064, 0.044, 0.092, 6, 10, bootCol);
      mbLeg.addBox(0, -0.272, 0.028, 0.118, 0.022, 0.168, bootSole);
      meshes.char_leg = mbLeg.build(gl);

      const mbSel = new MeshBuilder();
      mbSel.addBox(0, 0.03, -0.48, 0.96, 0.025, 0.03, [0.12, 0.10, 0.08]);
      mbSel.addBox(0, 0.03, 0.48, 0.96, 0.025, 0.03, [0.12, 0.10, 0.08]);
      mbSel.addBox(-0.48, 0.03, 0, 0.03, 0.025, 0.96, [0.12, 0.10, 0.08]);
      mbSel.addBox(0.48, 0.03, 0, 0.03, 0.025, 0.96, [0.12, 0.10, 0.08]);
      meshes.selector = mbSel.build(gl);

      // Tile preenchido (prévia de construção: verde = dá, vermelho = bloqueado)
      const mbFill = new MeshBuilder();
      mbFill.addBox(0, 0.012, 0, 0.92, 0.012, 0.92, [1, 1, 1]);
      meshes.tile_fill = mbFill.build(gl);

      // Grânulos de adubo espalhados no canteiro (dourado = qualidade, azul = rápido)
      for (const [key, col] of [['fert_quality', [0.98, 0.78, 0.26]], ['fert_speed', [0.36, 0.70, 1.0]]]) {
        const mbF = new MeshBuilder(MAT.GLOSSY_FRUIT);
        for (const [gx, gz] of [[-0.28, -0.2], [0.24, -0.26], [-0.1, 0.27], [0.3, 0.16], [0.02, -0.04], [-0.32, 0.1], [0.12, 0.33], [0.18, -0.08]]) {
          mbF.addSphere(gx, 0.055, gz, 0.028, 0.018, 0.028, 3, 5, col);
        }
        meshes[key] = mbF.build(gl);
      }

      // Modelos 3D de 1ª Pessoa (Braço Direito com manga vermelha dobrada e mão detalhada + itens!)
      const mbFpArm = new MeshBuilder(MAT.MATTE_FABRIC);
      mbFpArm.addCone(0, -0.25, 0, 0.068, 0.058, 0.22, 10, [0.79, 0.25, 0.19]);
      mbFpArm.addCone(0, -0.05, 0, 0.066, 0.068, 0.042, 10, [0.70, 0.21, 0.16]);
      mbFpArm.setMat(MAT.SKIN_SOFT);
      mbFpArm.addCone(0, -0.015, 0, 0.054, 0.046, 0.135, 10, skinCol);
      mbFpArm.addSphere(0, 0.125, 0.005, 0.052, 0.055, 0.042, 6, 9, skinCol);
      mbFpArm.addSphere(-0.042, 0.115, 0.015, 0.020, 0.028, 0.020, 5, 7, skinDeep);
      meshes.fp_arm = mbFpArm.build(gl);

      const mbSeedBag = new MeshBuilder(MAT.STRAW_WOVEN);
      mbSeedBag.addBox(0, 0.12, 0, 0.18, 0.22, 0.09, [0.85, 0.72, 0.50]);
      mbSeedBag.addBox(0, 0.24, 0, 0.19, 0.04, 0.10, [0.74, 0.59, 0.38]);
      mbSeedBag.setMat(MAT.GLOSSY_FRUIT);
      mbSeedBag.addSphere(0, 0.12, 0.048, 0.055, 0.055, 0.02, 5, 7, [1, 1, 1]);
      meshes.fp_seed_bag = mbSeedBag.build(gl);

      const mbWoodLog = new MeshBuilder(MAT.ROUGH_WOOD);
      mbWoodLog.addBox(0, 0.12, 0, 0.20, 0.20, 0.20, [0.54, 0.34, 0.18]);
      mbWoodLog.addBox(0, 0.12, 0, 0.16, 0.205, 0.16, [0.82, 0.66, 0.44]);
      meshes.fp_wood_log = mbWoodLog.build(gl);

      const mbStoneBlk = new MeshBuilder(MAT.ROUGH_STONE);
      mbStoneBlk.addBox(0, 0.12, 0, 0.20, 0.20, 0.20, [0.58, 0.59, 0.57]);
      meshes.fp_stone_block = mbStoneBlk.build(gl);

      const mbCrystal = new MeshBuilder(MAT.BRUSHED_COPPER);
      mbCrystal.addCone(0, 0.03, 0, 0.09, 0.015, 0.24, 6, [1, 1, 1]);
      mbCrystal.addCone(0.05, 0.04, 0.03, 0.055, 0.01, 0.16, 5, [1, 1, 1]);
      meshes.fp_crystal = mbCrystal.build(gl);

      const mbMug = new MeshBuilder(MAT.LIME_PLASTER);
      mbMug.addCone(0, 0.03, 0, 0.085, 0.09, 0.18, 9, [0.95, 0.91, 0.84]);
      mbMug.addBox(0.095, 0.12, 0, 0.04, 0.10, 0.03, [0.95, 0.91, 0.84]);
      mbMug.setMat(MAT.ROUGH_WOOD);
      mbMug.addCone(0, 0.195, 0, 0.078, 0.078, 0.02, 8, [0.28, 0.15, 0.07]);
      meshes.fp_mug = mbMug.build(gl);

      const mbPie = new MeshBuilder(MAT.STRAW_WOVEN);
      mbPie.addCone(0, 0.05, 0, 0.12, 0.135, 0.08, 10, [0.88, 0.66, 0.34]);
      mbPie.setMat(MAT.GLOSSY_FRUIT);
      mbPie.addCone(0, 0.115, 0, 0.105, 0.105, 0.025, 10, [0.68, 0.18, 0.36]);
      meshes.fp_pie = mbPie.build(gl);

      const mbFish = new MeshBuilder(MAT.GLOSSY_FRUIT);
      mbFish.addSphere(0, 0.14, 0, 0.06, 0.11, 0.18, 6, 8, [0.46, 0.68, 0.84]);
      mbFish.addCone(0, 0.14, 0.19, 0.07, 0.01, 0.08, 4, [0.38, 0.58, 0.74]);
      meshes.fp_fish = mbFish.build(gl);

      const mbFruit = new MeshBuilder(MAT.GLOSSY_FRUIT);
      mbFruit.addSphere(0, 0.13, 0, 0.10, 0.105, 0.10, 6, 9, [1, 1, 1]);
      mbFruit.setMat(MAT.WAXY_FOLIAGE);
      mbFruit.addCurvedLeaf(0, 0.22, 0, 0.5, 0.10, 0.05, 0.03, 0.01, [0.20, 0.54, 0.18], [0.42, 0.76, 0.26]);
      meshes.fp_fruit = mbFruit.build(gl);

      fpBuilders.seed_bag = mbSeedBag;
      fpBuilders.wood_log = mbWoodLog;
      fpBuilders.stone_block = mbStoneBlk;
      fpBuilders.crystal = mbCrystal;
      fpBuilders.mug = mbMug;
      fpBuilders.pie = mbPie;
      fpBuilders.fish = mbFish;
      fpBuilders.fruit = mbFruit;

      meshes.fp_sprinkler = protoBuilders.sprinkler.build(gl);
      meshes.fp_truffle = protoBuilders.truffle.build(gl);

      // Rancho na mão: fardo de feno, novelo de lã, saco de adubo, buquê e kit de construção
      const mbHay = new MeshBuilder(MAT.STRAW_WOVEN);
      mbHay.addBox(0, 0.12, 0, 0.26, 0.17, 0.17, [0.90, 0.78, 0.40]);
      mbHay.setMat(MAT.ROUGH_WOOD);
      mbHay.addBox(-0.07, 0.12, 0, 0.02, 0.175, 0.175, [0.56, 0.36, 0.16]);
      mbHay.addBox(0.07, 0.12, 0, 0.02, 0.175, 0.175, [0.56, 0.36, 0.16]);
      meshes.fp_hay = mbHay.build(gl);

      const mbWool = new MeshBuilder(MAT.MATTE_FABRIC);
      for (const [wx, wy, wz, wr] of [[0, 0.12, 0, 0.09], [0.07, 0.15, 0.02, 0.06], [-0.07, 0.14, -0.02, 0.065], [0.01, 0.19, -0.03, 0.06], [-0.02, 0.09, 0.06, 0.055]]) {
        mbWool.addSphere(wx, wy, wz, wr, wr, wr, 5, 7, [0.97, 0.96, 0.92]);
      }
      meshes.fp_wool = mbWool.build(gl);

      const mbSack = new MeshBuilder(MAT.STRAW_WOVEN);
      mbSack.addBox(0, 0.12, 0, 0.18, 0.22, 0.10, [0.66, 0.50, 0.30]);
      mbSack.addBox(0, 0.245, 0, 0.12, 0.04, 0.07, [0.56, 0.42, 0.24]);
      mbSack.setMat(MAT.MATTE_FABRIC);
      mbSack.addBox(0, 0.12, 0.052, 0.12, 0.08, 0.01, [1, 1, 1]);
      meshes.fp_sack = mbSack.build(gl);

      const mbBouquet = new MeshBuilder(MAT.WAXY_FOLIAGE);
      mbBouquet.addCone(0, 0.0, 0, 0.03, 0.06, 0.18, 7, [0.26, 0.56, 0.22]);
      mbBouquet.setMat(MAT.MATTE_FABRIC);
      mbBouquet.addCone(0, 0.06, 0, 0.05, 0.05, 0.035, 7, [0.84, 0.24, 0.32]);
      mbBouquet.setMat(MAT.GLOSSY_FRUIT);
      for (const [fx, fy, fz, col] of [[0, 0.24, 0, [1.0, 0.84, 0.22]], [0.06, 0.21, 0.03, [0.96, 0.46, 0.62]], [-0.06, 0.22, -0.02, [0.62, 0.48, 0.94]], [0.02, 0.21, -0.06, [1.0, 0.98, 0.96]], [-0.03, 0.20, 0.06, [0.98, 0.56, 0.30]]]) {
        mbBouquet.addSphere(fx, fy, fz, 0.045, 0.035, 0.045, 4, 7, col);
      }
      meshes.fp_bouquet = mbBouquet.build(gl);

      const mbKit = new MeshBuilder(MAT.ROUGH_WOOD);
      mbKit.addBox(0, 0.08, 0, 0.22, 0.13, 0.16, [0.66, 0.44, 0.22]);
      mbKit.addBox(0, 0.08, 0, 0.225, 0.03, 0.165, [0.46, 0.29, 0.13]);
      mbKit.setMat(MAT.MATTE_FABRIC);
      mbKit.addCone(-0.03, 0.15, -0.02, 0.025, 0.025, 0.24, 8, [0.36, 0.58, 0.86]);
      mbKit.addBox(0.06, 0.16, 0.03, 0.05, 0.05, 0.05, [0.90, 0.30, 0.20]);
      meshes.fp_kit = mbKit.build(gl);
      fpBuilders.hay = mbHay;
      fpBuilders.wool = mbWool;
      fpBuilders.sack = mbSack;
      fpBuilders.bouquet = mbBouquet;
      fpBuilders.kit = mbKit;
      meshes.fp_scarecrow = protoBuilders.scarecrow.build(gl);
      meshes.mailbox_flag = buildMailboxFlag().build(gl);
      meshes.fp_fence = protoBuilders.wood_fence.build(gl);
      meshes.fp_mushroom = protoBuilders.mushroom.build(gl);
      meshes.fp_glow_mushroom = protoBuilders.glow_mushroom.build(gl);
      meshes.fp_flower = protoBuilders.golden_flower.build(gl);
      meshes.fp_weed = protoBuilders.weed.build(gl);

      if (ANIMAL_MODELS) {
        for (const sp of Object.keys(ANIMAL_MODELS)) {
          const mbAni = new MeshBuilder(MAT.MATTE_FABRIC);
          appendAnimalModel(mbAni, sp, 1, 0, 0, 0, 0);
          meshes[`animal_${sp}`] = mbAni.build(gl);
        }
      }

      // Carroça de mão: carcaça + duas rodas soltas (giram de verdade)
      meshes.cart_body = buildCartBodyBuilder().build(gl);
      meshes.cart_wheel_l = buildCartWheelBuilder(-1).build(gl);
      meshes.cart_wheel_r = buildCartWheelBuilder(1).build(gl);

      // Cavalo 3D articulado (fiel às artes multiview_0..3_*.jpeg)
      meshes.horse_body = buildHorseBodyBuilder().build(gl);
      meshes.horse_head = buildHorseNeckHeadBuilder().build(gl);
      meshes.horse_leg_f = buildHorseLegBuilder(true).build(gl);
      meshes.horse_leg_b = buildHorseLegBuilder(false).build(gl);
      meshes.horse_tail = buildHorseTailBuilder().build(gl);
      meshes.horse_strap = buildHorseStrapBuilder().build(gl);

      // Kenney Food Kit: itens na mão (1ª pessoa) e colheitas maduras nos canteiros
      if (FOOD_MODELS) {
        for (const itemId of Object.keys(FOOD_ITEM_MODELS)) {
          const mbFood = new MeshBuilder(MAT.GLOSSY_FRUIT);
          if (appendFoodItem(mbFood, itemId, FOOD_HAND_SCALE)) meshes[`food_${itemId}`] = mbFood.build(gl);
        }

        const ripeSpecs = {
          pumpkin: [{ model: 'pumpkin', fit: 0.56, rotY: 0.4 }],
          melon: [{ model: 'watermelon', fit: 0.40, y: 0.01, rotY: 0.3 }],
          strawberry: [[-0.14, 0.10, 0.2], [0.15, -0.05, 2.1], [0.0, 0.17, 4.0], [0.03, -0.16, 5.4]].map(([x, z, r]) => ({ model: 'strawberry', fit: 0.24, x, z, y: 0.06, rotY: r })),
          cranberry: [[-0.12, 0.09, 0.3], [0.13, -0.04, 2.4], [0.0, -0.15, 4.4]].map(([x, z, r]) => ({ model: 'cherries', fit: 0.25, x, z, y: 0.06, rotY: r })),
          parsnip: [{ model: 'radish', fit: 0.62, y: 0.0, rotY: 0.6, recolor: hexToRgb(CROPS.parsnip.color) }],
          winter_root: [[-0.11, 0.07, 0.5], [0.12, -0.08, 2.6]].map(([x, z, r]) => ({ model: 'beet', fit: 0.42, x, z, y: -0.01, rotY: r, recolor: hexToRgb(CROPS.winter_root.color) }))
        };
        for (const [cropId, parts] of Object.entries(ripeSpecs)) {
          const mbRipe = new MeshBuilder(MAT.GLOSSY_FRUIT);
          let ok = false;
          for (const p of parts) ok = appendFoodModel(mbRipe, p.model, p) || ok;
          if (ok) meshes[`kripe_${cropId}`] = mbRipe.build(gl);
        }
      }
    }

    // -------------------- TERRENO CONTÍNUO COM ELEVAÇÕES SUAVES & HORIZONTE --------------------

    function getTileWeightsAndHeight(wx, wz, tiles) {
      const gx = Math.max(0, Math.min(MAP_WIDTH - 1, Math.floor(wx)));
      const gz = Math.max(0, Math.min(MAP_HEIGHT - 1, Math.floor(wz)));

      // Amostragem bilinear suave dos tiles vizinhos para transições orgânicas terra/grama/caminho!
      let sumDirt = 0, sumPath = 0, sumWater = 0, sumFlat = 0, totalW = 0;
      const bx = Math.floor(wx - 0.5), bz = Math.floor(wz - 0.5);
      for (let dz = 0; dz <= 1; dz++) {
        for (let dx = 0; dx <= 1; dx++) {
          const sx = Math.max(0, Math.min(MAP_WIDTH - 1, bx + dx));
          const sz = Math.max(0, Math.min(MAP_HEIGHT - 1, bz + dz));
          const wxFrac = 1 - Math.abs(wx - (sx + 0.5));
          const wzFrac = 1 - Math.abs(wz - (sz + 0.5));
          const w = Math.max(0, wxFrac) * Math.max(0, wzFrac) + 0.001;
          const tt = tiles[sz][sx];

          // Terra da fazenda clássica é plana; o cascalho da pedreira acompanha o relevo
          const farmSoil = tt === TILES.DIRT && WORLD.isInLegacyValley(sx, sz);
          if (tt === TILES.DIRT || tt === TILES.CAVE_FLOOR) sumDirt += w;
          if (tt === TILES.PATH) sumPath += w;
          if (tt === TILES.WATER || tt === TILES.BRIDGE || tt === TILES.PIER) sumWater += w;
          if (tt === TILES.HOUSE_WALL || tt === TILES.HOUSE_ROOF || tt === TILES.DOOR ||
              tt === TILES.SHOP_WALL || tt === TILES.SHOP_ROOF || tt === TILES.SHOP_COUNTER ||
              farmSoil || tt === TILES.SHIPPING_BIN || tt === TILES.MAILBOX || tt === TILES.CAVE_FLOOR || tt === TILES.WELL ||
              tt === TILES.HOUSE_FLOOR || DATA.FURNITURE_TILES.has(tt) || tt === TILES.CLIFF ||
              (WORLD.isStructureTile && WORLD.isStructureTile(sx, sz))) {
            sumFlat += w;
          }
          totalW += w;
        }
      }

      const wDirt = sumDirt / totalW;
      const wPath = sumPath / totalW;
      const wWater = sumWater / totalW;
      const flatFactor = Math.min(1, (sumFlat / totalW) * 1.35);

      // Ondulação suave de colinas de prado nos campos de grama (achatando perto de prédios/plantio)
      const hill = (valueNoise2D(wx * 0.18, wz * 0.18) - 0.45) * 0.22
                 + (valueNoise2D(wx * 0.48, wz * 0.48) - 0.5) * 0.06;
      let h = hill * (1.0 - flatFactor) * (1.0 - wWater);
      h -= wPath * 0.018; // Caminhos levemente assentados no solo
      // Terra firme nunca afunda abaixo da linha d'água (areia molhada só nas margens)
      h = Math.max(h, -0.05);
      // Colinas e morros das regiões selvagens (zero na vila, na fazenda, no pasto, perto da água e nas bordas)
      if (WORLD.getTerrainLift) h += WORLD.getTerrainLift(wx, wz);

      // Margens do rio/poço/lago pela distância contínua até a água (barranco curvo e suave, sem degraus de bloco)
      const sdf = WORLD.getWaterSdf(wx, wz);
      if (sdf !== null) {
        const sd = sdf + (valueNoise2D(wx * 1.3 + 7.1, wz * 1.3 - 3.3) - 0.5) * 0.28;
        if (sd >= 0) {
          const ww = Math.pow(Math.max(0, 1 - sd / 0.9), 1.6);
          h = h * (1 - ww) - 0.15 * ww;
        } else {
          const k = Math.min(1, -sd / 1.05);
          h = -0.15 - 0.21 * (k * k * (3 - 2 * k));
        }
        return { h, wDirt, wPath, wWater };
      }

      // Depressão orgânica suave mergulhando no leito do rio/lagoa!
      if (wWater > 0.01) {
        const curT = tiles[gz][gx];
        if (curT === TILES.WATER || curT === TILES.BRIDGE || curT === TILES.PIER) {
          // Leito em "U": raso junto da margem, fundo no meio
          const k = Math.max(0, Math.min(1, (wWater - 0.5) / 0.5));
          h = -0.15 - 0.21 * (k * k * (3 - 2 * k));
        } else {
          // Margem irregular: ruído desloca a linha d'água para fora da grade dos blocos
          const shoreNoise = (valueNoise2D(wx * 1.7 + 5.3, wz * 1.7 - 2.1) - 0.5) * 0.5;
          const ww = Math.max(0, Math.min(1, wWater + shoreNoise * Math.min(1, wWater * 3)));
          h = h * (1.0 - ww) - 0.28 * ww;
        }
      }

      return { h, wDirt, wPath, wWater };
    }

    // Altura onde os pés do jogador pisam: tábuas da ponte/píer, chão, ou afundado no rio/lago (nadando)
    const SWIM_DEPTH = -0.44;
    const WATER_LEVEL = -0.13;
    function getPlayerWalkHeight(wx, wz, tiles) {
      const tx = Math.max(0, Math.min(MAP_WIDTH - 1, Math.floor(wx)));
      const tz = Math.max(0, Math.min(MAP_HEIGHT - 1, Math.floor(wz)));
      const t = tiles[tz][tx];
      if (t === TILES.BRIDGE) return 0.115 + bridgeArchAt(tiles, tx, tz);
      if (t === TILES.PIER) return 0.135;
      if (t === TILES.HOUSE_FLOOR || DATA.FURNITURE_TILES.has(t)) return HOUSE_FLOOR_Y + 0.012;
      if (t === TILES.DOOR) return HOUSE_FLOOR_Y * 0.7;
      const s = getTileWeightsAndHeight(wx, wz, tiles);
      const insideB = WORLD.getInsideBuilding && WORLD.getInsideBuilding(wx - 0.5, wz - 0.5);
      if (insideB) {
        const bSpec = WORLD.getBuildingInterior && WORLD.getBuildingInterior(insideB);
        if (bSpec) {
          const baseY = Math.max(-0.02, getTileWeightsAndHeight(insideB.x, insideB.z, tiles).h) - 0.03;
          return Math.max(s.h, baseY + (bSpec.floorY || 0.05) * (insideB.scale || 1) + 0.01);
        }
      }
      if (t === TILES.WATER) {
        // Os pés acompanham o leito desenhado: no raso ficam na areia, no fundo afundam até nadar
        const dep = Math.max(0, Math.min(1, (WATER_LEVEL - s.h) / 0.23));
        return Math.max(SWIM_DEPTH, s.h - 0.08 * dep);
      }
      return s.h;
    }

    function chunkIndexOf(x, z) {
      const ci = Math.max(0, Math.min(CHUNKS_X - 1, Math.floor(x / CHUNK)));
      const cj = Math.max(0, Math.min(CHUNKS_Z - 1, Math.floor(z / CHUNK)));
      return cj * CHUNKS_X + ci;
    }

    function disposeMesh(m) {
      if (!m) return;
      if (m.buf) gl.deleteBuffer(m.buf);
      if (vaoExt && m.vao) vaoExt.deleteVertexArrayOES(m.vao);
      if (vaoExt && m.shadowVao) vaoExt.deleteVertexArrayOES(m.shadowVao);
      m.vao = null;
      m.shadowVao = null;
    }

    // Planos do frustum a partir de uma matriz ViewProj (column-major)
    function extractFrustumPlanes(m) {
      const row = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
      const r0 = row(0), r1 = row(1), r2 = row(2), r3 = row(3);
      const planes = [];
      for (const [a, sgn] of [[r0, 1], [r0, -1], [r1, 1], [r1, -1], [r2, 1], [r2, -1]]) {
        planes.push([r3[0] + a[0] * sgn, r3[1] + a[1] * sgn, r3[2] + a[2] * sgn, r3[3] + a[3] * sgn]);
      }
      return planes;
    }

    function isMeshVisible(mesh, planes, eye, maxDist) {
      if (!mesh || mesh.count === 0) return false;
      const b = mesh.bounds;
      if (!b) return true;
      return isBoxVisible(b[0], b[1], b[2], b[3], b[4], b[5], planes, eye, maxDist);
    }

    // Altura do relevo (morros) no bloco: as caixas de recorte de NPCs, bichos e colheitas sobem junto
    function liftAt(tx, ty) {
      return WORLD.getTerrainLift ? WORLD.getTerrainLift(tx + 0.5, ty + 0.5) : 0;
    }

    function isBoxVisible(bMinX, bMinY, bMinZ, bMaxX, bMaxY, bMaxZ, planes, eye, maxDist) {
      const pad = 0.6;
      const minX = bMinX - pad, minY = bMinY - pad, minZ = bMinZ - pad;
      const maxX = bMaxX + pad, maxY = bMaxY + pad, maxZ = bMaxZ + pad;
      if (eye && maxDist) {
        const dx = Math.max(minX - eye[0], 0, eye[0] - maxX);
        const dz = Math.max(minZ - eye[2], 0, eye[2] - maxZ);
        if (dx * dx + dz * dz > maxDist * maxDist) return false;
      }
      if (planes) {
        for (const p of planes) {
          const x = p[0] > 0 ? maxX : minX;
          const y = p[1] > 0 ? maxY : minY;
          const z = p[2] > 0 ? maxZ : minZ;
          if (p[0] * x + p[1] * y + p[2] * z + p[3] < 0) return false;
        }
      }
      return true;
    }

    function buildHorizonAndOuterValley(season) {
      disposeMesh(horizonMesh);
      disposeMesh(meadowMesh);
      const mbHor = new MeshBuilder(MAT.ROUGH_WOOD);
      const mbMeadow = new MeshBuilder(MAT.ROUGH_WOOD);
      const cx = MAP_WIDTH / 2;
      const cz = MAP_HEIGHT / 2;

      const meadowCol = season === 'Outono'
        ? [0.58, 0.44, 0.20]
        : season === 'Inverno'
          ? [0.80, 0.87, 0.93]
          : [0.27, 0.50, 0.22];

      // Campina em volta do vale (moldura): não passa por baixo do mapa, senão esconderia o leito dos rios
      const MPAD = 160;
      mbMeadow.addBox(cx, -0.24, -MPAD / 2, MAP_WIDTH + MPAD * 2, 0.2, MPAD, meadowCol);
      mbMeadow.addBox(cx, -0.24, MAP_HEIGHT + MPAD / 2, MAP_WIDTH + MPAD * 2, 0.2, MPAD, meadowCol);
      mbMeadow.addBox(-MPAD / 2, -0.24, cz, MPAD, 0.2, MAP_HEIGHT, meadowCol);
      mbMeadow.addBox(MAP_WIDTH + MPAD / 2, -0.24, cz, MPAD, 0.2, MAP_HEIGHT, meadowCol);

      // Colinas, montanhas e bosques ficam SEMPRE fora do retângulo jogável (com folga até a cerca)
      const distToRect = (x, z) => Math.hypot(Math.max(-x, 0, x - MAP_WIDTH), Math.max(-z, 0, z - MAP_HEIGHT));
      const perimeter = 2 * (MAP_WIDTH + MAP_HEIGHT);
      // Ponto da borda + normal para fora (s = posição ao longo do perímetro)
      const edgeAt = (sPos) => {
        const W = MAP_WIDTH, H = MAP_HEIGHT;
        const sp = ((sPos % perimeter) + perimeter) % perimeter;
        if (sp < W) return [sp, 0, 0, -1];
        if (sp < W + H) return [W, sp - W, 1, 0];
        if (sp < 2 * W + H) return [W - (sp - W - H), H, 0, 1];
        return [0, H - (sp - 2 * W - H), -1, 0];
      };
      const corners = [[0, 0, -Math.SQRT1_2, -Math.SQRT1_2], [MAP_WIDTH, 0, Math.SQRT1_2, -Math.SQRT1_2],
        [MAP_WIDTH, MAP_HEIGHT, Math.SQRT1_2, Math.SQRT1_2], [0, MAP_HEIGHT, -Math.SQRT1_2, Math.SQRT1_2]];
      // Garante distância mínima `clear` do mapa empurrando para fora ao longo da normal
      const pushOut = (ex, ez, nx, nz, clear) => {
        let t = clear;
        let x = ex + nx * t, z = ez + nz * t;
        while (distToRect(x, z) < clear) { t += 0.5; x = ex + nx * t; z = ez + nz * t; }
        return [x, z];
      };

      const hillCol = season === 'Outono'
        ? [0.56, 0.38, 0.20]
        : season === 'Inverno'
          ? [0.74, 0.82, 0.90]
          : [0.24, 0.47, 0.23];
      const HILL_R = 14;
      const hills = [];
      const hillCount = 40;
      const hillSpots = [];
      for (let i = 0; i < hillCount; i++) hillSpots.push([...edgeAt(((i + 0.5) / hillCount) * perimeter), i]);
      corners.forEach((c, k) => hillSpots.push([...c, hillCount + k]));
      for (const [ex, ez, nx, nz, i] of hillSpots) {
        const [hx, hz] = pushOut(ex, ez, nx, nz, HILL_R + 2 + (i % 3) * 5);
        const ry = 4.6 + (i % 4) * 1.3;
        hills.push([hx, hz, HILL_R, ry]);
        mbHor.addSphere(hx, -1.0, hz, HILL_R, ry, HILL_R, 6, 10, hillCol);
      }

      mbHor.setMat(MAT.ROUGH_STONE);
      const MOUNT_R = 19;
      const mountCount = 44;
      const mountSpots = [];
      for (let i = 0; i < mountCount; i++) mountSpots.push([...edgeAt(((i + 0.25) / mountCount) * perimeter), i]);
      corners.forEach((c, k) => mountSpots.push([...c, mountCount + k]));
      for (const [ex, ez, nx, nz, i] of mountSpots) {
        const [mx, mz] = pushOut(ex, ez, nx, nz, MOUNT_R + 16 + (i % 4) * 8);
        const mh = 14 + (i % 5) * 4.6;
        const mCol = season === 'Inverno'
          ? [0.58, 0.68, 0.80]
          : (i % 2 === 0 ? [0.28, 0.40, 0.46] : [0.33, 0.45, 0.49]);
        mbHor.addCone(mx, -2, mz, MOUNT_R, 2.4, mh * 0.72, 7, mCol);
        if (mh > 16 || season === 'Inverno') {
          mbHor.addCone(mx, -2 + mh * 0.68, mz, 4.2, 0.2, mh * 0.36, 7, [0.94, 0.96, 0.99]);
        }
      }

      // Altura da superfície das colinas (para os bosques de fora nascerem em cima delas, não enterrados)
      const hillSurfaceAt = (x, z) => {
        let h = -0.15;
        for (const [hx, hz, r, ry] of hills) {
          const d = Math.hypot(x - hx, z - hz);
          if (d < r) h = Math.max(h, -1.0 + ry * Math.sqrt(1 - (d / r) * (d / r)));
        }
        return h;
      };

      // Bosques cercando o vale pelo lado de fora da cerca: as mesmas árvores do MegaKit de dentro, da espécie
      // do bioma vizinho (pinheiral ao norte, pedreira a leste...), instanciadas e com LOD igual às do mapa
      const rngOut = makeRng(55123);
      const useNature = !!(NATURE && TREE_MODELS.length && WORLD.pickTreeSpecies && natureGpu[TREE_MODELS[0].model]);
      outerTreeGroups = [];
      const groupOf = new Map();
      const OUTER_SEG = 14; // trecho da borda por grupo (recorte por câmera)
      const sh = season === 'Outono' ? [0.48, 0.20, 0.12] : [0.12, 0.32, 0.17];
      const md = season === 'Outono' ? [0.76, 0.38, 0.16] : [0.22, 0.52, 0.22];
      const sn = season === 'Outono' ? [0.94, 0.62, 0.22] : [0.42, 0.74, 0.28];
      const total = useNature ? 680 : 230;
      for (let i = 0; i < total; i++) {
        const sPos = rngOut() * perimeter;
        const [ex, ez, nx, nz] = edgeAt(sPos);
        const out = 1.6 + (useNature ? Math.pow(rngOut(), 1.35) * 18 : rngOut() * 16); // mais denso junto da cerca
        const s = useNature ? 0.95 + rngOut() * 0.45 : 1.0 + rngOut() * 0.9;
        if (!useNature) {
          const [tx, tz] = pushOut(ex, ez, nx, nz, out);
          const baseY = hillSurfaceAt(tx, tz) - 0.12;
          mbHor.setMat(MAT.ROUGH_WOOD);
          mbHor.addCone(tx, baseY, tz, 0.22 * s, 0.12 * s, 1.35 * s, 6, [0.38, 0.23, 0.12]);
          mbHor.addCanopyPuff(tx, baseY + 1.65 * s, tz, 0.88 * s, 0.78 * s, 0.88 * s, [tx, baseY + 1.45 * s, tz], sh, md, sn);
          continue;
        }
        // Bioma do bloco da borda mais próximo (as coordenadas "virtuais" variam a espécie e o tom)
        const bx = Math.max(0, Math.min(MAP_WIDTH - 1, Math.floor(ex - nx * 1.5)));
        const bz = Math.max(0, Math.min(MAP_HEIGHT - 1, Math.floor(ez - nz * 1.5)));
        const biome = WORLD.getBiomeAt(bx, bz);
        const vx = 1000 + i * 7, vz = 2000 + i * 13;
        const sp = WORLD.pickTreeSpecies(vx, vz, biome);
        const def = TREE_MODELS[sp] || TREE_MODELS[0];
        const gpu = natureGpu[def.model];
        if (!gpu) continue;
        // Copa inteira do lado de fora: nada invade o retângulo jogável
        const [tx, tz] = pushOut(ex, ez, nx, nz, Math.max(out, gpu.radius * s * 0.85 + 0.6));
        const base = (WORLD.LEAF_TINTS && WORLD.LEAF_TINTS[biome]) || [1, 1, 1];
        const bright = 0.9 + rngOut() * 0.18;
        const look = treeLook(def.model, biome, [base[0] * bright, base[1] * bright, base[2] * bright], vx, vz);
        const t = { model: look.model, x: tx, y: hillSurfaceAt(tx, tz) - 0.1, z: tz, s, rot: rngOut() * Math.PI * 2, tint: look.tint, h: gpu.height * s, r: gpu.radius * s };
        const gk = Math.floor(sPos / OUTER_SEG);
        let g = groupOf.get(gk);
        if (!g) { g = { trees: [], bounds: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] }; groupOf.set(gk, g); outerTreeGroups.push(g); }
        g.trees.push(t);
        const b = g.bounds;
        b[0] = Math.min(b[0], t.x - t.r); b[1] = Math.min(b[1], t.y); b[2] = Math.min(b[2], t.z - t.r);
        b[3] = Math.max(b[3], t.x + t.r); b[4] = Math.max(b[4], t.y + t.h); b[5] = Math.max(b[5], t.z + t.r);
      }

      horizonMesh = mbHor.build(gl);
      meadowMesh = mbMeadow.build(gl);
    }

    // Arco suave da ponte calculado pelo vão contínuo de tábuas (funciona para qualquer ponte do mapa)
    function bridgeArchAt(tiles, x, y) {
      let x0 = x, x1 = x;
      while (x0 > 0 && tiles[y][x0 - 1] === TILES.BRIDGE) x0--;
      while (x1 < MAP_WIDTH - 1 && tiles[y][x1 + 1] === TILES.BRIDGE) x1++;
      const span = x1 - x0 + 1;
      return Math.sin(((x + 0.5 - x0) / span) * Math.PI) * 0.16;
    }

    // Cerca estilo Minecraft: poste central + travessas só na direção das cercas vizinhas
    function appendConnectedFence(mbF, x, y, tiles, conns, withShrub) {
      const cx = x + 0.5;
      const cz = y + 0.5;
      const h0 = getTileWeightsAndHeight(cx, cz, tiles).h;
      const postCol = [0.46, 0.28, 0.14];
      const capCol = [0.40, 0.24, 0.12];
      const railCol = [0.60, 0.37, 0.18];
      mbF.setMat(MAT.ROUGH_WOOD);
      mbF.addBox(cx, h0 + 0.37, cz, 0.18, 0.86, 0.18, postCol);
      mbF.addBox(cx, h0 + 0.82, cz, 0.22, 0.06, 0.22, capCol);
      const dirs = [['n', 0, -1], ['s', 0, 1], ['w', -1, 0], ['e', 1, 0]];
      for (const [d, dx, dz] of dirs) {
        if (!conns[d]) continue;
        const h1 = getTileWeightsAndHeight(cx + dx, cz + dz, tiles).h;
        const hEdge = (h0 + h1) * 0.5;
        const ex = cx + dx * 0.5;
        const ez = cz + dz * 0.5;
        for (const railY of [0.30, 0.62]) {
          mbF.addRail([cx, h0 + railY, cz], [ex, hEdge + railY, ez], 0.07, 0.10, railCol);
        }
      }
      if (withShrub) {
        // Arbusto junto da cerca da borda acompanha a estação
        const pal = builtSeason === 'Outono'
          ? [[0.48, 0.20, 0.12], [0.76, 0.38, 0.16], [0.94, 0.62, 0.22]]
          : builtSeason === 'Inverno'
            ? [[0.62, 0.72, 0.80], [0.82, 0.88, 0.95], [0.95, 0.97, 1.0]]
            : [[0.14, 0.38, 0.16], [0.25, 0.58, 0.22], [0.44, 0.76, 0.28]];
        mbF.addCanopyPuff(cx, h0 + 0.24, cz, 0.38, 0.28, 0.34, [cx, h0, cz], pal[0], pal[1], pal[2]);
      }
    }

    // Hitbox dinâmica dos tiles: paredes, móveis, armazém, balcão, caixa de entregas, poço, postes e
    // construções da fazenda viram o contorno real dos modelos na altura do corpo (inclusive o que avança
    // para o tile vizinho, como o balcão do armazém). Tile sólido sem nada nessa altura continua bloqueado inteiro.
    function rebuildTileColliders(tiles, season, sources) {
      if (!STATE || !STATE.registerColliderGeometry) return;
      const pieces = new Map();
      const groundCache = new Map();
      const ground = (tx, tz) => {
        const k = tz * MAP_WIDTH + tx;
        let g = groundCache.get(k);
        if (g === undefined) {
          g = getTileWeightsAndHeight(tx + 0.5, tz + 0.5, tiles).h;
          groundCache.set(k, g);
        }
        return g;
      };
      const inMap = (tx, tz) => tx >= 0 && tz >= 0 && tx < MAP_WIDTH && tz < MAP_HEIGHT;
      // Casa e armazém têm piso próprio (assoalho elevado): a faixa do corpo começa acima dele
      const raisedBand = [HOUSE_FLOOR_Y + 0.08, HOUSE_FLOOR_Y + BODY_BAND[1]];
      const raisedBandFn = (tx, tz) => (inMap(tx, tz) ? raisedBand : null);
      const groundBandFn = (tx, tz) => {
        if (!inMap(tx, tz)) return null;
        const g = ground(tx, tz);
        return [g + 0.05, g + BODY_BAND[1]];
      };

      for (const src of sources) {
        sliceVertsIntoTiles(src.verts, src.ox || 0, 0, src.oz || 0, src.raised ? raisedBandFn : groundBandFn, pieces);
      }

      // Peças avulsas do mapa, montadas exatamente como no terreno
      const props = new MeshBuilder();
      const wellProto = buildIsolatedAssetBuilder('well');
      const hasVendinhaModel = !!(TRIPO && TRIPO.models && TRIPO.models.vendinha);
      for (let y = 0; y < MAP_HEIGHT; y++) {
        for (let x = 0; x < MAP_WIDTH; x++) {
          const t = tiles[y][x];
          const cx = x + 0.5, cz = y + 0.5;
          if (t === TILES.SHOP_COUNTER) {
            if (!hasVendinhaModel) appendShopCounter(props, cx, cz);
          } else if (t === TILES.SHIPPING_BIN) appendShippingBin(props, cx, cz);
          else if (t === TILES.MAILBOX) appendMailbox(props, cx, cz);
          else if (t === TILES.WELL) props.appendBuilder(wellProto, cx, 0, cz);
          else if (t === TILES.LAMP) appendLampPost(props, cx, getTileWeightsAndHeight(cx, cz, tiles).h, cz);
        }
      }
      sliceVertsIntoTiles(props.verts, 0, 0, 0, groundBandFn, pieces);

      // Construções e cercas do pasto (Quaternius), na mesma posição em que são desenhadas
      if (FARM_MODELS && FARM_MODELS.models) {
        const farm = new MeshBuilder();
        for (const b of WORLD.FARM_BUILDINGS || []) {
          const baseY = Math.max(-0.02, getTileWeightsAndHeight(b.x, b.z, tiles).h) - 0.03;
          if (!appendBuildingColliderWalls(farm, b, baseY)) {
            appendFarmModelPart(farm, b.model, 'body', b.x, baseY, b.z, b.scale, b.rotY || 0, season);
          }
        }
        for (const f of WORLD.FARM_FENCES || []) {
          const baseY = Math.max(-0.02, getTileWeightsAndHeight(f.x, f.z, tiles).h) - 0.02;
          appendFarmModelPart(farm, f.model, 'body', f.x, baseY, f.z, f.scale, f.rotY || 0, season);
        }
        sliceVertsIntoTiles(farm.verts, 0, 0, 0, groundBandFn, pieces);
      }

      const tileMap = new Map();
      for (const [key, list] of pieces) {
        const hulls = clusterPiecesToHulls(list);
        if (hulls.length) tileMap.set(key, hulls.map((poly) => ({ poly })));
      }
      STATE.registerColliderGeometry({ tiles: tileMap });
    }

    // -------------------- CONSTRUÇÕES DO JOGADOR (Galinheiro, Estábulo, Celeiro Grande) --------------------
    // Um mesh por modelo/estação montado na origem e desenhado com posição/escala/giro: construir não refaz o mundo.
    const placedMeshCache = new Map();
    let placedColliderVersion = -1;
    let placedBlockers = [];
    let placedBlockersVersion = -1;

    function placedBuildingMesh(model, season) {
      const key = `${model}|${season}`;
      let entry = placedMeshCache.get(key);
      if (entry === undefined) {
        const spec = WORLD.BUILDING_INTERIORS && WORLD.BUILDING_INTERIORS[model];
        if (spec && spec.customBarn) {
          const mbBase = new MeshBuilder();
          const mbRoof = new MeshBuilder();
          buildCustomBarn3D(mbBase, mbRoof, 0, 0, 0, 1, 0, season);
          entry = { base: mbBase.build(gl), roof: mbRoof.verts.length ? mbRoof.build(gl) : null };
        } else if (spec) {
          const mbBase = new MeshBuilder();
          const ok = appendFarmModelPart(mbBase, model, 'body', 0, 0, 0, 1, 0, season, { partMode: 'base', interiorSpec: spec });
          appendBuildingInterior(mbBase, model, 0, 0, 0, 1, 0);
          const mbRoof = new MeshBuilder();
          appendFarmModelPart(mbRoof, model, 'body', 0, 0, 0, 1, 0, season, { partMode: 'roof', interiorSpec: spec });
          entry = ok ? { base: mbBase.build(gl), roof: mbRoof.verts.length ? mbRoof.build(gl) : null } : null;
        } else {
          const mb = new MeshBuilder();
          const built = appendFarmModelPart(mb, model, 'body', 0, 0, 0, 1, 0, season) ? mb.build(gl) : null;
          entry = built ? { base: built, roof: null } : null;
        }
        placedMeshCache.set(key, entry);
      }
      return entry;
    }

    function placedBuildingBaseY(b, tiles) {
      return Math.max(-0.02, getTileWeightsAndHeight(b.x, b.z, tiles).h) - 0.03;
    }

    // Hitbox dinâmica das construções do jogador: paredes fechadas com porta aberta (mesmo padrão da Casa/Vendinha)
    function ensurePlacedColliders(state, season) {
      if (!STATE.registerPlacedColliders || !WORLD.getPlacedVersion) return;
      const ver = WORLD.getPlacedVersion();
      if (ver === placedColliderVersion) return;
      placedColliderVersion = ver;
      const pieces = new Map();
      const mb = new MeshBuilder();
      for (const b of WORLD.getPlacedBuildings()) {
        const by = placedBuildingBaseY(b, state.tiles);
        if (!appendBuildingColliderWalls(mb, b, by)) {
          appendFarmModelPart(mb, b.model, 'body', b.x, by, b.z, b.scale, b.rotY || 0, season);
        }
      }
      const bandFn = (tx, tz) => {
        if (tx < 0 || tz < 0 || tx >= MAP_WIDTH || tz >= MAP_HEIGHT) return null;
        const g = getTileWeightsAndHeight(tx + 0.5, tz + 0.5, state.tiles).h;
        return [g + 0.05, g + BODY_BAND[1]];
      };
      sliceVertsIntoTiles(mb.verts, 0, 0, 0, bandFn, pieces);
      const tileMap = new Map();
      for (const [key, list] of pieces) {
        const hulls = clusterPiecesToHulls(list);
        if (hulls.length) tileMap.set(key, hulls.map((poly) => ({ poly })));
      }
      STATE.registerPlacedColliders(tileMap, ver);
    }

    // Volumes de câmera das construções do jogador (cumeeira segue o giro do modelo)
    function getPlacedBlockers() {
      const ver = WORLD.getPlacedVersion ? WORLD.getPlacedVersion() : 0;
      if (ver !== placedBlockersVersion) {
        placedBlockersVersion = ver;
        placedBlockers = (WORLD.getPlacedBuildings ? WORLD.getPlacedBuildings() : []).map((b) => ({
          x0: b.footprint.x0 - 0.15,
          x1: b.footprint.x1 + 1.15,
          z0: b.footprint.y0 - 0.15,
          z1: b.footprint.y1 + 1.15,
          wallTop: b.wallTop || 2.0,
          ridge: b.ridge || 3.0,
          zMid: b.z,
          xMid: b.x,
          axis: (b.facing === 'E' || b.facing === 'W') ? 'x' : 'z',
          halfDepth: b.halfDepth || 1.5
        }));
      }
      return placedBlockers;
    }

    function drawPlacedBuildings(state, season, planes, eye, shadowLoc, maxDist, cutawayBuildingId = null) {
      if (!WORLD.getPlacedBuildings) return;
      for (const b of WORLD.getPlacedBuildings()) {
        const fp = b.footprint;
        if (!isBoxVisible(fp.x0, -0.1, fp.y0, fp.x1 + 1, (b.ridge || 4) + 1.5, fp.y1 + 1, planes, eye, maxDist)) continue;
        const entry = placedBuildingMesh(b.model, season);
        if (!entry || !entry.base) continue;
        const pos = [b.x, placedBuildingBaseY(b, state.tiles), b.z];
        const sc = [b.scale, b.scale, b.scale];
        if (shadowLoc) {
          bindShadowAndDraw(entry.base, shadowLoc, pos, sc, b.rotY || 0);
          if (entry.roof) bindShadowAndDraw(entry.roof, shadowLoc, pos, sc, b.rotY || 0);
        } else {
          bindAttribAndDraw(entry.base, pos, sc, b.rotY || 0);
          if (entry.roof && cutawayBuildingId !== b.id) {
            bindAttribAndDraw(entry.roof, pos, sc, b.rotY || 0);
          }
        }
      }
    }

    function buildWorldGeometry(tiles, season) {
      for (const c of worldChunks) {
        disposeMesh(c.staticMesh);
        disposeMesh(c.foliageMesh);
        disposeMesh(c.waterMesh);
      }
      disposeMesh(houseUpperMesh);
      disposeMesh(houseRoofMesh);
      disposeMesh(shopRoofMesh);
      for (const r of buildingRoofMeshes) disposeMesh(r.mesh);
      buildingRoofMeshes = [];
      disposeMesh(caveRoofMesh);
      disposeMesh(caveMassifMesh);
      houseUpperMesh = null;
      houseRoofMesh = null;
      shopRoofMesh = null;
      caveRoofMesh = null;
      caveMassifMesh = null;
      for (const c of objectChunks) disposeMesh(c && c.mesh);
      for (const c of fenceChunks) disposeMesh(c && c.mesh);
      for (const c of farmChunks) disposeMesh(c && c.mesh);
      objectChunks = [];
      fenceChunks = [];
      farmChunks = [];
      if (atlasTex) gl.deleteTexture(atlasTex);

      atlasTex = buildAtlasTexture(gl, season);
      builtSeason = season;
      objectsBatchKey = '';
      buildHorizonAndOuterValley(season);

      const mbs = [], fols = [], wats = [];
      fenceTilesByChunk = [];
      for (let i = 0; i < CHUNK_COUNT; i++) {
        mbs.push(new MeshBuilder(MAT.ROUGH_WOOD));
        fols.push(new MeshBuilder(MAT.WAXY_FOLIAGE));
        wats.push(new MeshBuilder(MAT.GLAZED_GLASS));
        fenceTilesByChunk.push([]);
      }
      const rng = makeRng(202604);

      // Superfície da água subdividida: profundidade por vértice (cor) + direção da correnteza (uv)
      const WATER_Y = -0.13;
      const isWet = (t) => t === TILES.WATER || t === TILES.BRIDGE || t === TILES.PIER;
      // Correnteza no vértice = média dos tiles de rio que tocam o ponto (campo contínuo, sem emendas nas curvas)
      const flowAtVertex = (vx, vz) => {
        let fx = 0, fz = 0, n = 0;
        const xs = Number.isInteger(vx) ? [vx - 1, vx] : [Math.floor(vx)];
        const zs = Number.isInteger(vz) ? [vz - 1, vz] : [Math.floor(vz)];
        for (const tz of zs) {
          for (const tx of xs) {
            const f = WORLD.getRiverFlowAt(tx, tz);
            if (f) { fx += f[0]; fz += f[1]; n++; }
          }
        }
        return n ? [fx / n, fz / n] : [0, 0];
      };
      const addWaterSurface = (mbWater, x, y) => {
        const dAt = (vx, vz) => [Math.max(0, Math.min(1, (WATER_Y - getTileWeightsAndHeight(vx, vz, tiles).h) / 0.23)), 0, 0];
        const SUBW = 2;
        for (let j = 0; j < SUBW; j++) {
          for (let i = 0; i < SUBW; i++) {
            const x0 = x + i / SUBW, x1 = x + (i + 1) / SUBW;
            const z0 = y + j / SUBW, z1 = y + (j + 1) / SUBW;
            const c00 = dAt(x0, z0), c10 = dAt(x1, z0), c11 = dAt(x1, z1), c01 = dAt(x0, z1);
            const f00 = flowAtVertex(x0, z0), f10 = flowAtVertex(x1, z0), f11 = flowAtVertex(x1, z1), f01 = flowAtVertex(x0, z1);
            mbWater.pushTri([x0, WATER_Y, z0], [x1, WATER_Y, z0], [x1, WATER_Y, z1], [0, 1, 0], f00, f10, f11, c00, c10, c11);
            mbWater.pushTri([x0, WATER_Y, z0], [x1, WATER_Y, z1], [x0, WATER_Y, z1], [0, 1, 0], f00, f11, f01, c00, c11, c01);
          }
        }
      };
      const WF = WORLD.WATERFALL;
      const stoneCols = [[0.50, 0.48, 0.45], [0.43, 0.42, 0.40], [0.57, 0.54, 0.50], [0.47, 0.46, 0.44]];
      const mossSh = season === 'Inverno' ? [0.66, 0.74, 0.82] : season === 'Outono' ? [0.42, 0.30, 0.14] : [0.14, 0.36, 0.16];
      const mossMd = season === 'Inverno' ? [0.84, 0.90, 0.96] : season === 'Outono' ? [0.62, 0.46, 0.18] : [0.24, 0.52, 0.22];
      const mossSn = season === 'Inverno' ? [0.95, 0.97, 1.0] : season === 'Outono' ? [0.80, 0.62, 0.26] : [0.42, 0.72, 0.28];
      const caveRoofMb = new MeshBuilder(MAT.ROUGH_STONE);   // rochedo (paredes) da caverna
      const caveCeilMb = new MeshBuilder(MAT.ROUGH_STONE);   // teto por cima do salão e do túnel
      let caveMassifTiles = 0;
      const addCaveRoof = (mbR, x, y) => {
        const h1 = ((x * 73856093) ^ (y * 19349663)) >>> 0;
        const r1 = (h1 % 1000) / 1000, r2 = ((h1 >> 10) % 1000) / 1000;
        const cx = x + 0.5, cz = y + 0.5;
        let top;
        if (WORLD.cliffDepthAt(x) >= y) {
          const distFall = Math.abs(cx - (WF.x0 + WF.x1) / 2);
          top = Math.max(2.2, WF.height - Math.max(0, distFall - 1.8) * 0.16 - y * 0.12);
        } else top = WORLD.caveMassifTop(x, y) + 0.1;
        top = Math.max(3.4, top);
        mbR.setMat(MAT.ROUGH_STONE);
        mbR.addSphere(cx + (r1 - 0.5) * 0.15, top - 0.55, cz + (r2 - 0.5) * 0.15, 0.84, 0.58, 0.84, 5, 8, stoneCols[(h1 >> 4) % 4].map((c) => c * 0.82));
        mbR.addCanopyPuff(cx + (r2 - 0.5) * 0.3, top - 0.02, cz + (r1 - 0.5) * 0.3, 0.46, 0.15, 0.42, [cx, top * 0.9, cz], mossSh, mossMd, mossSn);
      };
      const addCliffRocks = (mbR, mbFo, x, y) => {
        const h1 = ((x * 73856093) ^ (y * 19349663)) >>> 0;
        const r1 = (h1 % 1000) / 1000, r2 = ((h1 >> 10) % 1000) / 1000, r3 = ((h1 >> 20) % 1000) / 1000;
        const cx = x + 0.5, cz = y + 0.5;
        const inFall = x >= Math.floor(WF.x0) && x <= Math.ceil(WF.x1) - 1;
        // Mais alto junto da cachoeira, mais baixo e irregular nas pontas do paredão
        const distFall = Math.abs(cx - (WF.x0 + WF.x1) / 2);
        let top = WF.height - Math.max(0, distFall - 1.8) * 0.16 + (r1 - 0.5) * 0.5;
        if (inFall) top = WF.height;
        top = Math.max(2.2, top - y * 0.12);
        // Rochedo da Caverna Cristalina: morro de pedra mais alto no meio (o teto do salão)
        if (WORLD.caveTileAt && WORLD.caveTileAt(x, y) === 'rock') top = Math.max(WORLD.cliffDepthAt(x) >= y ? top : 0, WORLD.caveMassifTop(x, y));
        mbR.setMat(MAT.ROUGH_STONE);
        // Na frente da cachoeira o bloco fica recuado para a cortina d'água aparecer inteira
        const zBias = inFall && y >= 2 ? -0.32 : (r2 - 0.5) * 0.25;
        const rz = inFall && y >= 2 ? 0.46 : 0.74;
        mbR.addSphere(cx + (r3 - 0.5) * 0.2, top * 0.5, cz + zBias, 0.8, top * 0.52, rz, 6, 9, stoneCols[h1 % 4]);
        if (!inFall) {
          mbR.addSphere(cx + (r1 - 0.5) * 0.5, top * 0.22, cz + 0.28, 0.58, top * 0.26, 0.5, 5, 8, stoneCols[(h1 >> 3) % 4]);
          // Musgo no builder estático (sem vento): não desliza por cima das pedras
          mbR.addCanopyPuff(cx + (r2 - 0.5) * 0.3, top * 0.99, cz + (r3 - 0.5) * 0.3, 0.46, 0.15, 0.42, [cx, top * 0.9, cz], mossSh, mossMd, mossSn);
          if (y === cliffFrontRow(x)) {
            mbR.addBlade(cx - 0.2, top * 0.45, cz + 0.62, r1 * 6.28, 0.12, 0.1, 0.35, mossSh, mossSn);
            mbR.addBlade(cx + 0.25, top * 0.3, cz + 0.6, r2 * 6.28, 0.1, 0.09, 0.3, mossSh, mossSn);
          }
        }
      };
      const cliffFrontRow = (x) => {
        let fy = -1;
        for (let yy = 0; yy < 6; yy++) if (tiles[yy] && tiles[yy][x] === TILES.CLIFF) fy = yy;
        return fy;
      };

      const touchesWater = (x, y) => {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx, ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < MAP_WIDTH && ny < MAP_HEIGHT && isWet(tiles[ny][nx])) return true;
          }
        }
        return false;
      };

      // 1. Malha de Terreno Contínua Subdividida (2x2 por tile = 84x56 células suaves!)
      const SUB = 2;
      const gw = MAP_WIDTH * SUB;
      const gh = MAP_HEIGHT * SUB;
      const hGrid = [];
      for (let j = 0; j <= gh; j++) {
        const row = [];
        const wz = j / SUB;
        for (let i = 0; i <= gw; i++) {
          const wx = i / SUB;
          row.push(getTileWeightsAndHeight(wx, wz, tiles));
        }
        hGrid.push(row);
      }

      const isBuildingShadowed = (wx, wz) => {
        const tx = Math.min(MAP_WIDTH - 1, Math.max(0, Math.floor(wx)));
        const tz = Math.min(MAP_HEIGHT - 1, Math.max(0, Math.floor(wz)));
        const t = tiles[tz][tx];
        return t === TILES.HOUSE_WALL || t === TILES.SHOP_WALL || t === TILES.FENCE ||
               t === TILES.WELL || t === TILES.SHIPPING_BIN ||
               (WORLD.isStructureTile && WORLD.isStructureTile(tx, tz));
      };

      // Marcador especial de material do terreno contínuo (`metallic: -1.0` ativa splatting orgânico no shader!)
      for (const b of mbs) b.setMat({ roughness: 0.90, metallic: -1.0 });
      for (let j = 0; j < gh; j++) {
        for (let i = 0; i < gw; i++) {
          const x0 = i / SUB, x1 = (i + 1) / SUB;
          const z0 = j / SUB, z1 = (j + 1) / SUB;
          const mb = mbs[chunkIndexOf(x0, z0)];
          const v00 = hGrid[j][i], v10 = hGrid[j][i + 1];
          const v11 = hGrid[j + 1][i + 1], v01 = hGrid[j + 1][i];

          const nx = (v00.h - v10.h) * SUB;
          const nz = (v00.h - v01.h) * SUB;
          const nl = Math.hypot(nx, 1.0, nz) || 1;
          const n = [nx / nl, 1.0 / nl, nz / nl];

          const ao = (wx, wz, hVal) => {
            let shade = isBuildingShadowed(wx, wz) ? 0.74 : 1.0;
            if (hVal < -0.10) shade *= 0.82; // Escurece leito profundo do rio
            if (WORLD.isInsideCave && WORLD.isInsideCave(wx - 0.5, wz - 0.5)) return [shade * 0.5, shade * 0.47, shade * 0.58]; // chão de pedra da caverna
            return [shade, shade, shade];
          };

          mb.pushTri(
            [x0, v00.h, z0], [x1, v10.h, z0], [x1, v11.h, z1], n,
            [v00.wDirt, v00.wPath], [v10.wDirt, v10.wPath], [v11.wDirt, v11.wPath],
            ao(x0, z0, v00.h), ao(x1, z0, v10.h), ao(x1, z1, v11.h)
          );
          mb.pushTri(
            [x0, v00.h, z0], [x1, v11.h, z1], [x0, v01.h, z1], n,
            [v00.wDirt, v00.wPath], [v11.wDirt, v11.wPath], [v01.wDirt, v01.wPath],
            ao(x0, z0, v00.h), ao(x1, z1, v11.h), ao(x0, z1, v01.h)
          );
        }
      }

      // 2. Arquitetura Medieval Aconchegante (Casa da Fazenda com interior & Vendinha do Pedro)
      // Construídas no layout clássico e deslocadas para o centro do mundo aberto
      const colliderSources = []; // malhas sólidas que viram hitbox (corte na altura do corpo)
      const vendinhaDef = TRIPO && TRIPO.models && TRIPO.models.vendinha;
      {
        const ci = chunkIndexOf(31.0 + VX, 5.0 + VY);
        if (vendinhaDef && vendinhaDef.parts && vendinhaDef.parts.base) {
          const shopBase = decodeNaturePart(vendinhaDef.parts.base, MAT.ROUGH_WOOD, 1);
          if (shopBase) mbs[ci].appendBuilder(shopBase, VX, 0, VY);
          const shopRoof = vendinhaDef.parts.roof
            ? decodeNaturePart(vendinhaDef.parts.roof, MAT.ROUGH_WOOD, 1)
            : null;
          if (shopRoof) {
            const shopRoofMb = new MeshBuilder();
            shopRoofMb.appendBuilder(shopRoof, VX, 0, VY);
            shopRoofMesh = shopRoofMb.build(gl);
          }
          const shopCol = vendinhaDef.parts.collider
            ? decodeNaturePart(vendinhaDef.parts.collider, MAT.ROUGH_WOOD, 1)
            : shopBase;
          if (shopCol) {
            colliderSources.push({ verts: shopCol.verts, ox: VX, oz: VY, raised: true });
          }
        } else {
          const shopMb = new MeshBuilder(MAT.ROUGH_WOOD);
          const shopFol = new MeshBuilder(MAT.WAXY_FOLIAGE);
          buildMerchantGuildShop(shopMb, shopFol, season);
          mbs[ci].appendBuilder(shopMb, VX, 0, VY);
          colliderSources.push({ verts: shopMb.verts, ox: VX, oz: VY, raised: true });
          fols[ci].appendBuilder(shopFol, VX, 0, VY);
        }

        const hp = {
          base: new MeshBuilder(MAT.ROUGH_WOOD),
          upper: new MeshBuilder(MAT.ROUGH_WOOD),
          roof: new MeshBuilder(MAT.ROUGH_WOOD),
          fol: new MeshBuilder(MAT.WAXY_FOLIAGE)
        };
        buildEnterableFarmhouse(hp, season);
        const hci = chunkIndexOf(6.0 + VX, 4.0 + VY);
        mbs[hci].appendBuilder(hp.base, VX, 0, VY);
        colliderSources.push({ verts: hp.base.verts, ox: VX, oz: VY, raised: true });
        fols[hci].appendBuilder(hp.fol, VX, 0, VY);
        const upperMb = new MeshBuilder();
        upperMb.appendBuilder(hp.upper, VX, 0, VY);
        const roofMb = new MeshBuilder();
        roofMb.appendBuilder(hp.roof, VX, 0, VY);
        houseUpperMesh = upperMb.build(gl);
        houseRoofMesh = roofMb.build(gl);
      }

      // 2b. Construções e Cercas Rurais (Pacote Farm Buildings — Quaternius)
      worldSpinners = [];
      for (const b of Object.values(bladeMeshCache)) disposeMesh(b);
      bladeMeshCache = {};
      const buildingInteriorLights = [];
      if (FARM_MODELS && FARM_MODELS.models) {
        for (const b of WORLD.FARM_BUILDINGS || []) {
          const baseY = Math.max(-0.02, getTileWeightsAndHeight(b.x, b.z, tiles).h) - 0.03;
          const spec = WORLD.getBuildingInterior && WORLD.getBuildingInterior(b);
          const ci = chunkIndexOf(b.x, b.z);
          let ok;
          if (spec && spec.customBarn) {
            const roofMb = new MeshBuilder(MAT.ROUGH_WOOD);
            ok = buildCustomBarn3D(mbs[ci], roofMb, b.x, baseY, b.z, b.scale, b.rotY || 0, season);
            if (roofMb.verts.length) {
              buildingRoofMeshes.push({ building: b, mesh: roofMb.build(gl) });
            }
            const lList = spec.lights && spec.lights.length ? spec.lights : (spec.light ? [spec.light] : []);
            for (const lt of lList) {
              if (WORLD.buildingLocalToWorld) {
                const [lx, lz] = WORLD.buildingLocalToWorld(b, lt.x, lt.z);
                buildingInteriorLights.push([lx, baseY + lt.y * b.scale, lz]);
              }
            }
          } else if (spec) {
            ok = appendFarmModelPart(mbs[ci], b.model, 'body', b.x, baseY, b.z, b.scale, b.rotY || 0, season, { partMode: 'base', interiorSpec: spec });
            appendBuildingInterior(mbs[ci], b.model, b.x, baseY, b.z, b.scale, b.rotY || 0);
            const roofMb = new MeshBuilder(MAT.ROUGH_WOOD);
            appendFarmModelPart(roofMb, b.model, 'body', b.x, baseY, b.z, b.scale, b.rotY || 0, season, { partMode: 'roof', interiorSpec: spec });
            if (roofMb.verts.length) {
              buildingRoofMeshes.push({ building: b, mesh: roofMb.build(gl) });
            }
            if (spec.light && WORLD.buildingLocalToWorld) {
              const [lx, lz] = WORLD.buildingLocalToWorld(b, spec.light.x, spec.light.z);
              buildingInteriorLights.push([lx, baseY + spec.light.y * b.scale, lz]);
            }
          } else {
            ok = appendFarmModelPart(mbs[ci], b.model, 'body', b.x, baseY, b.z, b.scale, b.rotY || 0, season);
          }
          const mDef = FARM_MODELS.models[b.model];
          if (ok && mDef && mDef.parts && mDef.parts.blades && mDef.bladePivot) {
            if (!bladeMeshCache[b.model]) {
              const mbBlade = new MeshBuilder(MAT.ROUGH_WOOD);
              appendFarmModelPart(mbBlade, b.model, 'blades', 0, 0, 0, 1, 0, season);
              bladeMeshCache[b.model] = mbBlade.build(gl);
            }
            const pv = mDef.bladePivot;
            const c = Math.cos(b.rotY || 0), s = Math.sin(b.rotY || 0);
            const lx = pv[0] * b.scale, ly = pv[1] * b.scale, lz = pv[2] * b.scale;
            worldSpinners.push({
              mesh: bladeMeshCache[b.model],
              pos: [lx * c - lz * s + b.x, ly + baseY, lx * s + lz * c + b.z],
              scale: [b.scale, b.scale, b.scale],
              rotY: b.rotY || 0,
              speed: b.spinSpeed || 0.9
            });
          }
        }

        for (const f of WORLD.FARM_FENCES || []) {
          const baseY = Math.max(-0.02, getTileWeightsAndHeight(f.x, f.z, tiles).h) - 0.02;
          appendFarmModelPart(mbs[chunkIndexOf(f.x, f.z)], f.model, 'body', f.x, baseY, f.z, f.scale, f.rotY || 0, season);
        }
      }

      rebuildTileColliders(tiles, season, colliderSources);

      // Pontos de luz quente: alpendre da casa, lustre de dentro, lanterna/interior da Vendinha e lanternas dos interiores rurais
      worldLights = [
        [VX + 8.32, 1.5, VY + 8.12],
        [VX + 6.0, 1.75, VY + 4.0],
        [VX + 33.15, 1.72, VY + 7.55],
        [VX + 30.85, 1.95, VY + 5.18],
        ...buildingInteriorLights
      ];

      // 3. Grama Densa, Arbustos, Flores, Ponte Arqueada, Água e Detalhes Artesanais por Bloco
      const grassBase = season === 'Outono'
        ? [0.38, 0.26, 0.09]
        : season === 'Inverno'
          ? [0.64, 0.75, 0.84]
          : [0.09, 0.32, 0.07];
      const grassMid = season === 'Outono'
        ? [0.68, 0.48, 0.16]
        : season === 'Inverno'
          ? [0.82, 0.90, 0.96]
          : [0.25, 0.62, 0.14];
      const grassTipA = season === 'Outono'
        ? [0.88, 0.66, 0.22]
        : season === 'Inverno'
          ? [0.94, 0.97, 1.0]
          : [0.52, 0.86, 0.22];
      const grassTipB = season === 'Outono'
        ? [0.80, 0.52, 0.18]
        : season === 'Inverno'
          ? [0.88, 0.94, 0.99]
          : [0.62, 0.91, 0.27];

      for (let y = 0; y < MAP_HEIGHT; y++) {
        for (let x = 0; x < MAP_WIDTH; x++) {
          const t = tiles[y][x];
          const cx = x + 0.5;
          const cz = y + 0.5;
          const ci = chunkIndexOf(x, y);
          const mb = mbs[ci];
          const mbFol = fols[ci];
          const mbW = wats[ci];

          // Paredão de pedra com musgo (moldura da cachoeira)
          if (t === TILES.CLIFF) {
            // Pedras em volta da caverna (rochedo + paredão a oeste da queda) vão num lote à parte
            const nearCave = WORLD.caveTileAt && (WORLD.caveTileAt(x, y) === 'rock' || (x <= 18 && y <= 2));
            addCliffRocks(nearCave ? caveRoofMb : mb, mbFol, x, y);
            if (nearCave) caveMassifTiles++;
            continue;
          }
          // Teto da Caverna Cristalina: a pedra continua por cima do salão e do túnel
          if (WORLD.isInsideCave && WORLD.isInsideCave(x, y)) addCaveRoof(caveCeilMb, x, y);

          // Cercas da borda são desenhadas junto dos objetos (conectam com cercas colocadas)
          if (t === TILES.FENCE) {
            fenceTilesByChunk[ci].push([x, y]);
            continue;
          }

          const surfH = getTileWeightsAndHeight(cx, cz, tiles).h;
          if (t === TILES.LAMP) worldLights.push([cx, surfH + 1.2, cz]);

          // Margens: a água se estende sob a terra vizinha e o próprio relevo desenha a beira (sem linha reta de bloco)
          if (!isWet(t) && touchesWater(x, y)) addWaterSurface(mbW, x, y);

          if (t === TILES.WATER) {
            addWaterSurface(mbW, x, y);

            const nearLand =
              (x > 0 && tiles[y][x - 1] !== TILES.WATER) ||
              (x < MAP_WIDTH - 1 && tiles[y][x + 1] !== TILES.WATER) ||
              (y > 0 && tiles[y - 1][x] !== TILES.WATER) ||
              (y < MAP_HEIGHT - 1 && tiles[y + 1][x] !== TILES.WATER);

            if (WORLD.isInsideCave && WORLD.isInsideCave(x, y)) continue; // lago da caverna: só água escura
            if (nearLand && rng() < 0.55) {
              // Seixos ribeirinhos + Juncos/Taboas densas
              mb.setMat(MAT.ROUGH_STONE);
              mb.addSphere(cx + (rng() - 0.5) * 0.6, -0.20, cz + (rng() - 0.5) * 0.6, 0.14, 0.08, 0.12, 4, 6, [0.54, 0.53, 0.50]);
              for (let r = 0; r < 4; r++) {
                const rx = cx + (rng() - 0.5) * 0.62;
                const rz = cz + (rng() - 0.5) * 0.62;
                const rh = 0.46 + rng() * 0.28;
                mbFol.windBase = -0.18;
                mbFol.addBlade(rx, -0.18, rz, rng() * 6.28, 0.08, 0.065, rh, [0.15, 0.40, 0.16], [0.36, 0.68, 0.24]);
                mbFol.windBase = null;
                if (r === 0 && season !== 'Inverno') {
                  mbFol.setMat(MAT.ROUGH_WOOD);
                  mbFol.addBox(rx, -0.18 + rh * 0.82, rz, 0.055, 0.15, 0.055, [0.38, 0.22, 0.11]);
                }
              }
            } else if (season !== 'Inverno' && rng() < 0.25) {
              const lx = cx + (rng() - 0.5) * 0.35;
              const lz = cz + (rng() - 0.5) * 0.35;
              mb.setMat(MAT.WAXY_FOLIAGE);
              mb.addCone(lx, -0.122, lz, 0.21, 0.21, 0.016, 9, [0.20, 0.54, 0.22]);
              if (rng() < 0.55) {
                mb.setMat(MAT.GLOSSY_FRUIT);
                mb.addSphere(lx, -0.09, lz, 0.07, 0.05, 0.07, 4, 6, [0.98, 0.74, 0.86]);
              }
            }
            continue;
          }

          if (t === TILES.BRIDGE || t === TILES.PIER) {
            addWaterSurface(mbW, x, y);
            const arch = t === TILES.BRIDGE ? bridgeArchAt(tiles, x, y) : 0.02;
            const woodUv = slotUv(ATLAS_SLOTS.WOOD);
            mb.setMat(MAT.VARNISHED_WOOD);
            mb.addBox(cx, 0.05 + arch, cz, 1.02, 0.13, 0.98, [1, 1, 1], woodUv, woodUv);
            mb.setMat(MAT.ROUGH_STONE);
            mb.addCone(cx - 0.36, -0.36, cz - 0.36, 0.14, 0.11, 0.42 + arch, 6, [0.48, 0.47, 0.45]);
            mb.addCone(cx + 0.36, -0.36, cz + 0.36, 0.14, 0.11, 0.42 + arch, 6, [0.48, 0.47, 0.45]);

            if (t === TILES.BRIDGE) {
              mb.setMat(MAT.ROUGH_WOOD);
              if (y > 0 && tiles[y - 1][x] === TILES.WATER) {
                mb.addBox(cx, 0.36 + arch, y + 0.06, 1.04, 0.07, 0.07, [0.48, 0.29, 0.14]);
                mb.addBox(cx, 0.22 + arch, y + 0.06, 0.11, 0.34, 0.11, [0.38, 0.22, 0.10]);
              }
              if (y < MAP_HEIGHT - 1 && tiles[y + 1][x] === TILES.WATER) {
                mb.addBox(cx, 0.36 + arch, y + 0.94, 1.04, 0.07, 0.07, [0.48, 0.29, 0.14]);
                mb.addBox(cx, 0.22 + arch, y + 0.94, 0.11, 0.34, 0.11, [0.38, 0.22, 0.10]);
              }
            } else if (t === TILES.PIER) {
              // Lampião na ponta do píer (lado que dá para a água)
              const left = x > 0 ? tiles[y][x - 1] : null;
              const right = x < MAP_WIDTH - 1 ? tiles[y][x + 1] : null;
              const tipRight = right === TILES.WATER && left === TILES.PIER;
              const tipLeft = left === TILES.WATER && right === TILES.PIER;
              if (tipRight || tipLeft) {
                const lx = tipRight ? x + 0.86 : x + 0.14;
                mb.setMat(MAT.CAST_IRON);
                mb.addBox(lx, 0.42, cz - 0.36, 0.09, 0.68, 0.09, [0.24, 0.26, 0.30]);
                mb.setMat(MAT.GLAZED_GLASS);
                mb.addSphere(lx, 0.78, cz - 0.36, 0.10, 0.11, 0.10, 5, 8, [1.0, 0.90, 0.50]);
                worldLights.push([lx, 0.9, cz - 0.36]);
              }
            }
            continue;
          }

          // Grama 3D Densa, Arbustos fofos e Flores Silvestres!
          if (t === TILES.GRASS || t === TILES.GRASS_FLOWER) {
            const patchTone = valueNoise2D(cx * 0.35, cz * 0.35) > 0.5 ? grassTipA : grassTipB;
            const clumpCount = t === TILES.GRASS_FLOWER ? 6 : 4;
            for (let g = 0; g < clumpCount; g++) {
              const gx = x + 0.10 + rng() * 0.80;
              const gz = y + 0.10 + rng() * 0.80;
              const gh = 0.18 + rng() * 0.16;
              const ang = rng() * Math.PI * 2;
              // Cada tufo pisa no chão onde está (encosta de morro) e balança a partir da base
              const gy = getTileWeightsAndHeight(gx, gz, tiles).h - 0.02;
              mbFol.windBase = gy;
              const tuftScale = 0.72 + (gh - 0.18) * 2.4;
              mbFol.addLushGrassTuft(gx, gy, gz, tuftScale, ang, grassBase, grassMid, patchTone, t === TILES.GRASS_FLOWER && (g % 2 === 0));
            }
            mbFol.windBase = null;

            // (As florzinhas redondas decorativas da grama foram removidas do mapa a pedido do jogador.
            //  Consome a mesma sequência aleatória de antes para a grama do resto do mapa não mudar de lugar.)
            if (t === TILES.GRASS_FLOWER && season !== 'Inverno') {
              for (let f = 0; f < 2; f++) { rng(); rng(); rng(); }
            }
          }

          if (t === TILES.FLOWER_BED) {
            mb.setMat(MAT.ROUGH_STONE);
            mb.addBox(cx, surfH + 0.09, y + 0.07, 0.96, 0.18, 0.12, [0.56, 0.54, 0.50]);
            mb.addBox(cx, surfH + 0.09, y + 0.93, 0.96, 0.18, 0.12, [0.56, 0.54, 0.50]);
            mb.addBox(x + 0.07, surfH + 0.09, cz, 0.12, 0.18, 0.96, [0.56, 0.54, 0.50]);
            mb.addBox(x + 0.93, surfH + 0.09, cz, 0.12, 0.18, 0.96, [0.56, 0.54, 0.50]);
            mbFol.addCanopyPuff(cx, surfH + 0.22, cz, 0.40, 0.20, 0.40, [cx, surfH, cz], [0.15, 0.40, 0.17], [0.28, 0.60, 0.22], [0.46, 0.78, 0.28]);
            if (season !== 'Inverno') {
              mbFol.setMat(MAT.GLOSSY_FRUIT);
              for (const [dx, dz, fc] of [[-0.18, -0.16, [1, 0.48, 0.68]], [0.18, -0.14, [1, 0.86, 0.24]], [-0.14, 0.18, [0.58, 0.78, 1]], [0.16, 0.16, [0.98, 0.62, 0.34]]]) {
                mbFol.addSphere(cx + dx, surfH + 0.38, cz + dz, 0.075, 0.05, 0.075, 4, 6, fc);
              }
            }
          }

          // Estruturas individuais fora da Casa e da Vendinha
          if (t === TILES.SHOP_COUNTER) {
            if (!vendinhaDef) appendShopCounter(mb, cx, cz);
          } else if (t === TILES.SHIPPING_BIN) {
            appendShippingBin(mb, cx, cz);
          } else if (t === TILES.MAILBOX) {
            appendMailbox(mb, cx, cz);
          } else if (t === TILES.WELL) {
            mb.appendBuilder(buildIsolatedAssetBuilder('well'), cx, 0, cz);
          } else if (t === TILES.LAMP) {
            appendLampPost(mb, cx, surfH, cz);
          }
        }
      }

      // Cachoeira: cortina curva caindo do paredão até o poço + riacho correndo no alto até a borda
      {
        const mbF = wats[chunkIndexOf((WF.x0 + WF.x1) / 2, WF.baseZ)];
        const NX = 8, NY = 14;
        const topY = WF.height + 0.02;
        const botY = WATER_Y - 0.02;
        const fallPt = (u, v) => {
          const spread = 0.24 * v;
          return [
            WF.x0 - spread + (WF.x1 - WF.x0 + spread * 2) * u,
            topY + (botY - topY) * v,
            WF.lipZ + (WF.baseZ - WF.lipZ) * Math.pow(v, 1.7) + Math.sin(u * Math.PI) * 0.06
          ];
        };
        const nFall = [0, 0.3, 0.95];
        for (let j = 0; j < NY; j++) {
          for (let i = 0; i < NX; i++) {
            const u0 = i / NX, u1 = (i + 1) / NX, v0 = j / NY, v1 = (j + 1) / NY;
            const p00 = fallPt(u0, v0), p10 = fallPt(u1, v0), p11 = fallPt(u1, v1), p01 = fallPt(u0, v1);
            mbF.pushTri(p00, p10, p11, nFall, [u0, v0], [u1, v0], [u1, v1], [1, 1, v0], [1, 1, v0], [1, 1, v1]);
            mbF.pushTri(p00, p11, p01, nFall, [u0, v0], [u1, v1], [u0, v1], [1, 1, v0], [1, 1, v1], [1, 1, v1]);
          }
        }
        // Riacho no topo do paredão (vem de fora do vale e despenca na borda)
        const sy = topY - 0.01;
        const zStart = -0.2; // começa sobre as pedras da borda norte (nada flutuando fora do mapa)
        const cStream = [0.6, 0, 0];
        for (let j = 0; j < 6; j++) {
          const z0 = zStart + (WF.lipZ - zStart) * (j / 6);
          const z1 = zStart + (WF.lipZ - zStart) * ((j + 1) / 6);
          const fl = [0, 1.1];
          mbF.pushTri([WF.x0, sy, z0], [WF.x1, sy, z0], [WF.x1, sy, z1], [0, 1, 0], fl, fl, fl, cStream, cStream, cStream);
          mbF.pushTri([WF.x0, sy, z0], [WF.x1, sy, z1], [WF.x0, sy, z1], [0, 1, 0], fl, fl, fl, cStream, cStream, cStream);
        }
        // Pedras molhadas no poço, ao pé da queda
        const mbRk = mbs[chunkIndexOf((WF.x0 + WF.x1) / 2, WF.baseZ)];
        mbRk.setMat(MAT.ROUGH_STONE);
        for (const [rx, rzz, rs] of [[WF.x0 - 0.35, WF.baseZ + 0.15, 0.42], [WF.x1 + 0.4, WF.baseZ + 0.2, 0.5], [WF.x1 + 1.2, WF.baseZ + 0.9, 0.32], [WF.x0 - 1.1, WF.baseZ + 0.8, 0.36]]) {
          mbRk.addSphere(rx, -0.12, rzz, rs, rs * 0.55, rs * 0.9, 5, 8, [0.40, 0.41, 0.40]);
        }
      }

      caveRoofMesh = caveCeilMb.build(gl);
      caveMassifMesh = caveMassifTiles ? caveRoofMb.build(gl) : null;
      worldChunks = [];
      for (let i = 0; i < CHUNK_COUNT; i++) {
        worldChunks.push({
          staticMesh: mbs[i].build(gl),
          foliageMesh: fols[i].build(gl),
          waterMesh: wats[i].build(gl)
        });
      }
    }

    // Hash FNV-1a sem alocação (detecta mudanças nos objetos de cada chunk a cada quadro)
    function hashStr(h, str) {
      for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return h;
    }

    // Converte a chave "x,y" em índice de chunk sem criar strings/arrays temporários
    function chunkOfKey(k) {
      let i = 0, x = 0, y = 0;
      const n = k.length;
      while (i < n && k.charCodeAt(i) !== 44) { x = x * 10 + (k.charCodeAt(i) - 48); i++; }
      for (i++; i < n; i++) y = y * 10 + (k.charCodeAt(i) - 48);
      return chunkIndexOf(x, y);
    }

    function parseKey(k) {
      const comma = k.indexOf(',');
      return [+k.slice(0, comma), +k.slice(comma + 1)];
    }

    // Peças 3D de um objeto do mapa: [modelo, x, y, z, escala, giroY].
    // O lote de desenho e a mira usam esta mesma lista, então a área de seleção é exatamente o modelo visível.
    function objectParts(state, ox, oy, obj) {
      const wx = ox + 0.5;
      const wz = oy + 0.5;
      const surfH = getTileWeightsAndHeight(wx, wz, state.tiles).h;
      const variant = WORLD.getObjectVariant(ox, oy);
      const rot = variant.rot;

      if (obj.type === 'tree') {
        const def = TREE_MODELS[variant.treeSpecies];
        const nb = def && natureBuilders[def.model];
        // Mira e contorno usam o modelo completo (o desenho é instanciado, ver gatherTrees)
        const src = nb ? nb.full : protoBuilders[`tree_${variant.treeSpecies}`] || protoBuilders.tree_0;
        return [[src, wx + (variant.treeDx || 0), surfH, wz + (variant.treeDy || 0), variant.treeScale, rot]];
      }
      if (obj.type === 'rock') {
        const parts = [[protoBuilders[`rock_${variant.rockShape}`], wx, surfH, wz, obj.rich ? 1.12 : 1.0, rot]];
        if (obj.rich) parts.push([protoBuilders.rock_vein, wx, surfH, wz, 1.0, 0]);
        return parts;
      }
      if (obj.type === 'weed') return [[protoBuilders.weed, wx, surfH, wz, 1.0, rot]];
      if (obj.type === 'wood_fence') return null; // cercas têm lote próprio (conexões com vizinhas)
      if (obj.type === 'forage' && protoBuilders[obj.itemId]) return [[protoBuilders[obj.itemId], wx, surfH, wz, 1.0, rot]];
      if (obj.type === 'stone_path_item') return [[protoBuilders.stone_path_item, wx, surfH + 0.012, wz, 1.0, rot]];
      if (protoBuilders[obj.type]) return [[protoBuilders[obj.type], wx, surfH, wz, 1.0, obj.rot || 0]];
      return null;
    }

    function buildObjectChunk(state, list) {
      const mbBatch = new MeshBuilder();
      const trees = [];
      const tb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (const [ox, oy, obj] of list) {
        // Árvores do MegaKit são instanciadas (modelo completo perto, LOD1 longe); o resto vai no lote do chunk
        if (obj.type === 'tree') {
          const t = treeInstance(state, ox, oy);
          if (t) {
            trees.push(t);
            tb[0] = Math.min(tb[0], t.x - t.r); tb[1] = Math.min(tb[1], t.y); tb[2] = Math.min(tb[2], t.z - t.r);
            tb[3] = Math.max(tb[3], t.x + t.r); tb[4] = Math.max(tb[4], t.y + t.h); tb[5] = Math.max(tb[5], t.z + t.r);
            continue;
          }
        }
        const parts = objectParts(state, ox, oy, obj);
        if (!parts) continue;
        for (const [src, px, py, pz, sc, rot] of parts) mbBatch.appendBuilder(src, px, py, pz, sc, rot, WIND_LOCAL);
      }
      const mesh = mbBatch.build(gl);
      mesh.trees = trees;
      mesh.treeBounds = tb;
      return mesh;
    }

    function fenceSigAndBuild(state, ci, woodFences, build) {
      const tiles = state.tiles;
      const items = [];
      let sig = '';
      for (const [fx, fy] of woodFences) {
        const c = WORLD.getFenceConnections(tiles, state.objects, fx, fy);
        items.push([fx, fy, c, false]);
        sig += `${fx},${fy}${c.n ? 1 : 0}${c.s ? 1 : 0}${c.w ? 1 : 0}${c.e ? 1 : 0};`;
      }
      for (const [fx, fy] of fenceTilesByChunk[ci] || []) {
        const c = WORLD.getFenceConnections(tiles, state.objects, fx, fy);
        const shrub = WORLD.fenceHasShrub(fx, fy);
        items.push([fx, fy, c, shrub]);
        sig += `${c.n ? 1 : 0}${c.s ? 1 : 0}${c.w ? 1 : 0}${c.e ? 1 : 0}`;
      }
      if (!build) return { sig };
      const mbF = new MeshBuilder(MAT.ROUGH_WOOD);
      for (const [fx, fy, c, shrub] of items) appendConnectedFence(mbF, fx, fy, tiles, c, shrub);
      return { sig, mesh: mbF.build(gl) };
    }

    // Árvores cuja copa envolve a câmera (até 4): o shader dissolve a copa delas
    const nearTreesBuf = new Float32Array(16);
    function findNearTreesForCamera(state, eye) {
      nearTreesBuf.fill(0);
      // câmera bem acima das copas (órbita alta), medido a partir do chão sob ela (morros também)
      if (eye[1] > getTileWeightsAndHeight(eye[0], eye[2], state.tiles).h + 4.2) return nearTreesBuf;
      const found = [];
      const cx = Math.floor(eye[0]), cz = Math.floor(eye[2]);
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          const ox = cx + dx, oy = cz + dz;
          const obj = state.objects[`${ox},${oy}`];
          if (!obj || obj.type !== 'tree') continue;
          const tv = WORLD.getObjectVariant(ox, oy);
          const tdef = TREE_MODELS[tv.treeSpecies];
          const tgpu = tdef && natureGpu[tdef.model];
          // raio da copa do modelo desenhado (mesma escala do instancing)
          const radius = (tgpu ? tgpu.radius * 0.8 : 1.18) * tv.treeScale;
          const d = Math.hypot(eye[0] - (ox + 0.5), eye[2] - (oy + 0.5));
          // começa a dissolver quando a câmera encosta na copa; some de vez já dentro dela
          const strength = Math.max(0, Math.min(1, (radius + 0.1 - d) / 0.4));
          if (strength > 0) found.push([ox + 0.5, oy + 0.5, radius, strength]);
        }
      }
      found.sort((a, b) => b[3] - a[3]);
      for (let i = 0; i < Math.min(4, found.length); i++) nearTreesBuf.set(found[i], i * 4);
      return nearTreesBuf;
    }

    function ensureObjectsBatchMesh(state) {
      const objects = state.objects;
      chunkHashes.fill(-2128831035);
      let lampSig = 0, lampCount = 0;
      for (const k in objects) {
        const ci = chunkOfKey(k);
        const obj = objects[k];
        let h = hashStr(chunkHashes[ci], k);
        h = hashStr(h, obj.type);
        if (obj.itemId) h = hashStr(h, obj.itemId);
        if (obj.rot) h = Math.imul(h ^ Math.round(obj.rot * 100), 16777619);
        chunkHashes[ci] = h;
        if (obj.type === 'garden_lamp') { lampSig = hashStr(lampSig, k); lampCount++; }
      }
      // Lampiões de jardim do jogador entram na lista de luzes da noite
      if (lampSig !== placedLampSig || lampCount !== placedLamps.length) {
        placedLampSig = lampSig;
        placedLamps = [];
        for (const k in objects) {
          if (objects[k].type !== 'garden_lamp') continue;
          const [lx, lz] = parseKey(k);
          placedLamps.push([lx + 0.5, getTileWeightsAndHeight(lx + 0.5, lz + 0.5, state.tiles).h + 1.27, lz + 0.5]);
        }
      }

      let dirty = null;
      for (let ci = 0; ci < CHUNK_COUNT; ci++) {
        const cur = objectChunks[ci];
        if (!cur || cur.hash !== chunkHashes[ci]) (dirty || (dirty = new Set())).add(ci);
      }
      if (!dirty) return;

      // Chunks vizinhos podem ter cercas que mudam de conexão
      const fenceDirty = new Set();
      for (const ci of dirty) {
        const cx = ci % CHUNKS_X, cz = Math.floor(ci / CHUNKS_X);
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx, nz = cz + dz;
            if (nx >= 0 && nz >= 0 && nx < CHUNKS_X && nz < CHUNKS_Z) fenceDirty.add(nz * CHUNKS_X + nx);
          }
        }
      }

      const lists = new Map();
      const fences = new Map();
      for (const ci of dirty) lists.set(ci, []);
      for (const ci of fenceDirty) fences.set(ci, []);
      for (const k in objects) {
        const ci = chunkOfKey(k);
        const list = lists.get(ci);
        const fl = fences.get(ci);
        if (!list && !fl) continue;
        const obj = objects[k];
        const [ox, oy] = parseKey(k);
        if (list) list.push([ox, oy, obj]);
        if (fl && obj.type === 'wood_fence') fl.push([ox, oy]);
      }

      for (const ci of dirty) {
        if (objectChunks[ci]) disposeMesh(objectChunks[ci].mesh);
        const built = buildObjectChunk(state, lists.get(ci));
        objectChunks[ci] = { hash: chunkHashes[ci], mesh: built, trees: built.trees, treeBounds: built.treeBounds };
      }
      for (const ci of fenceDirty) {
        const cur = fenceChunks[ci];
        const { sig } = fenceSigAndBuild(state, ci, fences.get(ci), false);
        if (cur && cur.sig === sig) continue;
        if (cur) disposeMesh(cur.mesh);
        fenceChunks[ci] = fenceSigAndBuild(state, ci, fences.get(ci), true);
      }
      objectsBatchKey = 'chunks';
    }

    // Estágio visual da planta: 0 broto, 1 folhas, 2 quase pronta, 3 madura
    function cropStage(crop) {
      if (!crop) return -1;
      const def = CROPS[crop.id];
      if (!def) return -1;
      if (crop.ready) return 3;
      const needed = crop.isRegrow ? def.regrowDays : def.days;
      const progress = crop.stageDays / Math.max(1, needed);
      return progress <= 0.15 ? 0 : progress < 0.6 ? 1 : 2;
    }

    // Lote por chunk de canteiros arados + plantas em crescimento (uma draw call por chunk)
    function ensureFarmBatchMesh(state) {
      const tilled = state.tilled;
      chunkHashes.fill(-2128831035);
      for (const k in tilled) {
        const ci = chunkOfKey(k);
        const plot = tilled[k];
        let h = hashStr(chunkHashes[ci], k);
        h = Math.imul(h ^ (plot.watered ? 7 : 3), 16777619);
        h = Math.imul(h ^ (cropStage(plot.crop) + 11), 16777619);
        h = Math.imul(h ^ (plot.fertilizer === 'quality' ? 5 : plot.fertilizer === 'speed' ? 9 : 1), 16777619);
        chunkHashes[ci] = h;
      }
      let dirty = null;
      for (let ci = 0; ci < CHUNK_COUNT; ci++) {
        const cur = farmChunks[ci];
        if (!cur || cur.hash !== chunkHashes[ci]) (dirty || (dirty = new Set())).add(ci);
      }
      if (!dirty) return;
      const builders = new Map();
      for (const ci of dirty) builders.set(ci, new MeshBuilder());
      for (const k in tilled) {
        const mbFarm = builders.get(chunkOfKey(k));
        if (!mbFarm) continue;
        const plot = tilled[k];
        const [tx, ty] = parseKey(k);
        const wx = tx + 0.5, wz = ty + 0.5;
        const wy = getTileWeightsAndHeight(wx, wz, state.tiles).h;
        mbFarm.appendBuilder({ verts: (plot.watered ? meshes.tilledWet : meshes.tilledDry).rawVerts }, wx, wy, wz);
        const fertMesh = plot.fertilizer === 'quality' ? meshes.fert_quality : plot.fertilizer === 'speed' ? meshes.fert_speed : null;
        if (fertMesh) mbFarm.appendBuilder({ verts: fertMesh.rawVerts }, wx, wy, wz);
        const st = cropStage(plot.crop);
        if (st >= 0 && st <= 2) {
          mbFarm.appendBuilder({ verts: meshes[`crop_${st}`].rawVerts }, wx, wy + 0.02, wz, 1, 0, WIND_LOCAL);
        }
      }
      for (const ci of dirty) {
        if (farmChunks[ci]) disposeMesh(farmChunks[ci].mesh);
        farmChunks[ci] = { hash: chunkHashes[ci], mesh: builders.get(ci).build(gl) };
      }
    }

    // Partículas 3D em um único buffer dinâmico (no máximo 4 draws por faixa de transparência)
    const PARTICLE_MAX = 160;
    const OCTA = (() => {
      const P = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
      const faces = [[0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0], [4, 3, 0], [1, 3, 4], [5, 3, 1], [0, 3, 5]];
      const out = [];
      for (const f of faces) for (const vi of f) out.push(P[vi]);
      return out;
    })();
    const particleData = new Float32Array(PARTICLE_MAX * OCTA.length * 13);
    const particleMesh = { buf: gl.createBuffer(), count: 0, bounds: null };
    gl.bindBuffer(gl.ARRAY_BUFFER, particleMesh.buf);
    gl.bufferData(gl.ARRAY_BUFFER, particleData.byteLength, gl.DYNAMIC_DRAW);

    function drawParticlesBatched(particles) {
      if (!particles || particles.length === 0) return;
      const buckets = [[], [], [], []];
      for (const p of particles) {
        const a = Math.max(0.15, p.life / p.maxLife) * (p.alphaScale || 1);
        buckets[Math.min(3, Math.floor(a * 4))].push(p);
      }
      let v = 0;
      const ranges = [];
      for (let b = 0; b < 4; b++) {
        const start = v;
        for (const p of buckets[b]) {
          if (v >= PARTICLE_MAX * OCTA.length) break;
          const sx = p.size, sy = p.size * 0.65, sz = p.size;
          const ang = p.life * 2.5, c = Math.cos(ang), sn = Math.sin(ang);
          for (const [ox, oy, oz] of OCTA) {
            const lx = ox * sx, lz = oz * sz;
            const o = v * 13;
            particleData[o] = p.x + lx * c - lz * sn;
            particleData[o + 1] = p.y + oy * sy;
            particleData[o + 2] = p.z + lx * sn + lz * c;
            particleData[o + 3] = ox; particleData[o + 4] = oy; particleData[o + 5] = oz;
            particleData[o + 6] = 0.01; particleData[o + 7] = 0.01;
            particleData[o + 8] = p.color[0]; particleData[o + 9] = p.color[1]; particleData[o + 10] = p.color[2];
            particleData[o + 11] = MAT.GLOSSY_FRUIT.roughness; particleData[o + 12] = MAT.GLOSSY_FRUIT.metallic;
            v++;
          }
        }
        if (v > start) ranges.push([start, v - start, (b + 0.5) / 4]);
      }
      if (v === 0) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, particleMesh.buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, particleData.subarray(0, v * 13));
      particleMesh.count = v;
      for (const [first, count, alpha] of ranges) {
        bindAttribAndDraw(particleMesh, [0, 0, 0], [1, 1, 1], 0, [1, 1, 1], { unlit: true, alpha, first, count });
      }
    }

    initSharedMeshes();

    let lastViewProj = mat4Identity();
    let lastInvViewProj = mat4Identity();
    let lastWidth = 1;
    let lastHeight = 1;
    // Quadro de animação do último desenho: a mira usa a mesma pose dos bichos e das colheitas
    let lastAnimTick = 0;
    // ...e a mesma pose da carroça (varais erguidos ou no chão)
    const lastCartRuntime = { cartLift: 0, cartHandBob: 0 };
    const DIR_TO_ROT_Y = { down: 0, right: -Math.PI / 2, up: Math.PI, left: Math.PI / 2 };

    function bindShadowAndDraw(mesh, sLoc, offset, scale = [1, 1, 1], rotY = 0, wind = 0, rotX = 0, rotZ = 0) {
      if (!mesh || mesh.count === 0) return;
      if (vaoExt) {
        if (!mesh.shadowVao) {
          mesh.shadowVao = vaoExt.createVertexArrayOES();
          vaoExt.bindVertexArrayOES(mesh.shadowVao);
          gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
          gl.enableVertexAttribArray(sLoc.aPos);
          gl.vertexAttribPointer(sLoc.aPos, 3, gl.FLOAT, false, 13 * 4, 0);
        } else {
          vaoExt.bindVertexArrayOES(mesh.shadowVao);
        }
      } else {
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
        gl.enableVertexAttribArray(sLoc.aPos);
        gl.vertexAttribPointer(sLoc.aPos, 3, gl.FLOAT, false, 13 * 4, 0);
      }
      setU3(sLoc.uOffset, offset);
      setU3(sLoc.uScale, scale);
      setU1(sLoc.uRotY, rotY);
      setU1(sLoc.uRotX, rotX);
      setU1(sLoc.uRotZ, rotZ);
      setU1(sLoc.uWindStrength, wind);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    }

    function bindAttribAndDraw(mesh, offset, scale = [1, 1, 1], rotY = 0, tint = [1, 1, 1], opts = {}) {
      if (!mesh || mesh.count === 0) return;
      if (vaoExt && mesh.vao) {
        vaoExt.bindVertexArrayOES(mesh.vao);
      } else {
        if (vaoExt) {
          mesh.vao = vaoExt.createVertexArrayOES();
          vaoExt.bindVertexArrayOES(mesh.vao);
        }
        setupMainAttribs(mesh);
      }
      setU3(loc.uOffset, offset);
      setU3(loc.uScale, scale);
      setU1(loc.uRotY, rotY);
      setU1(loc.uRotX, opts.rotX || 0.0);
      setU1(loc.uRotZ, opts.rotZ || 0.0);
      setU1(loc.uWindStrength, opts.wind || 0.0);
      setU3(loc.uTint, tint);
      setU1(loc.uUnlit, opts.unlit ? 1.0 : 0.0);
      setU1(loc.uIsSky, opts.isSky ? 1.0 : 0.0);
      setU1(loc.uIsWater, opts.isWater ? 1.0 : 0.0);
      setU1(loc.uAlpha, opts.alpha !== undefined ? opts.alpha : 1.0);
      gl.drawArrays(gl.TRIANGLES, opts.first || 0, opts.count || mesh.count);
    }

    function setupMainAttribs(mesh) {
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
      const stride = 13 * 4;
      gl.enableVertexAttribArray(loc.aPos);
      gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(loc.aNorm);
      gl.vertexAttribPointer(loc.aNorm, 3, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(loc.aUv);
      gl.vertexAttribPointer(loc.aUv, 2, gl.FLOAT, false, stride, 24);
      gl.enableVertexAttribArray(loc.aColor);
      gl.vertexAttribPointer(loc.aColor, 3, gl.FLOAT, false, stride, 32);
      if (loc.aMat >= 0) {
        gl.enableVertexAttribArray(loc.aMat);
        gl.vertexAttribPointer(loc.aMat, 2, gl.FLOAT, false, stride, 44);
      }
    }

    function getSeasonTerrainColors(season) {
      if (season === 'Outono') {
        return {
          grassA: [0.64, 0.49, 0.21],
          grassB: [0.76, 0.58, 0.25],
          dirtA:  [0.58, 0.40, 0.24],
          dirtB:  [0.67, 0.48, 0.29]
        };
      }
      if (season === 'Inverno') {
        return {
          grassA: [0.80, 0.88, 0.94],
          grassB: [0.91, 0.95, 0.99],
          dirtA:  [0.58, 0.52, 0.47],
          dirtB:  [0.68, 0.62, 0.56]
        };
      }
      if (season === 'Verão') {
        return {
          grassA: [0.27, 0.58, 0.21],
          grassB: [0.42, 0.72, 0.26],
          dirtA:  [0.64, 0.45, 0.26],
          dirtB:  [0.74, 0.54, 0.33]
        };
      }
      // Primavera Cozy Fantasy (verde aveludado ensolarado!)
      return {
        grassA: [0.31, 0.63, 0.24],
        grassB: [0.48, 0.77, 0.30],
        dirtA:  [0.62, 0.44, 0.26],
        dirtB:  [0.72, 0.53, 0.33]
      };
    }

    function getAtmosphereColors(mins, weather) {
      const frac = Math.max(0, Math.min(1, (mins - 360) / (1170 - 360)));
      const sunAngle = frac * Math.PI;
      const sunDir = [
        -Math.cos(sunAngle) * 0.86,
        Math.max(0.24, Math.sin(sunAngle) * 0.92),
        0.44
      ];

      // Luz solar dourada quente + sombras azul-lavanda suaves estilo Cozy Fantasy!
      let zenithColor = [0.24, 0.56, 0.92];
      let horizonColor = [0.78, 0.89, 0.98];
      let sunColor = [1.04, 0.94, 0.76];
      let skyAmbient = [0.46, 0.55, 0.74];
      let groundAmbient = [0.34, 0.30, 0.36];
      let pointStrength = 0.0;
      let starAlpha = 0.0;

      if (mins < 470) {
        const t = 1 - (mins - 360) / 110;
        zenithColor = [0.24 + t * 0.14, 0.56 - t * 0.14, 0.92 - t * 0.18];
        horizonColor = [0.78 + t * 0.20, 0.89 - t * 0.22, 0.98 - t * 0.36];
        sunColor = [1.06, 0.78 + (1 - t) * 0.16, 0.52 + (1 - t) * 0.24];
      } else if (mins >= 1010 && mins < 1185) {
        const t = (mins - 1010) / 175;
        zenithColor = [0.24 - t * 0.06, 0.56 - t * 0.34, 0.92 - t * 0.40];
        horizonColor = [0.78 + t * 0.20, 0.89 - t * 0.44, 0.98 - t * 0.65];
        sunColor = [1.05, 0.88 - t * 0.38, 0.72 - t * 0.46];
        skyAmbient = [0.46 - t * 0.14, 0.52 - t * 0.22, 0.72 - t * 0.22];
        pointStrength = t * 0.62;
        starAlpha = Math.max(0, (t - 0.55) * 1.4);
      } else if (mins >= 1185) {
        const t = Math.min(1, (mins - 1185) / 110);
        zenithColor = [0.04, 0.06, 0.17];
        horizonColor = [0.10, 0.15, 0.32];
        sunColor = [0.24, 0.30, 0.54];
        skyAmbient = [0.18, 0.22, 0.40];
        groundAmbient = [0.13, 0.14, 0.24];
        pointStrength = 0.62 + t * 0.60;
        starAlpha = 0.65 + t * 0.35;
      }

      if (weather === 'rainy') {
        zenithColor = [zenithColor[0] * 0.58, zenithColor[1] * 0.64, zenithColor[2] * 0.72];
        horizonColor = [horizonColor[0] * 0.68, horizonColor[1] * 0.72, horizonColor[2] * 0.78];
        sunColor = [sunColor[0] * 0.52, sunColor[1] * 0.58, sunColor[2] * 0.66];
        starAlpha *= 0.15;
      }

      return { sunDir, sunColor, skyAmbient, groundAmbient, zenithColor, horizonColor, pointStrength, starAlpha };
    }

    function computeCameraVectors(state, camCfg, walkPhase = 0) {
      const px = (camCfg.smoothX !== undefined ? camCfg.smoothX : state.player.x) + 0.5;
      const pz = (camCfg.smoothZ !== undefined ? camCfg.smoothZ : state.player.y) + 0.5;
      const yaw = camCfg.smoothYaw !== undefined ? camCfg.smoothYaw : camCfg.yaw;
      const pitch = camCfg.smoothPitch !== undefined ? camCfg.smoothPitch : camCfg.pitch;
      const dist = camCfg.smoothDist !== undefined ? camCfg.smoothDist : camCfg.dist;

      const groundY = getPlayerWalkHeight(px, pz, state.tiles);
      const jumpY = camCfg.jumpY || 0;
      const landDip = camCfg.landDip || 0;
      const mountLift = camCfg.horseMounted ? 0.78 : 0;

      if (camCfg.mode === 'first') {
        const onGroundFactor = jumpY > 0.02 ? 0.0 : 1.0;
        const bobAmp = camCfg.horseMounted ? 0.052 : 0.036;
        const bobY = walkPhase > 0 ? Math.abs(Math.sin(walkPhase * 0.42)) * bobAmp * onGroundFactor : 0;
        const bobSide = walkPhase > 0 ? Math.cos(walkPhase * 0.42) * 0.020 * onGroundFactor : 0;
        const rx = Math.cos(yaw), rz = Math.sin(yaw);
        const eye = [
          px + rx * bobSide,
          groundY + 1.02 + mountLift + jumpY - landDip + bobY,
          pz + rz * bobSide
        ];
        const fx = Math.sin(yaw) * Math.cos(pitch);
        const fy = Math.sin(pitch);
        const fz = -Math.cos(yaw) * Math.cos(pitch);
        return { eye, target: [eye[0] + fx, eye[1] + fy, eye[2] + fz], focus: [px, groundY, pz] };
      }

      const ox = -Math.sin(yaw) * Math.cos(pitch) * dist;
      const oy = Math.sin(-pitch) * dist + 0.85 + mountLift * 0.6 + groundY;
      const oz = Math.cos(yaw) * Math.cos(pitch) * dist;
      let eye = [px + ox, Math.max(0.75, oy), pz + oz];
      const target = [px, groundY + 0.68 + mountLift * 0.65 + jumpY, pz];
      // Câmera não atravessa a casa, a Vendinha nem construções rurais (se o jogador estiver fora delas)
      const inInterior = WORLD.isInsideAnyInterior
        ? WORLD.isInsideAnyInterior(state.player.x, state.player.y)
        : (WORLD.isInsideHouse(state.player.x, state.player.y) ||
          (WORLD.isInsideShop && WORLD.isInsideShop(state.player.x, state.player.y)));
      if (!inInterior) {
        eye = clampCameraOutsideBuildings(target, eye);
        // ...nem entra num morro: sobe o suficiente para enxergar o jogador por cima do relevo
        let raise = 0;
        for (const f of [0.3, 0.55, 0.8, 1.0]) {
          const sx = target[0] + (eye[0] - target[0]) * f;
          const sz = target[2] + (eye[2] - target[2]) * f;
          const sy = target[1] + (eye[1] - target[1]) * f;
          const need = getTileWeightsAndHeight(sx, sz, state.tiles).h + 0.42 - sy;
          if (need > 0) raise = Math.max(raise, need / f);
        }
        if (raise > 0) eye = [eye[0], eye[1] + raise, eye[2]];
      }
      return { eye, target, focus: [px, groundY, pz] };
    }

    // Volumes sólidos para a câmera: corpo da construção + telhado em prisma (cumeeira ao longo de X)
    const CAMERA_BLOCKERS = [
      { x0: VX + 2.1, x1: VX + 9.9, z0: VY - 0.05, z1: VY + 8.2, wallTop: 2.15, ridge: 4.5, zMid: VY + 4.0, halfDepth: 4.2 },
      { x0: VX + 27.8, x1: VX + 34.0, z0: VY + 2.2, z1: VY + 8.1, wallTop: 2.1, ridge: 3.65, zMid: VY + 5.18, halfDepth: 3.0 },
      // Paredão da cachoeira: 3 linhas de pedra no meio (x 16..25), 2 linhas nas pontas (x 13..15 e 26..28)
      { x0: 15.6, x1: 25.4, z0: -3.0, z1: 3.05, wallTop: 4.7, ridge: 4.7, zMid: 0, halfDepth: 10 },
      { x0: 12.6, x1: 29.4, z0: -3.0, z1: 2.05, wallTop: 4.7, ridge: 4.7, zMid: 0, halfDepth: 10 },
      ...(WORLD.FARM_BUILDINGS || []).map((b) => ({
        x0: b.footprint.x0 - 0.15,
        x1: b.footprint.x1 + 1.15,
        z0: b.footprint.y0 - 0.15,
        z1: b.footprint.y1 + 1.15,
        wallTop: b.wallTop || 2.5,
        ridge: b.ridge || 4.0,
        zMid: b.z,
        halfDepth: b.halfDepth || 2.0
      }))
    ];
    function blockerContains(b, p) {
      if (p[0] < b.x0 || p[0] > b.x1 || p[2] < b.z0 || p[2] > b.z1) return false;
      const off = b.axis === 'x' ? Math.abs(p[0] - b.xMid) : Math.abs(p[2] - b.zMid);
      const roofH = b.wallTop + (b.ridge - b.wallTop) * Math.max(0, 1 - off / b.halfDepth);
      return p[1] < roofH + 0.25;
    }
    function insideBlocker(p, skip) {
      for (const b of CAMERA_BLOCKERS) {
        if (skip && skip.has(b)) continue;
        if (blockerContains(b, p)) return true;
      }
      for (const b of getPlacedBlockers()) {
        if (skip && skip.has(b)) continue;
        if (blockerContains(b, p)) return true;
      }
      return false;
    }
    function clampCameraOutsideBuildings(target, eye) {
      // Um volume que já contém o próprio alvo (jogador colado na pedra) não pode puxar a câmera para dentro da cabeça
      const skip = new Set(CAMERA_BLOCKERS.concat(getPlacedBlockers()).filter((b) => blockerContains(b, target)));
      const dx = eye[0] - target[0], dy = eye[1] - target[1], dz = eye[2] - target[2];
      const len = Math.hypot(dx, dy, dz) || 1;
      const steps = Math.ceil(len / 0.15);
      for (let i = 1; i <= steps; i++) {
        const k = i / steps;
        const p = [target[0] + dx * k, target[1] + dy * k, target[2] + dz * k];
        if (insideBlocker(p, skip)) {
          const kk = Math.max(0.08, (i - 1.5) / steps);
          return [target[0] + dx * kk, target[1] + dy * kk, target[2] + dz * kk];
        }
      }
      return eye;
    }

    function resolveNonToolItemSpec(def) {
      if (!def) return null;
      if (def.category === 'seed') {
        const cropCol = (def.cropId && CROPS[def.cropId])
          ? hexToRgb(CROPS[def.cropId].color)
          : [0.92, 0.82, 0.36];
        return {
          mesh: meshes.fp_seed_bag,
          builder: fpBuilders.seed_bag,
          foodId: null,
          scale: 0.95,
          tint: cropCol,
          isSeed: true
        };
      }

      let mesh = meshes.fp_fruit;
      let builder = fpBuilders.fruit;
      let scale = 0.95;
      let tint = [1, 1, 1];

      if (def.id === 'wood') {
        mesh = meshes.fp_wood_log;
        builder = fpBuilders.wood_log;
      } else if (def.id === 'stone') {
        mesh = meshes.fp_stone_block;
        builder = fpBuilders.stone_block;
      } else if (def.id === 'copper_ore') {
        mesh = meshes.fp_crystal;
        builder = fpBuilders.crystal;
        tint = [0.90, 0.52, 0.24];
      } else if (def.id === 'quartz') {
        mesh = meshes.fp_crystal;
        builder = fpBuilders.crystal;
        tint = [0.88, 0.95, 1.0];
      } else if (def.id === 'amethyst') {
        mesh = meshes.fp_crystal;
        builder = fpBuilders.crystal;
        tint = [0.68, 0.34, 0.94];
      } else if (def.id === 'fiber') {
        mesh = meshes.fp_weed;
        builder = protoBuilders.weed;
        scale = 0.55;
      } else if (def.id === 'sprinkler') {
        mesh = meshes.fp_sprinkler;
        builder = protoBuilders.sprinkler;
        scale = 0.52;
      } else if (def.id === 'scarecrow') {
        mesh = meshes.fp_scarecrow;
        builder = protoBuilders.scarecrow;
        scale = 0.32;
      } else if (def.placeType === 'wood_fence' || def.id === 'wood_fence') {
        mesh = meshes.fp_fence;
        builder = protoBuilders.wood_fence;
        scale = 0.36;
      } else if (def.id === 'pumpkin') {
        mesh = meshes.ripe_pumpkin;
        builder = protoBuilders.ripe_pumpkin;
        scale = 0.46;
      } else if (def.id === 'corn') {
        mesh = meshes.ripe_corn;
        builder = protoBuilders.ripe_corn;
        scale = 0.42;
      } else if (def.id === 'frost_bloom') {
        mesh = meshes.ripe_frost;
        builder = protoBuilders.ripe_frost;
        scale = 0.65;
      } else if (def.id === 'coffee') {
        mesh = meshes.fp_mug;
        builder = fpBuilders.mug;
      } else if (def.id === 'berry_pie') {
        mesh = meshes.fp_pie;
        builder = fpBuilders.pie;
      } else if (def.category === 'fish') {
        mesh = meshes.fp_fish;
        builder = fpBuilders.fish;
        if (def.id === 'golden_carp') tint = [1.0, 0.84, 0.25];
        else if (def.id === 'old_boot') tint = [0.45, 0.30, 0.18];
      } else if (def.id === 'mushroom') {
        mesh = meshes.fp_mushroom;
        builder = protoBuilders.mushroom;
        scale = 0.62;
      } else if (def.id === 'glow_mushroom') {
        mesh = meshes.fp_glow_mushroom;
        builder = protoBuilders.glow_mushroom;
        scale = 0.62;
      } else if (def.id === 'golden_flower') {
        mesh = meshes.fp_flower;
        builder = protoBuilders.golden_flower;
        scale = 0.68;
      } else if (CROPS[def.id]) {
        tint = hexToRgb(CROPS[def.id].color);
      } else if (def.id === 'wild_berry') {
        tint = [0.58, 0.24, 0.78];
      } else if (def.id === 'hay') {
        mesh = meshes.fp_hay;
        builder = fpBuilders.hay;
      } else if (def.id === 'wool') {
        mesh = meshes.fp_wool;
        builder = fpBuilders.wool;
      } else if (def.id === 'truffle') {
        mesh = meshes.fp_truffle;
        builder = protoBuilders.truffle;
        scale = 1.3;
      } else if (def.category === 'fertilizer') {
        mesh = meshes.fp_sack;
        builder = fpBuilders.sack;
        tint = def.fertilizer === 'speed' ? [0.80, 0.92, 1.10] : [1.10, 1.0, 0.72];
      } else if (def.id === 'bouquet') {
        mesh = meshes.fp_bouquet;
        builder = fpBuilders.bouquet;
      } else if (def.placeType === 'building') {
        mesh = meshes.fp_kit;
        builder = fpBuilders.kit;
      }

      // Modelo do Kenney Food Kit tem prioridade (já vem com as cores certas)
      const foodMesh = meshes[`food_${def.id}`];
      if (foodMesh) {
        return { mesh: foodMesh, builder, foodId: def.id, scale: 1, tint: [1, 1, 1] };
      }
      return { mesh, builder, foodId: null, scale, tint };
    }

    function builderBounds(b) {
      if (b._bounds) return b._bounds;
      const v = b.verts;
      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      for (let i = 0; i < v.length; i += 13) {
        const x = v[i], y = v[i + 1], z = v[i + 2];
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      }
      b._bounds = minX <= maxX ? [minX, minY, minZ, maxX, maxY, maxZ] : [0, 0, 0, 0.1, 0.1, 0.1];
      return b._bounds;
    }

    const CART_CARGO_BAYS = [
      [-0.155,  0.24], [0.155,  0.24],
      [-0.155, -0.04], [0.155, -0.04],
      [-0.155, -0.31], [0.155, -0.31]
    ];
    const CART_BED_FLOOR_Y = 0.132;

    function appendCargoPiece(mb, itemId, bx, by, bz, targetFit, rotY) {
      const def = ITEMS[itemId];
      if (!def) return 0.16;
      const foodParts = FOOD_ITEM_MODELS[itemId];
      if (foodParts && FOOD_MODELS && FOOD_MODELS.models) {
        let baseFit = 0;
        let maxTop = 0;
        for (const p of foodParts) {
          baseFit = Math.max(baseFit, p.fit || 0);
          maxTop = Math.max(maxTop, (p.y || 0) + (p.fit || 0.2) * 0.72);
        }
        const scaleMul = Math.max(0.55, Math.min(1.05, targetFit / Math.max(baseFit || 0.25, 0.22)));
        appendFoodItem(mb, itemId, scaleMul, bx, by, bz, rotY);
        return Math.max(0.11, Math.min(0.24, maxTop * scaleMul));
      }
      const spec = resolveNonToolItemSpec(def);
      if (!spec || !spec.builder || !spec.builder.verts.length) return 0.16;
      const b = builderBounds(spec.builder);
      const maxD = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]) || 0.2;
      const sc = Math.min(spec.scale, targetFit / maxD);
      const cx = (b[0] + b[3]) * 0.5, cz = (b[2] + b[5]) * 0.5;
      const c = Math.cos(rotY), s = Math.sin(rotY);
      const ox = bx - (cx * c - cz * s) * sc;
      const oz = bz - (cx * s + cz * c) * sc;
      mb.appendBuilder(spec.builder, ox, by - b[1] * sc, oz, sc, rotY, { tint: spec.tint });
      return Math.max(0.11, Math.min(0.24, (b[4] - b[1]) * sc));
    }

    function cargoVisualKey(cart) {
      const cargo = cart && Array.isArray(cart.cargo) ? cart.cargo : null;
      if (!cargo) return '';
      let key = '';
      for (let i = 0; i < cargo.length; i++) {
        const s = cargo[i];
        if (!s || !s.qty) continue;
        const bucket = s.qty >= 5 ? 3 : s.qty >= 2 ? 2 : 1;
        key += `${i}:${s.id}:${bucket}:${s.quality > 0 ? 1 : 0}|`;
      }
      return key;
    }

    function syncCartCargoMesh(cart) {
      const key = cargoVisualKey(cart);
      if (key === cartCargoKey) return;
      cartCargoKey = key;
      if (cartCargoMesh) {
        if (cartCargoMesh.buf && gl.deleteBuffer) gl.deleteBuffer(cartCargoMesh.buf);
        if (vaoExt && cartCargoMesh.vao && vaoExt.deleteVertexArrayOES) vaoExt.deleteVertexArrayOES(cartCargoMesh.vao);
        if (vaoExt && cartCargoMesh.shadowVao && vaoExt.deleteVertexArrayOES) vaoExt.deleteVertexArrayOES(cartCargoMesh.shadowVao);
        cartCargoMesh = null;
      }
      if (!key) return;
      const mb = new MeshBuilder(MAT.ROUGH_WOOD);
      for (let i = 0; i < CART_CARGO_BAYS.length && i < cart.cargo.length; i++) {
        const slot = cart.cargo[i];
        if (!slot || !slot.qty) continue;
        const [bx, bz] = CART_CARGO_BAYS[i];
        const baseYaw = (i * 1.15) + 0.25;
        if (slot.qty === 1) {
          appendCargoPiece(mb, slot.id, bx, CART_BED_FLOOR_Y, bz, 0.24, baseYaw);
        } else if (slot.qty < 5) {
          appendCargoPiece(mb, slot.id, bx - 0.055, CART_BED_FLOOR_Y, bz - 0.045, 0.175, baseYaw);
          appendCargoPiece(mb, slot.id, bx + 0.055, CART_BED_FLOOR_Y, bz + 0.045, 0.175, baseYaw + 0.9);
        } else {
          const h1 = appendCargoPiece(mb, slot.id, bx - 0.055, CART_BED_FLOOR_Y, bz - 0.045, 0.175, baseYaw);
          const h2 = appendCargoPiece(mb, slot.id, bx + 0.055, CART_BED_FLOOR_Y, bz + 0.045, 0.175, baseYaw + 0.9);
          const topY = Math.min(0.32, CART_BED_FLOOR_Y + Math.min(h1, h2) * 0.72);
          appendCargoPiece(mb, slot.id, bx, topY, bz, 0.17, baseYaw + 1.8);
        }
      }
      if (mb.verts.length) cartCargoMesh = mb.build(gl);
    }

    function drawFirstPersonViewModel(activeDef, runtime, camCfg, aspect) {
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(loc.uNearFade, 0.0); // item na mão nunca some

      const vmProj = mat4Perspective(0.86, Math.max(0.5, aspect), 0.04, 8.0);
      gl.uniformMatrix4fv(loc.uViewProj, false, vmProj);
      gl.uniform3fv(loc.uCamPos, [0, 0, 0]);
      gl.uniform3fv(loc.uSunDir, [-0.36, 0.78, 0.50]);
      gl.uniform1f(loc.uUseShadow, 0.0);
      gl.uniform1f(loc.uPointStrength, 0.0);

      const walk = runtime.walkPhase || 0;
      const bobX = walk > 0 ? Math.cos(walk * 0.42) * 0.018 : 0;
      const bobY = walk > 0 ? Math.abs(Math.sin(walk * 0.42)) * 0.022 : 0;
      const idleY = Math.sin((runtime.animTick || 0) * 0.04) * 0.004;
      const swayX = camCfg.swayX || 0;
      const swayY = camCfg.swayY || 0;
      const equipDip = (runtime.equipDip || 0) * 0.24;

      const swProg = runtime.swingTimer > 0 ? Math.sin(((0.22 - runtime.swingTimer) / 0.22) * Math.PI) : 0;
      const swingPushZ = -swProg * 0.14;
      const swingDropY = -swProg * 0.07;
      const swingRotX = -swProg * 0.88;
      const swingRotY = swProg * 0.42;

      const baseX = 0.36 + bobX + swayX - swProg * 0.09;
      const baseY = -0.23 - bobY + idleY + swayY - equipDip + swingDropY;
      const baseZ = -0.56 + swingPushZ;

      // Segurando a carroça: as duas mãos esticadas para frente, firmes nos varais (o esforço do
      // empurrão as projeta um pouco e o passo pesado balança uma de cada vez)
      if (runtime.horseMounted) return;
      if (runtime.cartHeld) {
        const effort = Math.max(0, Math.min(1, runtime.cartEffort || 0));
        const heave = walk > 0 ? Math.sin(walk * 0.42) * 0.010 : 0;
        for (const side of [-1, 1]) {
          bindAttribAndDraw(
            meshes.fp_arm,
            [side * 0.34 + bobX * 0.5 + swayX, -0.19 - bobY * 0.6 + idleY + swayY + heave * side - equipDip, -0.52 - effort * 0.035],
            [0.92, 0.98, 0.92],
            -side * 0.32,
            [1, 1, 1],
            { rotX: -1.12 + effort * 0.06 }
          );
        }
        return;
      }

      if (!activeDef) {
        // Mão direita vazia estilo Minecraft no canto inferior direito
        bindAttribAndDraw(
          meshes.fp_arm,
          [baseX + 0.03, baseY - 0.03, baseZ + 0.04],
          [1.08, 1.12, 1.08],
          0.38 + swingRotY,
          [1, 1, 1],
          { rotX: -1.04 + swingRotX * 0.75 }
        );
        return;
      }

      // Antebraço segurando o item/ferramenta
      bindAttribAndDraw(
        meshes.fp_arm,
        [baseX + 0.05, baseY - 0.08, baseZ + 0.09],
        [0.96, 1.0, 0.96],
        0.34 + swingRotY * 0.6,
        [1, 1, 1],
        { rotX: -1.10 + swingRotX * 0.5 }
      );

      if (activeDef.category === 'tool') {
        const tMesh = meshes[`tool_${activeDef.toolType}`];
        if (tMesh) {
          bindAttribAndDraw(
            tMesh,
            [baseX - 0.03, baseY - 0.04, baseZ - 0.04],
            [0.76, 0.76, 0.76],
            2.65 + swingRotY,
            [1, 1, 1],
            { rotX: 0.28 - swingRotX }
          );
        }
        return;
      }

      const spec = resolveNonToolItemSpec(activeDef);
      if (spec.isSeed) {
        bindAttribAndDraw(
          spec.mesh,
          [baseX - 0.02, baseY + 0.01, baseZ - 0.02],
          [spec.scale, spec.scale, spec.scale],
          -0.42 + swingRotY,
          spec.tint,
          { rotX: 0.18 + swingRotX * 0.5 }
        );
        return;
      }

      bindAttribAndDraw(
        spec.mesh,
        [baseX - 0.03, baseY + 0.01, baseZ - 0.03],
        [spec.scale, spec.scale, spec.scale],
        -0.55 + swingRotY,
        spec.tint,
        { rotX: 0.15 + swingRotX * 0.5 }
      );
    }

    // Peças da colheita madura: { mesh, pos, tint, wind } (wind = fração do vento da cena).
    // O desenho e a mira usam a mesma lista.
    const WHITE = [1, 1, 1];
    function ripeCropParts(cropId, wx, wy, wz, bob) {
      const def = CROPS[cropId];
      if (!def) return [];
      // Colheitas com modelo do Kenney Food Kit: folhagem balançando + fruto/raiz do kit
      const kMesh = meshes[`kripe_${cropId}`];
      if (kMesh) {
        const isRoot = cropId === 'parsnip' || cropId === 'winter_root';
        const parts = [];
        if (!isRoot) parts.push({ mesh: meshes.crop_3_leaf, pos: [wx, wy + 0.03, wz], tint: WHITE, wind: 0.7 });
        parts.push({ mesh: kMesh, pos: [wx, wy + 0.02 + bob * (isRoot ? 0.3 : 0.6), wz], tint: WHITE, wind: isRoot ? 0.5 : 0 });
        return parts;
      }
      if (cropId === 'pumpkin') {
        return [{ mesh: meshes.ripe_pumpkin, pos: [wx, wy + 0.02 + bob, wz], tint: WHITE, wind: 0 }];
      }
      if (cropId === 'corn') {
        return [{ mesh: meshes.ripe_corn, pos: [wx, wy + 0.02, wz], tint: WHITE, wind: 0.7 }];
      }
      if (cropId === 'strawberry' || cropId === 'blueberry' || cropId === 'cranberry') {
        return [
          { mesh: meshes.crop_3_leaf, pos: [wx, wy + 0.03, wz], tint: WHITE, wind: 0.7 },
          { mesh: meshes.ripe_berries, pos: [wx, wy + 0.03 + bob, wz], tint: hexToRgb(def.color), wind: 0 }
        ];
      }
      if (cropId === 'parsnip' || cropId === 'winter_root') {
        return [{ mesh: meshes.ripe_root, pos: [wx, wy + 0.02 + bob * 0.5, wz], tint: hexToRgb(def.color), wind: 0.6 }];
      }
      if (cropId === 'frost_bloom') {
        return [
          { mesh: meshes.crop_3_leaf, pos: [wx, wy + 0.03, wz], tint: WHITE, wind: 0 },
          { mesh: meshes.ripe_frost, pos: [wx, wy + 0.04 + bob, wz], tint: WHITE, wind: 0 }
        ];
      }
      return [
        { mesh: meshes.crop_3_leaf, pos: [wx, wy + 0.03, wz], tint: WHITE, wind: 0.7 },
        { mesh: meshes.crop_3_fruit, pos: [wx, wy + 0.04 + bob, wz], tint: hexToRgb(def.color), wind: 0 }
      ];
    }

    function drawRipeCropBySpecies(cropId, wx, wy, wz, bob, windAmp) {
      for (const p of ripeCropParts(cropId, wx, wy, wz, bob)) {
        bindAttribAndDraw(p.mesh, p.pos, WHITE, 0, p.tint, { wind: windAmp * p.wind });
      }
    }

    // Balanço vertical da colheita madura (mesmo valor no desenho e na mira)
    function ripeCropBob(tx, ty, animTick) {
      return Math.sin(animTick * 0.08 + tx + ty) * 0.02;
    }

    function renderScene(state, runtime, camCfg) {
      const season = STATE.getSeasonName(state);
      const playerInCave = !!(WORLD.isInsideCave && WORLD.isInsideCave(state.player.x, state.player.y));
      if (builtSeason !== season || worldChunks.length === 0) {
        buildWorldGeometry(state.tiles, season);
      }
      if (WORLD.syncPlacedBuildings) WORLD.syncPlacedBuildings(state);
      ensureObjectsBatchMesh(state);
      ensureFarmBatchMesh(state);
      ensurePlacedColliders(state, season);

      const w = canvasEl.width;
      const h = canvasEl.height;
      lastWidth = runtime.viewW || w;
      lastHeight = runtime.viewH || h;

      const atm = getAtmosphereColors(state.timeMinutes, state.weather);
      const tCols = getSeasonTerrainColors(season);
      const { eye, target, focus } = computeCameraVectors(state, camCfg, runtime.walkPhase || 0);
      const windAmp = state.weather === 'rainy' ? 0.085 : 0.045;
      const uTimeVal = runtime.animTick * 0.016;
      const dirToRotY = DIR_TO_ROT_Y;
      lastAnimTick = runtime.animTick || 0;
      lastCartRuntime.cartLift = runtime.cartLift || 0;
      lastCartRuntime.cartHandBob = runtime.cartHandBob || 0;
      lastCartRuntime.horseMounted = !!runtime.horseMounted;
      const playerGroundY = getPlayerWalkHeight(state.player.x + 0.5, state.player.y + 0.5, state.tiles);
      const playerSwimming = playerGroundY < -0.2;
      const playerJumpY = camCfg.jumpY || 0;

      // Matriz ortográfica da luz solar para Shadow Mapping suave!
      const sSpan = 21.0;
      const lightEye = [
        focus[0] + atm.sunDir[0] * 38.0,
        focus[1] + atm.sunDir[1] * 38.0,
        focus[2] + atm.sunDir[2] * 38.0
      ];
      const lightProj = mat4Ortho(-sSpan, sSpan, -sSpan, sSpan, 4.0, 86.0);
      const lightView = mat4LookAt(lightEye, focus, [0, 1, 0]);
      const lightVP = mat4Multiply(lightProj, lightView);

      // PASSO 1: SHADOW MAP PASS (sombras reais suaves projetadas por construções, árvores e personagens!)
      if (shadowFBO && state.weather !== 'rainy') {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, null);
        bindVao(null);
        for (const attr of [loc.aPos, loc.aNorm, loc.aUv, loc.aColor, loc.aMat]) {
          if (attr >= 0) gl.disableVertexAttribArray(attr);
        }

        gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFBO.fbo);
        gl.viewport(0, 0, shadowFBO.size, shadowFBO.size);
        gl.clearColor(1.0, 1.0, 1.0, 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.useProgram(shadowFBO.sProg);
        gl.uniformMatrix4fv(shadowFBO.sLoc.uLightViewProj, false, lightVP);
        gl.uniform1f(shadowFBO.sLoc.uTime, uTimeVal);

        // Só os chunks dentro da caixa ortográfica da luz projetam sombra
        const lightPlanes = extractFrustumPlanes(lightVP);
        for (let ci = 0; ci < CHUNK_COUNT; ci++) {
          const wc = worldChunks[ci];
          if (wc && isMeshVisible(wc.staticMesh, lightPlanes)) bindShadowAndDraw(wc.staticMesh, shadowFBO.sLoc, [0, 0, 0]);
          const oc = objectChunks[ci];
          if (oc && isMeshVisible(oc.mesh, lightPlanes)) {
            bindShadowAndDraw(oc.mesh, shadowFBO.sLoc, [0, 0, 0], [1, 1, 1], 0, windAmp * 0.55);
          }
          const fc = fenceChunks[ci];
          if (fc && isMeshVisible(fc.mesh, lightPlanes)) bindShadowAndDraw(fc.mesh, shadowFBO.sLoc, [0, 0, 0]);
        }
        // Árvores do MegaKit: LOD1 instanciado, com o recorte das folhas (sombra no formato da copa)
        if (natureTex) {
          gl.activeTexture(gl.TEXTURE2);
          gl.bindTexture(gl.TEXTURE_2D, natureTex);
          gl.uniform1i(shadowFBO.sLoc.uCutTex, 2);
          gl.activeTexture(gl.TEXTURE0);
        }
        resetNatureCounts();
        gatherTrees(lightPlanes, focus, 34, 0);
        drawNatureShadows(shadowFBO.sLoc, windAmp * 0.55);

        for (const [, pos] of Object.entries(state.npcStates)) {
          const nl = liftAt(pos.x, pos.y);
          if (!isBoxVisible(pos.x, nl - 0.2, pos.y, pos.x + 1, nl + 1.6, pos.y + 1, lightPlanes)) continue;
          const nGy = Math.max(0, getPlayerWalkHeight(pos.x + 0.5, pos.y + 0.5, state.tiles));
          bindShadowAndDraw(meshes.char_torso, shadowFBO.sLoc, [pos.x + 0.5, nGy, pos.y + 0.5], [1, 1, 1], pos.rotY !== undefined ? pos.rotY : (dirToRotY[pos.dir] || 0));
          bindShadowAndDraw(meshes.char_head, shadowFBO.sLoc, [pos.x + 0.5, nGy, pos.y + 0.5]);
        }
        for (const h of state.helpers || []) {
          const hl = liftAt(h.x, h.y);
          if (!isBoxVisible(h.x, hl - 0.2, h.y, h.x + 1, hl + 1.6, h.y + 1, lightPlanes)) continue;
          const hGy = Math.max(0, getPlayerWalkHeight(h.x + 0.5, h.y + 0.5, state.tiles));
          bindShadowAndDraw(meshes.char_torso, shadowFBO.sLoc, [h.x + 0.5, hGy, h.y + 0.5], [1, 1, 1], h.rotY !== undefined ? h.rotY : (dirToRotY[h.dir] || 0));
          bindShadowAndDraw(meshes.char_hat, shadowFBO.sLoc, [h.x + 0.5, hGy, h.y + 0.5]);
        }
        for (const rp of (runtime && runtime.remotePlayers) || []) {
          const rl = liftAt(rp.x, rp.y);
          if (!isBoxVisible(rp.x, rl - 0.2, rp.y, rp.x + 1, rl + 1.7, rp.y + 1, lightPlanes)) continue;
          const rGy = Math.max(0, getPlayerWalkHeight(rp.x + 0.5, rp.y + 0.5, state.tiles));
          bindShadowAndDraw(meshes.char_torso, shadowFBO.sLoc, [rp.x + 0.5, rGy, rp.y + 0.5], [1, 1, 1], rp.rotY !== undefined ? rp.rotY : (dirToRotY[rp.dir] || 0));
          bindShadowAndDraw(meshes.char_hat, shadowFBO.sLoc, [rp.x + 0.5, rGy, rp.y + 0.5]);
        }
        for (const ani of Object.values(state.animalStates || {})) {
          const amesh = meshes[`animal_${ani.species}`];
          if (!amesh || ani.inside) continue;
          const al = liftAt(ani.x, ani.y);
          if (!isBoxVisible(ani.x, al - 0.3, ani.y, ani.x + 1, al + 1.4, ani.y + 1, lightPlanes)) continue;
          const ax = ani.x + 0.5, az = ani.y + 0.5;
          const atile = state.tiles[Math.round(ani.y)] && state.tiles[Math.round(ani.y)][Math.round(ani.x)];
          const agy = atile === TILES.WATER ? -0.20 : Math.max(-0.02, getTileWeightsAndHeight(ax, az, state.tiles).h);
          const gs = animalGrowth(ani);
          const hop = ani.moving ? Math.abs(Math.sin((ani.walkPhase || 0) * 4.5)) * (ani.species === 'chicken' || ani.species === 'duck' ? 0.055 : 0.024) * gs : 0;
          bindShadowAndDraw(amesh, shadowFBO.sLoc, [ax, agy + hop, az], [gs, gs, gs], ani.rotY || 0);
        }
        syncCartCargoMesh(state.cart);
        const horseShadowPose = horsePose(state, runtime.animTick, runtime.horseMounted ? playerJumpY : 0);
        if (horseShadowPose && isBoxVisible(state.horse.x - 1.2, -0.3, state.horse.y - 1.2, state.horse.x + 2.2, 2.2, state.horse.y + 2.2, lightPlanes)) {
          drawHorse3D(horseShadowPose, shadowFBO.sLoc);
        }
        const cartShadowPose = cartPose(state, runtime);
        if (cartShadowPose && isBoxVisible(state.cart.x - 1.2, -0.3, state.cart.y - 1.2, state.cart.x + 2.2, 1.2, state.cart.y + 2.2, lightPlanes)) {
          const cp = cartShadowPose;
          bindShadowAndDraw(meshes.cart_body, shadowFBO.sLoc, cp.body, WHITE, cp.rotY, 0, cp.pitch, cp.roll);
          if (cartCargoMesh && cartCargoMesh.count > 0) {
            bindShadowAndDraw(cartCargoMesh, shadowFBO.sLoc, cp.body, WHITE, cp.rotY, 0, cp.pitch, cp.roll);
          }
          bindShadowAndDraw(meshes.cart_wheel_l, shadowFBO.sLoc, cp.wheelL, WHITE, cp.rotY, 0, cp.spinL);
          bindShadowAndDraw(meshes.cart_wheel_r, shadowFBO.sLoc, cp.wheelR, WHITE, cp.rotY, 0, cp.spinR);
        }
        bindShadowAndDraw(houseUpperMesh, shadowFBO.sLoc, [0, 0, 0]);
        bindShadowAndDraw(houseRoofMesh, shadowFBO.sLoc, [0, 0, 0]);
        if (shopRoofMesh && isMeshVisible(shopRoofMesh, lightPlanes)) bindShadowAndDraw(shopRoofMesh, shadowFBO.sLoc, [0, 0, 0]);
        for (const r of buildingRoofMeshes) {
          if (r.mesh && isMeshVisible(r.mesh, lightPlanes)) bindShadowAndDraw(r.mesh, shadowFBO.sLoc, [0, 0, 0]);
        }
        if (caveRoofMesh && isMeshVisible(caveRoofMesh, lightPlanes)) bindShadowAndDraw(caveRoofMesh, shadowFBO.sLoc, [0, 0, 0]);
        if (caveMassifMesh && isMeshVisible(caveMassifMesh, lightPlanes)) bindShadowAndDraw(caveMassifMesh, shadowFBO.sLoc, [0, 0, 0]);
        for (const sp of worldSpinners) {
          bindShadowAndDraw(sp.mesh, shadowFBO.sLoc, sp.pos, sp.scale, sp.rotY, 0, 0, uTimeVal * sp.speed);
        }
        drawPlacedBuildings(state, season, lightPlanes, null, shadowFBO.sLoc);
        const pShadowY = playerGroundY + playerJumpY + (runtime.horseMounted ? 0.72 : 0);
        bindShadowAndDraw(meshes.char_torso, shadowFBO.sLoc, [state.player.x + 0.5, pShadowY, state.player.y + 0.5], [1, 1, 1], -(camCfg.yaw || 0) + Math.PI);
        bindShadowAndDraw(meshes.char_hat, shadowFBO.sLoc, [state.player.x + 0.5, pShadowY, state.player.y + 0.5]);

        bindVao(null);
        if (shadowFBO.sLoc.aPos >= 0) gl.disableVertexAttribArray(shadowFBO.sLoc.aPos);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }

      // PASSO 2: RENDERIZAÇÃO PRINCIPAL COZY FANTASY
      gl.viewport(0, 0, w, h);
      gl.clearColor(atm.horizonColor[0], atm.horizonColor[1], atm.horizonColor[2], 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      // FOV em 1ª pessoa estilo Minecraft (com leve abertura dinâmica ao correr!)
      const aspect = Math.max(0.5, w / Math.max(1, h));
      const fov = camCfg.mode === 'first' ? (1.05 + (camCfg.fovBoost || 0)) : 0.76;
      const proj = mat4Perspective(fov, aspect, 0.12, 270);
      const view = mat4LookAt(eye, target, [0, 1, 0]);
      lastViewProj = mat4Multiply(proj, view);
      lastInvViewProj = mat4Invert(lastViewProj) || lastInvViewProj;

      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      gl.uniform1i(loc.uAtlas, 0);

      if (shadowFBO && state.weather !== 'rainy') {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, shadowFBO.tex);
        gl.uniform1i(loc.uShadowMap, 1);
        gl.uniform1f(loc.uUseShadow, 1.0);
      } else {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, atlasTex);
        gl.uniform1i(loc.uShadowMap, 1);
        gl.uniform1f(loc.uUseShadow, 0.0);
      }
      // Atlas das folhas recortadas do Stylized Nature MegaKit
      if (natureTex) {
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, natureTex);
        gl.uniform1i(loc.uNature, 2);
      }
      // Panorama 360° do céu (assets/sky.png)
      if (skyTex) {
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, skyTex);
        gl.uniform1i(loc.uSkyTex, 3);
      }
      gl.activeTexture(gl.TEXTURE0);
      {
        const mins = state.timeMinutes;
        let skyDay = 1.0;
        if (mins < 470) skyDay = 0.55 + 0.45 * Math.max(0, (mins - 360) / 110);
        else if (mins >= 1010 && mins < 1185) skyDay = 1.0 - (mins - 1010) / 175;
        else if (mins >= 1185) skyDay = 0.0;
        const sunAz = Math.atan2(atm.sunDir[2], atm.sunDir[0]);
        const skyYaw = -sunAz / (Math.PI * 2) + (runtime.animTick || 0) * 0.000018;
        gl.uniform4fv(loc.uSkyParams, [
          skyTexReady ? 1.0 : 0.0,
          skyYaw,
          state.weather === 'rainy' ? 1.0 : 0.0,
          skyDay
        ]);
      }

      gl.uniformMatrix4fv(loc.uViewProj, false, lastViewProj);
      gl.uniformMatrix4fv(loc.uLightViewProj, false, lightVP);
      gl.uniform3fv(loc.uCamPos, eye);
      gl.uniform1f(loc.uNearFade, 1.0);
      {
        const WF = WORLD.WATERFALL;
        gl.uniform3fv(loc.uFallFoam, [(WF.x0 + WF.x1) / 2, WF.baseZ + 0.35, 1.9]);
      }
      gl.uniform4fv(loc.uNearTrees, findNearTreesForCamera(state, eye));
      gl.uniform3fv(loc.uSunDir, atm.sunDir);
      // Dentro da caverna: pouca luz de fora, o brilho violeta dos cristais manda
      const caveDim = playerInCave ? 0.26 : 1;
      gl.uniform3fv(loc.uSunColor, playerInCave ? atm.sunColor.map((c) => c * 0.22) : atm.sunColor);
      gl.uniform3fv(loc.uSkyAmbient, playerInCave ? atm.skyAmbient.map((c) => c * caveDim) : atm.skyAmbient);
      gl.uniform3fv(loc.uGroundAmbient, playerInCave ? atm.groundAmbient.map((c) => c * caveDim * 1.2) : atm.groundAmbient);
      gl.uniform3fv(loc.uHorizonColor, atm.horizonColor);
      gl.uniform3fv(loc.uZenithColor, atm.zenithColor);
      gl.uniform3fv(loc.uFogColor, atm.horizonColor);
      gl.uniform3fv(loc.uMatOverride, [0, 0.8, 0.0]);
      gl.uniform3fv(loc.uGrassColorA, tCols.grassA);
      gl.uniform3fv(loc.uGrassColorB, tCols.grassB);
      gl.uniform3fv(loc.uDirtColorA, tCols.dirtA);
      gl.uniform3fv(loc.uDirtColorB, tCols.dirtB);
      // Distância de renderização escolhida no menu de pausa: a névoa fecha nela e nada além vai para a GPU
      const FOG_FAR = Math.max(30, Math.min(140, Number(runtime.renderDistance) || 104));
      const FOG_NEAR = FOG_FAR * (30 / 104);
      gl.uniform1f(loc.uFogNear, FOG_NEAR);
      gl.uniform1f(loc.uFogFar, FOG_FAR);
      gl.uniform1f(loc.uTime, uTimeVal);
      // Dentro de casa, da Vendinha ou de qualquer construção rural as lanternas internas ficam acesas mesmo de dia
      const insideBld = WORLD.getInsideBuilding ? WORLD.getInsideBuilding(state.player.x, state.player.y) : null;
      const insideHouse =
        WORLD.isInsideHouse(state.player.x, state.player.y) ||
        (WORLD.isInsideShop && WORLD.isInsideShop(state.player.x, state.player.y)) ||
        !!insideBld;
      gl.uniform1f(loc.uPointStrength, playerInCave ? 0.55 : insideHouse ? Math.max(atm.pointStrength, 0.8) : atm.pointStrength);
      gl.uniform3fv(loc.uPointColor, playerInCave ? [0.58, 0.42, 1.0] : [1.0, 0.73, 0.36]);

      // Os 6 lampiões mais próximos do foco da câmera iluminam a noite do mundo aberto
      const fireOn = !state.house || state.house.fireOn !== false;
      let baseLights = placedLamps.length ? worldLights.concat(placedLamps) : worldLights;
      if (insideBld && insideBld.placed && WORLD.getBuildingInterior && WORLD.buildingLocalToWorld) {
        const bSpec = WORLD.getBuildingInterior(insideBld);
        const lList = bSpec ? (bSpec.lights && bSpec.lights.length ? bSpec.lights : (bSpec.light ? [bSpec.light] : [])) : [];
        const bLights = [];
        for (const lt of lList) {
          const [blx, blz] = WORLD.buildingLocalToWorld(insideBld, lt.x, lt.z);
          bLights.push([blx, placedBuildingBaseY(insideBld, state.tiles) + lt.y * insideBld.scale, blz]);
        }
        if (bLights.length) baseLights = baseLights.concat(bLights);
      }
      // Na caverna, quem ilumina são os cristais e cogumelos (só lá dentro: a luz não atravessa a pedra)
      if (playerInCave) {
        baseLights = [];
        for (const [cx2, cy2] of (WORLD.CAVE_CRYSTAL_SPOTS || []).concat(WORLD.CAVE_MUSHROOM_SPOTS || [])) {
          const o = state.objects[`${cx2},${cy2}`];
          if (o) baseLights.push([cx2 + 0.5, o.type === 'crystal' ? 0.7 : 0.35, cy2 + 0.5]);
        }
        baseLights.push([state.player.x + 0.5, 1.6, state.player.y + 0.5]); // um pouco de luz em volta de você
      }
      const sceneLights = fireOn ? baseLights.concat([[VX + 7.5, 0.95, VY + 1.4]]) : baseLights;
      const nearLights = sceneLights
        .map((l) => [l, (l[0] - focus[0]) ** 2 + (l[2] - focus[2]) ** 2])
        .sort((a, b) => a[1] - b[1])
        .slice(0, 6);
      const lightPts = new Float32Array(18);
      for (let i = 0; i < 6; i++) {
        const l = nearLights[i] ? nearLights[i][0] : [focus[0], -50, focus[2]];
        lightPts[i * 3] = l[0];
        lightPts[i * 3 + 1] = l[1];
        lightPts[i * 3 + 2] = l[2];
      }
      gl.uniform3fv(loc.uPointPos, lightPts);

      // 1. Domo de Céu 360° (textura sky.png + ciclo dia/noite) + Estrelas + Sol/Lua
      gl.depthMask(false);
      bindAttribAndDraw(skyDomeMesh, [eye[0], eye[1], eye[2]], [1, 1, 1], 0, [1, 1, 1], { isSky: true });
      if (atm.starAlpha > 0.02) {
        bindAttribAndDraw(starFieldMesh, [eye[0], eye[1], eye[2]], [1, 1, 1], runtime.animTick * 0.0002, [1, 1, 1], {
          unlit: true,
          alpha: atm.starAlpha
        });
      }

      // Sol, lua e nuvens acompanham a câmera (céu infinito em qualquer canto do mapa)
      const cx = eye[0], cz = eye[2];
      if (state.timeMinutes <= 1185) {
        const sunPos = [
          cx + atm.sunDir[0] * 84,
          Math.max(7, atm.sunDir[1] * 84),
          cz + atm.sunDir[2] * 84
        ];
        if (!skyTexReady) {
          bindAttribAndDraw(meshes.sphere, sunPos, [3.4, 3.4, 3.4], 0, [1.0, 0.96, 0.76], { unlit: true });
          bindAttribAndDraw(meshes.sphere, sunPos, [6.4, 6.4, 6.4], 0, atm.sunColor, { unlit: true, alpha: 0.24 });
        } else if (state.weather !== 'rainy') {
          bindAttribAndDraw(meshes.sphere, sunPos, [4.6, 4.6, 4.6], 0, atm.sunColor, { unlit: true, alpha: 0.16 });
        }
      } else {
        const moonPos = [cx - 38, 46, cz - 36];
        bindAttribAndDraw(meshes.sphere, moonPos, [2.5, 2.5, 2.5], 0, [0.95, 0.97, 1.0], { unlit: true });
        bindAttribAndDraw(meshes.sphere, moonPos, [4.8, 4.8, 4.8], 0, [0.65, 0.78, 1.0], { unlit: true, alpha: 0.2 });
      }
      gl.depthMask(true);

      // Nuvens procedurais 3D (fallback quando a textura panorâmica sky.png ainda não carregou)
      if (!skyTexReady) {
        const cloudT = runtime.animTick * 0.01;
        const cloudTint = state.timeMinutes >= 1185
          ? [0.22, 0.28, 0.44]
          : state.timeMinutes >= 1010
            ? [1.0, 0.80, 0.66]
            : state.weather === 'rainy'
              ? [0.58, 0.63, 0.7]
              : [0.99, 0.98, 0.96];
        const cloudCount = state.weather === 'rainy' ? 16 : 12;
        for (let i = 0; i < cloudCount; i++) {
          const ang = (i / cloudCount) * Math.PI * 2 + cloudT * (0.028 + (i % 3) * 0.007);
          const dist = 32 + (i % 4) * 11;
          const clX = cx + Math.cos(ang) * dist;
          const clZ = cz + Math.sin(ang) * dist;
          const clY = 19 + (i % 3) * 3.4;
          const s = 0.9 + (i % 3) * 0.32;
          bindAttribAndDraw(cloudClusterMesh, [clX, clY, clZ], [s, s, s], ang, cloudTint, { unlit: true, alpha: 0.90 });
        }
      }

      // 2. Horizonte 360°, Terreno Contínuo + Arquitetura Medieval, Grama/Flores densas, Floresta Batched e Água
      const viewPlanes = extractFrustumPlanes(lastViewProj);
      const CULL_DIST = FOG_FAR + 8;
      bindAttribAndDraw(meadowMesh, [0, 0, 0]);
      // Montanhas e colinas distantes com névoa atmosférica mais longa
      gl.uniform1f(loc.uFogNear, 70.0);
      gl.uniform1f(loc.uFogFar, 250.0);
      bindAttribAndDraw(horizonMesh, [0, 0, 0]);
      gl.uniform1f(loc.uFogNear, FOG_NEAR);
      gl.uniform1f(loc.uFogFar, FOG_FAR);

      const visibleChunks = [];
      for (let ci = 0; ci < CHUNK_COUNT; ci++) {
        const wc = worldChunks[ci];
        const oc = objectChunks[ci];
        visibleChunks.push({
          stat: wc && isMeshVisible(wc.staticMesh, viewPlanes, eye, CULL_DIST) ? wc.staticMesh : null,
          fol: wc && isMeshVisible(wc.foliageMesh, viewPlanes, eye, CULL_DIST) ? wc.foliageMesh : null,
          wat: wc && isMeshVisible(wc.waterMesh, viewPlanes, eye, CULL_DIST) ? wc.waterMesh : null,
          obj: oc && isMeshVisible(oc.mesh, viewPlanes, eye, CULL_DIST) ? oc.mesh : null,
          fence: fenceChunks[ci] && isMeshVisible(fenceChunks[ci].mesh, viewPlanes, eye, CULL_DIST) ? fenceChunks[ci].mesh : null,
          farm: farmChunks[ci] && isMeshVisible(farmChunks[ci].mesh, viewPlanes, eye, CULL_DIST) ? farmChunks[ci].mesh : null
        });
      }
      for (const vc of visibleChunks) if (vc.stat) bindAttribAndDraw(vc.stat, [0, 0, 0]);
      const cutawayBldId = insideBld && camCfg.mode !== 'first' ? insideBld.id : null;
      drawPlacedBuildings(state, season, viewPlanes, eye, null, CULL_DIST, cutawayBldId);
      for (const r of buildingRoofMeshes) {
        if (r.building && cutawayBldId === r.building.id) continue;
        if (r.mesh && isMeshVisible(r.mesh, viewPlanes, eye, CULL_DIST)) bindAttribAndDraw(r.mesh, [0, 0, 0]);
      }
      for (const sp of worldSpinners) {
        if (Math.hypot(sp.pos[0] - eye[0], sp.pos[2] - eye[2]) <= CULL_DIST) {
          bindAttribAndDraw(sp.mesh, sp.pos, sp.scale, sp.rotY, [1, 1, 1], { rotZ: uTimeVal * sp.speed });
        }
      }
      // Casa: em 3ª pessoa com o jogador dentro, telhado e metade de cima das paredes somem (vista em corte)
      // Caverna em 3ª pessoa: sem teto e com o rochedo baixinho (vista em corte, como a casa)
      const caveCutaway = playerInCave && camCfg.mode !== 'first';
      if (!caveCutaway && caveRoofMesh && isMeshVisible(caveRoofMesh, viewPlanes, eye, CULL_DIST)) bindAttribAndDraw(caveRoofMesh, [0, 0, 0]);
      if (caveMassifMesh && isMeshVisible(caveMassifMesh, viewPlanes, eye, CULL_DIST)) {
        bindAttribAndDraw(caveMassifMesh, [0, 0, 0], caveCutaway ? [1, 0.3, 1] : [1, 1, 1]);
      }
      const houseCutaway = WORLD.isInsideHouse(state.player.x, state.player.y) && camCfg.mode !== 'first';
      if (!houseCutaway) {
        if (isMeshVisible(houseUpperMesh, viewPlanes, eye, CULL_DIST)) bindAttribAndDraw(houseUpperMesh, [0, 0, 0]);
        if (isMeshVisible(houseRoofMesh, viewPlanes, eye, CULL_DIST)) bindAttribAndDraw(houseRoofMesh, [0, 0, 0]);
      }
      const shopCutaway = WORLD.isInsideShop && WORLD.isInsideShop(state.player.x, state.player.y) && camCfg.mode !== 'first';
      if (!shopCutaway && shopRoofMesh && isMeshVisible(shopRoofMesh, viewPlanes, eye, CULL_DIST)) {
        bindAttribAndDraw(shopRoofMesh, [0, 0, 0]);
      }
      // Fogo da lareira (chamas tremeluzentes)
      if (fireOn && Math.hypot(eye[0] - (VX + 7.5), eye[2] - (VY + 1.1)) < 40) {
        const ft = runtime.animTick * 0.18;
        const fx = VX + 7.5, fz = VY + 1.12, fy = HOUSE_FLOOR_Y + 0.12;
        const flick = (k) => 0.85 + Math.sin(ft * (1.3 + k * 0.4) + k * 2.1) * 0.15;
        bindAttribAndDraw(meshes.sphere, [fx, fy + 0.1, fz], [0.2 * flick(0), 0.16 * flick(1), 0.08], 0, [1.0, 0.55, 0.16], { unlit: true, alpha: 0.95 });
        bindAttribAndDraw(meshes.sphere, [fx - 0.08, fy + 0.16, fz + 0.01], [0.08, 0.16 * flick(2), 0.06], 0, [1.0, 0.78, 0.30], { unlit: true, alpha: 0.9 });
        bindAttribAndDraw(meshes.sphere, [fx + 0.09, fy + 0.14, fz + 0.01], [0.07, 0.13 * flick(3), 0.05], 0, [1.0, 0.86, 0.42], { unlit: true, alpha: 0.9 });
      }
      for (const vc of visibleChunks) {
        if (vc.fol) bindAttribAndDraw(vc.fol, [0, 0, 0], [1, 1, 1], 0, [1, 1, 1], { wind: windAmp });
      }

      const treeTint = season === 'Outono'
        ? [1.32, 0.72, 0.36]
        : season === 'Inverno'
          ? [0.88, 0.97, 1.14]
          : [1.0, 1.02, 0.96];
      for (const vc of visibleChunks) {
        if (vc.obj) bindAttribAndDraw(vc.obj, [0, 0, 0], [1, 1, 1], 0, treeTint, { wind: windAmp * 0.55 });
      }
      // Árvores do MegaKit instanciadas: modelo completo perto da câmera, LOD1 leve longe (segue a distância de renderização)
      const lodNear = Math.max(12, Math.min(26, FOG_FAR * 0.25));
      resetNatureCounts();
      runtime.treesDrawn = gatherTrees(viewPlanes, eye, CULL_DIST, lodNear);
      drawNatureInstances(windAmp * 0.55, treeTint);
      // Vegetação rasteira do MegaKit (samambaias, arbustos, flores, trevos, capim, cogumelos, seixos):
      // só perto da câmera (some aos poucos na distância, sem "estourar" na tela)
      ensureGroundCover(state, season);
      runtime.plantsDrawn = 0;
      if (instExt) { // sem instancing (GPU muito antiga) fica só o capim do terreno, para não pesar
        resetNatureCounts();
        runtime.plantsDrawn = gatherGround(viewPlanes, eye, Math.max(18, Math.min(50, FOG_FAR * 0.5)));
        drawNatureInstances(windAmp, [1, 1, 1]);
      }
      // Vagalumes 3D (modelo da Tripo AI) voando à noite
      runtime.firefliesDrawn = drawFireflies(runtime.fireflies, viewPlanes, eye, Math.min(CULL_DIST, 40));
      for (const vc of visibleChunks) if (vc.fence) bindAttribAndDraw(vc.fence, [0, 0, 0]);
      for (const vc of visibleChunks) {
        if (vc.farm) bindAttribAndDraw(vc.farm, [0, 0, 0], [1, 1, 1], 0, [1, 1, 1], { wind: windAmp * 0.8 });
      }
      for (const vc of visibleChunks) {
        if (vc.wat) bindAttribAndDraw(vc.wat, [0, 0, 0], [1, 1, 1], 0, [1, 1, 1], { isWater: true, alpha: 1.0 });
      }

      // 2c. Bandeirinha da caixa de correio: de pé quando tem carta nova (desce devagar depois de ler)
      if (WORLD.MAILBOX_POS && meshes.mailbox_flag) {
        const mp = WORLD.MAILBOX_POS;
        const want = STATE && STATE.getUnreadMailCount && STATE.getUnreadMailCount(state) > 0 ? 0 : -Math.PI / 2;
        mailFlagAngle += (want - mailFlagAngle) * 0.12;
        const hx = mp.x + 0.5 + MAILBOX_FLAG_HINGE[0], hz = mp.y + 0.5 + MAILBOX_FLAG_HINGE[2];
        if (isBoxVisible(hx - 0.4, 0.6, hz - 0.4, hx + 0.4, 1.5, hz + 0.4, viewPlanes, eye, CULL_DIST)) {
          bindAttribAndDraw(meshes.mailbox_flag, [hx, MAILBOX_FLAG_HINGE[1], hz], [1, 1, 1], 0, WHITE, { rotZ: mailFlagAngle });
        }
      }

      // 3. Canteiros e plantas em crescimento vêm do lote por chunk; só as colheitas maduras balançam individualmente
      for (const k in state.tilled) {
        const plot = state.tilled[k];
        if (!plot.crop || !plot.crop.ready || !CROPS[plot.crop.id]) continue;
        const [tx, ty] = parseKey(k);
        const cl = liftAt(tx, ty);
        if (!isBoxVisible(tx, cl - 0.2, ty, tx + 1, cl + 1.4, ty + 1, viewPlanes, eye, CULL_DIST)) continue;
        const wx = tx + 0.5;
        const wz = ty + 0.5;
        const wy = getTileWeightsAndHeight(wx, wz, state.tiles).h;
        drawRipeCropBySpecies(plot.crop.id, wx, wy, wz, ripeCropBob(tx, ty, runtime.animTick), windAmp);
      }

      // 4. Contorno do alvo (estilo Minecraft): caixa justa do modelo mirado = a mesma área que a mira testa
      if (runtime.targetTile3D) {
        if (runtime.targetTile3D.box) {
          drawSelectionBox(runtime.targetTile3D.box);
        } else {
          // Chão/água: quadrado do tile
          const mx = runtime.targetTile3D.x + 0.5;
          const mz = runtime.targetTile3D.y + 0.5;
          const tTarget = state.tiles[runtime.targetTile3D.y] && state.tiles[runtime.targetTile3D.y][runtime.targetTile3D.x];
          const my = (tTarget === TILES.HOUSE_FLOOR || tTarget === TILES.DOOR || DATA.FURNITURE_TILES.has(tTarget))
            ? HOUSE_FLOOR_Y
            : Math.max(-0.14, getTileWeightsAndHeight(mx, mz, state.tiles).h);
          bindAttribAndDraw(meshes.selector, [mx, my + 0.015, mz], [1, 1, 1], 0, [1, 1, 1], { unlit: true, alpha: 0.62 });
        }
        // Regador de Cobre: marca em azul os outros canteiros da área 3x3 que serão regados
        const heldSlot = state.inventory[state.selectedSlot];
        if (heldSlot && heldSlot.id === 'watering_can') {
          const tgt = runtime.targetTile3D;
          for (const pos of STATE.getWateringArea(state, tgt.x, tgt.y)) {
            if ((pos.x === tgt.x && pos.y === tgt.y) || !state.tilled[`${pos.x},${pos.y}`]) continue;
            const ax = pos.x + 0.5;
            const az = pos.y + 0.5;
            const ay = Math.max(-0.14, getTileWeightsAndHeight(ax, az, state.tiles).h);
            bindAttribAndDraw(meshes.selector, [ax, ay + 0.015, az], [1, 1, 1], 0, [0.45, 0.8, 1], { unlit: true, alpha: 0.45 });
          }
        }
        // Aspersor: na mão (ou mirando um já instalado) mostra em azul a área 3x3 que ele rega toda manhã.
        // Forte = canteiro arado (vai ser regado), fraco = chão sem arar. São só 8 quads com malha já existente.
        const tgtS = runtime.targetTile3D;
        if (meshes.tile_fill && STATE.getSprinklerArea &&
            ((heldSlot && heldSlot.id === 'sprinkler') || tgtS.kind === 'sprinkler')) {
          gl.depthMask(false);
          for (const pos of STATE.getSprinklerArea(tgtS.x, tgtS.y)) {
            const row = state.tiles[pos.y];
            if (!row || row[pos.x] === undefined) continue;
            const tilled = !!state.tilled[`${pos.x},${pos.y}`];
            const ax = pos.x + 0.5, az = pos.y + 0.5;
            const ay = Math.max(-0.14, getTileWeightsAndHeight(ax, az, state.tiles).h);
            // Acima da leira do canteiro (topo ~0.105) para não sumir dentro dela
            bindAttribAndDraw(meshes.tile_fill, [ax, ay + (tilled ? 0.12 : 0.02), az], [1, 1, 1], 0,
              tilled ? [0.30, 0.72, 1.0] : [0.50, 0.76, 1.0], { unlit: true, alpha: tilled ? 0.5 : 0.3 });
          }
          gl.depthMask(true);
        }
      }

      // 4b. Prévia da construção com o kit na mão: pegada no chão + modelo translúcido (verde = cabe, vermelho = não)
      const bp = runtime.buildPreview;
      if (bp && bp.footprint && meshes.tile_fill) {
        const okCol = [0.40, 0.95, 0.45], badCol = [1.0, 0.34, 0.28];
        gl.depthMask(false);
        for (const t of bp.tiles || []) {
          const ax = t.x + 0.5, az = t.y + 0.5;
          const ay = Math.max(-0.14, getTileWeightsAndHeight(ax, az, state.tiles).h);
          bindAttribAndDraw(meshes.tile_fill, [ax, ay + 0.02, az], [1, 1, 1], 0, t.ok ? okCol : badCol, { unlit: true, alpha: 0.38 });
        }
        if (bp.door) {
          const ax = bp.door.x + 0.5, az = bp.door.y + 0.5;
          const ay = Math.max(-0.14, getTileWeightsAndHeight(ax, az, state.tiles).h);
          bindAttribAndDraw(meshes.tile_fill, [ax, ay + 0.02, az], [1, 1, 1], 0, bp.doorBlocked ? badCol : [1.0, 0.86, 0.30], { unlit: true, alpha: 0.45 });
        }
        const ghost = placedBuildingMesh(bp.model, season);
        if (ghost) {
          const gy = Math.max(-0.02, getTileWeightsAndHeight(bp.x, bp.z, state.tiles).h) - 0.03;
          bindAttribAndDraw(ghost, [bp.x, gy, bp.z], [bp.scale, bp.scale, bp.scale], bp.rotY || 0, bp.ok ? [0.75, 1.25, 0.8] : [1.35, 0.62, 0.55], { alpha: 0.42 });
        }
        gl.depthMask(true);
      }

      // 5. Personagens 3D sobre o relevo suave do terreno
      const activeSlot = state.inventory[state.selectedSlot];
      const activeDef = activeSlot ? ITEMS[activeSlot.id] : null;
      const heldToolKey = (activeDef && activeDef.category === 'tool') ? `tool_${activeDef.toolType}` : null;

      for (const [id, pos] of Object.entries(state.npcStates)) {
        const npc = NPCS[id];
        if (!npc) continue;
        const nl = liftAt(pos.x, pos.y);
        if (!isBoxVisible(pos.x, nl - 0.2, pos.y, pos.x + 1, nl + 1.7, pos.y + 1, viewPlanes, eye, CULL_DIST)) continue;
        const nx = pos.x + 0.5, nz = pos.y + 0.5;
        const ny = getPlayerWalkHeight(nx, nz, state.tiles);
        drawCharacter3D(nx, Math.max(0, ny), nz, pos.rotY !== undefined ? pos.rotY : (dirToRotY[pos.dir] || 0), pos.moving ? (pos.walkPhase || 0) : 0, 0, {
          shirt: hexToRgb(npc.shirtColor),
          hair: hexToRgb(npc.hairColor),
          hasHat: false,
          hasPack: false,
          toolMesh: null
        });
      }

      // 5-bis. Fazendeiros contratados (chapéu de palha + foice/sementes conforme a tarefa)
      for (const h of state.helpers || []) {
        const hl = liftAt(h.x, h.y);
        if (!isBoxVisible(h.x, hl - 0.2, h.y, h.x + 1, hl + 1.7, h.y + 1, viewPlanes, eye, CULL_DIST)) continue;
        const hx = h.x + 0.5, hz = h.y + 0.5;
        const hy = getPlayerWalkHeight(hx, hz, state.tiles);
        const toolMesh = h.taskKind === 'harvest'
          ? (meshes.tool_scythe || meshes.tool_hoe || null)
          : h.taskKind === 'plant'
            ? (meshes.fp_seed_bag || null)
            : null;
        drawCharacter3D(hx, Math.max(0, hy), hz, h.rotY !== undefined ? h.rotY : (dirToRotY[h.dir] || 0), h.moving ? (h.walkPhase || 0) : 0, h.swingTimer || 0, {
          shirt: hexToRgb(h.shirtColor || '#4b8646'),
          hair: hexToRgb(h.hairColor || '#5c3b1e'),
          hasHat: true,
          hasPack: false,
          toolMesh
        });
      }

      // 5-ter. Jogadores remotos conectados na mesma fazenda (Multijogador Firebase)
      for (const rp of (runtime && runtime.remotePlayers) || []) {
        const rl = liftAt(rp.x, rp.y);
        if (!isBoxVisible(rp.x, rl - 0.2, rp.y, rp.x + 1, rl + 1.8, rp.y + 1, viewPlanes, eye, CULL_DIST)) continue;
        const rx = rp.x + 0.5, rz = rp.y + 0.5;
        const ry = Math.max(0, getPlayerWalkHeight(rx, rz, state.tiles)) + (rp.ridingHorse ? 0.55 : 0);
        const heldDef = rp.heldItem ? ITEMS[rp.heldItem] : null;
        const rpToolMesh = (heldDef && heldDef.category === 'tool')
          ? (meshes[`tool_${heldDef.toolType}`] || null)
          : (heldDef && heldDef.category === 'seed')
            ? (meshes.fp_seed_bag || null)
            : null;
        drawCharacter3D(rx, ry, rz, rp.rotY !== undefined ? rp.rotY : (dirToRotY[rp.dir] || 0), rp.moving ? (rp.walkPhase || 0) : 0, rp.swingTimer || 0, {
          shirt: hexToRgb(rp.shirtColor || '#3c77b8'),
          hair: hexToRgb(rp.hairColor || '#5e391b'),
          hasHat: true,
          hasPack: true,
          toolMesh: rpToolMesh
        });
      }

      // 5a. Animais da Fazenda (FarmAnimals_v1) — animais abrigados aparecem dentro das baias (visíveis pelas portas/janelas abertas!)
      let aniIdx = 0;
      const indoorCounts = new Map();
      const placedByUid = new Map();
      if (WORLD.getPlacedBuildings) {
        for (const pb of WORLD.getPlacedBuildings()) placedByUid.set(pb.uid, pb);
      }
      for (const ani of Object.values(state.animalStates || {})) {
        const amesh = meshes[`animal_${ani.species}`];
        if (!amesh) {
          aniIdx++;
          continue;
        }
        if (ani.inside) {
          const homeBld = ani.buildingId ? placedByUid.get(ani.buildingId) : null;
          if (homeBld && WORLD.getBuildingInterior && WORLD.buildingLocalToWorld) {
            const bSpec = WORLD.getBuildingInterior(homeBld);
            const seeInside = bSpec && (bSpec.customBarn || (insideBld && insideBld.uid === homeBld.uid));
            if (seeInside && Math.hypot(homeBld.x - eye[0], homeBld.z - eye[2]) <= Math.min(CULL_DIST, 42)) {
              const slotIdx = indoorCounts.get(homeBld.uid) || 0;
              indoorCounts.set(homeBld.uid, slotIdx + 1);
              let lx = 0, lz = 0, rotOff = 0;
              if (bSpec.stalls && bSpec.stalls.length) {
                const st = bSpec.stalls[slotIdx % bSpec.stalls.length];
                lx = st.x;
                lz = st.z;
                rotOff = st.rotY || 0;
              } else if (bSpec.room) {
                const r = bSpec.room;
                const cols = 2;
                const col = slotIdx % cols;
                const row = Math.floor(slotIdx / cols);
                lx = r.x0 + 0.35 + ((r.x1 - r.x0 - 0.70) * col);
                lz = r.z0 + 0.45 + Math.min(r.z1 - r.z0 - 0.90, row * 0.72);
                rotOff = col % 2 ? -0.4 : 0.4;
              }
              const [wx, wz] = WORLD.buildingLocalToWorld(homeBld, lx, lz);
              const gy = placedBuildingBaseY(homeBld, state.tiles) + (bSpec.floorY || 0.05) * homeBld.scale;
              const gs = animalGrowth(ani) * (homeBld.ranchType === 'coop' ? 0.85 : 0.96);
              const breathe = Math.sin(runtime.animTick * 0.05 + aniIdx * 1.3) * 0.02;
              bindAttribAndDraw(amesh, [wx, gy, wz], [gs, gs * (1 + breathe), gs], (homeBld.rotY || 0) + rotOff, WHITE);
            }
          }
          aniIdx++;
          continue;
        }
        const al = liftAt(ani.x, ani.y);
        if (!isBoxVisible(ani.x, al - 0.3, ani.y, ani.x + 1, al + 1.4, ani.y + 1, viewPlanes, eye, CULL_DIST)) {
          aniIdx++;
          continue;
        }
        const pose = animalPose(state, ani, aniIdx, runtime.animTick);
        bindAttribAndDraw(amesh, [pose.x, pose.y, pose.z], [pose.scale, pose.scale, pose.scale], pose.rotY, WHITE, { rotX: pose.rotX });
        aniIdx++;
      }

      // 5a'. Cavalo montável (articulado, fiel às imagens multiview) + Carroça de mão (e arreio quando atrelada)
      const hpose = horsePose(state, runtime.animTick, runtime.horseMounted ? playerJumpY : 0);
      if (hpose && isBoxVisible(state.horse.x - 1.2, -0.3, state.horse.y - 1.2, state.horse.x + 2.2, 2.3, state.horse.y + 2.2, viewPlanes, eye, CULL_DIST)) {
        drawHorse3D(hpose, null);
      }

      syncCartCargoMesh(state.cart);
      const cpose = cartPose(state, runtime);
      if (cpose && isBoxVisible(state.cart.x - 1.2, -0.3, state.cart.y - 1.2, state.cart.x + 2.2, 1.2, state.cart.y + 2.2, viewPlanes, eye, CULL_DIST)) {
        bindAttribAndDraw(meshes.cart_body, cpose.body, WHITE, cpose.rotY, WHITE, { rotX: cpose.pitch, rotZ: cpose.roll });
        if (cartCargoMesh && cartCargoMesh.count > 0) {
          bindAttribAndDraw(cartCargoMesh, cpose.body, WHITE, cpose.rotY, WHITE, { rotX: cpose.pitch, rotZ: cpose.roll });
        }
        bindAttribAndDraw(meshes.cart_wheel_l, cpose.wheelL, WHITE, cpose.rotY, WHITE, { rotX: cpose.spinL });
        bindAttribAndDraw(meshes.cart_wheel_r, cpose.wheelR, WHITE, cpose.rotY, WHITE, { rotX: cpose.spinR });
        if (hpose && state.horse && state.horse.hitched) {
          drawHorseHarness(hpose, cpose);
        }
      }

      if (camCfg.mode !== 'first' && !camCfg.hidePlayer) {
        const px = state.player.x + 0.5, pz = state.player.y + 0.5;
        const mounted = !!(runtime.horseMounted && hpose);
        // Segurando a carroça: de frente para a caçamba; montado no cavalo: sentado na sela segurando as rédeas
        const holdingCart = !mounted && !!(runtime.cartHeld && state.cart);
        const charY = mounted ? hpose.seatY : (playerGroundY + playerJumpY);
        const charRot = mounted ? hpose.rotY : (holdingCart ? state.cart.rot + Math.PI : (dirToRotY[state.player.dir] || 0));
        drawCharacter3D(
          mounted ? hpose.seatX : px,
          charY,
          mounted ? hpose.seatZ : pz,
          charRot,
          mounted ? 0 : runtime.walkPhase,
          holdingCart || mounted ? 0 : runtime.swingTimer,
          {
            shirt: hexToRgb((state.player && state.player.shirtColor) || '#c94c38'),
            hair: hexToRgb('#4e2e14'),
            hasHat: true,
            hasPack: true,
            armsForward: holdingCart || mounted,
            toolMesh: heldToolKey && !holdingCart && !mounted ? meshes[heldToolKey] : null
          }
        );
      }

      // 5b. Ondinhas em volta do jogador enquanto nada
      if (playerSwimming) {
        const rpx = state.player.x + 0.5, rpz = state.player.y + 0.5;
        const pulse = 1 + Math.sin(runtime.animTick * 0.09) * 0.07;
        bindAttribAndDraw(meshes.ripple, [rpx, -0.112, rpz], [pulse, 1, pulse], 0, [1, 1, 1], { unlit: true, alpha: 0.42 });
        const grow = (runtime.animTick * 0.012) % 1;
        bindAttribAndDraw(meshes.ripple, [rpx, -0.114, rpz], [1.2 + grow * 1.6, 1, 1.2 + grow * 1.6], 0, [1, 1, 1], { unlit: true, alpha: 0.32 * (1 - grow) });
      }

      // 6. Bóia de pesca e Partículas Ambientais 3D
      if (runtime.fishing) {
        const fx = runtime.fishing.tileX + 0.5;
        const fz = runtime.fishing.tileY + 0.5;
        const fy = -0.1 + Math.sin(runtime.animTick * 0.2) * 0.04;
        const col = runtime.fishing.phase === 'catching' ? [1, 0.9, 0.2] : [0.95, 0.28, 0.2];
        bindAttribAndDraw(meshes.sphere, [fx, fy, fz], [0.09, 0.09, 0.09], 0, col, { unlit: true });
      }

      drawParticlesBatched(runtime.particles3D);

      // 7. Viewmodel em 1ª Pessoa (Braço Direito + Item Equipado em espaço de câmera sem clipar em paredes!)
      if (camCfg.mode === 'first') {
        drawFirstPersonViewModel(activeDef, runtime, camCfg, aspect);
      }
      bindVao(null);
    }

    // 12 arestas finas em volta da caixa [minX, minY, minZ, maxX, maxY, maxZ]
    const SELECTION_EDGE_OPTS = { unlit: true, alpha: 0.6 };
    function drawSelectionBox(b) {
      const pad = 0.012, th = 0.022;
      const x0 = b[0] - pad, y0 = b[1] - pad, z0 = b[2] - pad;
      const x1 = b[3] + pad, y1 = b[4] + pad, z1 = b[5] + pad;
      const cx = (x0 + x1) * 0.5, cy = (y0 + y1) * 0.5, cz = (z0 + z1) * 0.5;
      const sx = x1 - x0 + th, sy = y1 - y0 + th, sz = z1 - z0 + th;
      const edge = meshes.selector_edge;
      for (const y of [y0, y1]) {
        for (const z of [z0, z1]) bindAttribAndDraw(edge, [cx, y, z], [sx, th, th], 0, WHITE, SELECTION_EDGE_OPTS);
        for (const x of [x0, x1]) bindAttribAndDraw(edge, [x, y, cz], [th, th, sz], 0, WHITE, SELECTION_EDGE_OPTS);
      }
      for (const x of [x0, x1]) {
        for (const z of [z0, z1]) bindAttribAndDraw(edge, [x, cy, z], [th, sy, th], 0, WHITE, SELECTION_EDGE_OPTS);
      }
    }

    // Peças do personagem: { mesh, pos, scale, tint, rotX }. O desenho e a mira (NPCs) usam a mesma lista.
    const TOOL_SCALE = [0.82, 0.82, 0.82];
    function characterParts(wx, wy, wz, rotY, walkPhase, swingTimer, opts) {
      const bob = walkPhase > 0 ? Math.abs(Math.sin(walkPhase * 0.45)) * 0.055 : 0;
      const stride = walkPhase > 0 ? Math.sin(walkPhase * 0.45) * 0.085 : 0;
      const legAngle = walkPhase > 0 ? Math.sin(walkPhase * 0.45) * 0.42 : 0;
      const armSwing = swingTimer > 0 ? 0.20 : -stride * 0.85;
      const armAngle = swingTimer > 0 ? -0.75 : -legAngle * 0.75;
      const c = Math.cos(rotY), s = Math.sin(rotY);
      const off = (lx, ly, lz) => [wx + lx * c - lz * s, wy + ly, wz + lx * s + lz * c];
      const body = [wx, wy + bob, wz];
      // Segurando os varais: os dois braços esticados para frente e um pouco para baixo, sem balançar
      const armL = opts.armsForward ? off(-0.20, 0.56 + bob, 0.02) : off(-0.205, 0.56 + bob, -armSwing * 0.5);
      const armR = opts.armsForward ? off(0.20, 0.56 + bob, 0.02) : off(0.205, 0.56 + bob, armSwing * 0.5);
      const armRotL = opts.armsForward ? -1.02 : -armAngle;
      const armRotR = opts.armsForward ? -1.02 : armAngle;

      const parts = [
        { mesh: meshes.char_leg, pos: off(-0.082, 0.275, stride * 0.45), scale: WHITE, tint: WHITE, rotX: legAngle },
        { mesh: meshes.char_leg, pos: off(0.082, 0.275, -stride * 0.45), scale: WHITE, tint: WHITE, rotX: -legAngle },
        { mesh: meshes.char_arm, pos: armL, scale: WHITE, tint: opts.shirt, rotX: armRotL },
        { mesh: meshes.char_arm, pos: armR, scale: WHITE, tint: opts.shirt, rotX: armRotR },
        { mesh: meshes.char_hand, pos: armL, scale: WHITE, tint: WHITE, rotX: armRotL },
        { mesh: meshes.char_hand, pos: armR, scale: WHITE, tint: WHITE, rotX: armRotR },
        { mesh: meshes.char_torso, pos: body, scale: WHITE, tint: opts.shirt, rotX: 0 },
        { mesh: meshes.char_pack, pos: body, scale: WHITE, tint: WHITE, rotX: 0 }
      ];
      if (opts.hasPack) {
        parts.push({ mesh: meshes.char_scarf, pos: body, scale: WHITE, tint: WHITE, rotX: 0 });
      }
      parts.push({ mesh: meshes.char_head, pos: body, scale: WHITE, tint: WHITE, rotX: 0 });
      parts.push({ mesh: meshes.char_hair, pos: body, scale: WHITE, tint: opts.hair, rotX: 0 });
      if (opts.hasHat) parts.push({ mesh: meshes.char_hat, pos: body, scale: WHITE, tint: WHITE, rotX: 0 });
      if (opts.toolMesh) {
        const swingX = swingTimer > 0 ? 1.15 : 0.45;
        parts.push({ mesh: opts.toolMesh, pos: off(0.22, 0.33 + bob, 0.14 + armSwing), scale: TOOL_SCALE, tint: WHITE, rotX: swingX });
      }
      return parts;
    }

    function drawCharacter3D(wx, wy, wz, rotY, walkPhase, swingTimer, opts) {
      for (const p of characterParts(wx, wy, wz, rotY, walkPhase, swingTimer, opts)) {
        bindAttribAndDraw(p.mesh, p.pos, p.scale, rotY, p.tint, { rotX: p.rotX });
      }
    }

    // Pose do bichinho (posição, giro e balanço): a mesma no desenho e na mira
    function animalPose(state, ani, aniIdx, animTick) {
      const ax = ani.x + 0.5, az = ani.y + 0.5;
      const tx = Math.max(0, Math.min(MAP_WIDTH - 1, Math.round(ani.x)));
      const tz = Math.max(0, Math.min(MAP_HEIGHT - 1, Math.round(ani.y)));
      const inWater = state.tiles[tz][tx] === TILES.WATER;
      const gy = inWater
        ? -0.20 + Math.sin(animTick * 0.08 + aniIdx) * 0.015
        : Math.max(-0.02, getTileWeightsAndHeight(ax, az, state.tiles).h);
      const isSmallBird = ani.species === 'chicken' || ani.species === 'duck';
      const scale = animalGrowth(ani);
      const hop = ani.moving && !inWater
        ? Math.abs(Math.sin((ani.walkPhase || 0) * 4.5)) * (isSmallBird ? 0.055 : 0.024) * scale
        : 0;
      const pitchSway = ani.moving
        ? Math.sin((ani.walkPhase || 0) * 4.5) * 0.05
        : Math.max(0, Math.sin(animTick * 0.045 + aniIdx * 1.9)) * (isSmallBird ? 0.16 : 0.07);
      return { x: ax, y: gy + hop, z: az, rotY: ani.rotY || 0, rotX: pitchSway, scale };
    }

    // Pose da carroça (a mesma no desenho, na sombra e na mira):
    //  • cada roda pousa no chão embaixo dela (desnível = carcaça tomba de lado)
    //  • parada, a ponteira dos varais encosta no chão; segurando, os varais sobem até as mãos (runtime.cartLift)
    //  • rodando, a madeira trepida um pouco conforme a velocidade
    function cartGroundY(state, wx, wz) {
      return Math.max(-0.05, getPlayerWalkHeight(wx, wz, state.tiles));
    }

    // Giro X que leva o ponto local (y, z) da carcaça para a altura t (relativa ao eixo)
    function cartPitchFor(y, z, t) {
      const R = Math.hypot(y, z);
      return Math.atan2(y, z) - Math.asin(Math.max(-1, Math.min(1, t / R)));
    }

    function cartPose(state, runtime) {
      const cart = state.cart;
      if (!cart || !Number.isFinite(cart.x)) return null;
      const G = CART_GEOM;
      const ax = cart.x + 0.5, az = cart.y + 0.5;
      const th = cart.rot || 0;
      const c = Math.cos(th), s = Math.sin(th);
      const lwx = ax - c * G.track, lwz = az - s * G.track;
      const rwx = ax + c * G.track, rwz = az + s * G.track;
      const hL = cartGroundY(state, lwx, lwz);
      const hR = cartGroundY(state, rwx, rwz);
      const axleY = (hL + hR) * 0.5 + G.wheelR;
      const roll = Math.atan2(hR - hL, 2 * G.track);

      const tipGround = cartGroundY(state, ax - s * G.tipZ, az + c * G.tipZ);
      let pitch = cartPitchFor(CART_TIP_BOTTOM_Y, G.tipZ, tipGround - axleY);
      const hitchedHorse = state.horse && state.horse.hitched ? state.horse : null;
      const lift = hitchedHorse ? 1.0 : Math.max(0, Math.min(1, (runtime && runtime.cartLift) || 0));
      if (lift > 0.001) {
        const handGround = hitchedHorse
          ? cartGroundY(state, hitchedHorse.x + 0.5, hitchedHorse.y + 0.5)
          : getPlayerWalkHeight(state.player.x + 0.5, state.player.y + 0.5, state.tiles);
        const handY = handGround + (hitchedHorse ? 0.62 : (CART_HAND_H + ((runtime && runtime.cartHandBob) || 0)));
        const held = cartPitchFor(CART_SHAFT_Y, G.handleZ, handY - axleY);
        pitch += (held - pitch) * lift;
      }
      pitch = Math.max(-0.45, Math.min(0.6, pitch));

      const speed = Math.min(1, Math.hypot(cart.vx || 0, cart.vy || 0) / 2.4);
      const odo = cart.odo || 0;
      const jig = Math.sin(odo * 23.0) * 0.010 * speed;
      return {
        body: [ax, axleY + Math.abs(Math.sin(odo * 31.0)) * 0.008 * speed, az],
        rotY: th,
        pitch: pitch + jig,
        roll: roll + Math.sin(odo * 17.0) * 0.012 * speed,
        wheelL: [lwx, hL + G.wheelR, lwz],
        wheelR: [rwx, hR + G.wheelR, rwz],
        spinL: cart.spinL || 0,
        spinR: cart.spinR || 0
      };
    }

    function cartPickParts(pose) {
      const parts = [
        [meshes.cart_body, pose.body[0], pose.body[1], pose.body[2], 1, pose.rotY, pose.pitch],
        [meshes.cart_wheel_l, pose.wheelL[0], pose.wheelL[1], pose.wheelL[2], 1, pose.rotY, pose.spinL],
        [meshes.cart_wheel_r, pose.wheelR[0], pose.wheelR[1], pose.wheelR[2], 1, pose.rotY, pose.spinR]
      ];
      if (cartCargoMesh && cartCargoMesh.count > 0) {
        parts.push([cartCargoMesh, pose.body[0], pose.body[1], pose.body[2], 1, pose.rotY, pose.pitch]);
      }
      return parts;
    }

    // Pose articulada do cavalo (mesma no desenho, sombra e mira)
    function horsePose(state, animTick, jumpY = 0) {
      const horse = state && state.horse;
      if (!horse || !Number.isFinite(horse.x) || !meshes.horse_body) return null;
      const hx = horse.x + 0.5, hz = horse.y + 0.5;
      const th = horse.rot || 0;
      const c = Math.cos(th), s = Math.sin(th);
      const gy = Math.max(-0.04, getPlayerWalkHeight(hx, hz, state.tiles));
      const fY = Math.max(-0.04, getPlayerWalkHeight(hx - s * 0.45, hz + c * 0.45, state.tiles));
      const bY = Math.max(-0.04, getPlayerWalkHeight(hx + s * 0.45, hz - c * 0.45, state.tiles));
      const slopePitch = Math.max(-0.28, Math.min(0.28, Math.atan2(bY - fY, 0.90)));

      const spd = horse.speed || 0;
      const moveK = Math.min(1, spd / 5.5);
      const gallopK = Math.max(0, Math.min(1, (spd - 5.8) / 4.0));
      const ph = horse.gaitPhase || 0;
      const bob = moveK > 0.05
        ? Math.abs(Math.sin(ph)) * (0.045 + gallopK * 0.045) * moveK
        : Math.sin((animTick || 0) * 0.045) * 0.008;
      const gallopPitch = Math.sin(ph) * (0.04 + gallopK * 0.08) * moveK;
      const headNod = moveK > 0.05
        ? Math.sin(ph - 0.5) * (0.08 + gallopK * 0.11) * moveK
        : Math.sin((animTick || 0) * 0.032) * 0.045;
      const tailSway = moveK > 0.05
        ? 0.24 + gallopK * 0.28 + Math.sin(ph * 1.1) * 0.10 * moveK
        : 0.06 + Math.sin((animTick || 0) * 0.055) * 0.05;

      // Ciclo das 4 patas: trote diagonal em baixa velocidade, galope assimétrico em alta velocidade
      const amp = (0.34 + gallopK * 0.24) * moveK;
      const legFL = Math.sin(ph) * amp;
      const legFR = Math.sin(ph + (gallopK > 0.35 ? 0.85 : Math.PI)) * amp;
      const legBL = Math.sin(ph + (gallopK > 0.35 ? Math.PI : Math.PI)) * amp;
      const legBR = Math.sin(ph + (gallopK > 0.35 ? Math.PI + 0.85 : 0)) * amp;

      const baseY = gy + bob + jumpY;
      const toW = (lx, ly, lz) => [hx + lx * c - lz * s, baseY + ly, hz + lx * s + lz * c];

      return {
        body: [hx, baseY, hz],
        rotY: th,
        pitch: slopePitch + gallopPitch,
        headPos: toW(0, 0.90, 0.40),
        headRotX: slopePitch * 0.5 + headNod,
        tailPos: toW(0, 0.88, -0.58),
        tailRotX: tailSway,
        legs: [
          { mesh: meshes.horse_leg_f, pos: toW(-0.155, 0.68, 0.40), rotX: legFL },
          { mesh: meshes.horse_leg_f, pos: toW(0.155, 0.68, 0.40), rotX: legFR },
          { mesh: meshes.horse_leg_b, pos: toW(-0.160, 0.68, -0.40), rotX: legBL },
          { mesh: meshes.horse_leg_b, pos: toW(0.160, 0.68, -0.40), rotX: legBR }
        ],
        seatX: hx + s * 0.04,
        seatY: baseY + 0.72,
        seatZ: hz - c * 0.04,
        harnessL: toW(-0.24, 0.72, -0.10),
        harnessR: toW(0.24, 0.72, -0.10)
      };
    }

    function drawHorse3D(pose, shadowLoc) {
      if (!pose || !meshes.horse_body) return;
      if (shadowLoc) {
        bindShadowAndDraw(meshes.horse_body, shadowLoc, pose.body, WHITE, pose.rotY, 0, pose.pitch);
        bindShadowAndDraw(meshes.horse_head, shadowLoc, pose.headPos, WHITE, pose.rotY, 0, pose.headRotX);
        bindShadowAndDraw(meshes.horse_tail, shadowLoc, pose.tailPos, WHITE, pose.rotY, 0, pose.tailRotX);
        for (const l of pose.legs) bindShadowAndDraw(l.mesh, shadowLoc, l.pos, WHITE, pose.rotY, 0, l.rotX);
      } else {
        bindAttribAndDraw(meshes.horse_body, pose.body, WHITE, pose.rotY, WHITE, { rotX: pose.pitch });
        bindAttribAndDraw(meshes.horse_head, pose.headPos, WHITE, pose.rotY, WHITE, { rotX: pose.headRotX });
        bindAttribAndDraw(meshes.horse_tail, pose.tailPos, WHITE, pose.rotY, WHITE, { rotX: pose.tailRotX });
        for (const l of pose.legs) bindAttribAndDraw(l.mesh, l.pos, WHITE, pose.rotY, WHITE, { rotX: l.rotX });
      }
    }

    function drawHorseHarness(hpose, cpose) {
      if (!meshes.horse_strap || !hpose || !cpose) return;
      const G = CART_GEOM;
      const cc = Math.cos(cpose.rotY), cs = Math.sin(cpose.rotY);
      const cp = Math.cos(cpose.pitch), sp = Math.sin(cpose.pitch);
      for (const side of [-1, 1]) {
        const a = side < 0 ? hpose.harnessL : hpose.harnessR;
        const lx = side * G.shaftX;
        const ly = CART_SHAFT_Y * cp - G.handleZ * sp;
        const lz = CART_SHAFT_Y * sp + G.handleZ * cp;
        const bx = cpose.body[0] + lx * cc - lz * cs;
        const by = cpose.body[1] + ly;
        const bz = cpose.body[2] + lx * cs + lz * cc;
        const dx = bx - a[0], dy = by - a[1], dz = bz - a[2];
        const len = Math.hypot(dx, dy, dz);
        if (len < 0.05 || len > 3.5) continue;
        const mid = [(a[0] + bx) * 0.5, (a[1] + by) * 0.5, (a[2] + bz) * 0.5];
        const yaw = Math.atan2(-dx, dz);
        const horiz = Math.hypot(dx, dz) || 1e-4;
        const pitch = -Math.atan2(dy, horiz);
        bindAttribAndDraw(meshes.horse_strap, mid, [1, 1, len], yaw, WHITE, { rotX: pitch });
      }
    }

    function horsePickParts(pose) {
      if (!pose) return [];
      const parts = [
        [meshes.horse_body, pose.body[0], pose.body[1], pose.body[2], 1, pose.rotY, pose.pitch],
        [meshes.horse_head, pose.headPos[0], pose.headPos[1], pose.headPos[2], 1, pose.rotY, pose.headRotX]
      ];
      for (const l of pose.legs) parts.push([l.mesh, l.pos[0], l.pos[1], l.pos[2], 1, pose.rotY, l.rotX]);
      return parts;
    }

    // NPCs são desenhados parados (sem passada) e sem mochila/chapéu
    const NPC_PICK_OPTS = { shirt: [1, 1, 1], hair: [1, 1, 1], hasHat: false, hasPack: false, toolMesh: null };

    function getScreenRay(screenX, screenY) {
      const ndcX = (screenX / Math.max(1, lastWidth)) * 2 - 1;
      const ndcY = 1 - (screenY / Math.max(1, lastHeight)) * 2;
      const pNear = transformVec4(lastInvViewProj, ndcX, ndcY, -1, 1);
      const pFar = transformVec4(lastInvViewProj, ndcX, ndcY, 1, 1);
      if (Math.abs(pNear[3]) < 1e-6 || Math.abs(pFar[3]) < 1e-6) return null;
      const ox = pNear[0] / pNear[3], oy = pNear[1] / pNear[3], oz = pNear[2] / pNear[3];
      const fx = pFar[0] / pFar[3], fy = pFar[1] / pFar[3], fz = pFar[2] / pFar[3];
      const dx = fx - ox, dy = fy - oy, dz = fz - oz;
      const len = Math.hypot(dx, dy, dz) || 1;
      return { ox, oy, oz, dx: dx / len, dy: dy / len, dz: dz / len };
    }

    function intersectRayAABB(ray, minX, minY, minZ, maxX, maxY, maxZ, maxDist) {
      let tMin = 0.05;
      let tMax = maxDist;
      const axes = [
        [ray.ox, ray.dx, minX, maxX],
        [ray.oy, ray.dy, minY, maxY],
        [ray.oz, ray.dz, minZ, maxZ]
      ];
      for (const [o, d, bMin, bMax] of axes) {
        if (Math.abs(d) < 1e-6) {
          if (o < bMin || o > bMax) return null;
        } else {
          let t1 = (bMin - o) / d;
          let t2 = (bMax - o) / d;
          if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
          if (t1 > tMin) tMin = t1;
          if (t2 < tMax) tMax = t2;
          if (tMin > tMax) return null;
        }
      }
      return tMin;
    }

    // -------------------- MIRA EXATA (hitbox = modelo desenhado) --------------------
    // O raio testa os triângulos do próprio modelo que aparece na tela, não uma caixa aproximada:
    // mirar no vão ao lado do tronco, acima da pedra ou atrás da copa não seleciona o objeto.
    const pickDataCache = new WeakMap();
    function getPickData(src) {
      const v = src.rawVerts || src.verts || [];
      let d = pickDataCache.get(src);
      if (d && d.n === v.length) return d;
      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      for (let i = 0; i < v.length; i += 13) {
        const x = v[i], y = v[i + 1], z = v[i + 2];
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      }
      d = { v, n: v.length, b: [minX, minY, minZ, maxX, maxY, maxZ] };
      pickDataCache.set(src, d);
      return d;
    }

    // Leva o raio do mundo para o espaço local do modelo, desfazendo (na ordem inversa) o que o shader
    // faz: escala -> giro X -> giro Y -> translação. O parâmetro t continua medido no mundo.
    const localRay = { ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 0 };
    function toLocalRay(ray, ox, oy, oz, scale, rotY, rotX) {
      const cy = Math.cos(rotY), sy = Math.sin(rotY);
      const px = ray.ox - ox, py = ray.oy - oy, pz = ray.oz - oz;
      let lx = px * cy + pz * sy, ly = py, lz = -px * sy + pz * cy;
      let dx = ray.dx * cy + ray.dz * sy, dy = ray.dy, dz = -ray.dx * sy + ray.dz * cy;
      if (Math.abs(rotX) > 0.001) {
        const cx = Math.cos(rotX), sx = Math.sin(rotX);
        const ly2 = ly * cx + lz * sx, lz2 = -ly * sx + lz * cx;
        const dy2 = dy * cx + dz * sx, dz2 = -dy * sx + dz * cx;
        ly = ly2; lz = lz2; dy = dy2; dz = dz2;
      }
      const sX = typeof scale === 'number' ? scale : scale[0];
      const sY = typeof scale === 'number' ? scale : scale[1];
      const sZ = typeof scale === 'number' ? scale : scale[2];
      localRay.ox = lx / sX; localRay.oy = ly / sY; localRay.oz = lz / sZ;
      localRay.dx = dx / sX; localRay.dy = dy / sY; localRay.dz = dz / sZ;
      return localRay;
    }

    // Folhagem (material WAXY_FOLIAGE, metallic 1.5) colada na câmera some por dithering no shader;
    // a mira ignora as mesmas folhas para não "pegar" algo invisível.
    const FOLIAGE_FADE_T = 0.68;
    function isFoliageVert(v, i) { return v[i + 12] > 1.2; }

    // Möller–Trumbore dos dois lados (o mundo desenha sem back-face culling)
    function rayTriangles(lr, v, maxT, worldRay, skipFoliage) {
      let best = maxT;
      let hit = false;
      const ox = lr.ox, oy = lr.oy, oz = lr.oz, dx = lr.dx, dy = lr.dy, dz = lr.dz;
      for (let i = 0; i + 38 < v.length; i += 39) {
        const foliage = isFoliageVert(v, i);
        if (foliage && skipFoliage) continue;
        const ax = v[i], ay = v[i + 1], az = v[i + 2];
        const e1x = v[i + 13] - ax, e1y = v[i + 14] - ay, e1z = v[i + 15] - az;
        const e2x = v[i + 26] - ax, e2y = v[i + 27] - ay, e2z = v[i + 28] - az;
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (det > -1e-12 && det < 1e-12) continue;
        const inv = 1 / det;
        const tx = ox - ax, ty = oy - ay, tz = oz - az;
        const u = (tx * px + ty * py + tz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
        const w = (dx * qx + dy * qy + dz * qz) * inv;
        if (w < 0 || u + w > 1) continue;
        const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (t <= 0.05 || t >= best) continue;
        if (foliage && t < FOLIAGE_FADE_T && worldRay.oy + worldRay.dy * t > worldRay.oy - 0.45) continue;
        best = t;
        hit = true;
      }
      return hit ? best : null;
    }

    // Peça de mira: [modelo, x, y, z, escala, giroY, giroX?]
    function pickPart(ray, part, maxT, skipFoliage) {
      const src = part[0];
      if (!src) return null;
      const d = getPickData(src);
      if (!d.n) return null;
      const lr = toLocalRay(ray, part[1], part[2], part[3], part[4], part[5] || 0, part[6] || 0);
      const b = d.b;
      if (intersectRayAABB(lr, b[0], b[1], b[2], b[3], b[4], b[5], maxT) === null) return null;
      return rayTriangles(lr, d.v, maxT, ray, skipFoliage);
    }

    function pickParts(ray, parts, maxT, skipFoliage = false) {
      let best = null;
      for (const part of parts) {
        const t = pickPart(ray, part, best !== null ? best : maxT, skipFoliage);
        if (t !== null && (best === null || t < best)) best = t;
      }
      return best;
    }

    // Caixa justa (no mundo) das peças: é o contorno desenhado em volta do alvo
    function partsWorldBox(parts) {
      const out = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (const part of parts) {
        if (!part[0]) continue;
        const v = getPickData(part[0]).v;
        const sc = part[4];
        const sX = typeof sc === 'number' ? sc : sc[0];
        const sY = typeof sc === 'number' ? sc : sc[1];
        const sZ = typeof sc === 'number' ? sc : sc[2];
        const rotY = part[5] || 0, rotX = part[6] || 0;
        const cy = Math.cos(rotY), sy = Math.sin(rotY);
        const useX = Math.abs(rotX) > 0.001;
        const cx = Math.cos(rotX), sx = Math.sin(rotX);
        for (let i = 0; i < v.length; i += 13) {
          let x = v[i] * sX, y = v[i + 1] * sY, z = v[i + 2] * sZ;
          if (useX) { const y2 = y * cx - z * sx; z = y * sx + z * cx; y = y2; }
          const wx = x * cy - z * sy + part[1];
          const wy = y + part[2];
          const wz = x * sy + z * cy + part[3];
          if (wx < out[0]) out[0] = wx; if (wx > out[3]) out[3] = wx;
          if (wy < out[1]) out[1] = wy; if (wy > out[4]) out[4] = wy;
          if (wz < out[2]) out[2] = wz; if (wz > out[5]) out[5] = wz;
        }
      }
      return out[0] <= out[3] ? out : null;
    }

    // Cercas colocadas pelo jogador: geometria depende das vizinhas conectadas
    const fencePickCache = new Map();
    function fencePickProto(state, fx, fy) {
      const c = WORLD.getFenceConnections(state.tiles, state.objects, fx, fy);
      const key = `${fx},${fy}:${c.n ? 1 : 0}${c.s ? 1 : 0}${c.w ? 1 : 0}${c.e ? 1 : 0}`;
      let mb = fencePickCache.get(key);
      if (!mb) {
        if (fencePickCache.size > 256) fencePickCache.clear();
        mb = new MeshBuilder(MAT.ROUGH_WOOD);
        appendConnectedFence(mb, fx, fy, state.tiles, c, false);
        fencePickCache.set(key, mb);
      }
      return mb;
    }

    // Copa dissolvida pelo shader porque a câmera está encostada nela: não bloqueia a mira
    function treeCanopyHidden(tx, ty) {
      const cx = tx + 0.5, cz = ty + 0.5;
      for (let i = 0; i < 16; i += 4) {
        if (nearTreesBuf[i + 3] >= 0.5 && Math.abs(nearTreesBuf[i] - cx) < 1e-3 && Math.abs(nearTreesBuf[i + 1] - cz) < 1e-3) return true;
      }
      return false;
    }

    function cropPickParts(state, tx, ty, crop) {
      const wx = tx + 0.5, wz = ty + 0.5;
      const wy = getTileWeightsAndHeight(wx, wz, state.tiles).h;
      const st = cropStage(crop);
      if (st >= 0 && st <= 2) return meshes[`crop_${st}`] ? [[meshes[`crop_${st}`], wx, wy + 0.02, wz, 1, 0]] : null;
      if (st === 3) {
        const parts = ripeCropParts(crop.id, wx, wy, wz, ripeCropBob(tx, ty, lastAnimTick));
        return parts.length ? parts.map((p) => [p.mesh, p.pos[0], p.pos[1], p.pos[2], 1, 0]) : null;
      }
      return null;
    }

    function groundSurfaceY(rx, rz, gt, tiles) {
      if (gt === TILES.WATER) return -0.14;
      if (gt === TILES.HOUSE_FLOOR || gt === TILES.DOOR) return getPlayerWalkHeight(rx, rz, tiles);
      return getTileWeightsAndHeight(rx, rz, tiles).h;
    }

    function groundTileAt(state, rx, rz) {
      const gx = Math.floor(rx), gz = Math.floor(rz);
      if (gx < 0 || gx >= MAP_WIDTH || gz < 0 || gz >= MAP_HEIGHT) return null;
      return state.tiles[gz][gx];
    }

    // Tiles ocupados por algo sólido: mirar o chão desse tile é errar o objeto
    function isSolidPickTile(tile, tx, ty) {
      return tile === TILES.SHOP_COUNTER || tile === TILES.SHIPPING_BIN || tile === TILES.MAILBOX || tile === TILES.WELL ||
        !!FURNITURE_PICK[tile] || !!(WORLD.isStructureTile && WORLD.isStructureTile(tx, ty));
    }

    // Distância padrão de alcance (olho do jogador -> ponto exato que a mira acerta)
    const DEFAULT_REACH = 3.5;

    function raycastTarget(screenX, screenY, state, reach = DEFAULT_REACH) {
      const ray = getScreenRay(screenX, screenY);
      if (!ray || !state || !state.player) return null;

      // O alcance é medido a partir do olho do jogador (vale para 1ª e 3ª pessoa)
      const pX = state.player.x + 0.5, pZ = state.player.y + 0.5;
      const reachEye = [pX, getPlayerWalkHeight(pX, pZ, state.tiles) + 1.02, pZ];
      const camToPlayer = Math.hypot(ray.ox - reachEye[0], ray.oy - reachEye[1], ray.oz - reachEye[2]);
      // Nada além deste t pode estar dentro do alcance (desigualdade triangular)
      const maxT = camToPlayer + reach;

      let bestT = maxT;
      let best = null;
      const consider = (t, hit, parts, box) => {
        if (t === null || t >= bestT) return;
        bestT = t;
        best = { hit, parts: parts || null, box: box || null };
      };

      for (const [id, pos] of Object.entries(state.npcStates || {})) {
        const nx = pos.x + 0.5, nz = pos.y + 0.5;
        const ny = Math.max(0, getPlayerWalkHeight(nx, nz, state.tiles));
        const rotY = DIR_TO_ROT_Y[pos.dir] || 0;
        const parts = characterParts(nx, ny, nz, rotY, 0, 0, NPC_PICK_OPTS)
          .map((p) => [p.mesh, p.pos[0], p.pos[1], p.pos[2], p.scale, rotY, p.rotX]);
        consider(pickParts(ray, parts, bestT), { x: Math.round(pos.x), y: Math.round(pos.y), kind: 'npc', npcId: id }, parts);
      }

      for (const h of state.helpers || []) {
        const hx = h.x + 0.5, hz = h.y + 0.5;
        const hy = Math.max(0, getPlayerWalkHeight(hx, hz, state.tiles));
        const rotY = h.rotY !== undefined ? h.rotY : (DIR_TO_ROT_Y[h.dir] || 0);
        const parts = characterParts(hx, hy, hz, rotY, 0, 0, { shirt: WHITE, hair: WHITE, hasHat: true, hasPack: false, toolMesh: null })
          .map((p) => [p.mesh, p.pos[0], p.pos[1], p.pos[2], p.scale, rotY, p.rotX]);
        consider(pickParts(ray, parts, bestT), { x: Math.round(h.x), y: Math.round(h.y), kind: 'helper', helperId: h.id }, parts);
      }

      let aniIdx = 0;
      for (const [id, ani] of Object.entries(state.animalStates || {})) {
        const amesh = meshes[`animal_${ani.species}`];
        if (amesh && !ani.inside) {
          const pose = animalPose(state, ani, aniIdx, lastAnimTick);
          const parts = [[amesh, pose.x, pose.y, pose.z, pose.scale, pose.rotY, pose.rotX]];
          consider(pickParts(ray, parts, bestT), { x: Math.round(ani.x), y: Math.round(ani.y), kind: 'animal', animalId: id }, parts);
        }
        aniIdx++;
      }

      // Cavalo montável (quando não está montado, mirar nele seleciona para montar)
      if (!lastCartRuntime.horseMounted && state.horse) {
        const hpose = horsePose(state, lastAnimTick, 0);
        if (hpose) {
          const hparts = horsePickParts(hpose);
          consider(pickParts(ray, hparts, bestT), { x: Math.round(state.horse.x), y: Math.round(state.horse.y), kind: 'horse' }, hparts);
        }
      }

      // Carroça de mão (carcaça + rodas, na mesma pose do desenho)
      const cpose = cartPose(state, lastCartRuntime);
      if (cpose && meshes.cart_body) {
        const parts = cartPickParts(cpose);
        consider(pickParts(ray, parts, bestT), { x: Math.round(state.cart.x), y: Math.round(state.cart.y), kind: 'cart' }, parts);
      }

      // Tiles ao longo do raio (da câmera até o limite do alcance), com folga para copas largas
      const endX = ray.ox + ray.dx * maxT, endZ = ray.oz + ray.dz * maxT;
      const PAD = 2;
      const minTx = Math.max(0, Math.floor(Math.min(ray.ox, endX)) - PAD);
      const maxTx = Math.min(MAP_WIDTH - 1, Math.floor(Math.max(ray.ox, endX)) + PAD);
      const minTy = Math.max(0, Math.floor(Math.min(ray.oz, endZ)) - PAD);
      const maxTy = Math.min(MAP_HEIGHT - 1, Math.floor(Math.max(ray.oz, endZ)) + PAD);

      for (let ty = minTy; ty <= maxTy; ty++) {
        for (let tx = minTx; tx <= maxTx; tx++) {
          const key = `${tx},${ty}`;
          const obj = state.objects[key];
          if (obj) {
            const parts = obj.type === 'wood_fence'
              ? [[fencePickProto(state, tx, ty), 0, 0, 0, 1, 0]]
              : objectParts(state, tx, ty, obj);
            if (parts) {
              const skipFoliage = obj.type === 'tree' && treeCanopyHidden(tx, ty);
              consider(pickParts(ray, parts, bestT, skipFoliage), { x: tx, y: ty, kind: obj.type }, parts);
            } else {
              // Objeto sem modelo 3D: caixa do tile
              const gy = Math.max(-0.1, getTileWeightsAndHeight(tx + 0.5, ty + 0.5, state.tiles).h);
              const boxH = obj.type === 'scarecrow' ? 1.1 : 0.48;
              const box = [tx + 0.1, gy, ty + 0.1, tx + 0.9, gy + boxH, ty + 0.9];
              consider(intersectRayAABB(ray, box[0], box[1], box[2], box[3], box[4], box[5], bestT), { x: tx, y: ty, kind: obj.type }, null, box);
            }
          }

          const plot = state.tilled[key];
          if (plot && plot.crop) {
            const parts = cropPickParts(state, tx, ty, plot.crop);
            if (parts) consider(pickParts(ray, parts, bestT), { x: tx, y: ty, kind: plot.crop.ready ? 'ripe_crop' : 'crop' }, parts);
          }

          const tile = state.tiles[ty][tx];
          const cx = tx + 0.5, cz = ty + 0.5;
          if (tile === TILES.DOOR) {
            const box = [tx, 0, ty, tx + 1, 1.85, ty + 1.18];
            consider(intersectRayAABB(ray, box[0], box[1], box[2], box[3], box[4], box[5], bestT), { x: tx, y: ty, kind: 'door' }, null, box);
          } else if (tile === TILES.SHOP_COUNTER) {
            if (TRIPO && TRIPO.models && TRIPO.models.vendinha) {
              const box = [tx, HOUSE_FLOOR_Y, ty + 0.34, tx + 1.0, HOUSE_FLOOR_Y + 0.82, ty + 0.98];
              consider(intersectRayAABB(ray, box[0], box[1], box[2], box[3], box[4], box[5], bestT), { x: tx, y: ty, kind: 'shop' }, null, box);
            } else {
              const parts = [[pickProtos.shop_counter, cx, 0, cz, 1, 0]];
              consider(pickParts(ray, parts, bestT), { x: tx, y: ty, kind: 'shop' }, parts);
            }
          } else if (tile === TILES.SHIPPING_BIN) {
            const parts = [[pickProtos.shipping_bin, cx, 0, cz, 1, 0]];
            consider(pickParts(ray, parts, bestT), { x: tx, y: ty, kind: 'shipping_bin' }, parts);
          } else if (tile === TILES.MAILBOX) {
            const parts = [[pickProtos.mailbox, cx, 0, cz, 1, 0]];
            consider(pickParts(ray, parts, bestT), { x: tx, y: ty, kind: 'mailbox' }, parts);
          } else if (tile === TILES.WELL) {
            const parts = [[pickProtos.well, cx, 0, cz, 1, 0]];
            consider(pickParts(ray, parts, bestT), { x: tx, y: ty, kind: 'well' }, parts);
          } else if (FURNITURE_PICK[tile]) {
            const fp = FURNITURE_PICK[tile];
            const box = [tx + 0.04, 0, ty + 0.04, tx + 0.96, HOUSE_FLOOR_Y + fp.h, ty + 0.96];
            consider(intersectRayAABB(ray, box[0], box[1], box[2], box[3], box[4], box[5], bestT), { x: tx, y: ty, kind: fp.kind }, null, box);
          } else if (tile === TILES.HOUSE_WALL || tile === TILES.SHOP_WALL || tile === TILES.CLIFF) {
            const t = intersectRayAABB(ray, tx, 0, ty, tx + 1, tile === TILES.CLIFF ? 4.6 : 2.2, ty + 1, bestT);
            consider(t, { x: tx, y: ty, kind: 'wall' });
          } else if (WORLD.isStructureTile && WORLD.isStructureTile(tx, ty)) {
            const b = WORLD.getBuildingAtTile(tx, ty);
            const hHit = b ? (b.interactY || 2.0) : 0.95;
            const box = [tx + 0.04, 0, ty + 0.04, tx + 0.96, hHit, ty + 0.96];
            consider(intersectRayAABB(ray, box[0], box[1], box[2], box[3], box[4], box[5], bestT), {
              x: tx,
              y: ty,
              kind: b ? (b.kind === 'well' ? 'well' : 'building') : 'pasture_fence',
              buildingId: b ? b.id : null
            }, null, box);
          }
        }
      }

      // Chão/água: o primeiro ponto do raio que fica abaixo da superfície (refinado por bisseção)
      let prevDist = 0.25;
      for (let dist = 0.25; dist <= bestT; dist += 0.065) {
        const rx = ray.ox + ray.dx * dist;
        const ry = ray.oy + ray.dy * dist;
        const rz = ray.oz + ray.dz * dist;
        const gt = groundTileAt(state, rx, rz);
        if (gt === null) { prevDist = dist; continue; }
        if (ry <= groundSurfaceY(rx, rz, gt, state.tiles) + 0.03) {
          let lo = prevDist, hi = dist;
          for (let k = 0; k < 8 && hi - lo > 1e-4; k++) {
            const mid = (lo + hi) * 0.5;
            const mx = ray.ox + ray.dx * mid, my = ray.oy + ray.dy * mid, mz = ray.oz + ray.dz * mid;
            const mt = groundTileAt(state, mx, mz);
            if (mt !== null && my <= groundSurfaceY(mx, mz, mt, state.tiles) + 0.03) hi = mid; else lo = mid;
          }
          const hx = ray.ox + ray.dx * hi, hz = ray.oz + ray.dz * hi;
          const gx = Math.floor(hx), gz = Math.floor(hz);
          const ht = groundTileAt(state, hx, hz);
          if (ht !== null) {
            bestT = hi;
            best = { hit: { x: gx, y: gz, kind: ht === TILES.WATER ? 'water' : 'ground' }, parts: null, box: null };
          }
          break;
        }
        prevDist = dist;
      }

      if (!best) return null;
      const hit = best.hit;
      // Parede na frente: nada atrás dela pode ser mirado
      if (hit.kind === 'wall') return null;

      // Chão de um tile com objeto (vão ao lado do tronco, base da pedra...): errou o objeto, nada é selecionado
      if (hit.kind === 'ground' || hit.kind === 'water') {
        if (state.objects[`${hit.x},${hit.y}`]) return null;
        if (isSolidPickTile(state.tiles[hit.y][hit.x], hit.x, hit.y)) return null;
      }

      // Fora do alcance (medido até o ponto exato acertado): não pega
      const px = ray.ox + ray.dx * bestT, py = ray.oy + ray.dy * bestT, pz = ray.oz + ray.dz * bestT;
      if (Math.hypot(px - reachEye[0], py - reachEye[1], pz - reachEye[2]) > reach) return null;

      const box = best.box || (best.parts ? partsWorldBox(best.parts) : null);
      return Object.assign(hit, { dist: bestT, point: [px, py, pz], box, tall: !!box });
    }

    function screenToTile(screenX, screenY) {
      const ray = getScreenRay(screenX, screenY);
      if (!ray || Math.abs(ray.dy) < 1e-5) return null;
      const t = (0.12 - ray.oy) / ray.dy;
      if (t <= 0) return null;
      const hitX = ray.ox + ray.dx * t;
      const hitZ = ray.oz + ray.dz * t;
      return { x: Math.floor(hitX), y: Math.floor(hitZ), wx: hitX, wz: hitZ };
    }

    function projectToScreen(wx, wy, wz) {
      const clip = transformVec4(lastViewProj, wx, wy, wz, 1);
      if (clip[3] <= 0.05) return null;
      const ndcX = clip[0] / clip[3];
      const ndcY = clip[1] / clip[3];
      if (ndcX < -1.15 || ndcX > 1.15 || ndcY < -1.15 || ndcY > 1.15) return null;
      return {
        x: (ndcX * 0.5 + 0.5) * lastWidth,
        y: (0.5 - ndcY * 0.5) * lastHeight,
        depth: clip[3]
      };
    }

    return {
      renderScene,
      screenToTile,
      raycastTarget,
      projectToScreen,
      // Altura onde os pés (ou as rodas) pisam no ponto (wx, wz) do mundo 3D
      groundHeightAt: (state, wx, wz) => getPlayerWalkHeight(wx, wz, state.tiles),
      invalidateWorld: () => { builtSeason = null; objectsBatchKey = ''; fencePickCache.clear(); },
      // Diagnóstico (testes): vértices do horizonte distante (colinas, montanhas, bosques de fora)
      debugHorizonVerts: () => (horizonMesh ? horizonMesh.rawVerts : null),
      debugOuterTrees: () => outerTreeGroups.flatMap((g) => g.trees),
      hasFireflyModel: () => !!(tripoGpu.vagalume && tripoGpu.vagalume.body),
      debugCameraVectors: (state, camCfg) => computeCameraVectors(state, camCfg),
      // Altura do chão onde os pés pisam (relevo, ponte, píer, casa, leito): partículas, nomes, testes
      groundHeightAt: (state, wx, wz) => getPlayerWalkHeight(wx, wz, state.tiles)
    };
  }

  // -------------------- MESA GIRATÓRIA 360° DO ESTÚDIO --------------------

  function createStudioTurntableRenderer(canvasEl) {
    const gl = canvasEl.getContext('webgl', { antialias: true, alpha: false }) ||
               canvasEl.getContext('experimental-webgl', { antialias: true, alpha: false });
    if (!gl) return null;

    let progInfo;
    try {
      progInfo = compileMainProgram(gl);
    } catch (_) {
      return null;
    }
    const { prog, loc } = progInfo;
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);

    const whiteTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, whiteTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));

    const pedestalBuilder = new MeshBuilder(MAT.ROUGH_STONE);
    pedestalBuilder.addCone(0, -0.14, 0, 1.45, 1.35, 0.14, 24, [0.42, 0.40, 0.38]);
    const pedestalMesh = pedestalBuilder.build(gl);

    const cache = new Map();
    function getMesh(assetId) {
      if (cache.has(assetId)) return cache.get(assetId);
      const m = buildIsolatedAssetBuilder(assetId).build(gl);
      cache.set(assetId, m);
      return m;
    }

    function drawMesh(mesh, rotY) {
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
      const stride = 13 * 4;
      gl.enableVertexAttribArray(loc.aPos);
      gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(loc.aNorm);
      gl.vertexAttribPointer(loc.aNorm, 3, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(loc.aUv);
      gl.vertexAttribPointer(loc.aUv, 2, gl.FLOAT, false, stride, 24);
      gl.enableVertexAttribArray(loc.aColor);
      gl.vertexAttribPointer(loc.aColor, 3, gl.FLOAT, false, stride, 32);
      if (loc.aMat >= 0) {
        gl.enableVertexAttribArray(loc.aMat);
        gl.vertexAttribPointer(loc.aMat, 2, gl.FLOAT, false, stride, 44);
      }
      gl.uniform3fv(loc.uOffset, [0, 0, 0]);
      gl.uniform3fv(loc.uScale, [1, 1, 1]);
      gl.uniform1f(loc.uRotY, rotY);
      gl.uniform1f(loc.uRotX, 0);
      gl.uniform1f(loc.uRotZ, 0);
      gl.uniform1f(loc.uWindStrength, 0);
      gl.uniform3fv(loc.uTint, [1, 1, 1]);
      gl.uniform1f(loc.uUnlit, 0);
      gl.uniform1f(loc.uIsSky, 0);
      gl.uniform1f(loc.uIsWater, 0);
      gl.uniform1f(loc.uAlpha, 1);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    }

    function renderAsset(assetId, yaw, pitch, dist, matOverride, sunAzimuth) {
      gl.viewport(0, 0, canvasEl.width, canvasEl.height);
      gl.clearColor(0.14, 0.17, 0.23, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      const eye = [
        -Math.sin(yaw) * Math.cos(pitch) * dist,
        Math.max(0.25, Math.sin(-pitch) * dist + 0.72),
        Math.cos(yaw) * Math.cos(pitch) * dist
      ];
      const proj = mat4Perspective(0.74, canvasEl.width / Math.max(1, canvasEl.height), 0.1, 40);
      const view = mat4LookAt(eye, [0, 0.72, 0], [0, 1, 0]);
      const vp = mat4Multiply(proj, view);

      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, whiteTex);
      gl.uniform1i(loc.uAtlas, 0);
      gl.uniform1f(loc.uUseShadow, 0.0);
      gl.uniformMatrix4fv(loc.uViewProj, false, vp);
      gl.uniformMatrix4fv(loc.uLightViewProj, false, vp);
      gl.uniform3fv(loc.uCamPos, eye);
      gl.uniform3fv(loc.uSunDir, [Math.cos(sunAzimuth) * 0.8, 0.85, Math.sin(sunAzimuth) * 0.8]);
      gl.uniform3fv(loc.uSunColor, [1.04, 0.95, 0.80]);
      gl.uniform3fv(loc.uSkyAmbient, [0.50, 0.58, 0.76]);
      gl.uniform3fv(loc.uGroundAmbient, [0.30, 0.27, 0.32]);
      gl.uniform3fv(loc.uHorizonColor, [0.65, 0.80, 0.95]);
      gl.uniform3fv(loc.uZenithColor, [0.24, 0.48, 0.84]);
      gl.uniform3fv(loc.uFogColor, [0.14, 0.17, 0.23]);
      gl.uniform1f(loc.uFogNear, 18.0);
      gl.uniform1f(loc.uFogFar, 35.0);
      gl.uniform1f(loc.uPointStrength, 0.0);

      gl.uniform3fv(loc.uMatOverride, [0, 0.88, 0]);
      drawMesh(pedestalMesh, 0);

      if (matOverride) {
        gl.uniform3fv(loc.uMatOverride, [1, matOverride.roughness, matOverride.metallic]);
      } else {
        gl.uniform3fv(loc.uMatOverride, [0, 0.8, 0]);
      }
      drawMesh(getMesh(assetId), 0);
    }

    return { renderAsset, getMesh };
  }

  function getIsolatedAssetVerts(assetId) {
    return buildIsolatedAssetBuilder(assetId).build(null).rawVerts;
  }

  root.ValeDourado = root.ValeDourado || {};
  root.ValeDourado.RENDERER3D = {
    createRenderer3D,
    createStudioTurntableRenderer,
    getIsolatedAssetVerts,
    VS_SRC,
    FS_SRC,
    SHADOW_VS_SRC,
    SHADOW_FS_SRC,
    mat4Perspective,
    mat4Ortho,
    mat4LookAt,
    mat4Invert,
    mat4Multiply,
    transformVec4
  };
})(window);
