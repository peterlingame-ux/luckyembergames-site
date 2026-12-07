// 整个页面背后的三维画面（画布固定铺满窗口，内容在它上面滚动）。
// 主角是一颗“火种”：一块炭，裂缝里烧得通红，上面一朵火苗。进页面时先是一颗四角星的星芒（公司标志里的那颗）打着它、迸出一蓬拖尾火花，
// 裂缝从下往上慢慢烧红，火苗再一点点长起来。几款游戏的 APP 图标做成立体的小方块，绕着火种漂浮。
// 背景是午夜蓝黑：下方像压着一床炭火，透上来一点光；一层很淡的薄烟；火星从下往上飘。
// 画面先画到高动态范围的缓冲里，再提取亮部做多级模糊叠回去（辉光），最后压暗四角、做色调映射。
// 交互：鼠标带着一盏冷色的灯，划过时炭和图标上的高光跟着走；靠近火种它烧得更旺，快速划过会把火苗带歪、把火星搅开；
//       点一下火种 → 像吹了一口气：火窜高、迸出一蓬火星；按住拖 → 转动炭和图标；
//       鼠标指到图标 → 图标放大、显示游戏名；点图标 → 跳到那款游戏；
//       往下滚 → 火种上移淡出，滚到哪款游戏，火光就染上那款游戏的颜色；滚到“联系我们”火种再燃一次。
// 图标是从页面里读的（每个 .game 的图标、名字、状态），以后页面上加一款游戏，这里自动多一个图标。
// 不支持 WebGL2、或者没有显卡加速时留着样式里的静态底图；系统设了“减少动态效果”时只画一帧（已经烧起来的样子）。
import * as THREE from '../vendor/three.module.js';

const canvas = document.getElementById('stage');
if (canvas && accelerated()) boot().catch(() => { /* 画不出来就用样式里的底图 */ });

// 没有显卡加速（浏览器用处理器硬算）的机器上，这个画面一帧要零点几秒，整页都跟着卡：这种机器不画，露出静态底图。
// 有显卡的手机和电脑不受影响。谷歌的测评机和抓取程序也属于没有显卡的这一类。
function accelerated() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    let name = String(gl.getParameter(gl.RENDERER) || '');
    if (/^webkit webgl$/i.test(name)) { const info = gl.getExtension('WEBGL_debug_renderer_info'); if (info) name = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) || ''); }
    const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  } catch (e) { return false; }
}

