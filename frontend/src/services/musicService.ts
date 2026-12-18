import type { Engine, Instrument } from "webmusic-engine";
import { INSTRUMENT_SETS, INSTRUMENT_SET_DISPLAY_NAMES } from "../utils/instrumentSets";
import { MODES } from "../utils/modes";
import { PRESETS } from "../utils/presets";
import type { Preset } from "../utils/presets";
import { createSeededRandom, deriveSeed } from "./randomService";
import type { Seed } from "./randomService";
import type { InstrumentSpec, Role } from "../types/music";

// one shared context, so a single unlock covers every sky
const audioContext = new AudioContext({ latencyHint: "playback" });

/** phones only: media element that keeps locked tabs playing. */
const phoneAudio = matchMedia("(pointer: coarse)").matches ? new Audio() : undefined;

const SILENCE_BYTES = 80000; // 10 s of 8 kHz 8-bit audio

// silent looping WAV; Android shows lock-screen controls past 5 s
if (phoneAudio) {
  const silence = new Uint8Array(44 + SILENCE_BYTES).fill(128);
  const header = new DataView(silence.buffer);
  [[0, 0x52494646], [8, 0x57415645], [12, 0x666d7420], [36, 0x64617461]]
    .forEach(([offset, tag]) => header.setUint32(offset, tag));
  [[4, 36 + SILENCE_BYTES], [16, 16], [24, 8000], [28, 8000], [40, SILENCE_BYTES]]
    .forEach(([offset, value]) => header.setUint32(offset, value, true));
  [[20, 1], [22, 1], [32, 1], [34, 8]].forEach(([offset, value]) => header.setUint16(offset, value, true));
  phoneAudio.src = URL.createObjectURL(new Blob([silence], { type: "audio/wav" }));
  phoneAudio.loop = true;
  // lock-screen buttons drive the element; App mirrors it into mute
  navigator.mediaSession.setActionHandler("play", (): void => void phoneAudio.play());
  navigator.mediaSession.setActionHandler("pause", (): void => phoneAudio.pause());
}

const LOOP_BARS = 8;
const SLIP_CHANCE = 0.2; // fraction of notes re-rolled each repeat
const MAX_DENSITY = 2.5; // events per bar; caps loudness and overlap
const MIN_REGISTER = 1; // no subsonic rumble
const MAX_REGISTER = 6; // no piercing highs

const SET_NAMES = Object.keys(INSTRUMENT_SETS);
const MODE_NAMES = Object.keys(MODES);
const PRESET_NAMES = Object.keys(PRESETS);

// one random item from a list
const pick = <T>(random: () => number, items: readonly T[]): T =>
  items[Math.floor(random() * items.length)];

// rendezvous-hash set pick: stable as the catalog grows
const pickSet = (seed: Seed): string =>
  SET_NAMES.reduce((best, name) =>
    deriveSeed(seed, `set:${name}`) > deriveSeed(seed, `set:${best}`) ? name : best,
  );

/** random [bar, beat, step] events for one role. */
const buildScore = (density: number, steps: number, hold: number, bars = LOOP_BARS): [number, number, number][] => {
  const count = Math.min(Math.round(Math.min(density, MAX_DENSITY) * bars), bars * 4);
  const events: [number, number, number][] = [];
  const total = bars * 4;
  const span = total / count; // one event per even segment
  const latest = total - Math.min(Math.ceil(hold), total / 2); // reserve room for long notes
  const used = new Set<number>(); // one note per slot; mono synths reject ties
  for (let index = 0; index < count; index++) {
    const raw = Math.max(1, Math.floor((index + Math.random()) * span));
    let position = Math.min(raw, latest);
    while (used.has(position) && position < latest) position++;
    if (used.has(position)) continue;
    used.add(position);
    events.push([Math.floor(position / 4), position % 4, Math.floor(Math.random() * steps)]);
  }
  return events;
};

/** re-roll a fraction of a role's notes; drift count around its density. */
const slip = (
  hold: number,
  events: [number, number, number][],
  steps: number,
  density: number,
): void => {
  const total = LOOP_BARS * 4;
  const latest = total - Math.min(Math.ceil(hold), total / 2);

  // drift the count around the average this instrument's density implies
  const average = Math.min(density, MAX_DENSITY) * LOOP_BARS;
  const goal = Math.max(1, Math.floor(average) + (Math.random() < average % 1 ? 1 : 0));
  let drifted = false;
  if (events.length > goal) { events.pop(); drifted = true; }
  else if (events.length < goal) { events.push([0, 0, Math.floor(Math.random() * steps)]); drifted = true; }

  // a count change re-spaces every note; else slip a random few
  const count = events.length;
  const span = total / count;
  events.forEach((event, index) => {
    if (!drifted && Math.random() >= SLIP_CHANCE) return;
    if (!drifted) event[2] = Math.floor(Math.random() * steps);
    const position = Math.min(Math.max(1, Math.floor((index + Math.random()) * span)), latest);
    event[0] = Math.floor(position / 4);
    event[1] = position % 4;
  });
};

