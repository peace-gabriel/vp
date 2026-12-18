import { VIRTUAL_PIANO_MAP } from '../utils/keyMap';

export type SheetTokenStatus = 'pending' | 'hit' | 'miss';
export type SheetTokenRhythm = 'fast' | 'normal' | 'hold';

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
        rhythm: SheetTokenRhythm;
        durationBeats: number;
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
};

export const BUILTIN_SHEETS: BuiltinSheetPreset[] = [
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
    },
    {
        id: 'river-flows',
        title: 'Exemplo Acordes [ep] u [tp]',
        composer: 'Prática de Acordes',
        sheet: `[ep] u [tp] u [ep] u [tp] u | [qp] t [wp] y [ep] u [rp] i
[tuo] f d s | [eyp] d s a | [qti] s a p | [wry] a p o`
    }
];

const META_LINE_REGEX = /^\s*(trans?pose|bpm|tempo|key|capo|\/\/|#)/i;

export function extractSheetMeta(sheet: string): { bpm?: number; transpose?: number } {
    const meta: { bpm?: number; transpose?: number } = {};
    const lines = sheet.split(/\r?\n/).slice(0, 12);
    for (const line of lines) {
        const bpmMatch = line.match(/\b(?:bpm|tempo)\s*[:=]?\s*(\d{2,3})\b|\b(\d{2,3})\s*bpm\b/i);
        if (bpmMatch) {
            const val = Number(bpmMatch[1] || bpmMatch[2]);
            if (val >= 30 && val <= 300) meta.bpm = val;
        }
        const trMatch = line.match(/trans?pose(?:\s+by)?\s*[:=]?\s*([+-]?\d{1,2})\b/i);
        if (trMatch) {
            const val = Number(trMatch[1]);
            if (val >= -12 && val <= 12) meta.transpose = val;
        }
    }
    return meta;
}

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
        let inFastGroup = false;
        while (i < line.length) {
            const ch = line[i];

            // Fast-run group delimiters: (a s d) marks rapid notes (0.55x beat)
            if (ch === '(') {
                inFastGroup = true;
                i += 1;
                continue;
            }
            if (ch === ')') {
                inFastGroup = false;
                i += 1;
                continue;
            }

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
                    : 0.45; // '|'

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
                            status: 'pending',
                            rhythm: inFastGroup ? 'fast' : 'normal',
                            durationBeats: inFastGroup ? 0.55 : 1.0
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
                    status: 'pending',
                    rhythm: inFastGroup ? 'fast' : 'normal',
                    durationBeats: inFastGroup ? 0.55 : 1.0
                });
            }

            i += 1;
        }
    });

    // Second pass: mark playable tokens followed by hold pauses (-, --, ...) as rhythm='hold'
    for (let i = 0; i < tokens.length; i++) {
        const tok = tokens[i];
        if (tok.kind !== 'note' && tok.kind !== 'chord') continue;
        let extra = 0;
        for (let k = i + 1; k < tokens.length; k++) {
            const nxt = tokens[k];
            if (nxt.kind === 'note' || nxt.kind === 'chord') break;
            if (nxt.kind === 'pause' && nxt.raw !== '|') {
                extra += nxt.pauseBeats;
            }
        }
        if (extra >= 0.5) {
            tok.rhythm = 'hold';
            tok.durationBeats = Math.min(4.0, 1.0 + extra);
        }
    }

    return tokens;
}

export function findNextPlayableIndex(tokens: SheetToken[], fromIndex: number): number {
    for (let i = Math.max(0, fromIndex); i < tokens.length; i += 1) {
        const t = tokens[i];
        if (t.kind === 'note' || t.kind === 'chord') return i;
    }
    return tokens.length;
}
