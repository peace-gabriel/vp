import { VIRTUAL_PIANO_MAP } from '../utils/keyMap';

export type SheetTokenStatus = 'pending' | 'hit' | 'miss';

export type SheetToken =
    | {
        id: string;
        kind: 'note' | 'chord';
        raw: string;          // e.g. "u", "[ep]", or "{leu}"
        openBracket?: '[' | '{';
        closeBracket?: ']' | '}';
        keys: string[];       // e.g. ["e", "p"]
        notes: string[];      // e.g. ["A3", "A4"]
        status: SheetTokenStatus;
    }
    | {
        id: string;
        kind: 'pause';
        raw: string;          // e.g. "....", "-", ",", "|"
        pauseBeats: number;   // relative pause weight for Auto-Play timing
    }
    | {
        id: string;
        kind: 'newline' | 'meta';
        raw: string;
    };

export type BuiltinSheetPreset = {
    id: string;
    title: string;
    composer: string;
    sheet: string;
    defaultBpm?: number;
    defaultStepsPerBeat?: 2 | 4;
    defaultOffsetSec?: number;
    defaultSpeed?: number;
    defaultTranspose?: number;
    defaultBackingPresetId?: string;
    defaultViolinEntryNoteNumber?: number; // 0-based playable note index where violin enters
};

export const BUILTIN_SHEETS: BuiltinSheetPreset[] = [
    {
        id: 'experience-duet',
        title: '🎻 Experience — Piano + Violino',
        composer: 'Intro Piano (7 linhas) → Violino na linha 8',
        defaultBpm: 68,
        defaultStepsPerBeat: 2,
        defaultOffsetSec: 20.2,
        defaultSpeed: 1,
        defaultTranspose: -3,
        defaultBackingPresetId: 'experience-violin',
        defaultViolinEntryNoteNumber: 56, // Exact start of line 8: [ef] s u s f...
        sheet: `Transpose -3 · Intro Piano Solo (o violino entra na linha 8)
[tf] o [sf] o [tg] o [sf] o
[0f] r [of] r [0g] r [of] r
[qf] t [pd] t [qf] t [pg] t
[ef] u [pf] u [eg] u [pf] [us] d
[tf] o [sf] o [tg] o [sf] o
[0f] r [of] r [0g] r [of] r
[qf] t [pd] t [qs] t [ed]
[ef] s u s f s u s f s u s f s u s
[tf] s u s f s u s f s u s f s u s
[uf] a u a f a u a f a u a f a u a
[if] s i s d s i s f s i s g s i u
[60ts] u f u s u f u s u f u s u f u
[8wts] u f u s u f u s u f u s u f u
[0wrs] a f u s a f u s a f u s a f u
[qets] u f u s u f u s u f u s u f u
[60ts] u f u s u f u s u f u s u f u
[8wts] u f u s u f u s u f u s u f u
[0wrs] a f u s a f u s a f u s a f u
[qets] u f u s u f u s u f u s u f u`
    },
    {
        id: 'neoclassical-duet',
        title: 'Dueto Neoclássico (Piano + Violino)',
        composer: 'Prática com Violino',
        defaultBpm: 90,
        defaultStepsPerBeat: 2,
        defaultSpeed: 1,
        defaultTranspose: 0,
        sheet: `[ep] u [tp] u [ep] u [tp] u
[wo] u [to] u [wo] u [to] u
[wo] u [ro] u [wo] u [ro] u
[wo] y [ro] y [wo] y [ro] y
[ep] [us] a [tps] [uf] g [epf] u [tp] u
[wo] [ua] s [toa] [us] d [wos] u [to] u
[wo] [ua] p [roa] [uf] g [wof] u [ro] u
[wo] [ya] p [roa] y [wo] y [ro] y`
    },
    {
        id: 'fur-elise',
        title: 'Für Elise',
        composer: 'Beethoven',
        sheet: `f D f D f a d s [6p] 0 e t u p | [3a] 7 w u O a | [6s] 0 e u
f D f D f a d s [6p] 0 e t u p | [3a] 7 w u s a [6p]`
    },
    {
        id: 'moonlight',
        title: 'Moonlight Sonata (Intro)',
        composer: 'Beethoven',
        sheet: `[6u] p s u p s u p s u p s | [5u] p s u p s u p s u p s
[4i] p s i p s [4i] p d i p d | [3u] O s u p s u O a u O a | [6u] p s [6f]`
    },
    {
        id: 'canon',
        title: 'Canon in D (C Major)',
        composer: 'Pachelbel',
        sheet: `[8f] w t u [5d] 9 w r [6s] 0 e t [3a] 7 0 w
[4p] 8 q e [1o] 5 8 0 [4p] 8 q e [5a] 9 w r
[8f] [5d] [6s] [3a] [4p] [1o] [4p] [5a] [8s]`
    }
];

