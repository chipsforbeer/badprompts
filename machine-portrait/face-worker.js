/* Face tracking off the main thread, so loading and running the model never freezes the art.
   MediaPipe Tasks Vision (vendored) runs entirely on-device. */
importScripts('vendor/vision_bundle.js');
const { FaceLandmarker, FilesetResolver } = self.Vision;
let lm = null;

async function init(base) {
  const files = await FilesetResolver.forVisionTasks(base + 'vendor/wasm');
  const opts = delegate => ({
    baseOptions: { modelAssetPath: base + 'vendor/face_landmarker.task', delegate },
    runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true,
  });
  try { lm = await FaceLandmarker.createFromOptions(files, opts('GPU')); }
  catch { lm = await FaceLandmarker.createFromOptions(files, opts('CPU')); }
}

onmessage = async e => {
  const m = e.data;
  if (m.type === 'init') {
    try { await init(m.base); postMessage({ type: 'ready' }); }
    catch (err) { postMessage({ type: 'error', msg: String(err) }); }
    return;
  }
  if (m.type === 'frame') {
    let face = null;
    try {
      const r = lm.detectForVideo(m.bitmap, m.ts);
      if (r.faceBlendshapes.length && r.facialTransformationMatrixes.length) {
        const cats = r.faceBlendshapes[0].categories;
        const g = n => (cats.find(c => c.categoryName === n) || {}).score || 0;
        face = { jaw: g('jawOpen'), blink: (g('eyeBlinkLeft') + g('eyeBlinkRight')) / 2, m: Array.from(r.facialTransformationMatrixes[0].data) };
      }
    } catch {}
    m.bitmap.close();
    postMessage({ type: 'result', face });
  }
};
