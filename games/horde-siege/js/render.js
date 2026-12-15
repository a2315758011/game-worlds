// 万人围城 · WebGL 实例化渲染器
// 全场景一次 draw call：单图集 + 实例四边形；地面用离屏纹理 REPEAT quad。
// 优先 WebGL2，退 WebGL1+ANGLE_instanced_arrays。

// 实例布局（14 floats）：x,y,sizeX,sizeY,rot,u0,v0,u1,v1,r,g,b,a,flash
const STRIDE = 14;

const VERT_SRC = `
attribute vec2 aPos;
attribute vec2 aWorld;
attribute vec2 aSize;
attribute float aRot;
attribute vec4 aUv;
attribute vec4 aColor;
attribute float aFlash;
uniform vec2 uRes;
uniform vec2 uCam;
varying vec2 vUv;
varying vec4 vColor;
varying float vFlash;
void main(){
  float c = cos(aRot), s = sin(aRot);
  vec2 p = vec2(aPos.x * aSize.x - aPos.y * aSize.y, aPos.x * aSize.y + aPos.y * aSize.x);
  p += aWorld - uCam;
  vec2 clip = vec2(p.x / uRes.x * 2.0, -p.y / uRes.y * 2.0);
  gl_Position = vec4(clip, 0.0, 1.0);
  vUv = mix(aUv.xy, aUv.zw, aPos + 0.5);
  vColor = aColor; vFlash = aFlash;
}`;

const FRAG_SRC = `
precision mediump float;
varying vec2 vUv; varying vec4 vColor; varying float vFlash;
uniform sampler2D uTex;
void main(){
  vec4 c = texture2D(uTex, vUv) * vColor;
  c.rgb = mix(c.rgb, vec3(1.0), vFlash * 0.85);
  gl_FragColor = c;
}`;

const GROUND_VERT = `
attribute vec2 aPos;
uniform vec2 uRes; uniform vec2 uCam; uniform float uTile;
varying vec2 vUv;
void main(){
  vec2 span = uRes + uTile * 2.0;
  vec2 origin = floor((uCam - span * 0.5) / uTile) * uTile;
  vec2 world = origin + aPos * span;
  vec2 p = world - uCam;
  vec2 clip = vec2(p.x / uRes.x * 2.0, -p.y / uRes.y * 2.0);
  gl_Position = vec4(clip, 0.0, 1.0);
  vUv = world / uTile;
}`;

const GROUND_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uTex;
void main(){ gl_FragColor = texture2D(uTex, vUv); }`;

function compile(gl, vs, fs) {
  const p = gl.createProgram();
  const mk = (t, src) => {
    const s = gl.createShader(t);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}

export function createRenderer(canvas, atlasCanvas, groundCanvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false })
    || canvas.getContext('webgl', { alpha: false, antialias: false });
  if (!gl) return { ok: false, reason: 'no-webgl' };
  const isGL2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
  if (!isGL2 && !gl.getExtension('ANGLE_instanced_arrays')) return { ok: false, reason: 'no-instancing' };
  const divisor = (loc, d) => { isGL2 ? gl.vertexAttribDivisor(loc, d) : gl.vertexAttribDivisorANGLE(loc, d); };
  const drawN = (n) => { isGL2 ? gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n) : gl.drawArraysInstancedANGLE(gl.TRIANGLE_STRIP, 0, 4, n); };

  // ---- 图集纹理 ----
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasCanvas);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  // ---- 地面纹理（REPEAT，256 为 POT）----
  const gtex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, gtex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, groundCanvas);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);

  // ---- 实体管线 ----
  const prog = compile(gl, VERT_SRC, FRAG_SRC);
  const quad = new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]);
  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);

  const MAX_INST = 36000;
  const instData = new Float32Array(MAX_INST * STRIDE);
  const instBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
  gl.bufferData(gl.ARRAY_BUFFER, instData.byteLength, gl.DYNAMIC_DRAW);

  const loc = {};
  for (const n of ['aPos', 'aWorld', 'aSize', 'aRot', 'aUv', 'aColor', 'aFlash']) loc[n] = gl.getAttribLocation(prog, n);
  const uRes = gl.getUniformLocation(prog, 'uRes');
  const uCam = gl.getUniformLocation(prog, 'uCam');
  const uTex = gl.getUniformLocation(prog, 'uTex');

  const INST_ATTRS = [
    ['aWorld', 2, 0], ['aSize', 2, 8], ['aRot', 1, 16],
    ['aUv', 4, 20], ['aColor', 4, 36], ['aFlash', 1, 52],
  ];

  function bindEntities() {
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.enableVertexAttribArray(loc.aPos);
    gl.vertexAttribPointer(loc.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    for (const [n, size, off] of INST_ATTRS) {
      gl.enableVertexAttribArray(loc[n]);
      gl.vertexAttribPointer(loc[n], size, gl.FLOAT, false, STRIDE * 4, off);
      divisor(loc[n], 1);
    }
  }

  // ---- 地面管线 ----
  const gprog = compile(gl, GROUND_VERT, GROUND_FRAG);
  const gbuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, gbuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const gPos = gl.getAttribLocation(gprog, 'aPos');
  const guRes = gl.getUniformLocation(gprog, 'uRes');
  const guCam = gl.getUniformLocation(gprog, 'uCam');
  const guTile = gl.getUniformLocation(gprog, 'uTile');
  const guTex = gl.getUniformLocation(gprog, 'uTex');

  let nInst = 0;

  return {
    ok: true, kind: isGL2 ? 'webgl2' : 'webgl1-instanced',
    begin(w, h, camX, camY) {
      gl.viewport(0, 0, gl.canvas.width, gl.canvas.height); // 像素视口；w/h 为世界单位视野
      // 地面：一个 REPEAT quad 铺满视野（离屏缓存，主循环只贴图）
      gl.useProgram(gprog);
      gl.bindBuffer(gl.ARRAY_BUFFER, gbuf);
      gl.enableVertexAttribArray(gPos);
      gl.vertexAttribPointer(gPos, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, gtex);
      gl.uniform1i(guTex, 0);
      gl.uniform2f(guRes, w, h);
      gl.uniform2f(guCam, camX, camY);
      gl.uniform1f(guTile, 256);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      // 实体
      gl.useProgram(prog);
      bindEntities();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(uTex, 0);
      gl.uniform2f(uRes, w, h);
      gl.uniform2f(uCam, camX, camY);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      nInst = 0;
    },
    push(x, y, size, rot, uv, r, g2, b, a, flash) {
      if (nInst >= MAX_INST) return;
      let o = nInst * STRIDE;
      instData[o] = x; instData[o + 1] = y;
      instData[o + 2] = size; instData[o + 3] = size; instData[o + 4] = rot;
      instData[o + 5] = uv[0]; instData[o + 6] = uv[1]; instData[o + 7] = uv[2]; instData[o + 8] = uv[3];
      instData[o + 9] = r; instData[o + 10] = g2; instData[o + 11] = b; instData[o + 12] = a;
      instData[o + 13] = flash;
      nInst++;
    },
    flush() {
      if (!nInst) return 0;
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, instData, 0, nInst * STRIDE);
      drawN(nInst);
      return nInst;
    },
    get instanceCount() { return nInst; },
  };
}
