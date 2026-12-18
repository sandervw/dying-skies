/** Sound Lab audio: render each instrument as a sky plays it. */

import { createSkyEngine, notePitch, voiceRegister } from "../services/musicService";
import type { InstrumentSet } from "../services/musicService";
import { INSTRUMENT_SETS } from "../utils/instrumentSets";
import { PRESETS } from "../utils/presets";
import type { Preset } from "../utils/presets";
import type { Role } from "../types/music";
import { measureSound } from "./soundLabMetrics";
import type { SoundStats } from "./soundLabMetrics";

/** the sample rate every measurement is rendered at. */
const SAMPLE_RATE = 44100;
const TEST_CHORD = [0, 4, 7]; // root, third, fifth; the fourth note is the octave
const TEST_NOTES = 4;
const GAP_SECONDS = 2; // lets each note and its echo fade

/** one instrument under one preset: its numbers and its audio. */
interface Measurement extends SoundStats {
  readonly id: string;
  readonly setName: string;
  readonly presetName: string;
  readonly role: Role;
  readonly register: number;
  readonly samples: Float32Array;
}

const STEPS = Array.from({ length: TEST_NOTES }, (_, step) => step);

// where one role's test notes sit in a sky's single render
interface Segment {
  readonly role: Role;
  readonly register: number;
  readonly noteSeconds: number;
  readonly startSeconds: number;
}

// lay roles end to end: one render per sky saves memory
const layOut = (set: InstrumentSet, preset: Preset): Segment[] => {
  let startSeconds = 0;
  return preset.instruments.map((role) => {
    const noteSeconds = (set[role].hold * 60) / preset.tempo;
    const segment = { role, register: voiceRegister(set[role], preset), noteSeconds, startSeconds };
    startSeconds += (noteSeconds + GAP_SECONDS) * TEST_NOTES;
    return segment;
  });
};

// seconds into the render where a segment's note starts
const noteStart = (segment: Segment, step: number): number =>
  segment.startSeconds + step * (segment.noteSeconds + GAP_SECONDS);

/** render and measure every role one set plays under one preset. */
const measureSky = async (setName: string, presetName: string): Promise<Measurement[]> => {
  const set = INSTRUMENT_SETS[setName];
  const preset = PRESETS[presetName];
  const segments = layOut(set, preset);
  const engine = await createSkyEngine(set, preset);
  const [samples] = await engine.renderOffline((offline): void => {
    offline.transport.bpm = preset.tempo;
    for (const segment of segments) {
      for (const step of STEPS) {
        const pitch = notePitch(segment.register, TEST_CHORD, step);
        offline.instrument(segment.role).triggerAttackRelease(pitch, segment.noteSeconds, noteStart(segment, step));
      }
    }
  }, { duration: noteStart(segments[segments.length - 1], TEST_NOTES), sampleRate: SAMPLE_RATE, channels: 1 })
    .finally(() => engine.dispose());

  // measure each note alone, then keep each role's loudest numbers
  return segments.map((segment) => {
    const notes = STEPS.map((step) => {
      const start = Math.round(noteStart(segment, step) * SAMPLE_RATE);
      return measureSound(samples, start, start + Math.round(segment.noteSeconds * SAMPLE_RATE), SAMPLE_RATE);
    });
    return {
      id: `${setName}/${presetName}/${segment.role}`,
      setName,
      presetName,
      role: segment.role,
      register: segment.register,
      samples: samples.subarray(Math.round(segment.startSeconds * SAMPLE_RATE), Math.round(noteStart(segment, TEST_NOTES) * SAMPLE_RATE)),
      loudness: Math.max(...notes.map((note) => note.loudness)),
      harshness: Math.max(...notes.map((note) => note.harshness)),
      brightness: Math.max(...notes.map((note) => note.brightness)),
    };
  });
};

export type { Measurement };
export { SAMPLE_RATE, measureSky };
