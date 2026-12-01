/* Face tracking off the main thread, so loading and running the model never freezes the art.
   MediaPipe Tasks Vision (vendored) runs entirely on-device. Tracks up to two faces. */
importScripts('vendor/vision_bundle.js');
const { FaceLandmarker, FilesetResolver } = self.Vision;
let lm = null;

async function init(base) {
  const files = await FilesetResolver.forVisionTasks(base + 'vendor/wasm');
  const opts = delegate => ({
    baseOptions: { modelAssetPath: base + 'vendor/face_landmarker.task', delegate },
    runningMode: 'VIDEO', numFaces: 2, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true,
  });
  try { lm = await FaceLandmarker.createFromOptions(files, opts('GPU')); }
  catch { lm = await FaceLandmarker.createFromOptions(files, opts('CPU')); }
}

const NAMES = ['jawOpen', 'eyeBlinkLeft', 'eyeBlinkRight', 'browInnerUp', 'browOuterUpLeft', 'browOuterUpRight',
  'mouthSmileLeft', 'mouthSmileRight', 'mouthFrownLeft', 'mouthFrownRight'];

onmessage = async e => {
  const m = e.data;
  if (m.type === 'init') {
    try { await init(m.base); postMessage({ type: 'ready' }); }
    catch (err) { postMessage({ type: 'error', msg: String(err) }); }
    return;
  }
  if (m.type === 'frame') {
    const faces = [];
    try {
      const r = lm.detectForVideo(m.bitmap, m.ts);
      for (let i = 0; i < r.faceBlendshapes.length; i++) {
        const mat = r.facialTransformationMatrixes[i], lms = r.faceLandmarks[i];
        if (!mat || !lms) continue;
        const bs = {};
        for (const c of r.faceBlendshapes[i].categories) if (NAMES.includes(c.categoryName)) bs[c.categoryName] = c.score;
        let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
        for (const p of lms) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
        faces.push({ bs, m: Array.from(mat.data), cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0 });
      }
    } catch {}
    m.bitmap.close();
    postMessage({ type: 'result', faces });
  }
};