async function boot() {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const small = () => innerWidth <= 900;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!renderer.capabilities.isWebGL2) throw new Error('no webgl2');
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // 颜色转换放在最后一步自己做
  renderer.toneMapping = THREE.NoToneMapping;
  const hdr = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const texType = hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;

  const FOV = 30, CAMZ = 10, TAN = Math.tan((FOV * Math.PI) / 360);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 80); camera.position.set(0, 0, CAMZ);

  // ---------- 着色器里公用的噪声 ----------
  // 单形噪声：没有方格感，烟和火才不会出现一块一块的痕迹
  const SIMPLEX = `
    vec3 mod289(vec3 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; }
    vec4 mod289(vec4 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; }
    vec4 permute(vec4 x){ return mod289(((x * 34.0) + 1.0) * x); }
    vec4 taylorInvSqrt(vec4 r){ return 1.79284291400159 - 0.85373472095314 * r; }
    float snoise(vec3 v){
      const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0); const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
      vec3 i = floor(v + dot(v, C.yyy)); vec3 x0 = v - i + dot(i, C.xxx);
      vec3 g = step(x0.yzx, x0.xyz); vec3 l = 1.0 - g; vec3 i1 = min(g.xyz, l.zxy); vec3 i2 = max(g.xyz, l.zxy);
      vec3 x1 = x0 - i1 + C.xxx; vec3 x2 = x0 - i2 + C.yyy; vec3 x3 = x0 - D.yyy;
      i = mod289(i);
      vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
      float n_ = 0.142857142857; vec3 ns = n_ * D.wyz - D.xzx;
      vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
      vec4 x_ = floor(j * ns.z); vec4 y_ = floor(j - 7.0 * x_);
      vec4 x = x_ * ns.x + ns.yyyy; vec4 y = y_ * ns.x + ns.yyyy; vec4 h = 1.0 - abs(x) - abs(y);
      vec4 b0 = vec4(x.xy, y.xy); vec4 b1 = vec4(x.zw, y.zw);
      vec4 s0 = floor(b0) * 2.0 + 1.0; vec4 s1 = floor(b1) * 2.0 + 1.0; vec4 sh = -step(h, vec4(0.0));
      vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy; vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
      vec3 p0 = vec3(a0.xy, h.x); vec3 p1 = vec3(a0.zw, h.y); vec3 p2 = vec3(a1.xy, h.z); vec3 p3 = vec3(a1.zw, h.w);
      vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
      p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
      vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0); m = m * m;
      return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
    }
    float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * snoise(p); p = p * 2.03 + vec3(11.3, 7.1, 3.7); a *= 0.5; } return s * 0.5 + 0.5; }`;
  // 细胞噪声：返回到最近、第二近的点的距离（两者之差小的地方就是“裂缝”），和最近那个点的随机编号
  const WORLEY = `
    vec3 hash3(vec3 p){ p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6))); return fract(sin(p) * 43758.5453123); }
    vec3 worley(vec3 x){ vec3 i = floor(x), f = fract(x); float d1 = 8.0, d2 = 8.0, id = 0.0;
      for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) for (int c = -1; c <= 1; c++) {
        vec3 g = vec3(float(a), float(b), float(c)), h = hash3(i + g), r = g + h - f; float d = dot(r, r);
        if (d < d1) { d2 = d1; d1 = d; id = h.x; } else if (d < d2) d2 = d; }
      return vec3(sqrt(d1), sqrt(d2), id); }`;

  // ---------- 反光用的环境：一间黑屋子里几块柔光灯，图标的玻璃面上就只有干净的几道高光 ----------
  {
    const room = new THREE.Scene(), made = [];
    const add = (geo, color, k) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide })); room.add(m); made.push(m); return m; };
    add(new THREE.SphereGeometry(30, 16, 12), 0x070a14, 1);
    const lamp = (w, h, color, k, x, y, z) => { const m = add(new THREE.PlaneGeometry(w, h), color, k); m.position.set(x, y, z); m.lookAt(0, 0, 0); };
    lamp(10, 5, 0xcfe0ff, 9, -7, 8, 7);      // 左上的主灯，偏冷
    lamp(1.6, 13, 0xffffff, 7, 11, 1, 3);    // 右边一条竖灯
    lamp(9, 3, 0xffa35c, 5, 3, -9, -5);      // 身后下方的暖光
    lamp(16, 1.2, 0x9ab4ff, 3, 0, 4, -12);   // 远处一条冷色横灯
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(room, 0.015).texture; pm.dispose();
    made.forEach((m) => { m.geometry.dispose(); m.material.dispose(); });
  }

  // ---------- 背景：铺满屏幕的一层（按屏幕坐标算），画在最底下 ----------
  const fsTri = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const backMat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uTint: { value: new THREE.Color(1, 0.4, 0.14) }, uFocus: { value: new THREE.Vector2(0.74, 0.5) }, uOn: { value: 0 }, uAsp: { value: 1.6 }, uPar: { value: new THREE.Vector2() }, uTip: { value: 0.2 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }',
    fragmentShader: `uniform float uTime, uOn, uAsp, uTip; uniform vec3 uTint; uniform vec2 uFocus, uPar; varying vec2 vUv; ${SIMPLEX}
      void main(){ vec2 q = vUv, a = vec2(uAsp, 1.0);
        vec3 p = vec3((q + uPar) * a * 1.5, uTime * 0.016); p.y -= uTime * 0.026;
        float w = fbm(p * 1.2 + 3.0);
        float n = fbm(p + vec3(w * 1.5, w * 0.8, 0.0));                 // 被自己搅过一遍的烟
        float wisp = smoothstep(0.36, 0.84, n);
        vec2 f = (q - uFocus) * a;                                      // 相对火种的位置
        float near = exp(-dot(f, f) * 6.0) * uOn;                       // 火种周围的一团光
        float bed = pow(1.0 - q.y, 3.4);                                // 画面下方透上来的炭火光
        vec3 c = mix(vec3(0.0045, 0.0065, 0.015), vec3(0.008, 0.012, 0.03), q.y); // 午夜蓝黑，上面略亮
        c += vec3(0.007, 0.012, 0.03) * wisp * (0.3 + 0.7 * q.y);       // 冷色的薄烟，很淡
        c += uTint * (bed * (0.012 + 0.07 * n) + near * (0.02 + 0.11 * wisp));
        // 火苗上方升起来的一缕烟
        float py = f.y - uTip, wd = 0.035 + py * 0.3;
        float sway = (snoise(vec3(f.y * 2.2 - uTime * 0.2, uTime * 0.07, 3.0))) * 0.16 * py;
        float plume = exp(-pow((f.x - sway) / wd, 2.0)) * smoothstep(0.0, 0.1, py) * smoothstep(0.85, 0.15, py);
        float pn = fbm(vec3(f.x * 4.0, f.y * 2.4 - uTime * 0.3, uTime * 0.06));
        c += mix(uTint * 0.22, vec3(0.03, 0.04, 0.07), smoothstep(0.0, 0.25, py)) * plume * smoothstep(0.3, 0.8, pn) * 0.5 * uOn;
        gl_FragColor = vec4(c, 1.0); }`,
  });
  const back = new THREE.Mesh(fsTri, backMat); back.frustumCulled = false; back.renderOrder = -10; scene.add(back);

  // ---------- 火种：炭 + 火苗 ----------
  const rig = new THREE.Group(); scene.add(rig);    // 位置和大小
  const COAL_Y = -1.0;
  const coalMat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { uTime: { value: 0 }, uHeat: { value: 0 }, uFlame: { value: 0 }, uOn: { value: 1 }, uLamp: { value: 0 }, uLampPos: { value: new THREE.Vector3() } },
    vertexShader: `varying vec3 vDir, vWorld; ${SIMPLEX}${WORLEY}
      void main(){ vec3 n = normalize(position);
        float big = fbm(n * 0.95 + 4.0);                                // 大的凹凸，让它是一块不规则的炭
        vec3 w = worley(n * 2.6 + 1.7); float plate = smoothstep(0.0, 0.12, w.y - w.x); // 一片片的壳：每片高低不同，壳之间的缝往里陷
        float r = 0.7 * (0.5 + 0.95 * big) * (0.9 + plate * (0.05 + 0.1 * w.z)) + snoise(n * 8.0) * 0.012;
        vec3 p = n * r; p.y *= 0.8; p.x *= 1.12; vDir = n;
        vec4 wp = modelMatrix * vec4(p, 1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform float uTime, uHeat, uFlame, uOn, uLamp; uniform vec3 uLampPos; varying vec3 vDir, vWorld; ${SIMPLEX}${WORLEY}
      void main(){
        vec3 N = normalize(cross(dFdx(vWorld), dFdy(vWorld))), V = normalize(cameraPosition - vWorld);
        if (dot(N, V) < 0.0) N = -N;
        vec3 w = worley(vDir * 2.6 + 1.7), w2 = worley(vDir * 6.5 + 8.3);
        float edge = w.y - w.x, plate = smoothstep(0.0, 0.12, edge), fine = fbm(vDir * 7.0 + 2.0);
        float breathe = fbm(vDir * 1.5 + vec3(0.0, uTime * 0.1, uTime * 0.06));                  // 慢慢游走的冷热
        float hot = smoothstep(0.3, 0.72, breathe);                                              // 热的那几片才裂得开、烧得透
        float crack = smoothstep(0.03 + 0.09 * hot, 0.0, edge) * (0.25 + 0.75 * hot) + smoothstep(0.04, 0.0, w2.y - w2.x) * 0.3 * hot // 大裂缝（宽窄不一）+ 细裂纹
                    + smoothstep(0.3, 0.0, edge) * 0.16 * hot;                                   // 裂缝两边的一圈热晕
        float front = smoothstep(0.0, 0.45, uHeat * 2.3 - (vDir.y * 0.5 + 0.5) * 0.9 - (1.0 - breathe) * 0.7); // 从下往上烧过来
        float under = smoothstep(0.5, 0.9, breathe) * (1.0 - w.z * 0.7) * (0.35 + 0.65 * fine);  // 有几片壳自己也透着红
        float glow = min((crack * (0.5 + 0.7 * breathe) + under * 0.25) * front * (0.45 + 0.75 * uHeat), 1.6);
        vec3 emit = vec3(1.0, 0.15, 0.015) * glow * 1.25 + vec3(1.0, 0.4, 0.06) * glow * glow * 1.1 + vec3(1.0, 0.8, 0.5) * pow(glow, 4.0) * 0.16;
        float ash = smoothstep(0.48, 0.8, fine) * plate * (0.4 + 0.6 * w.z);
        vec3 alb = mix(vec3(0.018, 0.018, 0.021), vec3(0.13, 0.125, 0.12), ash);                 // 黑炭，有的壳面上蒙着一层灰
        vec3 cool = vec3(0.72, 0.84, 1.0);
        float d1 = max(dot(N, normalize(vec3(-0.55, 0.7, 0.55))), 0.0);                          // 左上来的冷光
        vec3 Lp = uLampPos - vWorld; float dl = length(Lp); Lp /= dl; float att = uLamp / (1.0 + dl * dl * 0.3); // 鼠标那盏灯
        float dp = max(dot(N, Lp), 0.0) * att, sp = pow(max(dot(N, normalize(Lp + V)), 0.0), 36.0) * att;
        vec3 lit = alb * (cool * (d1 * 1.6 + dp * 3.0) + 0.08) + cool * sp * 0.2 * (0.3 + plate);
        lit += alb * vec3(1.0, 0.4, 0.1) * (max(N.y, 0.0) * 0.85 + 0.15) * 4.0 * uFlame;         // 火苗从上面照下来
        lit += vec3(0.04, 0.06, 0.11) * pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.7;               // 轮廓上一圈冷色的边
        gl_FragColor = vec4(lit + emit, uOn); }`,
  });
  const coal = new THREE.Mesh(new THREE.IcosahedronGeometry(1, small() ? 5 : 6), coalMat); coal.position.y = COAL_Y; coal.rotation.set(0.3, 0.6, 0); coal.scale.setScalar(1.1); coal.renderOrder = 1; coal.frustumCulled = false; rig.add(coal);
  // 火苗：一块永远朝着镜头的面，上面的火是算出来的；被炭和图标挡住的地方不画
  const flameMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uBurn: { value: 0 }, uWind: { value: 0 }, uYaw: { value: 0 }, uOn: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uTime, uBurn, uWind, uYaw, uOn; varying vec2 vUv; ${SIMPLEX}
      void main(){
        vec2 p = vec2((vUv.x - 0.5) * 2.8, vUv.y * 3.7 - 0.4);                 // 火根在 y=0
        float y = p.y / (2.75 * uBurn + 0.001);                                // 0 火根 → 1 火尖
        if (uBurn < 0.01 || y < -0.15 || y > 1.2) discard;
        float t = uTime, yy = clamp(y, 0.0, 1.2);
        vec3 q = vec3(p.x * 1.2 + uYaw, p.y * 0.9 - t * 1.6, t * 0.4);
        float w1 = snoise(q), w2 = snoise(q * 2.3 + 9.0);
        float x = p.x - uWind * yy * yy * 0.9 + (w1 * 0.27 + w2 * 0.1) * (0.1 + yy);  // 越往上摆得越厉害
        float wdt = (0.58 + 0.16 * uBurn) * pow(max(1.0 - yy, 0.0), 0.7) * (0.8 + 0.2 * smoothstep(0.0, 0.2, yy)) * smoothstep(-0.15, 0.04, y); // 根上略收，往上先鼓再尖
        float d = abs(x) / max(wdt, 0.001), body = smoothstep(1.0, 0.2, d);
        float lick = snoise(vec3(p.x * 2.5 + uYaw * 2.0, p.y * 1.8 - t * 2.9, t * 0.8)) * 0.5 + 0.5;
        float I = body * (1.12 - yy * 0.6) * (0.62 + 0.55 * lick);
        I -= smoothstep(0.3, 1.0, yy) * (1.0 - lick) * 0.42;                   // 火尖被撕成一缕一缕
        I = clamp(I, 0.0, 1.2) * smoothstep(1.05, 0.82, yy);
        vec3 col = vec3(1.0, 0.16, 0.02) * I * 1.0 + vec3(1.0, 0.42, 0.05) * I * I * 2.0 + vec3(1.0, 0.8, 0.42) * pow(I, 4.0) * 1.5; // 外沿暗红 → 橙 → 芯里发黄
        gl_FragColor = vec4(col * uOn, 1.0); }`,
  });
  const flame = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 3.7), flameMat); flame.position.y = COAL_Y + 0.22 - 0.4 + 1.85; flame.renderOrder = 2; rig.add(flame);
  const fire = new THREE.PointLight(0xff7a30, 0, 16, 2); fire.position.y = -0.2; rig.add(fire);     // 火光，照在图标上
  const glint = new THREE.PointLight(0xcfe0ff, 0, 12, 2); scene.add(glint);                           // 跟着鼠标走的那盏灯
  // 打着火种的那颗四角星（整个是算出来的，放多大都不糊）：芯是一颗烧得发白的四角星，和公司标志里那颗同一个形状；
  // 四个尖上各拉出一道越往外越细、越暗的光，斜向再有四道短的；外面一圈很柔的光晕。亮度远超 1，后面的辉光会让它真的“刺眼”。
  const glintMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    uniforms: { uA: { value: 0 }, uRot: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uA, uRot; varying vec2 vUv;
      float ray(float along, float across, float len){ return exp(-across * (70.0 + 420.0 * along)) / (1.0 + pow(along / len, 2.0) * 9.0); }
      void main(){ vec2 p = (vUv - 0.5) * 2.0; float c = cos(uRot), s = sin(uRot); p = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
        float r = length(p), ax = abs(p.x), ay = abs(p.y);
        float body = smoothstep(0.025, -0.025, pow(ax, 0.6667) + pow(ay, 0.6667) - 0.25);   // 四角星的芯
        float rays = ray(ax, ay, 0.34) + ray(ay, ax, 0.34);                                 // 横竖四道长光
        vec2 d = vec2(p.x + p.y, p.x - p.y) * 0.7071;
        rays += (ray(abs(d.x), abs(d.y), 0.11) + ray(abs(d.y), abs(d.x), 0.11)) * 0.3;      // 斜着的四道短光
        float halo = exp(-r * r * 30.0) * 0.5 + exp(-r * 5.5) * 0.1;
        vec3 white = vec3(1.0, 0.96, 0.88), warm = vec3(1.0, 0.56, 0.2);
        vec3 col = white * body * 7.0 + mix(white, warm, smoothstep(0.0, 0.7, r)) * rays * 5.0 + warm * halo;
        gl_FragColor = vec4(col * uA * smoothstep(1.0, 0.75, r), 1.0); }`,
  });
  const glintStar = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), glintMat); glintStar.position.set(0, COAL_Y + 0.5, 0.6); glintStar.renderOrder = 5; glintStar.visible = false; rig.add(glintStar);
  // 打着的那一下、还有每次“吹气”，迸出去的拖尾火花：一根根很细的亮线，头亮尾暗，受重力往下坠，不到一秒就灭
  const M = 110, fPos = new Float32Array(M * 3), fVel = new Float32Array(M * 3), fLife = new Float32Array(M), fTtl = new Float32Array(M), lPos = new Float32Array(M * 6), lCol = new Float32Array(M * 6);
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lPos, 3)); lg.setAttribute('color', new THREE.BufferAttribute(lCol, 3));
  const streaks = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); streaks.frustumCulled = false; streaks.renderOrder = 4; scene.add(streaks);
  let fNext = 0;
  function fling(n, x, y, z, power) {
    for (let k = 0; k < n; k++) {
      fNext = (fNext + 1) % M; const i3 = fNext * 3, a = Math.random() * 6.28, up = 0.1 + Math.random() * 0.9, flat = Math.sqrt(1 - up * up), sp = (1.0 + Math.random() * 3.8) * power;
      fPos[i3] = x; fPos[i3 + 1] = y; fPos[i3 + 2] = z; fVel[i3] = Math.cos(a) * flat * sp; fVel[i3 + 1] = up * sp; fVel[i3 + 2] = Math.sin(a) * flat * sp * 0.6;
      fLife[fNext] = 0; fTtl[fNext] = 0.35 + Math.random() * 0.75;
    }
  }

  // ---------- 绕着火种漂浮的游戏图标 ----------
  const games = [...document.querySelectorAll('.game[id]')].map((el) => {
    const img = el.querySelector('.app-id img'), h = el.querySelector('.app-id h3'), pill = el.querySelector('.pill');
    return img ? { id: el.id, src: img.getAttribute('src'), name: h ? h.textContent.trim() : '', status: pill ? pill.textContent.trim() : '', tint: el.dataset.tint || '#ff8a3c' } : null;
  }).filter(Boolean);
  const ICON = 0.84, ROLL = -0.08;
  let orbitR = 2.35, orbitY = 0.62, tilt = 0.36;   // 图标绕多大的圈、圈心多高、圈有多斜；竖屏时在 resize 里换一组
  const tiles = [], faces = [];
  {
    const rr = (w, r) => { const s = new THREE.Shape(), h = w / 2, P = Math.PI; s.moveTo(-h + r, -h); s.lineTo(h - r, -h); s.absarc(h - r, -h + r, r, -P / 2, 0); s.lineTo(h, h - r); s.absarc(h - r, h - r, r, 0, P / 2); s.lineTo(-h + r, h); s.absarc(-h + r, h - r, r, P / 2, P); s.lineTo(-h, -h + r); s.absarc(-h + r, -h + r, r, P, P * 1.5); return s; };
    const bodyGeo = new THREE.ExtrudeGeometry(rr(1, 0.235), { depth: 0.16, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 5, curveSegments: 12 }); bodyGeo.translate(0, 0, -0.08); // 厚一点的方块，转起来能看到侧面
    const faceGeo = new THREE.ShapeGeometry(rr(0.97, 0.222), 10);
    { const p = faceGeo.attributes.position, uv = faceGeo.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 0.97 + 0.5, p.getY(i) / 0.97 + 0.5); } // 贴图正好铺满这块圆角面
    faceGeo.translate(0, 0, 0.1115);
    const loader = new THREE.TextureLoader(), aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    games.forEach((gm, i) => {
      const map = loader.load(gm.src, () => { if (!running) frame(performance.now()); }); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = aniso; // 只画一帧的模式下，图标的图到了要补画一次
      // 正面：图标自己发光，颜色就是图标原本的颜色（不靠场景里的灯照亮，免得被火光染色、压暗），上面一层玻璃只负责反光
      const faceMat = new THREE.MeshPhysicalMaterial({ color: 0x141414, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 1.05, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 0.45 });
      // 侧面和倒角：亮的金属边，带一点这款游戏自己的颜色，暗处也看得出厚度
      const bodyMat = new THREE.MeshStandardMaterial({ color: 0xc9cedd, metalness: 1, roughness: 0.26, envMapIntensity: 1.7, emissive: new THREE.Color(gm.tint), emissiveIntensity: 0.3 });
      const g = new THREE.Group(), face = new THREE.Mesh(faceGeo, faceMat); face.userData.i = i;
      g.add(new THREE.Mesh(bodyGeo, bodyMat), face); rig.add(g); tiles.push({ g, face, k: 0 }); faces.push(face);
    });
  }
  // 鼠标指到图标时跟在图标下面的小标签
  const tag = document.createElement('div'); tag.className = 'orbit-tag'; tag.setAttribute('aria-hidden', 'true'); tag.innerHTML = '<b></b><span></span>'; document.body.appendChild(tag);

  // ---------- 火星 ----------
  const N = small() ? 380 : 800;
  const pos = new Float32Array(N * 3), vel = new Float32Array(N * 3), size = new Float32Array(N), seed = new Float32Array(N), fade = new Float32Array(N), life = new Float32Array(N), ttl = new Float32Array(N);
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); sg.setAttribute('aSize', new THREE.BufferAttribute(size, 1)); sg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1)); sg.setAttribute('aFade', new THREE.BufferAttribute(fade, 1));
  const sparkMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPx: { value: 600 }, uTint: { value: new THREE.Color(1, 0.4, 0.14) } },
    vertexShader: `attribute float aSize, aSeed, aFade; uniform float uTime, uPx; varying float vA, vS, vBig;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        vA = (0.5 + 0.5 * sin(uTime * (1.6 + aSeed * 4.0) + aSeed * 40.0)) * 0.65 + 0.35; vA *= aFade; vS = aSeed; vBig = step(0.14, aSize); gl_PointSize = max(1.0, aSize * uPx / -mv.z); }`,
    fragmentShader: `uniform vec3 uTint; varying float vA, vS, vBig;
      void main(){ float r = length(gl_PointCoord - 0.5), a = smoothstep(0.5, 0.0, r);
        vec3 c = mix(uTint, vec3(1.0, 0.9, 0.72), smoothstep(0.2, 0.0, r) * (1.0 - vBig));
        float k = mix((0.9 + 3.6 * vS * vS) * a * a, 0.09 * smoothstep(0.5, 0.36, r), vBig);  // 少数几颗又大又虚，像贴着镜头飘过，要暗
        gl_FragColor = vec4(c * k * vA, 1.0); }`,
  });
  const sparks = new THREE.Points(sg, sparkMat); sparks.frustumCulled = false; sparks.renderOrder = 3; scene.add(sparks);
  const fireWorld = new THREE.Vector3();
  let presence = 1, ign = reduce ? 1 : 0;
  function spawn(i, burst) {
    const i3 = i * 3, fromFire = burst || (presence > 0.3 && ign > 0.2 && seed[i] < 0.34);
    if (fromFire) { // 从火里迸出来的：往上窜，飘一阵就灭
      const a = Math.random() * 6.28, s = rig.scale.x, r = Math.random() * 0.32 * s;
      pos[i3] = fireWorld.x + Math.cos(a) * r; pos[i3 + 1] = fireWorld.y + (Math.random() * 0.9 - 0.1) * s; pos[i3 + 2] = fireWorld.z + Math.sin(a) * r;
      const sp = burst ? 0.8 + Math.random() * 2.6 : 0.12 + Math.random() * 0.3;
      vel[i3] = Math.cos(a) * sp; vel[i3 + 1] = burst ? 0.6 + Math.random() * 3.2 : 0.5 + Math.random() * 1.1; vel[i3 + 2] = Math.sin(a) * sp * 0.6;
      ttl[i] = burst ? 1.2 + Math.random() * 1.8 : 2.2 + Math.random() * 3.5;
    } else { // 从画面下方飘上来的
      pos[i3] = (Math.random() - 0.5) * 22; pos[i3 + 1] = -7 - Math.random() * 2; pos[i3 + 2] = -9 + Math.random() * 13;
      vel[i3] = 0; vel[i3 + 1] = 0.15 + Math.random() * 0.45; vel[i3 + 2] = 0; ttl[i] = 0;
    }
    size[i] = !fromFire && seed[i] > 0.975 ? 0.18 + Math.random() * 0.2 : 0.022 + Math.random() * 0.05;
    life[i] = 0; fade[i] = 1;
  }
  for (let i = 0; i < N; i++) { seed[i] = Math.random(); spawn(i, false); pos[i * 3 + 1] = (Math.random() - 0.5) * 13; }

  // ---------- 后期：亮部提取 → 四级模糊 → 合成 ----------
  const rtScene = new THREE.WebGLRenderTarget(4, 4, { type: texType, samples: 4 });
  const levels = [0, 1, 2, 3].map(() => ({ a: new THREE.WebGLRenderTarget(4, 4, { type: texType, depthBuffer: false }), b: new THREE.WebGLRenderTarget(4, 4, { type: texType, depthBuffer: false }), w: 4, h: 4 }));
  const fsMesh = new THREE.Mesh(fsTri, null); fsMesh.frustumCulled = false;
  const fsScene = new THREE.Scene(); fsScene.add(fsMesh); const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const VS = 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const mk = (uniforms, fragmentShader) => new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader, depthTest: false, depthWrite: false });
  const mBright = mk({ t: { value: null }, uT: { value: hdr ? 0.9 : 0.7 } }, 'uniform sampler2D t; uniform float uT; varying vec2 vUv; void main(){ vec3 c = texture2D(t, vUv).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(min(c, vec3(12.0)) * smoothstep(uT, uT + 0.8, l), 1.0); }');
  const mCopy = mk({ t: { value: null } }, 'uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor = texture2D(t, vUv); }');
  const mBlur = mk({ t: { value: null }, uDir: { value: new THREE.Vector2() } }, `uniform sampler2D t; uniform vec2 uDir; varying vec2 vUv;
    void main(){ vec3 c = texture2D(t, vUv).rgb * 0.227027;
      c += (texture2D(t, vUv + uDir * 1.384615).rgb + texture2D(t, vUv - uDir * 1.384615).rgb) * 0.316216;
      c += (texture2D(t, vUv + uDir * 3.230769).rgb + texture2D(t, vUv - uDir * 3.230769).rgb) * 0.070270;
      gl_FragColor = vec4(c, 1.0); }`);
  // 小尺寸的那几层放大时各取四个点再平均，不然放大后能看出一格一格
  const mFinal = mk({ t: { value: null }, b0: { value: null }, b1: { value: null }, b2: { value: null }, b3: { value: null }, x1: { value: new THREE.Vector2() }, x2: { value: new THREE.Vector2() }, x3: { value: new THREE.Vector2() }, uBloom: { value: hdr ? 0.13 : 0.3 } }, `uniform sampler2D t, b0, b1, b2, b3; uniform vec2 x1, x2, x3; uniform float uBloom; varying vec2 vUv;
    vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    vec3 soft(sampler2D s, vec2 px){ return (texture2D(s, vUv + px * vec2(-0.5, -0.5)).rgb + texture2D(s, vUv + px * vec2(0.5, -0.5)).rgb + texture2D(s, vUv + px * vec2(-0.5, 0.5)).rgb + texture2D(s, vUv + px * vec2(0.5, 0.5)).rgb) * 0.25; }
    void main(){ vec3 c = texture2D(t, vUv).rgb;
      c += (texture2D(b0, vUv).rgb * 0.7 + soft(b1, x1) * 0.9 + soft(b2, x2) + soft(b3, x3) * 1.2) * uBloom;
      c *= mix(1.0, 0.45, smoothstep(0.32, 0.95, distance(vUv, vec2(0.5))));         // 四角压暗
      c = pow(aces(c), vec3(1.0 / 2.2));
      c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0; // 加一点点噪点，暗部过渡不起条纹
      gl_FragColor = vec4(c, 1.0); }`);
  const pass = (mat, target) => { fsMesh.material = mat; renderer.setRenderTarget(target); renderer.render(fsScene, fsCam); };

  // ---------- 布局 ----------
  const root = document.documentElement, hero = document.getElementById('hero'), contact = document.getElementById('contact'), slot = document.querySelector('.ember-slot'), tinted = [...document.querySelectorAll('[data-tint]')];
  const EMBER = new THREE.Color(1, 0.4, 0.14), tintTo = EMBER.clone(), tmpC = new THREE.Color(), tmpV = new THREE.Vector3();
  let W = 0, H = 0, vhW = 1, vwW = 1, quality = 1, base = { x: 0, y: 0, s: 1 };
  function resize() {
    W = innerWidth; H = innerHeight; if (!W || !H) return;
    const pr = Math.min(devicePixelRatio || 1, small() ? 1.5 : 1.75) * quality;
    renderer.setPixelRatio(pr); renderer.setSize(W, H, false);
    let w = Math.floor(W * pr), h = Math.floor(H * pr); rtScene.setSize(w, h);
    for (const L of levels) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); L.a.setSize(w, h); L.b.setSize(w, h); L.w = w; L.h = h; }
    mFinal.uniforms.x1.value.set(1 / levels[1].w, 1 / levels[1].h); mFinal.uniforms.x2.value.set(1 / levels[2].w, 1 / levels[2].h); mFinal.uniforms.x3.value.set(1 / levels[3].w, 1 / levels[3].h);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    vhW = 2 * CAMZ * TAN; vwW = vhW * camera.aspect;
    sparkMat.uniforms.uPx.value = (H * pr) / (2 * TAN); backMat.uniforms.uAsp.value = W / H;
    if (!small() && W / H > 1.15) { // 宽屏：放右半边，图标绕一个又宽又扁的圈
      orbitR = 2.35; orbitY = 0.62; tilt = 0.36;
      const s = Math.min(0.95, Math.max(0.5, vwW * 0.08)); base = { x: vwW * 0.24, y: -0.12 * s, s };
    } else { // 竖屏：放在导航和文字之间的空处；图标绕得紧一些、立一些，火种才能放大
      orbitR = 1.8; orbitY = 0.8; tilt = 0.55;
      const eb = hero && hero.querySelector('.eyebrow'), top = 56, bottom = (eb ? eb.getBoundingClientRect().top + scrollY : H * 0.45) - 12, room = Math.max(150, bottom - top);
      const s = Math.max(0.22, Math.min(0.7, (vwW * 0.95) / (2 * orbitR + 0.95), ((room / H) * vhW) / 3.9));
      base = { x: 0, y: (0.5 - (top + room * 0.5) / H) * vhW - 0.25 * s, s };
    }
    if (!running) frame(performance.now());
  }

  // ---------- 交互 ----------
  const ptr = { x: 0, y: 0, tx: 0, ty: 0, vx: 0, vy: 0, lx: 0, ly: 0, in: false };
  let drag = null, spinV = 0, spinA = 0, orbitA = 0.9, heat = 0, pulse = 0, lamp = 0, wind = 0, burstAt = 0, hover = -1, struck = false, scrollYNow = scrollY;
  const interactive = (el) => !!(el && el.closest && el.closest('a, button, input, .phone, .tilt'));
  const overStage = (e) => { // 鼠标在首屏或“联系我们”那一块里才算在跟火种互动
    for (const s of [hero, contact]) { if (!s) continue; const r = s.getBoundingClientRect(); if (e.clientY >= r.top && e.clientY <= r.bottom) return true; }
    return false;
  };
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(e) { // 鼠标底下是哪个图标
    if (presence < 0.6 || ign < 0.6 || !faces.length || !overStage(e) || interactive(e.target)) return -1;
    ndc.set((e.clientX / W) * 2 - 1, -(e.clientY / H) * 2 + 1); ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(faces, false)[0]; return hit ? hit.object.userData.i : -1;
  }
  function setHover(i) {
    if (i === hover) return; hover = i; root.classList.toggle('pick', i >= 0); tag.classList.toggle('on', i >= 0);
    if (i >= 0) { tag.firstChild.textContent = games[i].name; tag.lastChild.textContent = games[i].status; tag.style.setProperty('--accent', games[i].tint); }
  }
  addEventListener('pointermove', (e) => {
    ptr.tx = (e.clientX / W) * 2 - 1; ptr.ty = (e.clientY / H) * 2 - 1; ptr.in = true;
    if (drag) { const dx = e.clientX - drag.x; drag.x = e.clientX; drag.moved += Math.abs(dx); spinV = dx * 0.012; spinA += dx * 0.008; orbitA -= dx * 0.005; }
    else if (e.pointerType === 'mouse') setHover(pick(e));
  }, { passive: true });
  addEventListener('pointerdown', (e) => { if (overStage(e) && !interactive(e.target)) drag = { x: e.clientX, moved: 0, hit: pick(e) }; }, { passive: true });
  addEventListener('pointerup', (e) => {
    const d = drag; drag = null;
    if (d && d.moved < 6) {
      const g = games[d.hit], el = g && document.getElementById(g.id);
      if (el) el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });        // 点的是图标：去那款游戏
      else if (!reduce && presence > 0.2) { pulse = 1; burstAt = 140; fling(40, fireWorld.x, fireWorld.y, 0.4 * rig.scale.x, rig.scale.x * 1.1); }                            // 点的是别处：吹一口气
    }
    if (e.pointerType !== 'mouse') { ptr.in = false; setHover(-1); }
  }, { passive: true });
  addEventListener('pointercancel', () => { drag = null; ptr.in = false; }, { passive: true });
  document.addEventListener('pointerleave', () => { ptr.tx = 0; ptr.ty = 0; ptr.in = false; setHover(-1); });
  addEventListener('scroll', () => { scrollYNow = scrollY; if (hover >= 0) setHover(-1); }, { passive: true });

  // ---------- 每一帧 ----------
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  let last = performance.now(), running = false, raf = 0, shown = false, slow = 0, frames = 0, burstI = 0;
  function frame(now) {
    const raw = (now - last) / 1000, dt = Math.max(0, Math.min(0.05, raw)), t = now / 1000; last = now;
    const k = 1 - Math.pow(0.002, dt);
    ptr.x += (ptr.tx - ptr.x) * k; ptr.y += (ptr.ty - ptr.y) * k;
    const wx = ptr.x * vwW * 0.5, wy = -ptr.y * vhW * 0.5;                    // 鼠标在世界里的位置（z=0 那一层）
    ptr.vx = dt ? (wx - ptr.lx) / dt : 0; ptr.vy = dt ? (wy - ptr.ly) / dt : 0; ptr.lx = wx; ptr.ly = wy;

    // 火种该在哪：首屏里在一边，随着往下滚上移淡出；滚到“联系我们”上方那块空位时，在空位正中再出现
    const hp = hero ? Math.min(1.4, scrollYNow / Math.max(1, hero.offsetHeight)) : 0;
    let cw = 0, cy = 0, cs = 0.6;
    if (slot) {
      const r = slot.getBoundingClientRect(), c = r.top + r.height * 0.5;
      cs = Math.min(0.8, (vwW * 0.95) / (2 * orbitR + 0.95), ((r.height / H) * vhW) / 4.0);
      cw = smooth(H * 1.1, H * 0.7, c) * smooth(-H * 0.2, H * 0.1, c); cy = (0.5 - c / H) * vhW - 0.2 * cs;
    }
    const heroW = 1 - smooth(0.5, 1.05, hp), inHero = heroW >= cw;
    presence = Math.max(heroW, cw);
    const sx = inHero ? base.x : 0, sy = inHero ? base.y + hp * vhW * 0.55 : cy, ss = inHero ? base.s * (1 - hp * 0.12) : cs;
    rig.visible = presence > 0.01;
    rig.position.set(sx - ptr.x * 0.12, sy + Math.sin(t * 0.6) * 0.04 + ptr.y * 0.06, 0);
    rig.scale.setScalar(Math.max(0.001, ss * (0.75 + 0.25 * presence)));
    const S = rig.scale.x;
    fireWorld.set(rig.position.x, rig.position.y + (COAL_Y + 0.45) * S, 0);

    // 慢慢烧起来：火星打着 → 裂缝烧红 → 火苗长高。离开画面就熄掉，再回来重新烧
    if (presence < 0.03) ign = reduce ? 1 : 0; else if (presence > 0.4) ign = Math.min(1, ign + dt * (0.2 + pulse * 0.9));
    const strike = smooth(0.0, 0.05, ign) * (1 - smooth(0.06, 0.22, ign));
    const dxp = wx - fireWorld.x, dyp = wy - (fireWorld.y + 0.6 * S), near = ptr.in ? Math.max(0, 1 - Math.hypot(dxp, dyp) / (3.2 * S + 0.001)) : 0;
    heat += (near - heat) * (1 - Math.pow(0.01, dt)); pulse *= Math.pow(0.1, dt);
    lamp += ((ptr.in ? 1 : 0) - lamp) * (1 - Math.pow(0.02, dt));
    const coalHeat = smooth(0.04, 0.7, ign) * (0.82 + 0.22 * heat + 0.06 * Math.sin(t * 1.3)) + pulse * 0.8;
    const burn = smooth(0.28, 1, ign) * (0.9 + 0.14 * heat + 0.05 * Math.sin(t * 2.1) + 0.04 * Math.sin(t * 5.3)) * (1 + pulse * 0.8);
    wind += (Math.max(-1, Math.min(1, ptr.vx * 0.05 * near - spinV * 0.5)) - wind) * (1 - Math.pow(0.02, dt));
    const cu = coalMat.uniforms; cu.uTime.value = t; cu.uHeat.value = coalHeat; cu.uFlame.value = burn; cu.uOn.value = presence;
    glint.position.set(wx * 0.82, wy * 0.82, 2.6); glint.intensity = 6 * lamp * presence; cu.uLampPos.value.copy(glint.position); cu.uLamp.value = lamp;
    const fu = flameMat.uniforms; fu.uTime.value = t; fu.uBurn.value = burn; fu.uWind.value = wind; fu.uYaw.value = spinA * 0.6; fu.uOn.value = presence;
    flame.quaternion.copy(camera.quaternion);
    fire.intensity = (coalHeat * 1.5 + burn * 5 + pulse * 22) * presence * (0.92 + 0.08 * Math.sin(t * 11.0));
    const flash = presence * Math.min(1.2, strike * 1.15 + pulse * pulse * 0.9) * (0.9 + 0.1 * Math.sin(t * 37.0));  // 星芒：打着时亮起来、微微闪，再收掉
    glintStar.visible = flash > 0.004; glintMat.uniforms.uA.value = flash; glintMat.uniforms.uRot.value = 0.12 * Math.sin(t * 1.7);
    glintStar.scale.setScalar(0.45 + strike * 0.75 + pulse * 0.5); glintStar.quaternion.copy(camera.quaternion);
    if (strike > 0.6 && !struck) { struck = true; fling(48, rig.position.x, rig.position.y + (COAL_Y + 0.5) * S, 0.5 * S, S); }  // 打着的那一下
    if (ign === 0) struck = false;
    for (let i = 0; i < M; i++) {
      const i3 = i * 3, i6 = i * 6; if (!fTtl[i]) continue;
      fLife[i] += dt; const f = 1 - fLife[i] / fTtl[i];
      if (f <= 0) { fTtl[i] = 0; lCol.fill(0, i6, i6 + 6); continue; }
      const drag = Math.pow(0.3, dt); fVel[i3] *= drag; fVel[i3 + 1] = fVel[i3 + 1] * drag - 4.0 * S * dt; fVel[i3 + 2] *= drag;
      const x = (fPos[i3] += fVel[i3] * dt), y = (fPos[i3 + 1] += fVel[i3 + 1] * dt), z = (fPos[i3 + 2] += fVel[i3 + 2] * dt), b = f * f * 9 * presence;
      lPos[i6] = x; lPos[i6 + 1] = y; lPos[i6 + 2] = z; lPos[i6 + 3] = x - fVel[i3] * 0.05; lPos[i6 + 4] = y - fVel[i3 + 1] * 0.05; lPos[i6 + 5] = z - fVel[i3 + 2] * 0.05;
      lCol[i6] = b; lCol[i6 + 1] = b * 0.56; lCol[i6 + 2] = b * 0.2; lCol[i6 + 3] = b * 0.2; lCol[i6 + 4] = b * 0.05; lCol[i6 + 5] = 0;
    }
    lg.attributes.position.needsUpdate = true; lg.attributes.color.needsUpdate = true;
    if (!drag) spinV *= Math.pow(0.25, dt);
    spinA += (0.1 + (drag ? 0 : spinV)) * dt;
    coal.rotation.y = 0.6 + spinA; coal.rotation.x = 0.3 + ptr.y * 0.15;

    // 图标：绕着火种慢慢转，各自轻轻晃；指到哪个，哪个转正、放大，其余的先停一停
    orbitA -= dt * (0.11 * (hover >= 0 ? 0.1 : 1) + (drag ? 0 : spinV * 0.5));
    let tagX = 0, tagY = 0;
    tiles.forEach((tl, i) => {
      const th = orbitA + (i / tiles.length) * Math.PI * 2, cx = Math.cos(th) * orbitR, cz = Math.sin(th) * orbitR;
      const y1 = -cz * Math.sin(tilt), z1 = cz * Math.cos(tilt), x2 = cx * Math.cos(ROLL) - y1 * Math.sin(ROLL), y2 = cx * Math.sin(ROLL) + y1 * Math.cos(ROLL);
      tl.k += ((hover === i ? 1 : 0) - tl.k) * (1 - Math.pow(0.001, dt));
      const inn = smooth(0.45 + i * 0.1, 0.75 + i * 0.1, ign) * smooth(0.25, 0.9, presence), free = 1 - tl.k;
      tl.g.visible = inn > 0.01;
      tl.g.position.set(x2 * (0.6 + 0.4 * inn), orbitY + y2 + Math.sin(t * 0.7 + i * 2.1) * 0.06, z1 * (0.6 + 0.4 * inn));
      tl.g.scale.setScalar(Math.max(0.0001, ICON * inn * (1 + 0.18 * tl.k)));
      tl.g.rotation.set((Math.sin(t * 0.5 + i) * 0.12 - ptr.y * 0.24) * free, (Math.sin(t * 0.4 + i * 1.7) * 0.3 + ptr.x * 0.3 - (x2 / orbitR) * 0.34) * free, Math.sin(t * 0.3 + i) * 0.04 * free);
      tl.face.material.emissiveIntensity = (1.05 + 0.2 * tl.k) * (z1 > 0 ? 1 : 0.9);  // 转到火后面的略暗一点，分出前后
      if (hover === i) { tmpV.set(0, -0.72, 0).applyMatrix4(tl.g.matrixWorld).project(camera); tagX = (tmpV.x * 0.5 + 0.5) * W; tagY = (0.5 - tmpV.y * 0.5) * H; }
    });
    if (hover >= 0) tag.style.transform = `translate(${tagX.toFixed(1)}px, ${tagY.toFixed(1)}px) translate(-50%, 0)`;

    // 滚到哪款游戏，火光和火星就偏向那款游戏的颜色
    tintTo.copy(EMBER);
    for (const el of tinted) { const r = el.getBoundingClientRect(); if (r.top < H * 0.55 && r.bottom > H * 0.45) { tmpC.set(el.dataset.tint); tintTo.copy(tmpC); break; } }
    sparkMat.uniforms.uTint.value.lerp(tintTo, 1 - Math.pow(0.05, dt));
    sparkMat.uniforms.uTime.value = t;
    const bu = backMat.uniforms; bu.uTime.value = t; bu.uTint.value.copy(sparkMat.uniforms.uTint.value); bu.uOn.value = presence * Math.min(2.2, 0.25 * coalHeat + 0.75 * burn + pulse * 0.9); bu.uPar.value.set(ptr.x * 0.012, -ptr.y * 0.012);
    tmpV.set(fireWorld.x, fireWorld.y + 0.7 * S, 0).project(camera); bu.uFocus.value.set(tmpV.x * 0.5 + 0.5, tmpV.y * 0.5 + 0.5); bu.uTip.value = (2.2 * S * burn) / vhW;

    // 火星：自己往上飘，带一点左右摆；鼠标划过会把它们带着走、推开
    for (let i = 0; i < N; i++) {
      const i3 = i * 3; let x = pos[i3], y = pos[i3 + 1], z = pos[i3 + 2];
      const sway = Math.sin(y * 0.6 + t * 0.4 + seed[i] * 6.28) * 0.16 + Math.cos(z * 0.5 + t * 0.23) * 0.08;
      vel[i3] += (sway - vel[i3]) * dt * 0.9; vel[i3 + 1] += (0.3 + seed[i] * 0.4 - vel[i3 + 1]) * dt * 0.7; vel[i3 + 2] *= 1 - dt * 0.8;
      if (ptr.in) { // 鼠标的影响按这颗火星所在的深度换算
        const f = (CAMZ - z) / CAMZ, px = wx * f - x, py = wy * f - y, d2 = px * px + py * py;
        if (d2 < 3.2) { const g = (1 - d2 / 3.2) * dt; vel[i3] += (ptr.vx * 0.5 - px * 1.4) * g; vel[i3 + 1] += (ptr.vy * 0.5 - py * 1.4) * g; }
      }
      x += vel[i3] * dt; y += vel[i3 + 1] * dt; z += vel[i3 + 2] * dt; life[i] += dt;
      pos[i3] = x; pos[i3 + 1] = y; pos[i3 + 2] = z;
      if (ttl[i]) { const f = 1 - life[i] / ttl[i]; fade[i] = f > 0 ? Math.min(1, f * 2.5) : 0; }
      if (y > 7.5 || Math.abs(x) > 13 || (ttl[i] && life[i] > ttl[i])) spawn(i, false);
    }
    for (; burstAt > 0; burstAt--) { burstI = (burstI + 1) % N; spawn(burstI, true); } // 吹那一口气迸出去的一蓬
    sg.attributes.position.needsUpdate = true; sg.attributes.aSize.needsUpdate = true; sg.attributes.aFade.needsUpdate = true;

    camera.position.set(ptr.x * 0.25, -ptr.y * 0.18, CAMZ); camera.lookAt(0, 0, 0);
    renderer.setRenderTarget(rtScene); renderer.render(scene, camera);
    mBright.uniforms.t.value = rtScene.texture; pass(mBright, levels[0].a);
    levels.forEach((L, i) => {
      if (i) { mCopy.uniforms.t.value = levels[i - 1].a.texture; pass(mCopy, L.a); }
      mBlur.uniforms.t.value = L.a.texture; mBlur.uniforms.uDir.value.set(1 / L.w, 0); pass(mBlur, L.b);
      mBlur.uniforms.t.value = L.b.texture; mBlur.uniforms.uDir.value.set(0, 1 / L.h); pass(mBlur, L.a);
    });
    const u = mFinal.uniforms; u.t.value = rtScene.texture; u.b0.value = levels[0].a.texture; u.b1.value = levels[1].a.texture; u.b2.value = levels[2].a.texture; u.b3.value = levels[3].a.texture;
    pass(mFinal, null);
    if (!shown) { shown = true; canvas.classList.add('ready'); }

    // 机器真的带不动（连续很多帧都慢）才把清晰度降一档，最多降两档；页面在后台被浏览器限速的那种慢不算
    if (running && raw > 0.03 && raw < 0.1) slow++;
    if (++frames >= 120) { if (slow > 90 && quality > 0.75) { quality *= 0.86; resize(); } slow = 0; frames = 0; }
  }
  function loop(now) { frame(now); raf = requestAnimationFrame(loop); }
  function play(on) { if (on === running || reduce) return; running = on; cancelAnimationFrame(raf); if (on) { last = performance.now(); slow = 0; frames = 0; raf = requestAnimationFrame(loop); } }

  addEventListener('resize', resize, { passive: true });
  resize();
  frame(performance.now());
  if (reduce) return;
  document.addEventListener('visibilitychange', () => play(!document.hidden));
  play(!document.hidden);
}
