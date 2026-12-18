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
const STRIKE_SECONDS = 0.3; // ringing is measured after the strike

/** one render of one instrument: its numbers and its audio. */
interface Take extends SoundStats {
  readonly register: number;
  readonly ringing: number; // dB from 2 to 10 kHz after the strike
  readonly samples: Float32Array; // all four test notes
  readonly topNote: Float32Array; // the octave, usually the sharpest
}

/** one instrument under one preset, as signed off and as now. */
interface Measurement {
  readonly id: string;
  readonly setName: string;
  readonly presetName: string;
  readonly role: Role;
  readonly before: Take;
  readonly now: Take;
}

// the sets as the CEO last signed them off
const signedOffModules = import.meta.glob<{ default: InstrumentSet }>("./signedOff/*.json", { eager: true });
const SIGNED_OFF_SETS = Object.fromEntries(
  Object.entries(signedOffModules).map(([path, module]) => [path.split("/").pop()!.replace(".json", ""), module.default]),
);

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

// render a set in its own context, then measure each role
const renderTakes = async (set: InstrumentSet, preset: Preset): Promise<Take[]> => {
  const segments = layOut(set, preset);
  const context = new AudioContext(); // closing it frees its sound processors
  const engine = await createSkyEngine(set, preset, context);
  const [samples] = await engine.renderOffline((offline): void => {
    offline.transport.bpm = preset.tempo;
    for (const segment of segments) {
      for (const step of STEPS) {
        const pitch = notePitch(segment.register, TEST_CHORD, step);
        offline.instrument(segment.role).triggerAttackRelease(pitch, segment.noteSeconds, noteStart(segment, step));
      }
    }
  }, { duration: noteStart(segments[segments.length - 1], TEST_NOTES), sampleRate: SAMPLE_RATE, channels: 1 })
    .finally(() => {
      engine.dispose();
      void context.close();
    });

  // measure each note alone, then keep each role's loudest numbers
  const slice = (seconds: number, untilSeconds: number): Float32Array =>
    samples.subarray(Math.round(seconds * SAMPLE_RATE), Math.round(untilSeconds * SAMPLE_RATE));
  return segments.map((segment) => {
    const notes = STEPS.map((step) => {
      const start = Math.round(noteStart(segment, step) * SAMPLE_RATE);
      return measureSound(samples, start, start + Math.round(segment.noteSeconds * SAMPLE_RATE), SAMPLE_RATE);
    });
    const rings = STEPS.map((step) => measureSound(
      samples,
      Math.round((noteStart(segment, step) + STRIKE_SECONDS) * SAMPLE_RATE),
      Math.round(noteStart(segment, step + 1) * SAMPLE_RATE),
      SAMPLE_RATE,
    ).treble);
    return {
      register: segment.register,
      samples: slice(segment.startSeconds, noteStart(segment, TEST_NOTES)),
      topNote: slice(noteStart(segment, TEST_NOTES - 1), noteStart(segment, TEST_NOTES)),
      loudness: Math.max(...notes.map((note) => note.loudness)),
      harshness: Math.max(...notes.map((note) => note.harshness)),
      brightness: Math.max(...notes.map((note) => note.brightness)),
      treble: Math.max(...notes.map((note) => note.treble)),
      ringing: Math.max(...rings),
    };
  });
};

/** render and measure each role of one sky, signed off and now. */
const measureSky = async (setName: string, presetName: string): Promise<Measurement[]> => {
  const preset = PRESETS[presetName];
  const signedOff = SIGNED_OFF_SETS[setName];
  if (signedOff === undefined) throw new Error(`No signed-off copy of set "${setName}" in labs/signedOff`);
  const before = await renderTakes(signedOff, preset);
  const now = await renderTakes(INSTRUMENT_SETS[setName], preset);
  return preset.instruments.map((role, index) => ({
    id: `${setName}/${presetName}/${role}`, setName, presetName, role, before: before[index], now: now[index],
  }));
};

export type { Measurement, Take };
export { SAMPLE_RATE, measureSky };
