// Web Audio API based manga-style sound effects

let audioContext: AudioContext | null = null;

function getAudioContext(): AudioContext {
  if (!audioContext) {
    audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
  }
  return audioContext;
}

// Create a simple oscillator tone
function playTone(
  frequency: number,
  duration: number,
  type: OscillatorType = 'sine',
  volume: number = 0.3
): void {
  try {
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') {
      ctx.resume();
    }

    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, ctx.currentTime);

    gainNode.gain.setValueAtTime(volume, ctx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + duration);

    oscillator.start(ctx.currentTime);
    oscillator.stop(ctx.currentTime + duration);
  } catch (err) {
    // Audio not available, fail silently
  }
}

// Sweep up or down
function playSweep(
  startFreq: number,
  endFreq: number,
  duration: number,
  type: OscillatorType = 'sine'
): void {
  try {
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') {
      ctx.resume();
    }

    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(startFreq, ctx.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(endFreq, ctx.currentTime + duration);

    gainNode.gain.setValueAtTime(0.3, ctx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + duration);

    oscillator.start(ctx.currentTime);
    oscillator.stop(ctx.currentTime + duration);
  } catch (err) {
    // Audio not available, fail silently
  }
}

// Whoosh sound for trace start
export function playTraceStart(): void {
  playSweep(200, 800, 0.3, 'sawtooth');
}

// Ping/beep for DNS found
export function playDnsFound(): void {
  playTone(880, 0.15, 'sine', 0.25);
  setTimeout(() => playTone(1320, 0.1, 'sine', 0.2), 100);
}

// Click/tick for each step
export function playStepTick(): void {
  playTone(600, 0.05, 'square', 0.15);
}

// Rising tone for connection established
export function playConnected(): void {
  playSweep(400, 600, 0.2, 'triangle');
}

// Success chime (two-note chord)
export function playSuccess(): void {
  playTone(523, 0.3, 'sine', 0.25); // C5
  setTimeout(() => playTone(659, 0.4, 'sine', 0.25), 100); // E5
  setTimeout(() => playTone(784, 0.5, 'sine', 0.3), 200); // G5
}

// Error/failure tone
export function playError(): void {
  playTone(200, 0.3, 'sawtooth', 0.3);
  setTimeout(() => playTone(150, 0.4, 'sawtooth', 0.25), 150);
}

// Typing/input sound
export function playType(): void {
  playTone(800 + Math.random() * 200, 0.03, 'square', 0.1);
}

// Play sound based on step type
export function playSoundForStep(type: string): void {
  switch (type) {
    case 'dns':
      playDnsFound();
      break;
    case 'tcp':
    case 'tls':
      playConnected();
      break;
    case 'http':
      playStepTick();
      break;
    case 'response':
      playSuccess();
      break;
    default:
      playStepTick();
  }
}

// Resume audio context (call on user interaction)
export function resumeAudio(): void {
  try {
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') {
      ctx.resume();
    }
  } catch (err) {
    // Ignore
  }
}
