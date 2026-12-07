import { VIRTUAL_PIANO_MAP } from '../utils/keyMap';
import { midiNumberToNoteName } from '../audio/MidiManager';

export type TrainerNote = {
    id: string;
    note: string;
    startSec: number;
    durationSec: number;
    velocity: number;
};

export type TrainerSong = {
    id: string;
    title: string;
    composer: string;
    difficulty: 'Fácil' | 'Médio' | 'Avançado';
    bpm: number;
    notes: TrainerNote[];
    durationSec: number;
};

/**
 * Parses Virtual Piano sheet notation:
 * - Single keys: `t y u i`
 * - Chords in brackets: `[tuo] [eyp]`
 * - Short pause: space ` `
 * - Bar / longer pause: `|` or newline
 */
export function parseVirtualPianoSheet(sheet: string, title = 'Partitura Customizada', bpm = 100): TrainerSong {
    const stepSec = 60 / bpm / 2; // 8th note step
    const notes: TrainerNote[] = [];
    let time = 1.6; // lead-in seconds so notes visibly fall before hit line
    let idCounter = 0;

    let i = 0;
    while (i < sheet.length) {
        const ch = sheet[i];

        if (ch === '[') {
            const closeIdx = sheet.indexOf(']', i + 1);
            if (closeIdx > i + 1) {
                const chordChars = sheet.slice(i + 1, closeIdx);
                const seenInChord = new Set<string>();
                for (const c of chordChars) {
                    const mapped = VIRTUAL_PIANO_MAP[c];
                    if (mapped && !seenInChord.has(mapped)) {
                        seenInChord.add(mapped);
                        notes.push({
                            id: `vp-${idCounter++}`,
                            note: mapped,
                            startSec: time,
                            durationSec: stepSec * 1.6,
                            velocity: 0.78
                        });
                    }
                }
                time += stepSec * 1.15;
                i = closeIdx + 1;
                continue;
            }
        }

        if (ch === '|' || ch === '\n') {
            time += stepSec * 1.4;
            i += 1;
            continue;
        }

        if (ch === ' ' || ch === '-') {
            time += stepSec * 0.65;
            i += 1;
            continue;
        }

        const mapped = VIRTUAL_PIANO_MAP[ch];
        if (mapped) {
            notes.push({
                id: `vp-${idCounter++}`,
                note: mapped,
                startSec: time,
                durationSec: stepSec * 1.1,
                velocity: 0.8
            });
            time += stepSec;
        }

        i += 1;
    }

    const durationSec = notes.length > 0
        ? Math.max(...notes.map((n) => n.startSec + n.durationSec)) + 1.5
        : 2;

    return {
        id: `custom-vp-${Date.now()}`,
        title,
        composer: 'Virtual Piano Sheet',
        difficulty: 'Médio',
        bpm,
        notes,
        durationSec
    };
}

/**
 * Pure TypeScript Standard MIDI File (SMF Format 0 & 1) parser
 */
