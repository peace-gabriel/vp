import { noteNameToMidiNumber } from './MidiManager';

export type RecordedEvent =
    | { type: 'on'; note: string; velocity: number; timeMs: number }
    | { type: 'off'; note: string; timeMs: number }
    | { type: 'sustain'; down: boolean; timeMs: number };

function encodeVarLen(value: number): number[] {
    let buffer = value & 0x7f;
    const bytes: number[] = [];
    let v = value >> 7;
    while (v > 0) {
        buffer <<= 8;
        buffer |= (v & 0x7f) | 0x80;
        v >>= 7;
    }
    while (true) {
        bytes.push(buffer & 0xff);
        if (buffer & 0x80) buffer >>= 8;
        else break;
    }
    return bytes;
}

export class SessionRecorder {
    private recording = false;
    private startTime = 0;
    private events: RecordedEvent[] = [];
    private playbackTimers: number[] = [];
    private playing = false;

    public isRecording(): boolean {
        return this.recording;
    }

    public isPlaying(): boolean {
        return this.playing;
    }

    public hasRecording(): boolean {
        return this.events.length > 0;
    }

    public getDurationMs(): number {
        if (this.events.length === 0) return 0;
        return this.events[this.events.length - 1].timeMs;
    }

    public getNoteCount(): number {
        return this.events.filter((e) => e.type === 'on').length;
    }

    public start() {
        this.stopPlayback();
        this.events = [];
        this.startTime = performance.now();
        this.recording = true;
    }

    public stop() {
        this.recording = false;
    }

    public clear() {
        this.stopPlayback();
        this.recording = false;
        this.events = [];
    }

    public recordNoteOn(note: string, velocity = 0.8) {
        if (!this.recording) return;
        this.events.push({
            type: 'on',
            note,
            velocity,
            timeMs: Math.max(0, performance.now() - this.startTime)
        });
    }

    public recordNoteOff(note: string) {
        if (!this.recording) return;
        this.events.push({
            type: 'off',
            note,
            timeMs: Math.max(0, performance.now() - this.startTime)
        });
    }

    public recordSustain(down: boolean) {
        if (!this.recording) return;
        this.events.push({
            type: 'sustain',
            down,
            timeMs: Math.max(0, performance.now() - this.startTime)
        });
    }

    public play(callbacks: {
        onNoteOn: (note: string, velocity: number) => void;
        onNoteOff: (note: string) => void;
        onSustain: (down: boolean) => void;
        onEnd: () => void;
    }) {
        if (this.events.length === 0) {
            callbacks.onEnd();
            return;
        }

        this.stopPlayback();
        this.playing = true;

        const lastTime = this.getDurationMs();

        this.events.forEach((evt) => {
            const id = window.setTimeout(() => {
                if (!this.playing) return;
                if (evt.type === 'on') callbacks.onNoteOn(evt.note, evt.velocity);
                else if (evt.type === 'off') callbacks.onNoteOff(evt.note);
                else if (evt.type === 'sustain') callbacks.onSustain(evt.down);
            }, evt.timeMs);
            this.playbackTimers.push(id);
        });

        const endTimer = window.setTimeout(() => {
            this.playing = false;
            callbacks.onSustain(false);
            callbacks.onEnd();
        }, lastTime + 250);
        this.playbackTimers.push(endTimer);
    }

    public stopPlayback() {
        this.playing = false;
        this.playbackTimers.forEach((id) => window.clearTimeout(id));
        this.playbackTimers = [];
    }

    /**
     * Generates a valid Standard MIDI File (SMF Format 0, 480 TPQN @ 120 BPM)
     */
    public exportMidiBlob(): Blob {
        const tpqn = 480;
        const msPerTick = 500 / tpqn; // 120 BPM = 500ms per quarter note

        const trackBytes: number[] = [
            // Tempo meta event: 500,000 us/quarter (120 BPM)
            0x00, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20,
            // Program change ch0 -> Acoustic Grand Piano (0)
            0x00, 0xc0, 0x00
        ];

        let prevTick = 0;
        for (const evt of this.events) {
            const tick = Math.max(prevTick, Math.round(evt.timeMs / msPerTick));
            const delta = tick - prevTick;
            prevTick = tick;

            trackBytes.push(...encodeVarLen(delta));
            if (evt.type === 'on') {
                const midi = noteNameToMidiNumber(evt.note);
                const vel = Math.max(1, Math.min(127, Math.round(evt.velocity * 127)));
                trackBytes.push(0x90, midi, vel);
            } else if (evt.type === 'off') {
                const midi = noteNameToMidiNumber(evt.note);
                trackBytes.push(0x80, midi, 0x00);
            } else if (evt.type === 'sustain') {
                trackBytes.push(0xb0, 64, evt.down ? 127 : 0);
            }
        }

        // End of Track
        trackBytes.push(0x00, 0xff, 0x2f, 0x00);

        const trackLen = trackBytes.length;
        const header = [
            0x4d, 0x54, 0x68, 0x64, // MThd
            0x00, 0x00, 0x00, 0x06, // header length
            0x00, 0x00,             // format 0
            0x00, 0x01,             // 1 track
            (tpqn >> 8) & 0xff, tpqn & 0xff,
            0x4d, 0x54, 0x72, 0x6b, // MTrk
            (trackLen >> 24) & 0xff,
            (trackLen >> 16) & 0xff,
            (trackLen >> 8) & 0xff,
            trackLen & 0xff
        ];

        const bytes = new Uint8Array([...header, ...trackBytes]);
        return new Blob([bytes], { type: 'audio/midi' });
    }
}

export const sessionRecorder = new SessionRecorder();
