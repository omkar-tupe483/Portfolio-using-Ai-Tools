/* ==========================================================================
   WebGL2 Energy Fibres Engine
   - Instanced 96-segment strands with vertex-shader curve evaluation
   - Hero fan, particle wall beads, bokeh, brush, beam/hourglass, satin tube, iris
   - 2-level separable 9-tap Gaussian bloom (1/4 & 1/8) + exponential tone curve
   ========================================================================== */

export class FibreEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      powerPreference: "high-performance"
    });

    if (!this.gl) {
      this.supported = false;
      return;
    }

    this.supported = true;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    this.width = 0;
    this.height = 0;

    this._initExtensions();
    this._initPrograms();
    this._initGeometry();
    this.resize();
  }

  _initExtensions() {
    const gl = this.gl;
    const floatExt = gl.getExtension("EXT_color_buffer_float");
    this.useFloat = Boolean(floatExt);
    this.internalFormat = this.useFloat ? gl.RGBA16F : gl.RGBA8;
    this.texType = this.useFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  }

  _compile(type, source) {
    const gl = this.gl;
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const info = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`Shader compile error: ${info}`);
    }
    return shader;
  }

  _link(vsSource, fsSource) {
    const gl = this.gl;
    const vs = this._compile(gl.VERTEX_SHADER, vsSource);
    const fs = this._compile(gl.FRAGMENT_SHADER, fsSource);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const info = gl.getProgramInfoLog(prog);
      gl.deleteProgram(prog);
      throw new Error(`Program link error: ${info}`);
    }
    return prog;
  }

  _initPrograms() {
    const strandVS = `#version 300 es
      precision highp float;

      layout(location = 0) in vec2 aSeg;      // x = t in [0,1], y = side (-1 or +1)
      layout(location = 1) in vec4 aSeed1;
      layout(location = 2) in vec4 aSeed2;

      uniform vec2 uRes;
      uniform float uTime;
      uniform float uTau;
      uniform float uIntro;
      uniform float uMode;     // 0=hero fan, 1=brush, 2=beam/hourglass/tube, 3=iris
      uniform float uDPR;
      uniform float uAspect;
      uniform float uPortrait;

      // Camera & scene controls
      uniform float uDolly;
      uniform float uYaw;
      uniform float uFocus;
      uniform float uDof;
      uniform float uWidth;

      // Mode-specific params
      uniform vec2 uOrigin;
      uniform float uLength;
      uniform float uSpread;
      uniform float uReveal;
      uniform float uDensity;
      uniform float uAlpha;
      uniform float uWaveAmp;
      uniform float uDroop;
      uniform float uCurl;
      uniform float uWallX;
      uniform float uWallDim;
      uniform float uRoll;
      uniform float uRingRad;
      uniform float uTwist;
      uniform float uHourglass;
      uniform float uTubeMix;
      uniform float uTubeScale;
      uniform float uTubeZ;
      uniform float uTubeX;
      uniform float uTubeTilt;
      uniform float uIrisInner;
      uniform float uIrisOuter;
      uniform float uIrisTilt;
      uniform float uIrisY;

      out float vCross;
      out float vAlong;
      out float vAlpha;
      out float vHot;
      out float vDepthFade;

      const float PI = 3.14159265359;

      vec3 screenToWorld(float sx, float sy, float z) {
        float hh = tan(radians(15.0)) * (6.0 - z);
        float hw = hh * uAspect;
        return vec3((sx - 0.5) * 2.0 * hw, (0.5 - sy) * 2.0 * hh, z);
      }

      vec3 catmullRom(vec3 p0, vec3 p1, vec3 p2, vec3 p3, float t) {
        float t2 = t * t;
        float t3 = t2 * t;
        return 0.5 * (
          (2.0 * p1) +
          (-p0 + p2) * t +
          (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2 +
          (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
        );
      }

      vec3 evalTubePath(float t) {
        vec3 pts[16];
        pts[0]  = vec3(-1.35, -0.58, -0.45);
        pts[1]  = vec3(-0.95, -0.42, -0.20);
        pts[2]  = vec3(-0.52, -0.10,  0.05);
        pts[3]  = vec3(-0.18,  0.28,  0.25);
        pts[4]  = vec3( 0.08,  0.52,  0.30);
        pts[5]  = vec3( 0.28,  0.48,  0.12);
        pts[6]  = vec3( 0.26,  0.18, -0.18);
        pts[7]  = vec3( 0.02, -0.10, -0.32);
        pts[8]  = vec3(-0.26, -0.14, -0.15);
        pts[9]  = vec3(-0.34,  0.08,  0.18);
        pts[10] = vec3(-0.14,  0.26,  0.42);
        pts[11] = vec3( 0.24,  0.16,  0.36);
        pts[12] = vec3( 0.62, -0.12,  0.12);
        pts[13] = vec3( 0.98, -0.36, -0.12);
        pts[14] = vec3( 1.32, -0.48, -0.30);
        pts[15] = vec3( 1.68, -0.54, -0.45);

        float scaled = clamp(t, 0.0, 1.0) * 13.0;
        int i = int(floor(scaled));
        i = clamp(i, 0, 12);
        float f = fract(scaled);
        return catmullRom(pts[i], pts[i + 1], pts[i + 2], pts[i + 3], f);
      }

      vec3 evalCurve(float t, out float wallFade, out float rimShade) {
        wallFade = 1.0;
        rimShade = 1.0;

        float hh = tan(radians(15.0)) * 6.0;
        float hw = hh * uAspect;

        if (uMode < 1.5) {
          // Mode 0: Hero fan, Mode 1: Node brush
          float s = t * uReveal * uLength;
          float layerSnap = aSeed1.x < 0.55 ? floor(aSeed1.y * 7.0) / 6.0 : aSeed1.y;
          float theta0 = (layerSnap - 0.5) * uSpread;

          if (uMode > 0.5) {
            // Brush splits above and below stem
            float signSide = aSeed1.z < 0.5 ? -1.0 : 1.0;
            theta0 = signSide * (0.06 + pow(aSeed1.y, 0.85) * uSpread * 0.5);
          }

          vec3 pos = screenToWorld(uOrigin.x, uOrigin.y, 0.0);
          float ds = s / 20.0;
          float az = (aSeed2.x - 0.5) * 1.4;
          float closeBoost = aSeed2.y < 0.035 ? 1.8 : 1.0;

          float stemLen = uMode > 0.5 ? 0.14 : 0.0;
          float curS = 0.0;

          for (int i = 0; i < 20; i++) {
            curS += ds;
            float frac = curS / max(uLength, 0.001);
            float bend = mix(1.0 - exp(-curS * 3.8), 1.0 - exp(-curS * curS * 6.0), aSeed1.w);
            if (uMode > 0.5 && curS < stemLen) {
              bend *= smoothstep(0.0, stemLen, curS);
            }
            float freq = mix(1.6, 3.6, aSeed2.z);
            float waveFade = smoothstep(0.0, 0.35, frac);
            float wave = sin(curS * freq + aSeed2.w * 6.28318 - uTime * (0.7 + aSeed1.z * 0.8) * 1.4)
                         * (0.06 + 0.14 * aSeed1.w) * uWaveAmp * waveFade;
            float curl = uCurl * aSeed1.w * (1.0 - aSeed2.z) * theta0 * 0.55 * frac;
            float droop = -uDroop * pow(frac, 1.35);
            float heading = PI + theta0 * bend + wave + curl + droop;
            heading = max(heading, PI - 1.62);
            heading = min(heading, PI + 1.62);

            float dx = cos(heading) * ds;
            float dy = sin(heading) * ds;
            float dz = sin(az) * ds * 0.38 * closeBoost;
            pos += vec3(dx, dy, dz);
          }

          // Particle wall soft dim
          float sx = pos.x / (2.0 * hw) + 0.5;
          float raggedWall = uWallX + (aSeed1.z - 0.5) * 0.035;
          if (uWallDim > 0.01 && sx < raggedWall) {
            float edge = smoothstep(raggedWall - 0.06, raggedWall, sx);
            wallFade = mix(1.0, mix(0.30, 1.0, edge), uWallDim);
          }
          return pos;
        }

        if (uMode < 2.5) {
          // Mode 2: Beam -> Horn -> Hourglass -> Satin Tube
          float orderedAngle = floor(aSeed1.x * 72.0) / 72.0 * 6.2831853;
          float angle = mix(aSeed1.x * 6.2831853, orderedAngle, uHourglass);
          float ph = aSeed2.x * 6.2831853;

          // Horn / Beam geometry
          float len = uLength * uReveal;
          vec3 anchor = screenToWorld(uOrigin.x, uOrigin.y, 0.0);
          float xSpan = -t * len;
          float rHorn = mix(0.02, uRingRad, smoothstep(0.0, 1.0, t));
          vec3 pHorn = anchor + vec3(xSpan, cos(angle) * rHorn, sin(angle) * rHorn);

          // Hourglass geometry (ruled lines between two twisted rings)
          vec3 pA = vec3(-0.85, cos(angle) * uRingRad, sin(angle) * uRingRad);
          vec3 pB = vec3( 0.85, cos(angle + uTwist) * uRingRad, sin(angle + uTwist) * uRingRad);
          vec3 pHour = mix(pA, pB, t);

          vec3 p = mix(pHorn, pHour, uHourglass);

          // Roll around Z
          float cr = cos(uRoll);
          float sr = sin(uRoll);
          p.xy = mat2(cr, -sr, sr, cr) * p.xy;

          // Morph to Catmull-Rom satin tube
          if (uTubeMix > 0.001) {
            vec3 center = evalTubePath(t) * uTubeScale;
            vec3 nextC = evalTubePath(min(1.0, t + 0.02)) * uTubeScale;
            vec3 tang = normalize(nextC - center);
            vec3 up = abs(tang.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
            vec3 binorm = normalize(cross(tang, up));
            vec3 norm = cross(binorm, tang);
            float rad = 0.048 * uTubeScale * (0.45 + 0.55 * aSeed1.y);
            vec3 pTube = center + (norm * cos(ph) + binorm * sin(ph)) * rad;

            // Tilt in X and push towards camera
            float ct = cos(uTubeTilt);
            float st = sin(uTubeTilt);
            pTube.yz = mat2(ct, -st, st, ct) * pTube.yz;
            pTube.x += uTubeX;
            pTube.z += uTubeZ;

            p = mix(p, pTube, uTubeMix);

            // Satin tube shading: bright core, dark rim
            float rim = pow(abs(cos(ph)), 2.0);
            rimShade = mix(1.0, mix(0.12, 1.5, rim), uTubeMix);
          }

          return p;
        }

        // Mode 3: Radial Iris
        float a = aSeed1.x * 6.2831853 + uTime * 0.03 * (aSeed2.y - 0.5);
        float rVar = mix(0.86, 1.10, aSeed1.y);
        float r = mix(uIrisInner, uIrisOuter * rVar, t);
        vec3 p = vec3(cos(a) * r, sin(a) * r, (1.0 - t) * 0.25);
        float ct = cos(uIrisTilt);
        float st = sin(uIrisTilt);
        p.yz = mat2(ct, -st, st, ct) * p.yz;
        vec3 center = screenToWorld(0.5, uIrisY, 0.0);
        rimShade = mix(1.1, 0.7, t);
        return p + center;
      }

      vec4 projectPoint(vec3 worldPos) {
        // Camera dolly & yaw
        vec3 p = worldPos;
        float cy = cos(uYaw);
        float sy = sin(uYaw);
        p.xz = mat2(cy, -sy, sy, cy) * p.xz;

        float camZ = 6.0 - uDolly;
        float zDist = max(0.25, camZ - p.z);
        float f = 1.0 / tan(radians(15.0));
        vec2 ndc = vec2(p.x * f / (uAspect * zDist), p.y * f / zDist);
        return vec4(ndc, zDist, 1.0);
      }

      void main() {
        float t = aSeg.x;
        float side = aSeg.y;

        // Density culling
        if (aSeed2.w > uDensity) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vAlpha = 0.0;
          return;
        }

        float wf, rs;
        vec3 p0 = evalCurve(t, wf, rs);
        float dt = 0.012;
        float wf2, rs2;
        vec3 pPrev = evalCurve(max(0.0, t - dt), wf2, rs2);
        vec3 pNext = evalCurve(min(1.0, t + dt), wf2, rs2);

        vec4 c0 = projectPoint(p0);
        vec4 cPrev = projectPoint(pPrev);
        vec4 cNext = projectPoint(pNext);

        vec2 dir = (cNext.xy - cPrev.xy) * vec2(uAspect, 1.0);
        float lenDir = length(dir);
        vec2 tang = lenDir > 1e-5 ? dir / lenDir : vec2(1.0, 0.0);
        vec2 norm = vec2(-tang.y / uAspect, tang.x);

        float wDist = c0.z;
        float dofBlur = abs(wDist - uFocus) * uDof;
        float basePx = uWidth * uDPR * (6.0 / wDist) * (0.55 + 0.9 * aSeed1.z);
        float totalPx = basePx + dofBlur * uDPR;
        float dofAlpha = basePx / max(totalPx, 0.001);

        vec2 offsetNDC = norm * side * (totalPx / uRes.y) * 2.0;
        gl_Position = vec4(c0.xy + offsetNDC, 0.0, 1.0);

        float tipFade = smoothstep(0.0, 0.04, t) * smoothstep(1.0, 0.94, t);
        vCross = side;
        vAlong = t;
        vHot = (0.45 + 0.55 * aSeed2.x) * rs;
        vDepthFade = wf;
        vAlpha = uAlpha * dofAlpha * tipFade * wf * rs * (0.45 + 0.75 * aSeed2.y);
      }
    `;

    const strandFS = `#version 300 es
      precision highp float;

      in float vCross;
      in float vAlong;
      in float vAlpha;
      in float vHot;
      in float vDepthFade;

      uniform vec3 uColHighlight;
      uniform vec3 uColGold;
      uniform vec3 uColDeep;

      out vec4 fragColor;

      void main() {
        float x = vCross;
        float body = exp(-x * x * 2.4);
        float core = exp(-x * x * 14.0);
        float intensity = (body * 0.58 + core * 0.85) * vAlpha;

        vec3 baseCol = mix(uColGold, uColDeep, smoothstep(0.2, 1.0, vAlong));
        vec3 col = mix(baseCol, uColHighlight, clamp(core * vHot, 0.0, 1.0));

        // Linear space
        col = col * col;
        fragColor = vec4(col * intensity, intensity);
      }
    `;

    const beadVS = `#version 300 es
      precision highp float;

      layout(location = 0) in vec2 aQuad;
      layout(location = 1) in vec4 aSeed1;
      layout(location = 2) in vec4 aSeed2;

      uniform vec2 uRes;
      uniform float uTime;
      uniform float uDPR;
      uniform float uAspect;
      uniform float uDolly;
      uniform float uYaw;
      uniform float uWallX;
      uniform float uAlpha;
      uniform float uOriginY;
      uniform float uSpread;
      uniform float uLength;
      uniform float uWaveAmp;
      uniform float uDroop;

      out vec2 vUV;
      out float vAlpha;
      out float vDisc;

      const float PI = 3.14159265359;

      void main() {
        float hh = tan(radians(15.0)) * 6.0;
        float hw = hh * uAspect;

        float isWall = step(0.38, aSeed1.x);
        float isBig = step(0.93, aSeed2.x);
        vDisc = isBig;

        float layerSnap = aSeed1.y < 0.55 ? floor(aSeed1.z * 7.0) / 6.0 : aSeed1.z;
        float theta0 = (layerSnap - 0.5) * uSpread;

        vec3 pos = vec3(hw, (0.5 - uOriginY) * 2.0 * hh, 0.0);
        float targetX = uWallX + (aSeed1.w - 0.5) * 0.035 - 0.008;
        float ds = uLength / 28.0;
        float az = (aSeed2.y - 0.5) * 1.4;

        vec3 chosen = pos;
        for (int i = 0; i < 28; i++) {
          float curS = float(i + 1) * ds;
          float frac = curS / max(uLength, 0.001);
          float bend = mix(1.0 - exp(-curS * 3.8), 1.0 - exp(-curS * curS * 6.0), aSeed2.z);
          float freq = mix(1.6, 3.6, aSeed2.w);
          float wave = sin(curS * freq + aSeed1.w * 6.28318 - uTime * 1.1) * 0.12 * uWaveAmp * smoothstep(0.0, 0.35, frac);
          float heading = PI + theta0 * bend + wave - uDroop * pow(frac, 1.35);
          pos += vec3(cos(heading) * ds, sin(heading) * ds, sin(az) * ds * 0.38);

          float sx = pos.x / (2.0 * hw) + 0.5;
          if (isWall > 0.5) {
            if (sx >= targetX) chosen = pos;
          } else if (i == int(aSeed2.z * 24.0)) {
            chosen = pos;
          }
        }

        chosen.x += (aSeed2.w - 0.5) * 0.03;

        float cy = cos(uYaw);
        float sy = sin(uYaw);
        chosen.xz = mat2(cy, -sy, sy, cy) * chosen.xz;
        float zDist = max(0.3, (6.0 - uDolly) - chosen.z);
        float f = 1.0 / tan(radians(15.0));
        vec2 ndc = vec2(chosen.x * f / (uAspect * zDist), chosen.y * f / zDist);

        float baseSize = (3.0 + aSeed1.y * aSeed1.y * 10.0) * (6.0 / zDist);
        baseSize = min(baseSize, uRes.x < 700.0 ? 9.0 : 13.0);
        if (isBig > 0.5) {
          baseSize = min(baseSize * 7.0, 110.0);
        }

        vec2 pxOffset = aQuad * baseSize * uDPR / uRes * 2.0;
        gl_Position = vec4(ndc + pxOffset, 0.0, 1.0);
        vUV = aQuad;

        float twinkle = 0.7 + 1.2 * (0.5 + 0.5 * sin(uTime * 2.3 + aSeed2.w * 20.0));
        vAlpha = uAlpha * twinkle * (isBig > 0.5 ? 0.16 : 0.85);
      }
    `;

    const beadFS = `#version 300 es
      precision highp float;

      in vec2 vUV;
      in float vAlpha;
      in float vDisc;

      uniform vec3 uColHighlight;
      uniform vec3 uColGold;

      out vec4 fragColor;

      void main() {
        float d = length(vUV);
        if (d > 1.0) discard;
        float falloff = vDisc > 0.5
          ? smoothstep(1.0, 0.15, d) * 0.65
          : exp(-d * d * 4.5);
        vec3 col = mix(uColGold, uColHighlight, exp(-d * d * 7.0));
        col = col * col;
        fragColor = vec4(col * falloff * vAlpha, falloff * vAlpha);
      }
    `;

    const bokehVS = `#version 300 es
      precision highp float;

      layout(location = 0) in vec2 aQuad;
      layout(location = 1) in vec4 aSeed;

      uniform vec2 uRes;
      uniform float uTime;
      uniform float uDPR;
      uniform float uAlpha;
      uniform float uScroll;

      out vec2 vUV;
      out float vAlpha;

      void main() {
        float x = fract(aSeed.x - uTime * (0.008 + aSeed.z * 0.01) - uScroll * 0.04) * 1.2 - 0.1;
        float y = aSeed.y + sin(uTime * (0.4 + aSeed.w * 0.4) + aSeed.x * 10.0) * 0.035;
        vec2 ndc = vec2(x * 2.0 - 1.0, 1.0 - y * 2.0);
        float size = (10.0 + aSeed.z * aSeed.z * 150.0) * uDPR;
        gl_Position = vec4(ndc + aQuad * size / uRes * 2.0, 0.0, 1.0);
        vUV = aQuad;
        vAlpha = uAlpha * 0.42 * (0.5 + 0.5 * aSeed.w);
      }
    `;

    const bokehFS = `#version 300 es
      precision highp float;

      in vec2 vUV;
      in float vAlpha;
      uniform vec3 uColGold;

      out vec4 fragColor;

      void main() {
        float d = length(vUV);
        if (d > 1.0) discard;
        float ring = smoothstep(1.0, 0.55, d) * (0.6 + 0.4 * smoothstep(0.3, 0.85, d));
        vec3 col = uColGold * uColGold;
        fragColor = vec4(col * ring * vAlpha, ring * vAlpha);
      }
    `;

    const quadVS = `#version 300 es
      precision highp float;
      layout(location = 0) in vec2 aPos;
      out vec2 vUV;
      void main() {
        vUV = aPos * 0.5 + 0.5;
        gl_Position = vec4(aPos, 0.0, 1.0);
      }
    `;

    const blurFS = `#version 300 es
      precision highp float;
      in vec2 vUV;
      uniform sampler2D uTex;
      uniform vec2 uDir;
      out vec4 fragColor;

      void main() {
        float w[5] = float[](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);
        vec3 sum = texture(uTex, vUV).rgb * w[0];
        for (int i = 1; i < 5; i++) {
          vec2 off = uDir * float(i);
          sum += texture(uTex, vUV + off).rgb * w[i];
          sum += texture(uTex, vUV - off).rgb * w[i];
        }
        fragColor = vec4(sum, 1.0);
      }
    `;

    const compositeFS = `#version 300 es
      precision highp float;
      in vec2 vUV;
      uniform sampler2D uSharp;
      uniform sampler2D uBlur4;
      uniform sampler2D uBlur8;
      uniform vec3 uStage;
      out vec4 fragColor;

      void main() {
        vec3 sharp = texture(uSharp, vUV).rgb;
        vec3 b4 = texture(uBlur4, vUV).rgb;
        vec3 b8 = texture(uBlur8, vUV).rgb;
        vec3 hdr = sharp + b4 * 0.26 + b8 * 0.34;
        vec3 mapped = 1.0 - exp(-hdr * 0.95);
        vec3 stageLin = uStage * uStage;
        vec3 outLin = stageLin + mapped;
        vec3 srgb = pow(clamp(outLin, 0.0, 1.0), vec3(1.0 / 2.2));
        fragColor = vec4(srgb, 1.0);
      }
    `;

    this.progStrand = this._link(strandVS, strandFS);
    this.progBead = this._link(beadVS, beadFS);
    this.progBokeh = this._link(bokehVS, bokehFS);
    this.progBlur = this._link(quadVS, blurFS);
    this.progComposite = this._link(quadVS, compositeFS);
  }

  _createSeedData(count) {
    const s1 = new Float32Array(count * 4);
    const s2 = new Float32Array(count * 4);
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < count * 4; i++) {
      s1[i] = rand();
      s2[i] = rand();
    }
    return { s1, s2 };
  }

  _initGeometry() {
    const gl = this.gl;

    // 96-segment triangle strip
    const segs = 96;
    const verts = new Float32Array((segs + 1) * 2 * 2);
    let ptr = 0;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      verts[ptr++] = t; verts[ptr++] = -1;
      verts[ptr++] = t; verts[ptr++] = 1;
    }
    this.strandVertCount = (segs + 1) * 2;

    this.strandSegBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.strandSegBuf);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);

    // Max 720 strands
    const { s1, s2 } = this._createSeedData(720);
    this.strandVAO = gl.createVertexArray();
    gl.bindVertexArray(this.strandVAO);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.strandSegBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const b1 = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b1);
    gl.bufferData(gl.ARRAY_BUFFER, s1, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(1, 1);

    const b2 = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b2);
    gl.bufferData(gl.ARRAY_BUFFER, s2, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(2, 1);

    // Quad for beads & bokeh
    const quad = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
    this.quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);

    // Beads (300)
    const beadSeeds = this._createSeedData(300);
    this.beadVAO = gl.createVertexArray();
    gl.bindVertexArray(this.beadVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const bb1 = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, bb1);
    gl.bufferData(gl.ARRAY_BUFFER, beadSeeds.s1, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(1, 1);

    const bb2 = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, bb2);
    gl.bufferData(gl.ARRAY_BUFFER, beadSeeds.s2, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(2, 1);

    // Bokeh (30)
    const bokehSeeds = this._createSeedData(30);
    this.bokehVAO = gl.createVertexArray();
    gl.bindVertexArray(this.bokehVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const bkb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, bkb);
    gl.bufferData(gl.ARRAY_BUFFER, bokehSeeds.s1, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(1, 1);

    // Fullscreen quad VAO
    this.fsVAO = gl.createVertexArray();
    gl.bindVertexArray(this.fsVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    gl.bindVertexArray(null);
  }

  _makeTarget(w, h) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, this.internalFormat, w, h, 0, gl.RGBA, this.texType, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fbo, w, h };
  }

  resize() {
    if (!this.supported) return;
    const gl = this.gl;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    this.width = Math.max(1, Math.floor(window.innerWidth * this.dpr));
    this.height = Math.max(1, Math.floor(window.innerHeight * this.dpr));
    this.canvas.width = this.width;
    this.canvas.height = this.height;

    const w4 = Math.max(1, Math.floor(this.width / 4));
    const h4 = Math.max(1, Math.floor(this.height / 4));
    const w8 = Math.max(1, Math.floor(this.width / 8));
    const h8 = Math.max(1, Math.floor(this.height / 8));

    this.rtMain = this._makeTarget(this.width, this.height);
    this.rtBlur4A = this._makeTarget(w4, h4);
    this.rtBlur4B = this._makeTarget(w4, h4);
    this.rtBlur8A = this._makeTarget(w8, h8);
    this.rtBlur8B = this._makeTarget(w8, h8);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  _drawStrands(count, params) {
    const gl = this.gl;
    const p = this.progStrand;
    gl.useProgram(p);
    gl.bindVertexArray(this.strandVAO);

    const set1f = (n, v) => gl.uniform1f(gl.getUniformLocation(p, n), v);
    const set2f = (n, x, y) => gl.uniform2f(gl.getUniformLocation(p, n), x, y);
    const set3f = (n, x, y, z) => gl.uniform3f(gl.getUniformLocation(p, n), x, y, z);

    set2f("uRes", this.width, this.height);
    set1f("uTime", params.time);
    set1f("uTau", params.tau);
    set1f("uIntro", params.intro);
    set1f("uMode", params.mode);
    set1f("uDPR", this.dpr);
    set1f("uAspect", this.width / this.height);
    set1f("uPortrait", params.portrait);
    set1f("uDolly", params.dolly);
    set1f("uYaw", params.yaw);
    set1f("uFocus", params.focus);
    set1f("uDof", params.dof);
    set1f("uWidth", params.width);
    set2f("uOrigin", params.originX, params.originY);
    set1f("uLength", params.length);
    set1f("uSpread", params.spread);
    set1f("uReveal", params.reveal);
    set1f("uDensity", params.density);
    set1f("uAlpha", params.alpha);
    set1f("uWaveAmp", params.waveAmp);
    set1f("uDroop", params.droop);
    set1f("uCurl", params.curl);
    set1f("uWallX", params.wallX);
    set1f("uWallDim", params.wallDim);
    set1f("uRoll", params.roll || 0);
    set1f("uRingRad", params.ringRad || 0.2);
    set1f("uTwist", params.twist || 0);
    set1f("uHourglass", params.hourglass || 0);
    set1f("uTubeMix", params.tubeMix || 0);
    set1f("uTubeScale", params.tubeScale || 1);
    set1f("uTubeZ", params.tubeZ || 0);
    set1f("uTubeX", params.tubeX || 0);
    set1f("uTubeTilt", params.tubeTilt || 0);
    set1f("uIrisInner", params.irisInner || 0.03);
    set1f("uIrisOuter", params.irisOuter || 0.15);
    set1f("uIrisTilt", params.irisTilt || 0.6);
    set1f("uIrisY", params.irisY || 0.5);

    set3f("uColHighlight", 0.9686, 0.9020, 0.7686); // #f7e6c4
    set3f("uColGold",      0.9059, 0.7412, 0.3922); // #e7bd64
    set3f("uColDeep",      0.6471, 0.4314, 0.2118); // #a56e36

    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, this.strandVertCount, count);
  }

  _blurPass(srcRT, dstRT, dx, dy) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstRT.fbo);
    gl.viewport(0, 0, dstRT.w, dstRT.h);
    gl.useProgram(this.progBlur);
    gl.bindVertexArray(this.fsVAO);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcRT.tex);
    gl.uniform1i(gl.getUniformLocation(this.progBlur, "uTex"), 0);
    gl.uniform2f(gl.getUniformLocation(this.progBlur, "uDir"), dx / dstRT.w, dy / dstRT.h);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  render(state) {
    if (!this.supported) return;
    const gl = this.gl;

    // 1. Render HDR fibres into rtMain with additive blending
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.rtMain.fbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);

    // Hero Fan
    if (state.hero.alpha > 0.005) {
      this._drawStrands(300, { ...state.hero, time: state.time, tau: state.tau, intro: state.intro, portrait: state.portrait });
    }

    // Particle Wall Beads
    if (state.beads.alpha > 0.005) {
      const p = this.progBead;
      gl.useProgram(p);
      gl.bindVertexArray(this.beadVAO);
      gl.uniform2f(gl.getUniformLocation(p, "uRes"), this.width, this.height);
      gl.uniform1f(gl.getUniformLocation(p, "uTime"), state.time);
      gl.uniform1f(gl.getUniformLocation(p, "uDPR"), this.dpr);
      gl.uniform1f(gl.getUniformLocation(p, "uAspect"), this.width / this.height);
      gl.uniform1f(gl.getUniformLocation(p, "uDolly"), state.beads.dolly);
      gl.uniform1f(gl.getUniformLocation(p, "uYaw"), state.beads.yaw);
      gl.uniform1f(gl.getUniformLocation(p, "uWallX"), state.beads.wallX);
      gl.uniform1f(gl.getUniformLocation(p, "uAlpha"), state.beads.alpha);
      gl.uniform1f(gl.getUniformLocation(p, "uOriginY"), state.beads.originY);
      gl.uniform1f(gl.getUniformLocation(p, "uSpread"), state.beads.spread);
      gl.uniform1f(gl.getUniformLocation(p, "uLength"), state.beads.length);
      gl.uniform1f(gl.getUniformLocation(p, "uWaveAmp"), state.beads.waveAmp);
      gl.uniform1f(gl.getUniformLocation(p, "uDroop"), state.beads.droop);
      gl.uniform3f(gl.getUniformLocation(p, "uColHighlight"), 0.9686, 0.9020, 0.7686);
      gl.uniform3f(gl.getUniformLocation(p, "uColGold"), 0.9059, 0.7412, 0.3922);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 300);
    }

    // Bokeh
    if (state.bokeh.alpha > 0.005) {
      const p = this.progBokeh;
      gl.useProgram(p);
      gl.bindVertexArray(this.bokehVAO);
      gl.uniform2f(gl.getUniformLocation(p, "uRes"), this.width, this.height);
      gl.uniform1f(gl.getUniformLocation(p, "uTime"), state.time);
      gl.uniform1f(gl.getUniformLocation(p, "uDPR"), this.dpr);
      gl.uniform1f(gl.getUniformLocation(p, "uAlpha"), state.bokeh.alpha);
      gl.uniform1f(gl.getUniformLocation(p, "uScroll"), state.scroll);
      gl.uniform3f(gl.getUniformLocation(p, "uColGold"), 0.9059, 0.7412, 0.3922);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 30);
    }

    // Brush (460 strands)
    if (state.brush.alpha > 0.005) {
      this._drawStrands(460, { ...state.brush, time: state.time, tau: state.tau, intro: state.intro, portrait: state.portrait });
    }

    // Beam / Hourglass / Satin Tube (250 strands)
    if (state.beam.alpha > 0.005) {
      this._drawStrands(250, { ...state.beam, time: state.time, tau: state.tau, intro: state.intro, portrait: state.portrait });
    }

    // Radial Iris (720 strands)
    if (state.iris.alpha > 0.005) {
      this._drawStrands(720, { ...state.iris, time: state.time, tau: state.tau, intro: state.intro, portrait: state.portrait });
    }

    gl.disable(gl.BLEND);

    // 2. Two-level separable 9-tap Gaussian bloom (1/4 & 1/8)
    this._blurPass(this.rtMain, this.rtBlur4A, 1.0, 0.0);
    this._blurPass(this.rtBlur4A, this.rtBlur4B, 0.0, 1.0);
    this._blurPass(this.rtBlur4B, this.rtBlur4A, 1.0, 0.0);
    this._blurPass(this.rtBlur4A, this.rtBlur4B, 0.0, 1.0);

    this._blurPass(this.rtBlur4B, this.rtBlur8A, 1.0, 0.0);
    this._blurPass(this.rtBlur8A, this.rtBlur8B, 0.0, 1.0);
    this._blurPass(this.rtBlur8B, this.rtBlur8A, 1.0, 0.0);
    this._blurPass(this.rtBlur8A, this.rtBlur8B, 0.0, 1.0);

    // 3. Composite over #0e0904 stage
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.useProgram(this.progComposite);
    gl.bindVertexArray(this.fsVAO);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.rtMain.tex);
    gl.uniform1i(gl.getUniformLocation(this.progComposite, "uSharp"), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.rtBlur4B.tex);
    gl.uniform1i(gl.getUniformLocation(this.progComposite, "uBlur4"), 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.rtBlur8B.tex);
    gl.uniform1i(gl.getUniformLocation(this.progComposite, "uBlur8"), 2);

    gl.uniform3f(gl.getUniformLocation(this.progComposite, "uStage"), 0.0549, 0.0353, 0.0157); // #0e0904
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
