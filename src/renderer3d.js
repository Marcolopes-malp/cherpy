(function (root) {
  'use strict';

  const { DATA, STATE, SPRITES, ASSETS3D } = root.ValeDourado;
  const { MAP_WIDTH, MAP_HEIGHT, TILES, ITEMS, CROPS, NPCS } = DATA;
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
    uniform mat4 uLightViewProj;
    uniform vec3 uOffset;
    uniform vec3 uScale;
    uniform float uRotY;
    uniform float uRotX;
    uniform float uWindStrength;
    uniform float uTime;

    void main() {
      vec3 p = aPos * uScale;
      if (abs(uRotX) > 0.001) {
        float cx = cos(uRotX);
        float sx = sin(uRotX);
        p = vec3(p.x, p.y * cx - p.z * sx, p.y * sx + p.z * cx);
      }
      float cy = cos(uRotY);
      float sy = sin(uRotY);
      vec3 rp = vec3(p.x * cy - p.z * sy, p.y, p.x * sy + p.z * cy) + uOffset;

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
    void main() {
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

    uniform mat4 uViewProj;
    uniform mat4 uLightViewProj;
    uniform vec3 uOffset;
    uniform vec3 uScale;
    uniform float uRotY;
    uniform float uRotX;
    uniform float uWindStrength;
    uniform float uTime;

    varying vec3 vWorldPos;
    varying vec3 vNorm;
    varying vec2 vUv;
    varying vec3 vColor;
    varying vec2 vMat;
    varying vec4 vLightSpacePos;

    void main() {
      vec3 p = aPos * uScale;
      vec3 n = aNorm;

      if (abs(uRotX) > 0.001) {
        float cx = cos(uRotX);
        float sx = sin(uRotX);
        p = vec3(p.x, p.y * cx - p.z * sx, p.y * sx + p.z * cx);
        n = vec3(n.x, n.y * cx - n.z * sx, n.y * sx + n.z * cx);
      }

      float cy = cos(uRotY);
      float sy = sin(uRotY);
      vec3 rp = vec3(p.x * cy - p.z * sy, p.y, p.x * sy + p.z * cy) + uOffset;
      vec3 rn = vec3(n.x * cy - n.z * sy, n.y, n.x * sy + n.z * cy);

      if (uWindStrength > 0.001) {
        float hFactor = clamp(p.y, 0.0, 2.5);
        float gust = sin(uTime * 2.1 + rp.x * 0.75 + rp.z * 0.55)
                   + 0.4 * cos(uTime * 3.4 + rp.z * 1.15);
        rp.x += gust * hFactor * uWindStrength;
        rp.z += gust * hFactor * uWindStrength * 0.45;
      }

      vWorldPos = rp;
      vNorm = normalize(rn);
      vUv = aUv;
      vColor = aColor;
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
    uniform vec3 uTint;
    uniform vec3 uMatOverride;
    uniform vec3 uGrassColorA;
    uniform vec3 uGrassColorB;
    uniform vec3 uDirtColorA;
    uniform vec3 uDirtColorB;
    uniform vec3 uPointPos[6];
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

    void main() {
      if (uIsSky > 0.5) {
        vec3 dir = normalize(vWorldPos - uCamPos);
        float h = clamp(dir.y, 0.001, 1.0);
        vec3 sky = mix(uHorizonColor, uZenithColor, pow(h, 0.52));

        vec3 sDir = normalize(uSunDir);
        float sunDot = max(dot(dir, sDir), 0.0001);
        sky += uSunColor * pow(sunDot, 5.5) * 0.38;
        sky += uSunColor * pow(sunDot, 48.0) * 0.52;

        float horizonBand = pow(clamp(1.0 - h, 0.001, 1.0), 4.2);
        sky = mix(sky, uHorizonColor * 1.06, horizonBand * 0.52);
        gl_FragColor = vec4(sky, 1.0);
        return;
      }

      vec2 uv = vUv;
      if (uIsWater > 0.5) {
        uv.x += sin(vWorldPos.z * 2.4 + uTime * 1.8) * 0.006;
        uv.y += cos(vWorldPos.x * 2.4 + uTime * 1.5) * 0.006;
      }

      // Textura artesanal pintada à mão / Terreno contínuo orgânico sem costura!
      float nMacro = noise2(vWorldPos.xz * 0.42);
      float nDetail = noise2(vWorldPos.xz * 2.85);
      float brushGrain = (nDetail - 0.5) * 0.085 + (nMacro - 0.5) * 0.075;

      vec3 albedo;
      if (vMat.y < -0.5) {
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
        albedo *= vColor * uTint;
      } else {
        vec4 tex = texture2D(uAtlas, uv);
        albedo = tex.rgb * vColor * uTint;
        albedo *= (1.0 + brushGrain);
      }

      if (uUnlit > 0.5) {
        gl_FragColor = vec4(albedo, uAlpha);
        return;
      }

      bool isFoliage = (vMat.y > 1.2 && uMatOverride.x < 0.5);
      float rough = uMatOverride.x > 0.5 ? uMatOverride.y : vMat.x;
      float metal = uMatOverride.x > 0.5 ? uMatOverride.z : (vMat.y > 1.0 || vMat.y < 0.0 ? 0.0 : vMat.y);
      rough = clamp(rough, 0.12, 0.98);
      metal = clamp(metal, 0.0, 1.0);

      vec3 N = normalize(vNorm);
      if (uIsWater > 0.5) {
        N = normalize(vec3(
          sin(vWorldPos.x * 3.4 + uTime * 2.2) * 0.11 + cos(vWorldPos.z * 2.1 - uTime * 1.6) * 0.06,
          1.0,
          cos(vWorldPos.z * 3.2 + uTime * 1.9) * 0.11
        ));
      }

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
      if (uIsWater > 0.5) {
        float specW = pow(max(dot(N, H), 0.0001), 64.0) * shadow;
        float fresW = pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0001, 1.0), 3.0);
        lit = mix(lit, uHorizonColor * 0.90, fresW * 0.42);
        lit += uSunColor * specW * 0.78;
      } else if (metal > 0.12) {
        vec3 specCol = mix(vec3(0.04), albedo, metal);
        float shininess = mix(48.0, 8.0, rough);
        float specM = pow(max(dot(N, H), 0.0001), shininess) * (1.0 - rough * 0.75) * shadow;
        lit += specCol * uSunColor * specM * 0.85;
      }

      // Luz de contorno sutil quente (rim light) para destacar volumes artesanais
      float rim = pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0001, 1.0), 3.6);
      lit += uSunColor * rim * 0.09 * clamp(N.y + 0.3, 0.0, 1.0) * shadow;

      // Luzes quentes das janelas medievais e lampiões
      if (uPointStrength > 0.01) {
        for (int i = 0; i < 6; i++) {
          vec3 lp = uPointPos[i];
          vec3 d = lp - vWorldPos;
          float dist2 = dot(d, d);
          float atten = 1.0 / (1.0 + dist2 * 0.13);
          lit += albedo * vec3(1.0, 0.73, 0.36) * atten * uPointStrength * 1.55;
        }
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

  class MeshBuilder {
    constructor(defaultMat = MAT.ROUGH_WOOD) {
      this.verts = [];
      this.curMat = defaultMat || { roughness: 0.88, metallic: 0.0 };
    }

    setMat(mat) {
      if (mat) this.curMat = mat;
      return this;
    }

    pushTri(p1, p2, p3, n, uv1, uv2, uv3, c1, c2, c3) {
      const col1 = c1 || [1, 1, 1];
      const col2 = c2 || col1;
      const col3 = c3 || col1;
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
      const midX = bx - s * tilt * 0.35;
      const midZ = bz + c * tilt * 0.35;
      const m1 = [midX - hw * 0.65 * c, by + height * 0.52, midZ - hw * 0.65 * s];
      const m2 = [midX + hw * 0.65 * c, by + height * 0.52, midZ + hw * 0.65 * s];
      const p3 = [bx - s * tilt, by + height, bz + c * tilt];
      const n = [-s * 0.25, 0.94, c * 0.25];
      const wUv = [0.01, 0.01];
      const colMid = [(colBase[0] + colTip[0]) * 0.5, (colBase[1] + colTip[1]) * 0.5, (colBase[2] + colTip[2]) * 0.5];
      this.pushTriCustomNorms(p1, p2, m2, n, n, n, wUv, wUv, wUv, colBase, colBase, colMid);
      this.pushTriCustomNorms(p1, m2, m1, n, n, n, wUv, wUv, wUv, colBase, colMid, colMid);
      this.pushTriCustomNorms(m1, m2, p3, n, n, n, wUv, wUv, wUv, colMid, colMid, colTip);
    }

    appendBuilder(other, ox = 0, oy = 0, oz = 0, scale = 1, rotY = 0) {
      const v = other.verts;
      const c = Math.cos(rotY), s = Math.sin(rotY);
      for (let i = 0; i < v.length; i += 13) {
        const lx = v[i] * scale, ly = v[i + 1] * scale, lz = v[i + 2] * scale;
        const nx = v[i + 3], ny = v[i + 4], nz = v[i + 5];
        this.verts.push(
          lx * c - lz * s + ox, ly + oy, lx * s + lz * c + oz,
          nx * c - nz * s, ny, nx * s + nz * c,
          v[i + 6], v[i + 7],
          v[i + 8], v[i + 9], v[i + 10],
          v[i + 11], v[i + 12]
        );
      }
    }

    build(gl) {
      const data = new Float32Array(this.verts);
      if (!gl) return { buf: null, count: data.length / 13, rawVerts: data };
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      return { buf, count: data.length / 13, rawVerts: data };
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

    return mb;
  }

  function buildToolMeshBuilder(toolType) {
    const mb = new MeshBuilder();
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
        SPRITES.drawTile(tmp.getContext('2d'), tileType, slot === ATLAS_SLOTS.SHOP_ROOF_A ? 2 : 1, gy, season, 0);
        x.drawImage(tmp, 0, 0, cell, cell);
      });
    }

    drawCell(ATLAS_SLOTS.SHOP_ROOF_B, (x) => {
      const tmp = document.createElement('canvas');
      tmp.width = 48; tmp.height = 48;
      SPRITES.drawTile(tmp.getContext('2d'), TILES.SHOP_ROOF, 1, 4, season, 0);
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
      uViewProj: gl.getUniformLocation(prog, 'uViewProj'),
      uLightViewProj: gl.getUniformLocation(prog, 'uLightViewProj'),
      uOffset: gl.getUniformLocation(prog, 'uOffset'),
      uScale: gl.getUniformLocation(prog, 'uScale'),
      uRotY: gl.getUniformLocation(prog, 'uRotY'),
      uRotX: gl.getUniformLocation(prog, 'uRotX'),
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
      uTint: gl.getUniformLocation(prog, 'uTint'),
      uMatOverride: gl.getUniformLocation(prog, 'uMatOverride'),
      uGrassColorA: gl.getUniformLocation(prog, 'uGrassColorA'),
      uGrassColorB: gl.getUniformLocation(prog, 'uGrassColorB'),
      uDirtColorA: gl.getUniformLocation(prog, 'uDirtColorA'),
      uDirtColorB: gl.getUniformLocation(prog, 'uDirtColorB'),
      uPointPos: gl.getUniformLocation(prog, 'uPointPos'),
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
        uLightViewProj: gl.getUniformLocation(sProg, 'uLightViewProj'),
        uOffset: gl.getUniformLocation(sProg, 'uOffset'),
        uScale: gl.getUniformLocation(sProg, 'uScale'),
        uRotY: gl.getUniformLocation(sProg, 'uRotY'),
        uRotX: gl.getUniformLocation(sProg, 'uRotX'),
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

  function buildCozyFarmhouse(mb, mbFol, season) {
    const cx = 7.5, cz = 6.0; // Ocupa x:5..10, z:4..8 (porta em x=7.5, z=8.0)
    const stone = [0.55, 0.53, 0.49];
    const stucco = [0.95, 0.89, 0.76];
    const oak = [0.35, 0.21, 0.11];
    const warmWood = [0.54, 0.33, 0.16];
    const roofCol = season === 'Inverno' ? [0.92, 0.96, 1.0] : [0.74, 0.31, 0.21];

    // 1. Alicerce robusto de pedras arredondadas + pedras de canto (quoins)
    mb.setMat(MAT.ROUGH_STONE);
    mb.addBox(cx, 0.16, cz, 5.12, 0.32, 4.12, stone);
    for (const qx of [5.0, 10.0]) {
      for (const qz of [4.0, 8.0]) {
        for (let h = 0; h < 4; h++) {
          mb.addBox(qx, 0.42 + h * 0.32, qz, h % 2 ? 0.24 : 0.18, 0.26, h % 2 ? 0.18 : 0.24, stone);
        }
      }
    }

    // 2. Paredes em estuque creme quente
    mb.setMat(MAT.PLASTER_WALL);
    mb.addBox(cx, 0.98, cz, 4.94, 1.36, 3.94, stucco);

    // 3. Enxaimel medieval em relevo 3D (pilares, vigas horizontais e mãos-francesas diagonais)
    mb.setMat(MAT.ROUGH_WOOD);
    mb.addBox(cx, 1.62, cz, 5.10, 0.12, 4.10, oak);
    mb.addBox(cx, 0.88, cz, 5.04, 0.09, 4.04, oak);
    for (const px of [5.02, 6.65, 8.35, 9.98]) {
      mb.addBox(px, 0.98, 4.01, 0.11, 1.36, 0.08, oak);
      mb.addBox(px, 0.98, 7.99, 0.11, 1.36, 0.08, oak);
    }

    // 4. Porta arqueada/entalhada de carvalho + Alpendre aconchegante + Degraus de pedra
    mb.setMat(MAT.VARNISHED_WOOD);
    mb.addBox(7.5, 0.78, 8.01, 0.84, 1.24, 0.09, warmWood, null, slotUv(ATLAS_SLOTS.DOOR));
    mb.setMat(MAT.BRUSHED_COPPER);
    mb.addSphere(7.76, 0.76, 8.08, 0.045, 0.045, 0.045, 4, 6, [0.95, 0.78, 0.28]);

    mb.setMat(MAT.ROUGH_STONE);
    mb.addBox(7.5, 0.09, 8.35, 1.32, 0.18, 0.56, stone);
    mb.addBox(7.5, 0.04, 8.68, 1.08, 0.08, 0.34, stone);

    mb.setMat(MAT.ROUGH_WOOD);
    mb.addBox(6.88, 0.78, 8.52, 0.11, 1.34, 0.11, oak);
    mb.addBox(8.12, 0.78, 8.52, 0.11, 1.34, 0.11, oak);
    mb.setMat(MAT.TERRACOTTA);
    mb.addStorybookRoof(7.5, 1.40, 8.32, 1.65, 0.48, 0.86, roofCol, stucco, oak, slotUv(ATLAS_SLOTS.HOUSE_ROOF));

    // Lanterna quente pendurada no alpendre
    mb.setMat(MAT.GLAZED_GLASS);
    mb.addSphere(8.26, 1.24, 8.18, 0.11, 0.13, 0.11, 5, 8, [1.0, 0.90, 0.50]);

    // 5. Janelas medievais iluminadas com venezianas abertas e floreiras floridas!
    for (const wx of [5.85, 9.15]) {
      mb.setMat(MAT.ROUGH_WOOD);
      mb.addBox(wx, 1.02, 8.02, 0.74, 0.68, 0.08, oak);
      mb.setMat(MAT.GLAZED_GLASS);
      mb.addBox(wx, 1.02, 8.04, 0.58, 0.52, 0.06, [0.98, 0.86, 0.52]);
      // Venezianas laterais
      mb.setMat(MAT.VARNISHED_WOOD);
      mb.addBox(wx - 0.48, 1.02, 8.05, 0.20, 0.64, 0.05, [0.28, 0.48, 0.34]);
      mb.addBox(wx + 0.48, 1.02, 8.05, 0.20, 0.64, 0.05, [0.28, 0.48, 0.34]);
      // Floreira com arbustos e flores
      mb.setMat(MAT.ROUGH_WOOD);
      mb.addBox(wx, 0.64, 8.14, 0.78, 0.16, 0.22, warmWood);
      mbFol.addCanopyPuff(wx, 0.78, 8.16, 0.36, 0.14, 0.15, [wx, 0.7, 8.16], [0.16, 0.42, 0.18], [0.28, 0.62, 0.24], [0.45, 0.78, 0.28]);
      if (season !== 'Inverno') {
        mb.setMat(MAT.GLOSSY_FRUIT);
        mb.addSphere(wx - 0.18, 0.88, 8.22, 0.06, 0.05, 0.06, 4, 6, [1.0, 0.52, 0.68]);
        mb.addSphere(wx + 0.16, 0.88, 8.22, 0.06, 0.05, 0.06, 4, 6, [1.0, 0.86, 0.28]);
      }
    }

    // 6. Telhado principal íngreme Cozy Fantasy + Mansarda (Dormer) + Chaminé de pedra artesanal
    mb.setMat(MAT.TERRACOTTA);
    mb.addStorybookRoof(cx, 1.64, cz, 5.65, 1.82, 4.65, roofCol, stucco, oak, slotUv(ATLAS_SLOTS.HOUSE_ROOF));

    // Mansarda charmosa sobre o alpendre
    mb.setMat(MAT.PLASTER_WALL);
    mb.addBox(7.5, 2.25, 7.35, 1.05, 0.65, 0.95, stucco);
    mb.setMat(MAT.GLAZED_GLASS);
    mb.addBox(7.5, 2.25, 7.84, 0.44, 0.38, 0.05, [1.0, 0.88, 0.54]);
    mb.setMat(MAT.TERRACOTTA);
    mb.addStorybookRoof(7.5, 2.55, 7.38, 1.28, 0.48, 1.15, roofCol, stucco, oak, slotUv(ATLAS_SLOTS.HOUSE_ROOF));

    // Chaminé de pedra rústica com boca dupla de barro
    mb.setMat(MAT.ROUGH_STONE);
    mb.addBox(8.65, 2.55, 4.65, 0.62, 1.85, 0.62, [0.52, 0.48, 0.45]);
    mb.setMat(MAT.TERRACOTTA);
    mb.addCone(8.52, 3.45, 4.65, 0.12, 0.14, 0.26, 7, [0.68, 0.32, 0.22]);
    mb.addCone(8.78, 3.45, 4.65, 0.12, 0.14, 0.26, 7, [0.68, 0.32, 0.22]);

    // 7. Detalhes artesanais ao redor do chalé: lenha empilhada e barris de madeira
    mb.setMat(MAT.VARNISHED_WOOD);
    mb.addCone(5.25, 0, 8.28, 0.22, 0.20, 0.48, 9, warmWood);
    mb.setMat(MAT.ROUGH_WOOD);
    for (let l = 0; l < 3; l++) {
      mb.addBox(9.65, 0.10 + l * 0.12, 8.22, 0.42, 0.11, 0.22, [0.46, 0.28, 0.14]);
    }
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
    mb.setMat(MAT.GLOSSY_FRUIT);
    mb.addSphere(28.5, 0.45, 8.45, 0.11, 0.10, 0.11, 5, 7, [0.90, 0.26, 0.20]);
    mb.addSphere(28.7, 0.45, 8.45, 0.11, 0.10, 0.11, 5, 7, [0.96, 0.78, 0.20]);
    mb.addSphere(33.4, 0.46, 8.45, 0.15, 0.13, 0.15, 5, 7, [0.94, 0.48, 0.14]);
    mbFol.addCanopyPuff(33.9, 0.32, 8.3, 0.28, 0.22, 0.28, [33.9, 0.2, 8.3], [0.16, 0.42, 0.18], [0.28, 0.62, 0.24], [0.46, 0.78, 0.28]);
  }

  // -------------------- MOTOR PRINCIPAL DO MUNDO 3D --------------------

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

    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const meshes = {};
    let staticWorldMesh = null;
    let foliageMesh = null;
    let waterMesh = null;
    let horizonMesh = null;
    let objectsBatchMesh = null;
    let objectsBatchKey = '';
    let skyDomeMesh = null;
    let starFieldMesh = null;
    let cloudClusterMesh = null;
    let atlasTex = null;
    let builtSeason = null;

    const protoBuilders = {};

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

      // Protótipos para batching rápido de objetos do mapa!
      protoBuilders.tree_0 = buildTreeSpeciesBuilder(0);
      protoBuilders.tree_1 = buildTreeSpeciesBuilder(1);
      protoBuilders.tree_2 = buildTreeSpeciesBuilder(2);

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

      const mbWeed = new MeshBuilder(MAT.WAXY_FOLIAGE);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        mbWeed.addCurvedLeaf(0, 0, 0, a, 0.36, 0.13, 0.26 + (i % 2) * 0.08, 0.06, [0.16, 0.44, 0.16], [0.42, 0.76, 0.26]);
      }
      protoBuilders.weed = mbWeed;

      protoBuilders.sprinkler = buildIsolatedAssetBuilder('sprinkler_3d');
      protoBuilders.scarecrow = buildIsolatedAssetBuilder('scarecrow_3d');

      const mbFence = new MeshBuilder(MAT.ROUGH_WOOD);
      mbFence.addCone(-0.34, 0, 0, 0.085, 0.07, 0.72, 6, [0.48, 0.29, 0.14]);
      mbFence.addCone(0.34, 0, 0, 0.085, 0.07, 0.72, 6, [0.48, 0.29, 0.14]);
      mbFence.addBox(0, 0.50, 0, 0.96, 0.09, 0.06, [0.58, 0.36, 0.18]);
      mbFence.addBox(0, 0.26, 0, 0.96, 0.09, 0.06, [0.58, 0.36, 0.18]);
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

      // Ferramentas 3D
      for (const tType of ['hoe', 'watering_can', 'scythe', 'axe', 'pickaxe', 'fishing_rod']) {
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

      meshes.ripe_pumpkin = buildIsolatedAssetBuilder('pumpkin_ripe').build(gl);

      const mbCorn = new MeshBuilder(MAT.WAXY_FOLIAGE);
      mbCorn.addCone(0, 0.04, 0, 0.075, 0.045, 0.88, 7, [0.24, 0.58, 0.20]);
      for (let i = 0; i < 5; i++) {
        mbCorn.addCurvedLeaf(0, 0.18 + i * 0.13, 0, i * 1.9, 0.36, 0.13, 0.14, 0.10, [0.20, 0.52, 0.18], [0.40, 0.74, 0.26]);
      }
      mbCorn.setMat(MAT.GLOSSY_FRUIT);
      mbCorn.addSphere(0.09, 0.52, 0.04, 0.095, 0.20, 0.095, 6, 8, [0.98, 0.84, 0.22]);
      mbCorn.addSphere(-0.08, 0.38, -0.04, 0.085, 0.17, 0.085, 6, 8, [0.98, 0.84, 0.22]);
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
      meshes.ripe_frost = mbFrost.build(gl);

      const mbMelon = new MeshBuilder(MAT.GLOSSY_FRUIT);
      mbMelon.addSphere(0, 0.27, 0, 0.24, 0.21, 0.24, 7, 10, [1, 1, 1]);
      meshes.crop_3_fruit = mbMelon.build(gl);

      // Personagens articulados Cozy Fantasy (com lenço, mochila, cinto e botas)
      const mbBody = new MeshBuilder(MAT.MATTE_FABRIC);
      mbBody.addBox(0, 0.43, 0, 0.36, 0.36, 0.22, [1, 1, 1]);
      meshes.char_torso = mbBody.build(gl);

      const mbPack = new MeshBuilder(MAT.ROUGH_LEATHER);
      mbPack.addBox(0, 0.44, -0.15, 0.25, 0.26, 0.11, [0.46, 0.28, 0.14]);
      mbPack.addBox(0, 0.29, 0, 0.37, 0.065, 0.23, [0.34, 0.20, 0.10]);
      mbPack.setMat(MAT.BRUSHED_COPPER);
      mbPack.addBox(0, 0.29, 0.12, 0.085, 0.055, 0.03, [0.94, 0.76, 0.28]);
      meshes.char_pack = mbPack.build(gl);

      const mbScarf = new MeshBuilder(MAT.MATTE_FABRIC);
      mbScarf.addBox(0, 0.60, 0.02, 0.28, 0.065, 0.24, [0.92, 0.74, 0.30]);
      meshes.char_scarf = mbScarf.build(gl);

      const mbHead = new MeshBuilder(MAT.SKIN_SOFT);
      mbHead.addSphere(0, 0.76, 0, 0.19, 0.19, 0.19, 7, 11, [0.96, 0.79, 0.64]);
      meshes.char_head = mbHead.build(gl);

      const mbHair = new MeshBuilder(MAT.ROUGH_WOOD);
      mbHair.addSphere(0, 0.81, -0.02, 0.205, 0.16, 0.205, 6, 10, [1, 1, 1]);
      meshes.char_hair = mbHair.build(gl);

      const mbHat = new MeshBuilder(MAT.STRAW_WOVEN);
      mbHat.addCone(0, 0.87, 0, 0.35, 0.34, 0.045, 12, [0.90, 0.73, 0.36]);
      mbHat.addCone(0, 0.90, 0, 0.19, 0.14, 0.16, 12, [0.90, 0.73, 0.36]);
      mbHat.setMat(MAT.MATTE_FABRIC);
      mbHat.addCone(0, 0.90, 0, 0.195, 0.188, 0.035, 12, [0.74, 0.24, 0.18]);
      meshes.char_hat = mbHat.build(gl);

      const mbArm = new MeshBuilder(MAT.MATTE_FABRIC);
      mbArm.addBox(0, -0.11, 0, 0.115, 0.22, 0.115, [1, 1, 1]);
      mbArm.setMat(MAT.SKIN_SOFT);
      mbArm.addSphere(0, -0.24, 0, 0.055, 0.055, 0.055, 4, 6, [0.96, 0.79, 0.64]);
      meshes.char_arm = mbArm.build(gl);

      const mbLeg = new MeshBuilder(MAT.MATTE_FABRIC);
      mbLeg.addBox(0, -0.10, 0, 0.125, 0.20, 0.125, [0.22, 0.35, 0.58]);
      mbLeg.setMat(MAT.ROUGH_LEATHER);
      mbLeg.addBox(0, -0.23, 0.02, 0.138, 0.09, 0.17, [0.32, 0.19, 0.10]);
      meshes.char_leg = mbLeg.build(gl);

      const mbSel = new MeshBuilder();
      mbSel.addBox(0, 0.05, -0.46, 0.92, 0.04, 0.05, [1, 0.95, 0.52]);
      mbSel.addBox(0, 0.05, 0.46, 0.92, 0.04, 0.05, [1, 0.95, 0.52]);
      mbSel.addBox(-0.46, 0.05, 0, 0.05, 0.04, 0.92, [1, 0.95, 0.52]);
      mbSel.addBox(0.46, 0.05, 0, 0.05, 0.04, 0.92, [1, 0.95, 0.52]);
      meshes.selector = mbSel.build(gl);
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

          if (tt === TILES.DIRT) sumDirt += w;
          if (tt === TILES.PATH) sumPath += w;
          if (tt === TILES.WATER || tt === TILES.BRIDGE || tt === TILES.PIER) sumWater += w;
          if (tt === TILES.HOUSE_WALL || tt === TILES.HOUSE_ROOF || tt === TILES.DOOR ||
              tt === TILES.SHOP_WALL || tt === TILES.SHOP_ROOF || tt === TILES.SHOP_COUNTER ||
              tt === TILES.DIRT || tt === TILES.SHIPPING_BIN || tt === TILES.WELL) {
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

      // Depressão orgânica suave mergulhando no leito do rio/lagoa!
      if (wWater > 0.01) {
        const curT = tiles[gz][gx];
        if (curT === TILES.WATER || curT === TILES.BRIDGE || curT === TILES.PIER) {
          h = -0.36;
        } else {
          h = h * (1.0 - wWater) - 0.28 * wWater;
        }
      }

      return { h, wDirt, wPath };
    }

    function buildHorizonAndOuterValley(season) {
      if (horizonMesh) gl.deleteBuffer(horizonMesh.buf);
      const mbHor = new MeshBuilder(MAT.ROUGH_WOOD);
      const cx = MAP_WIDTH / 2;
      const cz = MAP_HEIGHT / 2;

      const meadowCol = season === 'Outono'
        ? [0.58, 0.44, 0.20]
        : season === 'Inverno'
          ? [0.80, 0.87, 0.93]
          : [0.27, 0.50, 0.22];

      mbHor.addBox(cx, -0.24, cz, 210, 0.2, 210, meadowCol);

      const hillCol = season === 'Outono'
        ? [0.56, 0.38, 0.20]
        : season === 'Inverno'
          ? [0.74, 0.82, 0.90]
          : [0.24, 0.47, 0.23];
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        const r = 32 + (i % 3) * 6;
        mbHor.addSphere(cx + Math.cos(a) * r, -1.0, cz + Math.sin(a) * r, 13, 4.2 + (i % 4) * 1.2, 13, 6, 10, hillCol);
      }

      mbHor.setMat(MAT.ROUGH_STONE);
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        const r = 58 + (i % 4) * 7;
        const mx = cx + Math.cos(a) * r;
        const mz = cz + Math.sin(a) * r;
        const mh = 11 + (i % 5) * 4.2;
        const mCol = season === 'Inverno'
          ? [0.58, 0.68, 0.80]
          : (i % 2 === 0 ? [0.28, 0.40, 0.46] : [0.33, 0.45, 0.49]);
        mbHor.addCone(mx, -2, mz, 17, 2.4, mh * 0.72, 7, mCol);
        if (mh > 13 || season === 'Inverno') {
          mbHor.addCone(mx, -2 + mh * 0.68, mz, 3.8, 0.2, mh * 0.36, 7, [0.94, 0.96, 0.99]);
        }
      }

      // Bosques volumosos Ghibli cercando o vale pelo lado de fora da cerca
      const rngOut = makeRng(55123);
      const sh = season === 'Outono' ? [0.48, 0.20, 0.12] : [0.12, 0.32, 0.17];
      const md = season === 'Outono' ? [0.76, 0.38, 0.16] : [0.22, 0.52, 0.22];
      const sn = season === 'Outono' ? [0.94, 0.62, 0.22] : [0.42, 0.74, 0.28];
      for (let i = 0; i < 72; i++) {
        const a = rngOut() * Math.PI * 2;
        const dist = 23 + rngOut() * 15;
        const tx = cx + Math.cos(a) * dist * 1.25;
        const tz = cz + Math.sin(a) * dist * 0.95;
        if (tx > -1.5 && tx < MAP_WIDTH + 1.5 && tz > -1.5 && tz < MAP_HEIGHT + 1.5) continue;
        const s = 1.0 + rngOut() * 0.8;
        mbHor.setMat(MAT.ROUGH_WOOD);
        mbHor.addCone(tx, -0.15, tz, 0.22 * s, 0.12 * s, 1.2 * s, 6, [0.38, 0.23, 0.12]);
        mbHor.addCanopyPuff(tx, 1.5 * s, tz, 0.88 * s, 0.78 * s, 0.88 * s, [tx, 1.3 * s, tz], sh, md, sn);
      }

      horizonMesh = mbHor.build(gl);
    }

    function buildWorldGeometry(tiles, season) {
      if (staticWorldMesh) gl.deleteBuffer(staticWorldMesh.buf);
      if (foliageMesh) gl.deleteBuffer(foliageMesh.buf);
      if (waterMesh) gl.deleteBuffer(waterMesh.buf);
      if (atlasTex) gl.deleteTexture(atlasTex);

      atlasTex = buildAtlasTexture(gl, season);
      builtSeason = season;
      objectsBatchKey = '';
      buildHorizonAndOuterValley(season);

      const mb = new MeshBuilder(MAT.ROUGH_WOOD);
      const mbFol = new MeshBuilder(MAT.WAXY_FOLIAGE);
      const mbW = new MeshBuilder(MAT.GLAZED_GLASS);
      const rng = makeRng(202604);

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
               t === TILES.WELL || t === TILES.SHIPPING_BIN;
      };

      // Marcador especial de material do terreno contínuo (`metallic: -1.0` ativa splatting orgânico no shader!)
      mb.setMat({ roughness: 0.90, metallic: -1.0 });
      for (let j = 0; j < gh; j++) {
        for (let i = 0; i < gw; i++) {
          const x0 = i / SUB, x1 = (i + 1) / SUB;
          const z0 = j / SUB, z1 = (j + 1) / SUB;
          const v00 = hGrid[j][i], v10 = hGrid[j][i + 1];
          const v11 = hGrid[j + 1][i + 1], v01 = hGrid[j + 1][i];

          const nx = (v00.h - v10.h) * SUB;
          const nz = (v00.h - v01.h) * SUB;
          const nl = Math.hypot(nx, 1.0, nz) || 1;
          const n = [nx / nl, 1.0 / nl, nz / nl];

          const ao = (wx, wz, hVal) => {
            let shade = isBuildingShadowed(wx, wz) ? 0.74 : 1.0;
            if (hVal < -0.10) shade *= 0.82; // Escurece leito profundo do rio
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

      // 2. Arquitetura Medieval Aconchegante (Chalé da Fazenda & Guilda/Armazém do Pedro)
      buildCozyFarmhouse(mb, mbFol, season);
      buildMerchantGuildShop(mb, mbFol, season);

      // 3. Grama Densa, Arbustos, Flores, Ponte Arqueada, Água e Detalhes Artesanais por Bloco
      const grassBase = season === 'Outono'
        ? [0.46, 0.34, 0.13]
        : season === 'Inverno'
          ? [0.68, 0.78, 0.86]
          : [0.15, 0.42, 0.16];
      const grassTipA = season === 'Outono'
        ? [0.84, 0.62, 0.22]
        : season === 'Inverno'
          ? [0.92, 0.96, 1.0]
          : [0.38, 0.74, 0.24];
      const grassTipB = season === 'Outono'
        ? [0.76, 0.46, 0.18]
        : season === 'Inverno'
          ? [0.85, 0.92, 0.98]
          : [0.52, 0.80, 0.28];

      for (let y = 0; y < MAP_HEIGHT; y++) {
        for (let x = 0; x < MAP_WIDTH; x++) {
          const t = tiles[y][x];
          const cx = x + 0.5;
          const cz = y + 0.5;
          const surfH = getTileWeightsAndHeight(cx, cz, tiles).h;

          if (t === TILES.WATER) {
            mbW.addQuad(
              [x, -0.13, y], [x + 1, -0.13, y], [x + 1, -0.13, y + 1], [x, -0.13, y + 1],
              [0, 1, 0], slotUv(ATLAS_SLOTS.WATER)
            );

            const nearLand =
              (x > 0 && tiles[y][x - 1] !== TILES.WATER) ||
              (x < MAP_WIDTH - 1 && tiles[y][x + 1] !== TILES.WATER) ||
              (y > 0 && tiles[y - 1][x] !== TILES.WATER) ||
              (y < MAP_HEIGHT - 1 && tiles[y + 1][x] !== TILES.WATER);

            if (nearLand && rng() < 0.55) {
              // Seixos ribeirinhos + Juncos/Taboas densas
              mb.setMat(MAT.ROUGH_STONE);
              mb.addSphere(cx + (rng() - 0.5) * 0.6, -0.20, cz + (rng() - 0.5) * 0.6, 0.14, 0.08, 0.12, 4, 6, [0.54, 0.53, 0.50]);
              for (let r = 0; r < 4; r++) {
                const rx = cx + (rng() - 0.5) * 0.62;
                const rz = cz + (rng() - 0.5) * 0.62;
                const rh = 0.46 + rng() * 0.28;
                mbFol.addBlade(rx, -0.18, rz, rng() * 6.28, 0.08, 0.065, rh, [0.15, 0.40, 0.16], [0.36, 0.68, 0.24]);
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
            mbW.addQuad(
              [x, -0.13, y], [x + 1, -0.13, y], [x + 1, -0.13, y + 1], [x, -0.13, y + 1],
              [0, 1, 0], slotUv(ATLAS_SLOTS.WATER)
            );
            const arch = t === TILES.BRIDGE ? Math.sin(((cx - 20.0) / 5.0) * Math.PI) * 0.16 : 0.02;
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
            } else if (t === TILES.PIER && x === 22) {
              mb.setMat(MAT.CAST_IRON);
              mb.addBox(x + 0.86, 0.42, cz - 0.36, 0.09, 0.68, 0.09, [0.24, 0.26, 0.30]);
              mb.setMat(MAT.GLAZED_GLASS);
              mb.addSphere(x + 0.86, 0.78, cz - 0.36, 0.10, 0.11, 0.10, 5, 8, [1.0, 0.90, 0.50]);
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
              mbFol.addBlade(gx, surfH, gz, ang, 0.09, 0.085, gh, grassBase, patchTone);
              mbFol.addBlade(gx + 0.05, surfH, gz - 0.04, ang + 2.0, 0.08, 0.075, gh * 0.86, grassBase, patchTone);
            }

            if (t === TILES.GRASS_FLOWER && season !== 'Inverno') {
              const fCols = [[1, 0.86, 0.28], [1, 0.56, 0.72], [0.62, 0.78, 1.0], [0.98, 0.96, 0.90]];
              for (let f = 0; f < 2; f++) {
                const fx = x + 0.20 + rng() * 0.60;
                const fz = y + 0.20 + rng() * 0.60;
                const fc = fCols[(x + y + f) % fCols.length];
                mbFol.addBlade(fx, surfH, fz, rng() * 3.14, 0.03, 0.04, 0.24, grassBase, grassTipA);
                mbFol.setMat(MAT.GLOSSY_FRUIT);
                mbFol.addSphere(fx, surfH + 0.25, fz, 0.07, 0.04, 0.07, 4, 6, fc);
              }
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

          // Estruturas individuais fora da Casa e do Armazém
          if (t === TILES.SHOP_COUNTER) {
            mb.setMat(MAT.VARNISHED_WOOD);
            const woodUv = slotUv(ATLAS_SLOTS.WOOD);
            mb.addBox(cx, 0.38, cz + 0.55, 0.98, 0.76, 0.78, [1, 1, 1], woodUv, woodUv);
            mb.setMat(MAT.GLOSSY_FRUIT);
            mb.addSphere(cx - 0.20, 0.82, cz + 0.55, 0.10, 0.08, 0.10, 4, 6, [0.90, 0.28, 0.20]);
            mb.addSphere(cx + 0.16, 0.82, cz + 0.55, 0.10, 0.08, 0.10, 4, 6, [0.96, 0.82, 0.22]);
          } else if (t === TILES.SHIPPING_BIN) {
            mb.setMat(MAT.VARNISHED_WOOD);
            const woodUv = slotUv(ATLAS_SLOTS.WOOD);
            mb.addBox(cx, 0.32, cz, 0.86, 0.64, 0.74, [0.86, 0.68, 0.50], woodUv, woodUv);
            mb.setMat(MAT.ROUGH_WOOD);
            mb.addStorybookRoof(cx, 0.62, cz, 0.94, 0.22, 0.84, [0.58, 0.35, 0.17], [0.58, 0.35, 0.17], [0.36, 0.21, 0.11]);
            mb.setMat(MAT.BRUSHED_COPPER);
            mb.addBox(cx, 0.54, cz + 0.39, 0.18, 0.15, 0.06, [0.94, 0.76, 0.26]);
          } else if (t === TILES.WELL) {
            mb.appendBuilder(buildIsolatedAssetBuilder('well'), cx, 0, cz);
          } else if (t === TILES.LAMP) {
            mb.setMat(MAT.ROUGH_STONE);
            mb.addCone(cx, surfH, cz, 0.24, 0.18, 0.20, 8, [0.52, 0.51, 0.49]);
            mb.setMat(MAT.CAST_IRON);
            mb.addBox(cx, surfH + 0.68, cz, 0.10, 1.08, 0.10, [0.22, 0.24, 0.28]);
            mb.addBox(cx + 0.10, surfH + 1.24, cz, 0.26, 0.06, 0.06, [0.22, 0.24, 0.28]);
            mb.setMat(MAT.GLAZED_GLASS);
            mb.addBox(cx + 0.18, surfH + 1.08, cz, 0.22, 0.26, 0.22, [1.0, 0.90, 0.52]);
            mb.setMat(MAT.CAST_IRON);
            mb.addCone(cx + 0.18, surfH + 1.21, cz, 0.20, 0.02, 0.16, 4, [0.20, 0.22, 0.26]);
          } else if (t === TILES.FENCE) {
            mb.setMat(MAT.ROUGH_WOOD);
            mb.addCone(cx - 0.34, surfH, cz, 0.09, 0.07, 0.74, 6, [0.46, 0.28, 0.14]);
            mb.addCone(cx + 0.34, surfH, cz, 0.09, 0.07, 0.74, 6, [0.46, 0.28, 0.14]);
            mb.addBox(cx, surfH + 0.50, cz, 0.98, 0.09, 0.06, [0.58, 0.36, 0.17]);
            mb.addBox(cx, surfH + 0.26, cz, 0.98, 0.09, 0.06, [0.58, 0.36, 0.17]);
            if (rng() < 0.42) {
              mbFol.addCanopyPuff(cx, surfH + 0.24, cz, 0.38, 0.28, 0.34, [cx, surfH, cz], [0.14, 0.38, 0.16], [0.25, 0.58, 0.22], patchToneOrDefault(season));
            }
          }
        }
      }

      staticWorldMesh = mb.build(gl);
      foliageMesh = mbFol.build(gl);
      waterMesh = mbW.build(gl);
    }

    function patchToneOrDefault(season) {
      return season === 'Outono' ? [0.84, 0.56, 0.20] : season === 'Inverno' ? [0.90, 0.95, 1.0] : [0.44, 0.76, 0.28];
    }

    function ensureObjectsBatchMesh(state) {
      const entries = Object.entries(state.objects);
      const sig = `${builtSeason}|${entries.length}|` + entries.map(([k, o]) => `${k}:${o.type}`).join(',');
      if (objectsBatchMesh && objectsBatchKey === sig) return;
      if (objectsBatchMesh) gl.deleteBuffer(objectsBatchMesh.buf);
      objectsBatchKey = sig;

      const mbBatch = new MeshBuilder();
      for (const [k, obj] of entries) {
        const [ox, oy] = k.split(',').map(Number);
        const wx = ox + 0.5;
        const wz = oy + 0.5;
        const surfH = getTileWeightsAndHeight(wx, wz, state.tiles).h;
        const vHash = ((ox * 31) + (oy * 17)) >>> 0;
        const rot = (vHash % 8) * 0.785;

        if (obj.type === 'tree') {
          const sp = vHash % 3;
          const sc = 0.92 + (vHash % 5) * 0.06;
          mbBatch.appendBuilder(protoBuilders[`tree_${sp}`], wx, surfH, wz, sc, rot);
        } else if (obj.type === 'rock') {
          const rk = vHash % 3;
          mbBatch.appendBuilder(protoBuilders[`rock_${rk}`], wx, surfH, wz, 1.0, rot);
        } else if (obj.type === 'weed') {
          mbBatch.appendBuilder(protoBuilders.weed, wx, surfH, wz, 1.0, rot);
        } else if (obj.type === 'forage' && protoBuilders[obj.itemId]) {
          mbBatch.appendBuilder(protoBuilders[obj.itemId], wx, surfH, wz, 1.0, rot);
        } else if (protoBuilders[obj.type]) {
          mbBatch.appendBuilder(protoBuilders[obj.type], wx, surfH, wz, 1.0, 0);
        }
      }
      objectsBatchMesh = mbBatch.build(gl);
    }

    initSharedMeshes();

    let lastViewProj = mat4Identity();
    let lastInvViewProj = mat4Identity();
    let lastWidth = 1;
    let lastHeight = 1;

    function bindShadowAndDraw(mesh, sLoc, offset, scale = [1, 1, 1], rotY = 0, wind = 0, rotX = 0) {
      if (!mesh || mesh.count === 0) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
      gl.enableVertexAttribArray(sLoc.aPos);
      gl.vertexAttribPointer(sLoc.aPos, 3, gl.FLOAT, false, 13 * 4, 0);
      gl.uniform3fv(sLoc.uOffset, offset);
      gl.uniform3fv(sLoc.uScale, scale);
      gl.uniform1f(sLoc.uRotY, rotY);
      gl.uniform1f(sLoc.uRotX, rotX);
      gl.uniform1f(sLoc.uWindStrength, wind);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    }

    function bindAttribAndDraw(mesh, offset, scale = [1, 1, 1], rotY = 0, tint = [1, 1, 1], opts = {}) {
      if (!mesh || mesh.count === 0) return;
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

      gl.uniform3fv(loc.uOffset, offset);
      gl.uniform3fv(loc.uScale, scale);
      gl.uniform1f(loc.uRotY, rotY);
      gl.uniform1f(loc.uRotX, opts.rotX || 0.0);
      gl.uniform1f(loc.uWindStrength, opts.wind || 0.0);
      gl.uniform3fv(loc.uTint, tint);
      gl.uniform1f(loc.uUnlit, opts.unlit ? 1.0 : 0.0);
      gl.uniform1f(loc.uIsSky, opts.isSky ? 1.0 : 0.0);
      gl.uniform1f(loc.uIsWater, opts.isWater ? 1.0 : 0.0);
      gl.uniform1f(loc.uAlpha, opts.alpha !== undefined ? opts.alpha : 1.0);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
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

    function computeCameraVectors(state, camCfg) {
      const px = (camCfg.smoothX !== undefined ? camCfg.smoothX : state.player.x) + 0.5;
      const pz = (camCfg.smoothZ !== undefined ? camCfg.smoothZ : state.player.y) + 0.5;
      const yaw = camCfg.smoothYaw !== undefined ? camCfg.smoothYaw : camCfg.yaw;
      const pitch = camCfg.smoothPitch !== undefined ? camCfg.smoothPitch : camCfg.pitch;
      const dist = camCfg.smoothDist !== undefined ? camCfg.smoothDist : camCfg.dist;

      if (camCfg.mode === 'first') {
        const eye = [px, 1.12, pz];
        const fx = Math.sin(yaw) * Math.cos(pitch);
        const fy = Math.sin(pitch);
        const fz = -Math.cos(yaw) * Math.cos(pitch);
        return { eye, target: [eye[0] + fx, eye[1] + fy, eye[2] + fz], focus: [px, 0, pz] };
      }

      const ox = -Math.sin(yaw) * Math.cos(pitch) * dist;
      const oy = Math.sin(-pitch) * dist + 0.85;
      const oz = Math.cos(yaw) * Math.cos(pitch) * dist;
      const eye = [px + ox, Math.max(0.75, oy), pz + oz];
      return { eye, target: [px, 0.68, pz], focus: [px, 0, pz] };
    }

    function drawRipeCropBySpecies(cropId, wx, wy, wz, bob, windAmp) {
      const def = CROPS[cropId];
      if (!def) return;
      if (cropId === 'pumpkin') {
        bindAttribAndDraw(meshes.ripe_pumpkin, [wx, wy + 0.02 + bob, wz]);
      } else if (cropId === 'corn') {
        bindAttribAndDraw(meshes.ripe_corn, [wx, wy + 0.02, wz], [1, 1, 1], 0, [1, 1, 1], { wind: windAmp * 0.7 });
      } else if (cropId === 'strawberry' || cropId === 'blueberry' || cropId === 'cranberry') {
        bindAttribAndDraw(meshes.crop_3_leaf, [wx, wy + 0.03, wz], [1, 1, 1], 0, [1, 1, 1], { wind: windAmp * 0.7 });
        bindAttribAndDraw(meshes.ripe_berries, [wx, wy + 0.03 + bob, wz], [1, 1, 1], 0, hexToRgb(def.color));
      } else if (cropId === 'parsnip' || cropId === 'winter_root') {
        bindAttribAndDraw(meshes.ripe_root, [wx, wy + 0.02 + bob * 0.5, wz], [1, 1, 1], 0, hexToRgb(def.color), { wind: windAmp * 0.6 });
      } else if (cropId === 'frost_bloom') {
        bindAttribAndDraw(meshes.crop_3_leaf, [wx, wy + 0.03, wz]);
        bindAttribAndDraw(meshes.ripe_frost, [wx, wy + 0.04 + bob, wz]);
      } else {
        bindAttribAndDraw(meshes.crop_3_leaf, [wx, wy + 0.03, wz], [1, 1, 1], 0, [1, 1, 1], { wind: windAmp * 0.7 });
        bindAttribAndDraw(meshes.crop_3_fruit, [wx, wy + 0.04 + bob, wz], [1, 1, 1], 0, hexToRgb(def.color));
      }
    }

    function renderScene(state, runtime, camCfg) {
      const season = STATE.getSeasonName(state);
      if (builtSeason !== season || !staticWorldMesh) {
        buildWorldGeometry(state.tiles, season);
      }
      ensureObjectsBatchMesh(state);

      const w = canvasEl.width;
      const h = canvasEl.height;
      lastWidth = runtime.viewW || w;
      lastHeight = runtime.viewH || h;

      const atm = getAtmosphereColors(state.timeMinutes, state.weather);
      const tCols = getSeasonTerrainColors(season);
      const { eye, target, focus } = computeCameraVectors(state, camCfg);
      const windAmp = state.weather === 'rainy' ? 0.085 : 0.045;
      const uTimeVal = runtime.animTick * 0.016;
      const dirToRotY = { down: 0, right: -Math.PI / 2, up: Math.PI, left: Math.PI / 2 };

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

        bindShadowAndDraw(staticWorldMesh, shadowFBO.sLoc, [0, 0, 0]);
        bindShadowAndDraw(objectsBatchMesh, shadowFBO.sLoc, [0, 0, 0], [1, 1, 1], 0, windAmp * 0.55);

        for (const [, pos] of Object.entries(state.npcStates)) {
          bindShadowAndDraw(meshes.char_torso, shadowFBO.sLoc, [pos.x + 0.5, 0, pos.y + 0.5], [1, 1, 1], dirToRotY[pos.dir] || 0);
          bindShadowAndDraw(meshes.char_head, shadowFBO.sLoc, [pos.x + 0.5, 0, pos.y + 0.5]);
        }
        bindShadowAndDraw(meshes.char_torso, shadowFBO.sLoc, [state.player.x + 0.5, 0, state.player.y + 0.5], [1, 1, 1], dirToRotY[state.player.dir] || 0);
        bindShadowAndDraw(meshes.char_hat, shadowFBO.sLoc, [state.player.x + 0.5, 0, state.player.y + 0.5]);

        if (shadowFBO.sLoc.aPos >= 0) gl.disableVertexAttribArray(shadowFBO.sLoc.aPos);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }

      // PASSO 2: RENDERIZAÇÃO PRINCIPAL COZY FANTASY
      gl.viewport(0, 0, w, h);
      gl.clearColor(atm.horizonColor[0], atm.horizonColor[1], atm.horizonColor[2], 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      // Lente cinematográfica (~45mm em Órbita para valorizar profundidade e proporções)
      const fov = camCfg.mode === 'first' ? 1.02 : 0.76;
      const proj = mat4Perspective(fov, Math.max(0.5, w / Math.max(1, h)), 0.15, 270);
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

      gl.uniformMatrix4fv(loc.uViewProj, false, lastViewProj);
      gl.uniformMatrix4fv(loc.uLightViewProj, false, lightVP);
      gl.uniform3fv(loc.uCamPos, eye);
      gl.uniform3fv(loc.uSunDir, atm.sunDir);
      gl.uniform3fv(loc.uSunColor, atm.sunColor);
      gl.uniform3fv(loc.uSkyAmbient, atm.skyAmbient);
      gl.uniform3fv(loc.uGroundAmbient, atm.groundAmbient);
      gl.uniform3fv(loc.uHorizonColor, atm.horizonColor);
      gl.uniform3fv(loc.uZenithColor, atm.zenithColor);
      gl.uniform3fv(loc.uFogColor, atm.horizonColor);
      gl.uniform3fv(loc.uMatOverride, [0, 0.8, 0.0]);
      gl.uniform3fv(loc.uGrassColorA, tCols.grassA);
      gl.uniform3fv(loc.uGrassColorB, tCols.grassB);
      gl.uniform3fv(loc.uDirtColorA, tCols.dirtA);
      gl.uniform3fv(loc.uDirtColorB, tCols.dirtB);
      gl.uniform1f(loc.uFogNear, 28.0);
      gl.uniform1f(loc.uFogFar, 92.0);
      gl.uniform1f(loc.uTime, uTimeVal);
      gl.uniform1f(loc.uPointStrength, atm.pointStrength);

      const lightPts = [
        8.25, 1.25, 8.2,
        14.5, 1.2, 7.5,
        28.5, 1.2, 11.5,
        35.5, 1.2, 11.5,
        28.5, 1.2, 14.5,
        31.0, 1.25, 8.3
      ];
      gl.uniform3fv(loc.uPointPos, new Float32Array(lightPts));

      // 1. Domo de Céu 360° + Estrelas + Sol/Lua
      gl.depthMask(false);
      bindAttribAndDraw(skyDomeMesh, [eye[0], 0, eye[2]], [1, 1, 1], 0, [1, 1, 1], { isSky: true });
      if (atm.starAlpha > 0.02) {
        bindAttribAndDraw(starFieldMesh, [eye[0], 0, eye[2]], [1, 1, 1], runtime.animTick * 0.0002, [1, 1, 1], {
          unlit: true,
          alpha: atm.starAlpha
        });
      }

      const cx = MAP_WIDTH / 2, cz = MAP_HEIGHT / 2;
      if (state.timeMinutes <= 1185) {
        const sunPos = [
          cx + atm.sunDir[0] * 84,
          Math.max(7, atm.sunDir[1] * 84),
          cz + atm.sunDir[2] * 84
        ];
        bindAttribAndDraw(meshes.sphere, sunPos, [3.4, 3.4, 3.4], 0, [1.0, 0.96, 0.76], { unlit: true });
        bindAttribAndDraw(meshes.sphere, sunPos, [6.4, 6.4, 6.4], 0, atm.sunColor, { unlit: true, alpha: 0.24 });
      } else {
        const moonPos = [cx - 38, 46, cz - 36];
        bindAttribAndDraw(meshes.sphere, moonPos, [2.5, 2.5, 2.5], 0, [0.95, 0.97, 1.0], { unlit: true });
        bindAttribAndDraw(meshes.sphere, moonPos, [4.8, 4.8, 4.8], 0, [0.65, 0.78, 1.0], { unlit: true, alpha: 0.2 });
      }
      gl.depthMask(true);

      // Nuvens fofas Ghibli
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

      // 2. Horizonte 360°, Terreno Contínuo + Arquitetura Medieval, Grama/Flores densas, Floresta Batched e Água
      bindAttribAndDraw(horizonMesh, [0, 0, 0]);
      bindAttribAndDraw(staticWorldMesh, [0, 0, 0]);
      bindAttribAndDraw(foliageMesh, [0, 0, 0], [1, 1, 1], 0, [1, 1, 1], { wind: windAmp });

      const treeTint = season === 'Outono'
        ? [1.32, 0.72, 0.36]
        : season === 'Inverno'
          ? [0.88, 0.97, 1.14]
          : [1.0, 1.02, 0.96];
      bindAttribAndDraw(objectsBatchMesh, [0, 0, 0], [1, 1, 1], 0, treeTint, { wind: windAmp * 0.55 });
      bindAttribAndDraw(waterMesh, [0, 0, 0], [1, 1, 1], 0, [1, 1, 1], { isWater: true, alpha: 0.84 });

      // 3. Canteiros esculpidos e plantações detalhadas 3D
      for (const [k, plot] of Object.entries(state.tilled)) {
        const [tx, ty] = k.split(',').map(Number);
        const wx = tx + 0.5;
        const wz = ty + 0.5;
        const wy = getTileWeightsAndHeight(wx, wz, state.tiles).h;
        bindAttribAndDraw(plot.watered ? meshes.tilledWet : meshes.tilledDry, [wx, wy, wz]);

        if (plot.crop) {
          const def = CROPS[plot.crop.id];
          if (!def) continue;
          const needed = plot.crop.isRegrow ? def.regrowDays : def.days;
          const progress = plot.crop.ready ? 1 : plot.crop.stageDays / Math.max(1, needed);

          if (progress <= 0.15) {
            bindAttribAndDraw(meshes.crop_0, [wx, wy + 0.02, wz]);
          } else if (progress < 0.6) {
            bindAttribAndDraw(meshes.crop_1, [wx, wy + 0.02, wz], [1, 1, 1], 0, [1, 1, 1], { wind: windAmp * 0.8 });
          } else if (!plot.crop.ready) {
            bindAttribAndDraw(meshes.crop_2, [wx, wy + 0.02, wz], [1, 1, 1], 0, [1, 1, 1], { wind: windAmp * 0.8 });
          } else {
            const bob = Math.sin(runtime.animTick * 0.08 + tx + ty) * 0.02;
            drawRipeCropBySpecies(plot.crop.id, wx, wy, wz, bob, windAmp);
          }
        }
      }

      // 4. Mira 3D discreta
      if (runtime.targetTile3D) {
        const mx = runtime.targetTile3D.x + 0.5;
        const mz = runtime.targetTile3D.y + 0.5;
        const my = getTileWeightsAndHeight(mx, mz, state.tiles).h;
        bindAttribAndDraw(meshes.selector, [mx, my + 0.02, mz], [1, 1, 1], 0, [1, 1, 1], { unlit: true, alpha: 0.78 });
      }

      // 5. Personagens 3D sobre o relevo suave do terreno
      const activeSlot = state.inventory[state.selectedSlot];
      const activeDef = activeSlot ? ITEMS[activeSlot.id] : null;
      const heldToolKey = (activeDef && activeDef.category === 'tool') ? `tool_${activeDef.toolType}` : null;

      for (const [id, pos] of Object.entries(state.npcStates)) {
        const npc = NPCS[id];
        const nx = pos.x + 0.5, nz = pos.y + 0.5;
        const ny = getTileWeightsAndHeight(nx, nz, state.tiles).h;
        drawCharacter3D(nx, Math.max(0, ny), nz, dirToRotY[pos.dir] || 0, 0, 0, {
          shirt: hexToRgb(npc.shirtColor),
          hair: hexToRgb(npc.hairColor),
          hasHat: false,
          hasPack: false,
          toolMesh: null
        });
      }

      if (camCfg.mode !== 'first') {
        const px = state.player.x + 0.5, pz = state.player.y + 0.5;
        const py = Math.max(0, getTileWeightsAndHeight(px, pz, state.tiles).h);
        drawCharacter3D(
          px, py, pz,
          dirToRotY[state.player.dir] || 0,
          runtime.walkPhase,
          runtime.swingTimer,
          {
            shirt: hexToRgb('#c94c38'),
            hair: hexToRgb('#4e2e14'),
            hasHat: true,
            hasPack: true,
            toolMesh: heldToolKey ? meshes[heldToolKey] : null
          }
        );
      } else if (heldToolKey && meshes[heldToolKey]) {
        const yaw = camCfg.smoothYaw !== undefined ? camCfg.smoothYaw : camCfg.yaw;
        const pitch = camCfg.smoothPitch !== undefined ? camCfg.smoothPitch : camCfg.pitch;
        const fx = Math.sin(yaw) * Math.cos(pitch);
        const fy = Math.sin(pitch);
        const fz = -Math.cos(yaw) * Math.cos(pitch);
        const rx = Math.cos(yaw), rz = Math.sin(yaw);
        const bob1p = runtime.walkPhase > 0 ? Math.sin(runtime.walkPhase * 0.5) * 0.025 : 0;
        const swingAng = runtime.swingTimer > 0 ? Math.sin((runtime.swingTimer / 0.18) * Math.PI) * 0.95 : 0.25;
        bindAttribAndDraw(
          meshes[heldToolKey],
          [eye[0] + fx * 0.58 + rx * 0.28, eye[1] - 0.26 + fy * 0.42 + bob1p, eye[2] + fz * 0.58 + rz * 0.28],
          [0.75, 0.75, 0.75], -yaw + Math.PI, [1, 1, 1], { rotX: swingAng }
        );
      }

      // 6. Bóia de pesca e Partículas Ambientais 3D
      if (runtime.fishing) {
        const fx = runtime.fishing.tileX + 0.5;
        const fz = runtime.fishing.tileY + 0.5;
        const fy = -0.1 + Math.sin(runtime.animTick * 0.2) * 0.04;
        const col = runtime.fishing.phase === 'catching' ? [1, 0.9, 0.2] : [0.95, 0.28, 0.2];
        bindAttribAndDraw(meshes.sphere, [fx, fy, fz], [0.09, 0.09, 0.09], 0, col, { unlit: true });
      }

      for (const p of runtime.particles3D || []) {
        bindAttribAndDraw(meshes.sphere, [p.x, p.y, p.z], [p.size, p.size * 0.65, p.size], p.life * 2.5, p.color, {
          unlit: true,
          alpha: Math.max(0.15, p.life / p.maxLife)
        });
      }
    }

    function drawCharacter3D(wx, wy, wz, rotY, walkPhase, swingTimer, opts) {
      const bob = walkPhase > 0 ? Math.abs(Math.sin(walkPhase * 0.45)) * 0.06 : 0;
      const stride = walkPhase > 0 ? Math.sin(walkPhase * 0.45) * 0.09 : 0;
      const armSwing = swingTimer > 0 ? 0.22 : -stride;
      const c = Math.cos(rotY), s = Math.sin(rotY);
      const off = (lx, ly, lz) => [wx + lx * c - lz * s, wy + ly, wz + lx * s + lz * c];

      bindAttribAndDraw(meshes.char_leg, off(-0.11, 0.28, stride), [1, 1, 1], rotY);
      bindAttribAndDraw(meshes.char_leg, off(0.11, 0.28, -stride), [1, 1, 1], rotY);
      bindAttribAndDraw(meshes.char_arm, off(-0.26, 0.58 + bob, -armSwing), [1, 1, 1], rotY, opts.shirt);
      bindAttribAndDraw(meshes.char_arm, off(0.26, 0.58 + bob, armSwing), [1, 1, 1], rotY, opts.shirt);
      bindAttribAndDraw(meshes.char_torso, [wx, wy + bob, wz], [1, 1, 1], rotY, opts.shirt);
      if (opts.hasPack) {
        bindAttribAndDraw(meshes.char_pack, [wx, wy + bob, wz], [1, 1, 1], rotY);
        bindAttribAndDraw(meshes.char_scarf, [wx, wy + bob, wz], [1, 1, 1], rotY);
      }
      bindAttribAndDraw(meshes.char_head, [wx, wy + bob, wz], [1, 1, 1], rotY);
      bindAttribAndDraw(meshes.char_hair, [wx, wy + bob, wz], [1, 1, 1], rotY, opts.hair);
      if (opts.hasHat) {
        bindAttribAndDraw(meshes.char_hat, [wx, wy + bob, wz], [1, 1, 1], rotY);
      }
      if (opts.toolMesh) {
        const swingX = swingTimer > 0 ? 1.15 : 0.45;
        bindAttribAndDraw(opts.toolMesh, off(0.28, 0.34 + bob, 0.14 + armSwing), [0.82, 0.82, 0.82], rotY, [1, 1, 1], { rotX: swingX });
      }
    }

    function screenToTile(screenX, screenY) {
      const ndcX = (screenX / Math.max(1, lastWidth)) * 2 - 1;
      const ndcY = 1 - (screenY / Math.max(1, lastHeight)) * 2;
      const pNear = transformVec4(lastInvViewProj, ndcX, ndcY, -1, 1);
      const pFar = transformVec4(lastInvViewProj, ndcX, ndcY, 1, 1);
      if (Math.abs(pNear[3]) < 1e-6 || Math.abs(pFar[3]) < 1e-6) return null;

      const ox = pNear[0] / pNear[3], oy = pNear[1] / pNear[3], oz = pNear[2] / pNear[3];
      const fx = pFar[0] / pFar[3], fy = pFar[1] / pFar[3], fz = pFar[2] / pFar[3];
      const dy = fy - oy;
      if (Math.abs(dy) < 1e-5) return null;

      const t = (0.12 - oy) / dy;
      if (t <= 0) return null;
      const hitX = ox + (fx - ox) * t;
      const hitZ = oz + (fz - oz) * t;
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
        y: (0.5 - ndcY * 0.5) * lastHeight
      };
    }

    return {
      renderScene,
      screenToTile,
      projectToScreen,
      invalidateWorld: () => { builtSeason = null; objectsBatchKey = ''; }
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
