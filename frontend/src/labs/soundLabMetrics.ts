/** Sound Lab numbers: loudness, harsh-band level, and brightness of audio. */

const FRAME_SIZE = 2048;
const HOP_SIZE = FRAME_SIZE / 2;
const HANN_POWER = 0.375; // mean square of a Hann window
const HARSH_LOW_HZ = 2000; // the band ears find most piercing
const HARSH_HIGH_HZ = 5000;
const TREBLE_HIGH_HZ = 10000; // top of the band a whistle rings in
const SILENCE = 1e-12; // keeps log10 finite on silent audio

/** how one stretch of audio measures. */
interface SoundStats {
  readonly loudness: number; // dB, weighted like human hearing
  readonly harshness: number; // dB inside the piercing band
  readonly brightness: number; // Hz, the spectrum's centre of mass
  readonly treble: number; // dB from 2 to 10 kHz
}

// in-place radix-2 FFT over real and imaginary parts
const transform = (real: Float64Array, imaginary: Float64Array): void => {
  const size = real.length;
  for (let index = 1, swap = 0; index < size; index++) {
    let bit = size >> 1;
    for (; swap & bit; bit >>= 1) swap ^= bit;
    swap ^= bit;
    if (index >= swap) continue;
    [real[index], real[swap]] = [real[swap], real[index]];
    [imaginary[index], imaginary[swap]] = [imaginary[swap], imaginary[index]];
  }
  for (let length = 2; length <= size; length <<= 1) {
    const angle = (-2 * Math.PI) / length;
    for (let start = 0; start < size; start += length) {
      for (let offset = 0; offset < length / 2; offset++) {
        const cos = Math.cos(angle * offset);
        const sin = Math.sin(angle * offset);
        const even = start + offset;
        const odd = even + length / 2;
        const oddReal = real[odd] * cos - imaginary[odd] * sin;
        const oddImaginary = real[odd] * sin + imaginary[odd] * cos;
        real[odd] = real[even] - oddReal;
        imaginary[odd] = imaginary[even] - oddImaginary;
        real[even] += oddReal;
        imaginary[even] += oddImaginary;
      }
    }
  }
};

// average power per frequency bin; the bins sum to mean square
const averageSpectrum = (samples: Float32Array, start: number, end: number): Float64Array => {
  const power = new Float64Array(FRAME_SIZE / 2);
  const real = new Float64Array(FRAME_SIZE);
  const imaginary = new Float64Array(FRAME_SIZE);
  let frames = 0;
  for (let frame = start; frame + FRAME_SIZE <= end; frame += HOP_SIZE) {
    for (let index = 0; index < FRAME_SIZE; index++) {
      const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / FRAME_SIZE);
      real[index] = samples[frame + index] * window;
      imaginary[index] = 0;
    }
    transform(real, imaginary);
    for (let bin = 0; bin < power.length; bin++) power[bin] += real[bin] ** 2 + imaginary[bin] ** 2;
    frames++;
  }
  const scale = 2 / (FRAME_SIZE * FRAME_SIZE * HANN_POWER * Math.max(frames, 1));
  return power.map((value) => value * scale);
};

// A-weighting: how loud a frequency sounds relative to 1 kHz
const hearingWeight = (frequency: number): number => {
  const squared = frequency * frequency;
  const response = (12194 ** 2 * squared * squared) / (
    (squared + 20.6 ** 2) *
    Math.sqrt((squared + 107.7 ** 2) * (squared + 737.9 ** 2)) *
    (squared + 12194 ** 2)
  );
  return (response * 10 ** (2 / 20)) ** 2; // +2 dB puts 1 kHz at unity
};

const decibels = (power: number): number => 10 * Math.log10(Math.max(power, SILENCE));

/** measure samples from start to end, in sample indices. */
const measureSound = (samples: Float32Array, start: number, end: number, sampleRate: number): SoundStats => {
  const power = averageSpectrum(samples, start, end);
  const binHz = sampleRate / FRAME_SIZE;
  let total = 0;
  let weighted = 0;
  let harsh = 0;
  let treble = 0;
  let moment = 0;
  power.forEach((value, bin) => {
    const frequency = bin * binHz;
    total += value;
    weighted += value * hearingWeight(frequency);
    moment += value * frequency;
    if (frequency >= HARSH_LOW_HZ && frequency <= HARSH_HIGH_HZ) harsh += value;
    if (frequency >= HARSH_LOW_HZ && frequency <= TREBLE_HIGH_HZ) treble += value;
  });
  return {
    loudness: decibels(weighted),
    harshness: decibels(harsh),
    treble: decibels(treble),
    brightness: total > SILENCE ? moment / total : 0,
  };
};

export type { SoundStats };
export { measureSound };