export function parseMidiArrayBuffer(buffer: ArrayBuffer, title = 'Imported MIDI'): TrainerSong {
    const view = new DataView(buffer);
    let offset = 0;

    const readStr = (len: number) => {
        let s = '';
        for (let i = 0; i < len; i++) s += String.fromCharCode(view.getUint8(offset + i));
        offset += len;
        return s;
    };

    const readU32 = () => {
        const v = view.getUint32(offset, false);
        offset += 4;
        return v;
    };

    const readU16 = () => {
        const v = view.getUint16(offset, false);
        offset += 2;
        return v;
    };

    const readVarLen = () => {
        let value = 0;
        while (offset < view.byteLength) {
            const byte = view.getUint8(offset++);
            value = (value << 7) | (byte & 0x7f);
            if ((byte & 0x80) === 0) break;
        }
        return value;
    };

    if (readStr(4) !== 'MThd') {
        throw new Error('Arquivo MIDI inválido (cabeçalho MThd ausente).');
    }

    const headerLen = readU32();
    readU16(); // format
    const numTracks = readU16();
    const division = readU16();
    const tpqn = division & 0x7fff;
    offset = 8 + headerLen;

    type RawMidiEvent = { tick: number; type: 'on' | 'off' | 'tempo'; midi?: number; vel?: number; tempo?: number };
    const rawEvents: RawMidiEvent[] = [];

    for (let t = 0; t < numTracks && offset + 8 <= view.byteLength; t++) {
        const chunkId = readStr(4);
        const chunkLen = readU32();
        const trackEnd = Math.min(view.byteLength, offset + chunkLen);

        if (chunkId !== 'MTrk') {
            offset = trackEnd;
            continue;
        }

        let tick = 0;
        let runningStatus = 0;

        while (offset < trackEnd) {
            const delta = readVarLen();
            tick += delta;
            if (offset >= trackEnd) break;

            let statusByte = view.getUint8(offset);
            if (statusByte < 0x80) {
                statusByte = runningStatus;
            } else {
                offset += 1;
                if (statusByte < 0xf0) runningStatus = statusByte;
            }

            if (statusByte === 0xff) {
                const metaType = view.getUint8(offset++);
                const len = readVarLen();
                if (metaType === 0x51 && len === 3 && offset + 3 <= trackEnd) {
                    const tempo = (view.getUint8(offset) << 16) | (view.getUint8(offset + 1) << 8) | view.getUint8(offset + 2);
                    rawEvents.push({ tick, type: 'tempo', tempo });
                }
                offset += len;
            } else if (statusByte === 0xf0 || statusByte === 0xf7) {
                const len = readVarLen();
                offset += len;
            } else {
                const cmd = statusByte & 0xf0;
                const channel = statusByte & 0x0f;
                const data1 = view.getUint8(offset++);
                const data2 = (cmd === 0xc0 || cmd === 0xd0) ? 0 : view.getUint8(offset++);

                // Ignore percussion channel 10 (index 9)
                if (channel === 9) continue;

                if (cmd === 0x90 && data2 > 0) {
                    rawEvents.push({ tick, type: 'on', midi: data1, vel: data2 / 127 });
                } else if (cmd === 0x80 || (cmd === 0x90 && data2 === 0)) {
                    rawEvents.push({ tick, type: 'off', midi: data1 });
                }
            }
        }

        offset = trackEnd;
    }

    rawEvents.sort((a, b) => a.tick - b.tick);

    let currentTempo = 500000; // 120 BPM default
    let lastTick = 0;
    let currentSec = 1.6; // lead-in
    const activeStarts = new Map<number, { startSec: number; velocity: number }>();
    const notes: TrainerNote[] = [];
    let idCounter = 0;

    for (const evt of rawEvents) {
        const deltaTicks = evt.tick - lastTick;
        if (deltaTicks > 0) {
            currentSec += (deltaTicks / tpqn) * (currentTempo / 1_000_000);
            lastTick = evt.tick;
        }

        if (evt.type === 'tempo' && evt.tempo) {
            currentTempo = evt.tempo;
        } else if (evt.type === 'on' && evt.midi !== undefined) {
            const clamped = Math.max(36, Math.min(96, evt.midi));
            activeStarts.set(clamped, { startSec: currentSec, velocity: evt.vel ?? 0.78 });
        } else if (evt.type === 'off' && evt.midi !== undefined) {
            const clamped = Math.max(36, Math.min(96, evt.midi));
            const start = activeStarts.get(clamped);
            if (start) {
                notes.push({
                    id: `mid-${idCounter++}`,
                    note: midiNumberToNoteName(clamped),
                    startSec: start.startSec,
                    durationSec: Math.max(0.14, currentSec - start.startSec),
                    velocity: start.velocity
                });
                activeStarts.delete(clamped);
            }
        }
    }

    notes.sort((a, b) => a.startSec - b.startSec);
    const durationSec = notes.length > 0
        ? Math.max(...notes.map((n) => n.startSec + n.durationSec)) + 1.5
        : 2;

    return {
        id: `midi-${Date.now()}`,
        title: title.replace(/\.mid(i)?$/i, ''),
        composer: 'Arquivo MIDI',
        difficulty: notes.length > 180 ? 'Avançado' : notes.length > 80 ? 'Médio' : 'Fácil',
        bpm: Math.round(60_000_000 / currentTempo),
        notes,
        durationSec
    };
}

export const BUILTIN_SONGS: TrainerSong[] = [
    {
        ...parseVirtualPianoSheet(
            'f D f D f a d s [6p] 0 e t u p | [3a] 7 w u O a | [6s] 0 e u f D f D f a d s [6p] 0 e t u p | [3a] 7 w u s a [6p]',
            'Für Elise (Tema)',
            106
        ),
        id: 'fur-elise',
        composer: 'Ludwig van Beethoven',
        difficulty: 'Fácil'
    },
    {
        ...parseVirtualPianoSheet(
            '[6u] p s u p s u p s u p s | [5u] p s u p s u p s u p s | [4i] p s i p s [4i] p d i p d | [3u] O s u p s u O a u O a | [6u] p s [6f] [6f] [6f]',
            'Moonlight Sonata (Intro)',
            72
        ),
        id: 'moonlight-sonata',
        composer: 'Ludwig van Beethoven',
        difficulty: 'Fácil'
    },
    {
        ...parseVirtualPianoSheet(
            '[8f] w t u [5d] 9 w r [6s] 0 e t [3a] 7 0 w | [4p] 8 q e [1o] 5 8 0 [4p] 8 q e [5a] 9 w r | [8f] [5d] [6s] [3a] [4p] [1o] [4p] [5a] [8s]',
            'Canon in D (C Major)',
            88
        ),
        id: 'canon-in-d',
        composer: 'Johann Pachelbel',
        difficulty: 'Médio'
    },
    {
        ...parseVirtualPianoSheet(
            '[4q] [eui] | [18] [tuo] | [4q] [eui] | [18] [tuo] | [4q] [eui] o p | [18] [tuo] a s | [4q] [eui] a o | [18] [tuo] p u',
            'Gymnopédie No. 1 (Esboço)',
            76
        ),
        id: 'gymnopedie-1',
        composer: 'Erik Satie',
        difficulty: 'Médio'
    }
];
