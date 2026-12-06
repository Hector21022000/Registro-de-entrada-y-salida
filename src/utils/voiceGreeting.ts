let activeAudio: HTMLAudioElement | null = null;

/**
 * Desbloquea reproducción de audio en iPhone/Safari tras interacción del usuario.
 */
export function unlockAudioPlayback(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.value = 0.0001;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(0);
      osc.stop(ctx.currentTime + 0.01);
    }
  } catch {
    // Ignorar si no es soportado
  }
}

function speakFallback(text: string): void {
  if (!('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang = 'es-PE';
    utt.rate = 1.02;
    window.speechSynthesis.speak(utt);
  } catch {
    // Ignorar error de síntesis
  }
}

/**
 * Reproduce el saludo personalizado con voz ElevenLabs pre-generada en /public/audio/.
 * Si el trabajador fue agregado después y no tiene MP3, usa voz en español del navegador.
 */
export function playWorkerGreeting(
  workerId: string,
  workerName: string,
  action: 'INGRESO' | 'SALIDA'
): void {
  const prefix = action === 'INGRESO' ? 'ingreso' : 'salida';
  const mp3Url = `/audio/${prefix}-${workerId}.mp3`;
  const fallbackText =
    action === 'INGRESO'
      ? `¡Bienvenido ${workerName}! Tu ingreso a Mister Sushi ha sido registrado.`
      : `¡Hasta luego ${workerName}! Salida registrada en Mister Sushi.`;

  try {
    if (activeAudio) {
      activeAudio.pause();
      activeAudio = null;
    }

    const audio = new Audio(mp3Url);
    activeAudio = audio;
    audio.onerror = () => {
      speakFallback(fallbackText);
    };
    audio.play().catch(() => {
      speakFallback(fallbackText);
    });
  } catch {
    speakFallback(fallbackText);
  }
}