/** the MIDI note a score step plays, up the mode from C{register}. */
const notePitch = (register: number, offsets: readonly number[], step: number): number => {
  const semitone = offsets[step % offsets.length] + 12 * Math.floor(step / offsets.length);
  return 12 * (register + 1) + semitone;
};

// one instrument set as the catalog holds it.
type InstrumentSet = (typeof INSTRUMENT_SETS)[string];

/** the octave a role plays in under a preset, within its ceiling. */
const voiceRegister = (spec: InstrumentSpec, preset: Preset): number => {
  const ceiling = Math.min(spec.maxRegister ?? MAX_REGISTER, MAX_REGISTER);
  return Math.min(ceiling, Math.max(MIN_REGISTER, (spec.register ?? 2) + preset.registerShift));
};

/** an engine for one set under a preset's tempo and reverb. */
const createSkyEngine = async (set: InstrumentSet, preset: Preset, context: AudioContext): Promise<Engine> => {
  // the engine downloads on first play
  const { createEngine, toneSetToPatch } = await import("webmusic-engine");
  const { patch, roles } = toneSetToPatch(set, {
    reverbSend: preset.reverbWet,
    roomSize: Math.min(0.85, preset.reverbDecay / 14),
  });
  const engine = await createEngine({ patch, roles, context });
  engine.transport.bpm = preset.tempo;
  return engine;
};

// one role's sound, octave, density, locked score, and instrument.
interface Voice {
  readonly role: Role;
  readonly spec: InstrumentSpec;
  readonly register: number;
  readonly density: number;
  readonly events: [number, number, number][];
  readonly instrument: Instrument;
}

// trigger one voice's notes for this loop, timed off the passed time.
const buildPart = (
  voice: Voice,
  offsets: readonly number[],
  tempo: number,
  time: number,
): void => {
  const beat = 60 / tempo;
  const seconds = voice.spec.hold * beat;
  const seen = new Set<string>(); // drop ties; mono voices take one note per slot
  for (const [bar, position, step] of voice.events) {
    if (seen.has(`${bar}:${position}`)) continue;
    seen.add(`${bar}:${position}`);
    const startTime = time + (bar * 4 + position) * beat;
    voice.instrument.triggerAttackRelease(notePitch(voice.register, offsets, step), seconds, startTime); // noise ignores pitch
  }
};

// loop a set, preset, and mode; dispose the engine to stop.
const playLoop = async (
  set: InstrumentSet,
  preset: Preset,
  offsets: readonly number[],
): Promise<Engine> => {
  const roles = [...preset.instruments];
  const steps = offsets.length + 1;

  // locked score: built once, a fraction of notes slips each repeat
  const score = roles.map((role) => {
    const spec = set[role];
    const events = buildScore(preset.density[role], steps, spec.hold, LOOP_BARS);
    return { role, spec, register: voiceRegister(spec, preset), events, density: preset.density[role] };
  });

  const engine = await createSkyEngine(set, preset, audioContext);
  const voices = score.map((voice) => ({ ...voice, instrument: engine.instrument(voice.role) }));

  // each repeat: slip a fraction, then trigger from the passed time
  let first = true;
  engine.transport.scheduleRepeat((time): void => {
    if (!first) for (const voice of voices) slip(voice.spec.hold, voice.events, steps, voice.density);
    first = false;
    for (const voice of voices) buildPart(voice, offsets, preset.tempo, time);
  }, `${LOOP_BARS}m`, 0);
  engine.transport.start();
  return engine;
};

/** play this sky on a looping engine; dispose the engine to stop. */
const playSky = async (seed: Seed): Promise<Engine> => {
  // generate music settings based on seed value
  const random = createSeededRandom(deriveSeed(seed, "music"));
  const set = INSTRUMENT_SETS[pickSet(seed)];
  const preset = PRESETS[pick(random, PRESET_NAMES)];
  const mode = MODES[pick(random, MODE_NAMES)].offsets;
  return playLoop(set, preset, mode);
};

/** name the instrument-set, mode, and preset a seed plays. */
const describeSky = (seed: Seed): { set: string; mode: string; preset: string; } => {
  // mirrors playSky's first three picks; keep this order.
  const random = createSeededRandom(deriveSeed(seed, "music"));
  const set = pickSet(seed);
  const preset = pick(random, PRESET_NAMES);
  const mode = pick(random, MODE_NAMES);
  return { set: INSTRUMENT_SET_DISPLAY_NAMES[set], mode: MODES[mode].displayName, preset: PRESETS[preset].displayName };
};

export type { InstrumentSet };
export {
  createSkyEngine,
  describeSky,
  notePitch,
  phoneAudio,
  playSky,
  voiceRegister,
};
