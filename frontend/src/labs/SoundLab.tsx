/** Sound Lab: measure every instrument per preset, compare, and pick shrill ones. */

import { useRef, useState } from "react";
import type { CSSProperties, ReactElement } from "react";
import { INSTRUMENT_SETS, INSTRUMENT_SET_DISPLAY_NAMES } from "../utils/instrumentSets";
import { PRESETS } from "../utils/presets";
import { SAMPLE_RATE, measureSky } from "./soundLabRender";
import type { Measurement, Take } from "./soundLabRender";

const HARSH_LIMIT_DB = -24; // piercing-band level that reads as shrill
const LOUD_LIMIT_DB = -14; // hearing-weighted level that reads as too loud
const RING_LIMIT_DB = -35; // treble left ringing after the strike
const QUICK_SECONDS = 3; // each take's length in the picks run
const FADE_SECONDS = 0.15;
const PICKS_KEY = "soundLabPicks";

/** where the measuring run stands. */
type Status = "idle" | "measuring" | "done";

const styles: Record<string, CSSProperties> = {
  page: { padding: 16, color: "#e6e6e6", fontFamily: "system-ui, sans-serif", fontSize: 13 },
  title: { fontSize: 18, margin: "0 0 8px" },
  info: { color: "#999", lineHeight: 1.6, maxWidth: 820, margin: "0 0 12px" },
  bar: { display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", margin: "0 0 12px" },
  button: { padding: "6px 14px", cursor: "pointer", background: "#1c3466", color: "#e6e6e6", border: "1px solid #335", borderRadius: 2 },
  table: { borderCollapse: "collapse", width: "100%", maxWidth: 1100 },
  cell: { padding: "4px 8px", borderBottom: "1px solid #222", textAlign: "left", whiteSpace: "nowrap" },
  was: { color: "#777" },
  flagged: { background: "#3a1414" },
  picks: { width: "100%", maxWidth: 1100, height: 90, background: "#151515", color: "#e6e6e6", border: "1px solid #333", marginTop: 12 },
};

// every set and preset pair, in catalog order
const SKIES = Object.keys(INSTRUMENT_SETS).flatMap((setName) =>
  Object.keys(PRESETS).map((presetName) => ({ setName, presetName })),
);

const readPicks = (): Set<string> => new Set(JSON.parse(localStorage.getItem(PICKS_KEY) ?? "[]") as string[]);

const isFlagged = (take: Take): boolean =>
  take.harshness > HARSH_LIMIT_DB || take.loudness > LOUD_LIMIT_DB || take.ringing > RING_LIMIT_DB;

// a number now, with its signed-off value beside it when different
const Reading = ({ now, was, digits }: { now: number; was: number; digits: number }): ReactElement => (
  <>
    {now.toFixed(digits)}
    {now.toFixed(digits) !== was.toFixed(digits) && <span style={styles.was}> (was {was.toFixed(digits)})</span>}
  </>
);

/** the Sound Lab page: measure, sort worst first, compare, and pick. */
const SoundLab = (): ReactElement => {
  const [rows, setRows] = useState<Measurement[]>([]);
  const [status, setStatus] = useState<Status>("idle");
  const [skiesDone, setSkiesDone] = useState(0);
  const [picks, setPicks] = useState<Set<string>>(readPicks);
  const [nowPlaying, setNowPlaying] = useState<string | null>(null);
  const playback = useRef<{ context: AudioContext; source?: AudioBufferSourceNode; listening: boolean } | null>(null);

  const measureAll = async (): Promise<void> => {
    setStatus("measuring");
    setRows([]);
    setSkiesDone(0);
    for (const { setName, presetName } of SKIES) {
      const measured = await measureSky(setName, presetName);
      setRows((current) => [...current, ...measured]);
      setSkiesDone((done) => done + 1);
    }
    setStatus("done");
  };

  // play audio, faded out at seconds; resolves when it ends
  const playAudio = (audio: Float32Array, label: string, seconds?: number): Promise<void> => {
    playback.current ??= { context: new AudioContext(), listening: false };
    const player = playback.current;
    player.source?.stop();
    const buffer = player.context.createBuffer(1, audio.length, SAMPLE_RATE);
    buffer.copyToChannel(new Float32Array(audio), 0);
    const source = player.context.createBufferSource();
    const volume = player.context.createGain();
    source.buffer = buffer;
    source.connect(volume).connect(player.context.destination);
    const length = Math.min(seconds ?? buffer.duration, buffer.duration);
    const start = player.context.currentTime;
    volume.gain.setValueAtTime(1, start + length - FADE_SECONDS);
    volume.gain.linearRampToValueAtTime(0, start + length);
    player.source = source;
    setNowPlaying(label);
    return new Promise((resolve) => {
      source.onended = (): void => {
        setNowPlaying((current) => (current === label ? null : current));
        resolve();
      };
      source.start(start, 0, length);
    });
  };

  // each ticked row's top note: signed off, then now
  const playPicks = async (): Promise<void> => {
    const picked = rows.filter((row) => picks.has(row.id));
    playback.current ??= { context: new AudioContext(), listening: false };
    playback.current.listening = true;
    for (const [index, row] of picked.entries()) {
      for (const [when, take] of [["before", row.before], ["now", row.now]] as const) {
        if (!playback.current.listening) return;
        await playAudio(take.topNote, `${index + 1}/${picked.length} ${row.id}: ${when}`, QUICK_SECONDS);
      }
    }
    playback.current.listening = false;
  };

  const stop = (): void => {
    if (playback.current === null) return;
    playback.current.listening = false;
    playback.current.source?.stop();
  };

  // one row's clip; ends any picks run first
  const playRow = (audio: Float32Array, label: string): void => {
    stop();
    void playAudio(audio, label);
  };

  const togglePick = (id: string): void => {
    const next = new Set(picks);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    localStorage.setItem(PICKS_KEY, JSON.stringify([...next]));
    setPicks(next);
  };

  const sorted = [...rows].sort((first, second) => second.now.ringing - first.now.ringing);
  const flaggedCount = rows.filter((row) => isFlagged(row.now)).length;
  const progress = status === "idle"
    ? "Not measured yet."
    : `${skiesDone} / ${SKIES.length} skies, ${rows.length} instruments, ${flaggedCount} red.`;

  return (
    <div style={styles.page}>
      <h1 style={styles.title}>Sound Lab</h1>
      <p style={styles.info}>
        Each instrument plays four notes (low, middle, high, and an octave up) the way a Sky with that Preset plays it.
        {" "}<b>Loudness</b> is how loud it sounds to a human ear. <b>Harsh band</b> is the sound between 2 and 5 kHz, the
        range that feels piercing. <b>Ringing</b> is the bright sound (2 to 10 kHz) still sounding after the strike, echoes included; a whistle shows here. <b>Brightness</b> is where the weight of the sound sits; higher sounds thinner and
        sharper. Grey numbers are the last signed-off version. Red rows pass a limit ({HARSH_LIMIT_DB} dB harsh,
        {" "}{LOUD_LIMIT_DB} dB loud, {RING_LIMIT_DB} dB ringing). Tick the ones that sound shrill; <b>Play my picks</b> plays each ticked
        row&apos;s top note, signed off and then now.
      </p>
      <div style={styles.bar}>
        <button style={styles.button} disabled={status === "measuring"} onClick={() => void measureAll()}>
          {status === "idle" ? "Measure all" : "Measure again"}
        </button>
        <button style={styles.button} disabled={status !== "done"} onClick={() => void playPicks()}>Play my picks</button>
        <button style={styles.button} onClick={stop}>Stop</button>
        <span>{progress}</span>
        <span>{nowPlaying === null ? "" : `Playing ${nowPlaying}`}</span>
      </div>
      <table style={styles.table}>
        <thead>
          <tr>
            {["Shrill?", "Id", "Set", "Preset", "Instrument", "Octave", "Loudness dB", "Harsh band dB", "Ringing dB", "Brightness Hz", "", ""].map((heading, index) => (
              <th key={index} style={styles.cell}>{heading}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr key={row.id} style={isFlagged(row.now) ? styles.flagged : undefined}>
              <td style={styles.cell}>
                <input type="checkbox" aria-label={`shrill ${row.id}`} checked={picks.has(row.id)} onChange={() => togglePick(row.id)} />
              </td>
              <td style={styles.cell}>{row.id}</td>
              <td style={styles.cell}>{INSTRUMENT_SET_DISPLAY_NAMES[row.setName]}</td>
              <td style={styles.cell}>{PRESETS[row.presetName].displayName}</td>
              <td style={styles.cell}>{row.role}</td>
              <td style={styles.cell}><Reading now={row.now.register} was={row.before.register} digits={0} /></td>
              <td style={styles.cell}><Reading now={row.now.loudness} was={row.before.loudness} digits={1} /></td>
              <td style={styles.cell}><Reading now={row.now.harshness} was={row.before.harshness} digits={1} /></td>
              <td style={styles.cell}><Reading now={row.now.ringing} was={row.before.ringing} digits={1} /></td>
              <td style={styles.cell}><Reading now={row.now.brightness} was={row.before.brightness} digits={0} /></td>
              <td style={styles.cell}>
                <button style={styles.button} onClick={() => playRow(row.now.samples, `${row.id}: now`)}>Play</button>
              </td>
              <td style={styles.cell}>
                <button style={styles.button} onClick={() => playRow(row.before.samples, `${row.id}: before`)}>Before</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <textarea style={styles.picks} readOnly aria-label="your picks" value={[...picks].sort().join("\n")} />
    </div>
  );
};

export { SoundLab };
