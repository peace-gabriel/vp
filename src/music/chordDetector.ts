import { noteNameToMidiNumber } from '../audio/MidiManager';

const PITCH_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

type ChordPattern = {
    suffix: string;
    intervals: number[];
    priority: number;
};

const CHORD_PATTERNS: ChordPattern[] = [
    { suffix: '', intervals: [0, 4, 7], priority: 10 },
    { suffix: 'm', intervals: [0, 3, 7], priority: 10 },
    { suffix: 'maj7', intervals: [0, 4, 7, 11], priority: 9 },
    { suffix: 'm7', intervals: [0, 3, 7, 10], priority: 9 },
    { suffix: '7', intervals: [0, 4, 7, 10], priority: 9 },
    { suffix: 'dim', intervals: [0, 3, 6], priority: 8 },
    { suffix: 'aug', intervals: [0, 4, 8], priority: 8 },
    { suffix: 'sus2', intervals: [0, 2, 7], priority: 7 },
    { suffix: 'sus4', intervals: [0, 5, 7], priority: 7 },
    { suffix: 'm7b5', intervals: [0, 3, 6, 10], priority: 7 },
    { suffix: 'dim7', intervals: [0, 3, 6, 9], priority: 7 },
    { suffix: 'add9', intervals: [0, 2, 4, 7], priority: 6 },
    { suffix: 'm(add9)', intervals: [0, 2, 3, 7], priority: 6 },
    { suffix: '6', intervals: [0, 4, 7, 9], priority: 6 },
    { suffix: 'm6', intervals: [0, 3, 7, 9], priority: 6 },
    { suffix: '5', intervals: [0, 7], priority: 4 }
];

export type DetectedChord = {
    name: string;
    notes: string[];
    bass: string;
};

export function detectChord(activeNotes: Set<string>): DetectedChord | null {
    if (activeNotes.size === 0) return null;

    const sorted = Array.from(activeNotes)
        .map((note) => ({ note, midi: noteNameToMidiNumber(note) }))
        .sort((a, b) => a.midi - b.midi);

    const bassPitch = ((sorted[0].midi % 12) + 12) % 12;
    const bassName = PITCH_NAMES[bassPitch];
    const uniquePitches = Array.from(new Set(sorted.map((item) => ((item.midi % 12) + 12) % 12)));

    if (uniquePitches.length === 1) {
        return {
            name: sorted[0].note,
            notes: sorted.map((s) => s.note),
            bass: bassName
        };
    }

    let bestMatch: { name: string; score: number } | null = null;

    for (const root of uniquePitches) {
        const intervals = uniquePitches
            .map((p) => (p - root + 12) % 12)
            .sort((a, b) => a - b);

        for (const pattern of CHORD_PATTERNS) {
            if (pattern.intervals.length !== intervals.length) continue;
            const exact = pattern.intervals.every((iv, i) => iv === intervals[i]);
            if (!exact) continue;

            const isRootPosition = root === bassPitch;
            const score = pattern.priority * 10 + (isRootPosition ? 5 : 0);
            const rootName = PITCH_NAMES[root];
            const chordName = isRootPosition
                ? `${rootName}${pattern.suffix}`
                : `${rootName}${pattern.suffix}/${bassName}`;

            if (!bestMatch || score > bestMatch.score) {
                bestMatch = { name: chordName, score };
            }
        }
    }

    if (bestMatch) {
        return {
            name: bestMatch.name,
            notes: sorted.map((s) => s.note),
            bass: bassName
        };
    }

    return {
        name: sorted.map((s) => s.note.replace(/\d+$/, '')).slice(0, 4).join(' · '),
        notes: sorted.map((s) => s.note),
        bass: bassName
    };
}
