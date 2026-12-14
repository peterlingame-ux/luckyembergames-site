// 圣诞页的手势感应（只在用户点了“开启手势感应”以后才加载）。
// 打开电脑的摄像头，用 MediaPipe 的手部模型（谷歌开源，Apache 2.0；程序和模型都放在本站 /vendor/mediapipe/ 里）
// 在浏览器里认出手上的 21 个关节，每认出一帧就把关节的位置交给页面。
// 摄像头的画面只在这台设备上处理：不显示、不保存、不发到任何服务器，这个文件里也没有任何往外发数据的代码。
const BASE = new URL('../vendor/mediapipe/', import.meta.url).href;

// onFrame({ hands, t, aspect })：hands 是每只手的 21 个点（x、y 是在画面里的位置，0 到 1，没有左右翻转），最多两只手
export async function startHand({ onFrame }) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } } });
  let model = null, video = null, stopped = false, raf = 0, lastT = -1;
  const stop = () => {
    stopped = true; cancelAnimationFrame(raf);
    stream.getTracks().forEach((t) => t.stop());                       // 关掉摄像头（指示灯会灭）
    if (video) { video.pause(); video.srcObject = null; }
    if (model) { try { model.close(); } catch (e) { /* ignore */ } model = null; }
  };
  try {
    video = document.createElement('video');
    video.playsInline = true; video.muted = true; video.srcObject = stream;
    await video.play();
    const { FilesetResolver, HandLandmarker } = await import(BASE + 'vision_bundle.mjs');
    const files = await FilesetResolver.forVisionTasks(BASE + 'wasm');
    const make = (delegate) => HandLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: BASE + 'hand_landmarker.task', delegate },
      runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    try { model = await make('GPU'); } catch (e) { model = await make('CPU'); }   // 显卡跑不了就用处理器跑
    if (stopped) { stop(); throw new Error('stopped'); }
  } catch (e) { stop(); throw e; }
  const tick = () => {
    if (stopped) return;
    raf = requestAnimationFrame(tick);
    if (video.readyState < 2 || video.currentTime === lastT) return;  // 摄像头还没出新的一帧
    lastT = video.currentTime;
    let res;
    try { res = model.detectForVideo(video, performance.now()); } catch (e) { return; }
    onFrame({ hands: (res && res.landmarks) || [], t: performance.now(), aspect: video.videoWidth / Math.max(1, video.videoHeight) });
  };
  raf = requestAnimationFrame(tick);
  return { stop };
}