const META_LINE_REGEX = /^\s*(trans?pose|bpm|tempo|key|capo|\/\/|#)/i;

export function tokenizeVirtualPianoSheet(sheet: string): SheetToken[] {
    const tokens: SheetToken[] = [];
    let counter = 0;
    const lines = sheet.split(/\r?\n/);

    lines.forEach((line, lineIdx) => {
        if (lineIdx > 0) {
            tokens.push({ id: `nl-${counter++}`, kind: 'newline', raw: '\n' });
        }

        if (META_LINE_REGEX.test(line)) {
            tokens.push({ id: `meta-${counter++}`, kind: 'meta', raw: line.trim() });
            return;
        }

        let i = 0;
        while (i < line.length) {
            const ch = line[i];

            // Preserve rhythm / pause markers: dots (., ..., ......), dashes (-, --), commas (,), bars (|)
            if (ch === '.' || ch === '-' || ch === ',' || ch === '|') {
                let rawPause = ch;
                let j = i + 1;
                if (ch === '.' || ch === '-') {
                    while (j < line.length && line[j] === ch) {
                        rawPause += line[j];
                        j += 1;
                    }
                }
                const pauseBeats =
                    ch === '.' ? rawPause.length * 0.42
                    : ch === '-' ? rawPause.length * 0.55
                    : ch === ',' ? 0.35
                    : 0.75; // '|'

                tokens.push({
                    id: `pause-${counter++}`,
                    kind: 'pause',
                    raw: rawPause,
                    pauseBeats
                });
                i = j;
                continue;
            }

            // Support both [...] and {...} chord/arpeggio notation
            if (ch === '[' || ch === '{') {
                const closeChar = ch === '[' ? ']' : '}';
                const closeIdx = line.indexOf(closeChar, i + 1);
                if (closeIdx > i + 1) {
                    const inside = line.slice(i + 1, closeIdx);
                    const keys: string[] = [];
                    const notes: string[] = [];
                    const seen = new Set<string>();

                    for (const c of inside) {
                        const mapped = VIRTUAL_PIANO_MAP[c];
                        if (mapped && !seen.has(mapped)) {
                            seen.add(mapped);
                            keys.push(c);
                            notes.push(mapped);
                        }
                    }

                    if (notes.length > 0) {
                        tokens.push({
                            id: `tok-${counter++}`,
                            kind: notes.length > 1 ? 'chord' : 'note',
                            raw: `${ch}${keys.join('')}${closeChar}`,
                            openBracket: ch,
                            closeBracket: closeChar,
                            keys,
                            notes,
                            status: 'pending'
                        });
                    }

                    i = closeIdx + 1;
                    continue;
                }
            }

            const mapped = VIRTUAL_PIANO_MAP[ch];
            if (mapped) {
                tokens.push({
                    id: `tok-${counter++}`,
                    kind: 'note',
                    raw: ch,
                    keys: [ch],
                    notes: [mapped],
                    status: 'pending'
                });
            }

            i += 1;
        }
    });

    return tokens;
}

export function findNextPlayableIndex(tokens: SheetToken[], fromIndex: number): number {
    for (let i = Math.max(0, fromIndex); i < tokens.length; i += 1) {
        const t = tokens[i];
        if (t.kind === 'note' || t.kind === 'chord') return i;
    }
    return tokens.length;
}

export type SheetTimeline = {
    tokenTimes: Map<number, number>; // token index -> expected time in seconds
    playableIndices: number[];
    totalDurationSec: number;
};

/**
 * Computes expected timestamp (seconds) for every playable token based on BPM,
 * note subdivision (stepsPerBeat: 2 = 1/8 eighth notes, 4 = 1/16 sixteenth notes),
 * and explicit pause markers (., -, ,, |).
 * Newlines do NOT add artificial delay because VP sheets use newlines to separate bars.
 */
export function computeSheetTimeline(
    tokens: SheetToken[],
    bpm: number,
    stepsPerBeat: 2 | 4 = 4
): SheetTimeline {
    const stepSec = Math.max(0.055, (60 / Math.max(30, bpm)) / stepsPerBeat);
    const tokenTimes = new Map<number, number>();
    const playableIndices: number[] = [];

    let currentSec = 0;
    let seenFirstNote = false;

    for (let i = 0; i < tokens.length; i += 1) {
        const tok = tokens[i];
        if (tok.kind === 'note' || tok.kind === 'chord') {
            if (seenFirstNote) {
                currentSec += stepSec;
            }
            seenFirstNote = true;
            tokenTimes.set(i, currentSec);
            playableIndices.push(i);
        } else if (seenFirstNote && tok.kind === 'pause') {
            currentSec += stepSec * Math.min(3.5, tok.pauseBeats);
        }
    }

    return {
        tokenTimes,
        playableIndices,
        totalDurationSec: seenFirstNote ? currentSec + stepSec * 1.5 : 0
    };
}
