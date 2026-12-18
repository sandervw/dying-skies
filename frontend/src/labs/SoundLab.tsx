/** Sound Lab: measure every instrument per preset, listen, and pick shrill ones. */

import { useRef, useState } from "react";
import type { CSSProperties, ReactElement } from "react";
import { INSTRUMENT_SETS, INSTRUMENT_SET_DISPLAY_NAMES } from "../utils/instrumentSets";
import { PRESETS } from "../utils/presets";
import { SAMPLE_RATE, measureSky } from "./soundLabRender";
import type { Measurement } from "./soundLabRender";

const HARSH_LIMIT_DB = -24; // piercing-band level that reads as shrill
const LOUD_LIMIT_DB = -14; // hearing-weighted level that reads as too loud
const PICKS_KEY = "soundLabPicks";

/** where the measuring run stands. */
type Status = "idle" | "measuring" | "done";

const styles: Record<string, CSSProperties> = {
  page: { padding: 16, color: "#e6e6e6", fontFamily: "system-ui, sans-serif", fontSize: 13 },
  title: { fontSize: 18, margin: "0 0 8px" },
  info: { color: "#999", lineHeight: 1.6, maxWidth: 760, margin: "0 0 12px" },
  bar: { display: "flex", gap: 12, alignItems: "center", margin: "0 0 12px" },
  button: { padding: "6px 14px", cursor: "pointer", background: "#1c3466", color: "#e6e6e6", border: "1px solid #335", borderRadius: 2 },
  table: { borderCollapse: "collapse", width: "100%", maxWidth: 1000 },
  cell: { padding: "4px 8px", borderBottom: "1px solid #222", textAlign: "left", whiteSpace: "nowrap" },
  flagged: { background: "#3a1414" },
  picks: { width: "100%", maxWidth: 1000, height: 90, background: "#151515", color: "#e6e6e6", border: "1px solid #333", marginTop: 12 },
};

// every set and preset pair, in catalog order
const SKIES = Object.keys(INSTRUMENT_SETS).flatMap((setName) =>
  Object.keys(PRESETS).map((presetName) => ({ setName, presetName })),
);

const readPicks = (): Set<string> => new Set(JSON.parse(localStorage.getItem(PICKS_KEY) ?? "[]") as string[]);

const isFlagged = (row: Measurement): boolean => row.harshness > HARSH_LIMIT_DB || row.loudness > LOUD_LIMIT_DB;

/** the Sound Lab page: measure, sort worst first, play, and pick. */
const SoundLab = (): ReactElement => {
  const [rows, setRows] = useState<Measurement[]>([]);
  const [status, setStatus] = useState<Status>("idle");
  const [skiesDone, setSkiesDone] = useState(0);
  const [picks, setPicks] = useState<Set<string>>(readPicks);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const playback = useRef<{ context: AudioContext; source?: AudioBufferSourceNode } | null>(null);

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

  const play = (row: Measurement): void => {
    playback.current ??= { context: new AudioContext() };
    const { context, source: previous } = playback.current;
    previous?.stop();
    const buffer = context.createBuffer(1, row.samples.length, SAMPLE_RATE);
    buffer.copyToChannel(new Float32Array(row.samples), 0);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.onended = (): void => setPlayingId((id) => (id === row.id ? null : id));
    source.start();
    playback.current.source = source;
    setPlayingId(row.id);
  };

  const togglePick = (id: string): void => {
    const next = new Set(picks);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    localStorage.setItem(PICKS_KEY, JSON.stringify([...next]));
    setPicks(next);
  };

  const sorted = [...rows].sort((first, second) => second.harshness - first.harshness);
  const flaggedCount = rows.filter(isFlagged).length;

  return (
    <div style={styles.page}>
      <h1 style={styles.title}>Sound Lab</h1>
      <p style={styles.info}>
        Each instrument plays four notes (low, middle, high, and an octave up) the way a Sky with that Preset plays it.
        {" "}<b>Loudness</b> is how loud it sounds to a human ear. <b>Harsh band</b> is the sound between 2 and 5 kHz, the
        range that feels piercing. <b>Brightness</b> is where the weight of the sound sits; higher sounds thinner and
        sharper. Red rows pass a limit ({HARSH_LIMIT_DB} dB harsh, {LOUD_LIMIT_DB} dB loud). Tick the ones that sound
        shrill to you; your picks collect in the box at the bottom.
      </p>
      <div style={styles.bar}>
        <button style={styles.button} disabled={status === "measuring"} onClick={() => void measureAll()}>
          {status === "idle" ? "Measure all" : "Measure again"}
        </button>
        <span>
          {status === "idle" ? "Not measured yet." : `${skiesDone} / ${SKIES.length} skies, ${rows.length} instruments, ${flaggedCount} red.`}
        </span>
      </div>
      <table style={styles.table}>
        <thead>
          <tr>
            {["Shrill?", "Id", "Set", "Preset", "Instrument", "Octave", "Loudness dB", "Harsh band dB", "Brightness Hz", ""].map((heading) => (
              <th key={heading} style={styles.cell}>{heading}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr key={row.id} style={isFlagged(row) ? styles.flagged : undefined}>
              <td style={styles.cell}>
                <input type="checkbox" aria-label={`shrill ${row.id}`} checked={picks.has(row.id)} onChange={() => togglePick(row.id)} />
              </td>
              <td style={styles.cell}>{row.id}</td>
              <td style={styles.cell}>{INSTRUMENT_SET_DISPLAY_NAMES[row.setName]}</td>
              <td style={styles.cell}>{PRESETS[row.presetName].displayName}</td>
              <td style={styles.cell}>{row.role}</td>
              <td style={styles.cell}>{row.register}</td>
              <td style={styles.cell}>{row.loudness.toFixed(1)}</td>
              <td style={styles.cell}>{row.harshness.toFixed(1)}</td>
              <td style={styles.cell}>{Math.round(row.brightness)}</td>
              <td style={styles.cell}>
                <button style={styles.button} onClick={() => play(row)}>{playingId === row.id ? "Playing" : "Play"}</button>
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
