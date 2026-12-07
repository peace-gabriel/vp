export type MidiDeviceInfo = {
    id: string;
    name: string;
    manufacturer: string;
};

export type MidiCallbacks = {
    onNoteOn: (note: string, velocity: number) => void;
    onNoteOff: (note: string) => void;
    onSustainChange: (isDown: boolean) => void;
    onDevicesChange: (devices: MidiDeviceInfo[]) => void;
};

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function midiNumberToNoteName(midi: number): string {
    const octave = Math.floor(midi / 12) - 1;
    const name = NOTE_NAMES[((midi % 12) + 12) % 12];
    return `${name}${octave}`;
}

export function noteNameToMidiNumber(note: string): number {
    const match = /^([A-G])(#|b)?(-?\d)$/.exec(note.trim());
    if (!match) return 60;
    const [, letter, accidental, octaveStr] = match;
    const baseMap: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
    let pitch = baseMap[letter] ?? 0;
    if (accidental === '#') pitch += 1;
    if (accidental === 'b') pitch -= 1;
    return (parseInt(octaveStr, 10) + 1) * 12 + pitch;
}

export class MidiManager {
    private access: MIDIAccess | null = null;
    private callbacks: MidiCallbacks | null = null;
    private supported = typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';

    public isSupported(): boolean {
        return this.supported;
    }

    public async connect(callbacks: MidiCallbacks): Promise<MidiDeviceInfo[]> {
        this.callbacks = callbacks;
        if (!this.supported) {
            callbacks.onDevicesChange([]);
            return [];
        }

        try {
            this.access = await navigator.requestMIDIAccess();
            this.access.onstatechange = () => this.bindInputs();
            return this.bindInputs();
        } catch (err) {
            console.warn('Web MIDI access denied or unavailable:', err);
            callbacks.onDevicesChange([]);
            return [];
        }
    }

    private bindInputs(): MidiDeviceInfo[] {
        if (!this.access) return [];
        const devices: MidiDeviceInfo[] = [];

        this.access.inputs.forEach((input) => {
            if (input.state === 'connected') {
                devices.push({
                    id: input.id,
                    name: input.name || 'MIDI Keyboard',
                    manufacturer: input.manufacturer || ''
                });
                input.onmidimessage = (event) => this.handleMidiMessage(event);
            }
        });

        this.callbacks?.onDevicesChange(devices);
        return devices;
    }

    private handleMidiMessage(event: MIDIMessageEvent) {
        const data = event.data;
        if (!data || data.length < 2 || !this.callbacks) return;

        const status = data[0] & 0xf0;
        const data1 = data[1];
        const data2 = data.length > 2 ? data[2] : 0;

        if (status === 0x90 && data2 > 0) {
            // Clamp to C2..C7 range visually if desired, or pass exact note
            const clampedMidi = Math.max(36, Math.min(96, data1));
            const note = midiNumberToNoteName(clampedMidi);
            const velocity = Math.max(0.08, Math.min(1, data2 / 127));
            this.callbacks.onNoteOn(note, velocity);
        } else if (status === 0x80 || (status === 0x90 && data2 === 0)) {
            const clampedMidi = Math.max(36, Math.min(96, data1));
            const note = midiNumberToNoteName(clampedMidi);
            this.callbacks.onNoteOff(note);
        } else if (status === 0xb0 && data1 === 64) {
            // Sustain Pedal CC64
            this.callbacks.onSustainChange(data2 >= 64);
        }
    }

    public disconnect() {
        if (!this.access) return;
        this.access.inputs.forEach((input) => {
            input.onmidimessage = null;
        });
        this.access.onstatechange = null;
    }
}

export const midiManager = new MidiManager();
