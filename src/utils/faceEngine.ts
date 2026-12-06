import * as faceapi from '@vladmandic/face-api';
import type { WorkerProfile } from '../types/attendance';

let modelsLoaded = false;
let loadingPromise: Promise<void> | null = null;

export async function loadFaceModels(): Promise<void> {
  if (modelsLoaded) return;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    const MODEL_URL = '/models';
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
      faceapi.nets.faceLandmark68TinyNet.loadFromUri(MODEL_URL),
      faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
    ]);
    modelsLoaded = true;
  })();

  return loadingPromise;
}

export function areModelsLoaded(): boolean {
  return modelsLoaded;
}

/**
 * Redimensiona una imagen a máx 640px para procesar rápido en iPhone/Android/Web.
 */
async function fileOrBlobToCanvas(source: File | Blob | string): Promise<{ canvas: HTMLCanvasElement; dataUrl: string }> {
  const img = new Image();
  img.crossOrigin = 'anonymous';

  const objectUrl =
    typeof source === 'string' ? source : URL.createObjectURL(source);

  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = (e) => reject(e);
    img.src = objectUrl;
  });

  if (typeof source !== 'string') {
    URL.revokeObjectURL(objectUrl);
  }

  const maxDim = 360;
  let { width, height } = img;
  if (width > maxDim || height > maxDim) {
    const ratio = Math.min(maxDim / width, maxDim / height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo crear el contexto 2D.');
  ctx.drawImage(img, 0, 0, width, height);

  // Thumbnail compacto para guardar en almacenamiento local
  const thumbMax = 240;
  const tRatio = Math.min(thumbMax / width, thumbMax / height, 1);
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = Math.round(width * tRatio);
  thumbCanvas.height = Math.round(height * tRatio);
  thumbCanvas.getContext('2d')?.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);

  return {
    canvas,
    dataUrl: thumbCanvas.toDataURL('image/jpeg', 0.78),
  };
}

/**
 * Extrae el vector biométrico (128 dimensiones) de la foto de un trabajador (Archivo, Blob o URL).
 */
export async function extractFaceDescriptorFromFile(
  file: File | Blob | string
): Promise<{ descriptor: number[]; photoDataUrl: string } | null> {
  await loadFaceModels();
  const { canvas, dataUrl } = await fileOrBlobToCanvas(file);

  const detection = await faceapi
    .detectSingleFace(
      canvas,
      new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.4 })
    )
    .withFaceLandmarks(true)
    .withFaceDescriptor();

  if (!detection) {
    return null;
  }

  return {
    descriptor: Array.from(detection.descriptor),
    photoDataUrl: dataUrl,
  };
}

export function buildFaceMatcher(workers: WorkerProfile[]): faceapi.FaceMatcher | null {
  const enrolled = workers.filter(
    (w) => Array.isArray(w.faceDescriptor) && w.faceDescriptor.length === 128
  );
  if (enrolled.length === 0) return null;
  const labeledDescriptors = enrolled.map(
    (w) =>
      new faceapi.LabeledFaceDescriptors(w.id, [
        new Float32Array(w.faceDescriptor!),
      ])
  );
  return new faceapi.FaceMatcher(labeledDescriptors, 0.55);
}

/**
 * Compara el rostro actual del elemento <video> contra un FaceMatcher precalculado.
 */
export async function matchFaceFromVideo(
  videoEl: HTMLVideoElement,
  workers: WorkerProfile[],
  cachedMatcher?: faceapi.FaceMatcher | null
): Promise<{
  detected: boolean;
  box?: { x: number; y: number; width: number; height: number };
  matchedWorker?: WorkerProfile;
  confidence: number;
}> {
  await loadFaceModels();

  if (videoEl.readyState < 2 || videoEl.videoWidth === 0) {
    return { detected: false, confidence: 0 };
  }

  const detection = await faceapi
    .detectSingleFace(
      videoEl,
      new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.45 })
    )
    .withFaceLandmarks(true)
    .withFaceDescriptor();

  if (!detection) {
    return { detected: false, confidence: 0 };
  }

  const box = {
    x: detection.detection.box.x,
    y: detection.detection.box.y,
    width: detection.detection.box.width,
    height: detection.detection.box.height,
  };

  const matcher = cachedMatcher ?? buildFaceMatcher(workers);
  if (!matcher) {
    return { detected: true, box, confidence: 0 };
  }

  const bestMatch = matcher.findBestMatch(detection.descriptor);

  if (bestMatch.label === 'unknown') {
    return { detected: true, box, confidence: 0 };
  }

  const matchedWorker = workers.find((w) => w.id === bestMatch.label);
  const confidence = Math.round(Math.max(0, Math.min(100, (1 - bestMatch.distance) * 100)));

  return {
    detected: true,
    box,
    matchedWorker,
    confidence,
  };
}

export function captureVideoSnapshot(videoEl: HTMLVideoElement): string | undefined {
  if (!videoEl.videoWidth || !videoEl.videoHeight) return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = 200;
  canvas.height = Math.round((videoEl.videoHeight / videoEl.videoWidth) * 200);
  canvas.getContext('2d')?.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.7);
}
