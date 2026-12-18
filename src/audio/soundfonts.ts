export type SoundfontCategory = 'Studio SF2 (Multi-Velocity)' | 'Acoustic' | 'Felt & Intimate' | 'Local CC0' | 'Electric & Keys' | 'Synth & Pads';

export type PianoSoundfont = {
    id: string;
    name: string;
    category: SoundfontCategory;
    baseUrl?: string;
    urls?: Record<string, string>;
    spessaUrl?: string;
    spessaProgram?: number;
    license?: string;
    eq?: {
        low: number;
        mid: number;
        high: number;
    };
    filterFrequency?: number;
    attack?: number;
    release?: number;
};

export const SALAMANDER_URLS: Record<string, string> = {
    A0: 'A0.mp3', C1: 'C1.mp3', 'D#1': 'Ds1.mp3', 'F#1': 'Fs1.mp3',
    A1: 'A1.mp3', C2: 'C2.mp3', 'D#2': 'Ds2.mp3', 'F#2': 'Fs2.mp3',
    A2: 'A2.mp3', C3: 'C3.mp3', 'D#3': 'Ds3.mp3', 'F#3': 'Fs3.mp3',
    A3: 'A3.mp3', C4: 'C4.mp3', 'D#4': 'Ds4.mp3', 'F#4': 'Fs4.mp3',
    A4: 'A4.mp3', C5: 'C5.mp3', 'D#5': 'Ds5.mp3', 'F#5': 'Fs5.mp3',
    A5: 'A5.mp3', C6: 'C6.mp3', 'D#6': 'Ds6.mp3', 'F#6': 'Fs6.mp3',
    A6: 'A6.mp3', C7: 'C7.mp3', 'D#7': 'Ds7.mp3', 'F#7': 'Fs7.mp3',
    A7: 'A7.mp3', C8: 'C8.mp3'
};

export const CASIO_URLS: Record<string, string> = {
    A1: 'A1.mp3', C2: 'C2.mp3', 'D#2': 'Ds2.mp3', 'F#2': 'Fs2.mp3', A2: 'A2.mp3'
};

export const FREEPATS_UPRIGHT_URLS: Record<string, string> = {
    C1: 'samples/C1vH.wav',
    B1: 'samples/B1vH.wav',
    'F#1': 'samples/Fs1vH.wav',
    'D#2': 'samples/Ds2vH.wav',
    'F#2': 'samples/Fs2vH.wav',
    B2: 'samples/B2vH.wav',
    'D#3': 'samples/Ds3vH.wav',
    'F#3': 'samples/Fs3vH.wav',
    A3: 'samples/A3vH.wav',
    C4: 'samples/C4vH.wav',
    'D#4': 'samples/Ds4vH.wav',
    'F#4': 'samples/Fs4vH.wav',
    A4: 'samples/A4vH.wav',
    C5: 'samples/C5vH.wav',
    'D#5': 'samples/Ds5vH.wav',
    'F#5': 'samples/Fs5vH.wav',
    A5: 'samples/A5vH.wav',
    C6: 'samples/C6vH.wav',
    'D#6': 'samples/Ds6vH.wav',
    'F#6': 'samples/Fs6vH.wav',
    A6: 'samples/A6vH.wav',
    C7: 'samples/C7vH.wav',
    'D#7': 'samples/Ds7vH.wav',
    'F#7': 'samples/Fs7vH.wav',
    A7: 'samples/A7vH.wav',
    B7: 'samples/B7vH.wav'
};

export const FREEPATS_OLD_PIANO_FB_URLS: Record<string, string> = {
    A0: 'samples/small/A0.wav',
    C1: 'samples/small/C1.wav',
    'F#1': 'samples/small/Fs1.wav',
    A1: 'samples/small/A1.wav',
    D2: 'samples/small/D2.wav',
    F2: 'samples/small/F2.wav',
    B2: 'samples/small/B2.wav',
    'F#3': 'samples/small/Fs3.wav',
    A3: 'samples/small/A3.wav',
    C4: 'samples/small/C4.wav',
    E4: 'samples/small/E4.wav',
    B4: 'samples/small/B4.wav',
    'C#5': 'samples/small/Cs5.wav',
    F5: 'samples/small/F5.wav',
    'A#5': 'samples/small/As5.wav',
    C6: 'samples/small/C6.wav',
    E6: 'samples/small/E6.wav',
    G6: 'samples/small/G6.wav',
    A6: 'samples/small/A6.wav',
    C7: 'samples/small/C7.wav',
    D7: 'samples/small/D7.wav',
    F7: 'samples/small/F7.wav',
    A7: 'samples/small/A7.wav'
};

const MIDI_NOTE_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const MIDI_NOTE_FILES_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const MIDI_JS_FAST_SAMPLE_MIDIS = Array.from({ length: 30 }, (_, index) => 21 + index * 3);

const buildMidiJsPianoUrls = () => {
    return MIDI_JS_FAST_SAMPLE_MIDIS.reduce<Record<string, string>>((urls, midiNote) => {
        const noteIndex = midiNote % 12;
        const octave = Math.floor(midiNote / 12) - 1;
        urls[`${MIDI_NOTE_NAMES_SHARP[noteIndex]}${octave}`] = `${MIDI_NOTE_FILES_FLAT[noteIndex]}${octave}.mp3`;
        return urls;
    }, {});
};

export const MIDI_JS_PIANO_URLS = buildMidiJsPianoUrls();

export const AVAILABLE_SOUNDFONTS: PianoSoundfont[] = [
    {
        id: 'abbey-steinway-d',
        name: 'Abbey Road Steinway Model D (SF2 · 38 MB)',
        category: 'Studio SF2 (Multi-Velocity)',
        spessaUrl: 'https://huggingface.co/datasets/projectlosangeles/soundfonts4u/resolve/main/Abbey-Steinway-D-v1.9.sf2',
        spessaProgram: 0,
        eq: { low: 1.5, mid: 0, high: 0 },
        filterFrequency: 16000
    },
    {
        id: 'hakurei-felt-sf2',
        name: 'Hakurei Felt Studio (SF2 · 38 MB)',
        category: 'Studio SF2 (Multi-Velocity)',
        spessaUrl: 'https://huggingface.co/datasets/projectlosangeles/soundfonts4u/resolve/main/Abbey-Steinway-D-v1.9.sf2',
        spessaProgram: 0,
        eq: { low: 4.5, mid: -0.5, high: -11 },
        filterFrequency: 1450
    },
    {
        id: 'nice-steinway-hd',
        name: 'Nice Steinway Concert Grand (SF2 · 71 MB)',
        category: 'Studio SF2 (Multi-Velocity)',
        spessaUrl: 'https://huggingface.co/datasets/projectlosangeles/soundfonts4u/resolve/main/Nice-Steinway-Lite-v3.0.sf2',
        spessaProgram: 0,
        eq: { low: 1.2, mid: 0, high: 0.5 },
        filterFrequency: 16500
    },
    {
        id: 'yamaha-grand-sf2',
        name: 'Yamaha Concert Grand (SF2 · 232 MB)',
        category: 'Studio SF2 (Multi-Velocity)',
        spessaUrl: 'https://huggingface.co/datasets/projectlosangeles/soundfonts4u/resolve/main/Yamaha%20Grand-v2.1.sf2',
        spessaProgram: 0,
        eq: { low: 0.8, mid: 0.8, high: 1.0 },
        filterFrequency: 16500
    },
    {
        id: 'sk2-concert-sf2',
        name: 'SK2 Concert Pure Studio (SF2 · 232 MB)',
        category: 'Studio SF2 (Multi-Velocity)',
        spessaUrl: 'https://huggingface.co/datasets/projectlosangeles/soundfonts4u/resolve/main/Yamaha%20Grand-v2.1.sf2',
        spessaProgram: 0,
        eq: { low: 0, mid: 1.5, high: 2.2 },
        filterFrequency: 17500
    },
    {
        id: 'ny-steinway-b-sf2',
        name: 'NY Steinway Model B (SF2 · 237 MB)',
        category: 'Studio SF2 (Multi-Velocity)',
        spessaUrl: 'https://huggingface.co/datasets/projectlosangeles/soundfonts4u/resolve/main/Dore%20Mark%27s%20NY%20S%26S%20Model%20B-v5.2.sf2',
        spessaProgram: 0,
        eq: { low: 1.8, mid: 0, high: -0.5 },
        filterFrequency: 15000
    },
    {
        id: 'chateau-grand-sf2',
        name: 'Chateau Grand Cinema (SF2 · 256 MB)',
        category: 'Studio SF2 (Multi-Velocity)',
        spessaUrl: 'https://huggingface.co/datasets/projectlosangeles/soundfonts4u/resolve/main/Chateau%20Grand-v2.2.sf2',
        spessaProgram: 0,
        eq: { low: 2.0, mid: -0.5, high: -1.0 },
        filterFrequency: 14500
    },
    {
        id: 'fazioli-f308-sf2',
        name: 'Fazioli F308 Concert (SF2 · 299 MB)',
        category: 'Studio SF2 (Multi-Velocity)',
        spessaUrl: 'https://huggingface.co/datasets/projectlosangeles/soundfonts4u/resolve/main/Dore%20Mark%27s%20Fazioli%20F308-v2.6.sf2',
        spessaProgram: 0,
        eq: { low: 1.2, mid: 0.5, high: 0.8 },
        filterFrequency: 17000
    },
    {
        id: 'mason-hamlin-a-sf2',
        name: 'Mason & Hamlin Model A (SF2 · 324 MB)',
        category: 'Studio SF2 (Multi-Velocity)',
        spessaUrl: 'https://huggingface.co/datasets/projectlosangeles/soundfonts4u/resolve/main/MasonHamlin-A-v7.sf2',
        spessaProgram: 0,
        eq: { low: 2.2, mid: 0.2, high: -1.5 },
        filterFrequency: 13800
    },
    {
        id: 'rhodes-eps-plus',
        name: 'Fender Rhodes Electric Piano (SF2 · 50 MB)',
        category: 'Studio SF2 (Multi-Velocity)',
        spessaUrl: 'https://huggingface.co/datasets/projectlosangeles/soundfonts4u/resolve/main/Rhodes%20EPs%20Plus-v2.3.sf2',
        spessaProgram: 0,
        eq: { low: 1.5, mid: 1, high: -1 },
        filterFrequency: 11000
    },
    {
        id: 'generaluser-gs-grand',
        name: 'GeneralUser GS Concert Grand (SF2 · 30 MB)',
        category: 'Studio SF2 (Multi-Velocity)',
        spessaUrl: 'https://huggingface.co/datasets/projectlosangeles/soundfonts4u/resolve/main/GeneralUser_GS_v1_471.sf2',
        spessaProgram: 0,
        eq: { low: 1, mid: 0, high: -0.5 },
        filterFrequency: 13500
    },
    {
        id: 'freepats-upright-kw',
        name: 'FreePats Upright KW (Local)',
        category: 'Local CC0',
        baseUrl: '/soundfonts/upright-kw-small/',
        urls: FREEPATS_UPRIGHT_URLS,
        license: 'CC0-1.0',
        eq: { low: 2.5, mid: 0, high: -3 },
        filterFrequency: 6800,
        attack: 0.005,
        release: 1.4
    },
    {
        id: 'freepats-upright-bright',
        name: 'FreePats Upright Bright (Local)',
        category: 'Local CC0',
        baseUrl: '/soundfonts/upright-kw-bright/',
        urls: FREEPATS_UPRIGHT_URLS,
        license: 'CC0-1.0',
        eq: { low: 1, mid: 0.5, high: -2 },
        filterFrequency: 7800,
        attack: 0.004,
        release: 1.25
    },
    {
        id: 'freepats-old-piano-fb',
        name: 'FreePats Old Piano FB (Local)',
        category: 'Local CC0',
        baseUrl: '/soundfonts/old-piano-fb/',
        urls: FREEPATS_OLD_PIANO_FB_URLS,
        license: 'CC0-1.0',
        eq: { low: 2.5, mid: 1, high: -4 },
        filterFrequency: 5800,
        attack: 0.006,
        release: 1.5
    },
    {
        id: 'hakurei-felt',
        name: 'Hakurei Felt',
        category: 'Felt & Intimate',
        baseUrl: 'https://tonejs.github.io/audio/salamander/',
        urls: SALAMANDER_URLS,
        eq: { low: 6, mid: 0, high: -20 },
        filterFrequency: 800,
        attack: 0.05,
        release: 1.8
    },
    {
        id: 'nocturne-felt',
        name: 'Nocturne Felt',
        category: 'Felt & Intimate',
        baseUrl: 'https://tonejs.github.io/audio/salamander/',
        urls: SALAMANDER_URLS,
        eq: { low: 4, mid: -1, high: -14 },
        filterFrequency: 1400,
        attack: 0.035,
        release: 2
    },
    {
        id: 'velvet-soft',
        name: 'Velvet Soft Piano',
        category: 'Felt & Intimate',
        baseUrl: 'https://tonejs.github.io/audio/salamander/',
        urls: SALAMANDER_URLS,
        eq: { low: 3, mid: 1, high: -8 },
        filterFrequency: 2800,
        attack: 0.025,
        release: 1.7
    },
    {
        id: 'hakurei-pure',
        name: 'Hakurei Pure',
        category: 'Felt & Intimate',
        baseUrl: 'https://tonejs.github.io/audio/salamander/',
        urls: SALAMANDER_URLS,
        eq: { low: 2, mid: 0, high: -5 },
        filterFrequency: 6500,
        attack: 0.012,
        release: 1.6
    },
    {
        id: 'salamander',
        name: 'Salamander Grand (Studio HD)',
        category: 'Acoustic',
        baseUrl: 'https://tonejs.github.io/audio/salamander/',
        urls: SALAMANDER_URLS,
        eq: { low: 1, mid: 0, high: 0.5 },
        filterFrequency: 15000,
        release: 1.6
    },
    {
        id: 'steinway-concert',
        name: 'Steinway Concert Grand (HD)',
        category: 'Acoustic',
        baseUrl: 'https://tonejs.github.io/audio/salamander/',
        urls: SALAMANDER_URLS,
        eq: { low: 2.5, mid: -0.5, high: -1 },
        filterFrequency: 11500,
        attack: 0.004,
        release: 2.1
    },
    {
        id: 'yamaha-c7-stage',
        name: 'Yamaha C7 Stage Grand (HD)',
        category: 'Acoustic',
        baseUrl: 'https://tonejs.github.io/audio/salamander/',
        urls: SALAMANDER_URLS,
        eq: { low: 0.5, mid: 1.5, high: 2 },
        filterFrequency: 14500,
        attack: 0,
        release: 1.45
    },
    {
        id: 'sk2-pure',
        name: 'SK2 Concert Pure (HD)',
        category: 'Acoustic',
        baseUrl: 'https://tonejs.github.io/audio/salamander/',
        urls: SALAMANDER_URLS,
        eq: { low: -0.5, mid: 1.5, high: 2.5 },
        filterFrequency: 13500,
        release: 1.4
    },
    {
        id: 'fluid-grand',
        name: 'FluidR3 Acoustic Grand',
        category: 'Acoustic',
        baseUrl: 'https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/acoustic_grand_piano-mp3/',
        urls: MIDI_JS_PIANO_URLS,
        eq: { low: 1.5, mid: 0, high: -2 },
        filterFrequency: 8200,
        release: 1.25
    },
    {
        id: 'fluid-bright',
        name: 'FluidR3 Bright Piano',
        category: 'Acoustic',
        baseUrl: 'https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/bright_acoustic_piano-mp3/',
        urls: MIDI_JS_PIANO_URLS,
        eq: { low: 0, mid: 1, high: -1 },
        filterFrequency: 9000,
        release: 1.15
    },
    {
        id: 'musyng-grand',
        name: 'MusyngKite Grand Piano',
        category: 'Acoustic',
        baseUrl: 'https://gleitz.github.io/midi-js-soundfonts/MusyngKite/acoustic_grand_piano-mp3/',
        urls: MIDI_JS_PIANO_URLS,
        license: 'CC-BY-SA-3.0',
        eq: { low: 2, mid: 0, high: -2 },
        filterFrequency: 8400,
        release: 1.25
    },
    {
        id: 'fatboy-grand',
        name: 'FatBoy Grand Piano',
        category: 'Acoustic',
        baseUrl: 'https://gleitz.github.io/midi-js-soundfonts/FatBoy/acoustic_grand_piano-mp3/',
        urls: MIDI_JS_PIANO_URLS,
        eq: { low: 1.5, mid: 0.5, high: -2 },
        filterFrequency: 8000,
        release: 1.2
    },
    {
        id: 'fluid-electric-grand',
        name: 'FluidR3 Electric Grand',
        category: 'Electric & Keys',
        baseUrl: 'https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/electric_grand_piano-mp3/',
        urls: MIDI_JS_PIANO_URLS,
        eq: { low: 0, mid: 2, high: 3 },
        release: 1
    },
    {
        id: 'fluid-honky-tonk',
        name: 'FluidR3 Honky Tonk',
        category: 'Electric & Keys',
        baseUrl: 'https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/honkytonk_piano-mp3/',
        urls: MIDI_JS_PIANO_URLS,
        eq: { low: -1, mid: 3, high: 2 },
        release: 0.9
    },
    {
        id: 'fluid-epiano-1',
        name: 'Rhodes Electric Piano 1',
        category: 'Electric & Keys',
        baseUrl: 'https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/electric_piano_1-mp3/',
        urls: MIDI_JS_PIANO_URLS,
        eq: { low: 1, mid: 2, high: 1 },
        release: 1
    },
    {
        id: 'fluid-epiano-2',
        name: 'DX7 Electric Piano 2',
        category: 'Electric & Keys',
        baseUrl: 'https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/electric_piano_2-mp3/',
        urls: MIDI_JS_PIANO_URLS,
        eq: { low: -1, mid: 1, high: 5 },
        filterFrequency: 12000,
        attack: 0.006,
        release: 1.25
    },
    {
        id: 'fluid-harpsichord',
        name: 'Harpsichord',
        category: 'Electric & Keys',
        baseUrl: 'https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/harpsichord-mp3/',
        urls: MIDI_JS_PIANO_URLS,
        eq: { low: -3, mid: 1, high: 6 },
        filterFrequency: 15000,
        attack: 0,
        release: 0.7
    },
    {
        id: 'fluid-clavinet',
        name: 'Clavinet',
        category: 'Electric & Keys',
        baseUrl: 'https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/clavinet-mp3/',
        urls: MIDI_JS_PIANO_URLS,
        eq: { low: -2, mid: 4, high: 3 },
        filterFrequency: 9000,
        attack: 0,
        release: 0.75
    },
    {
        id: 'fluid-celesta',
        name: 'Celesta',
        category: 'Electric & Keys',
        baseUrl: 'https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/celesta-mp3/',
        urls: MIDI_JS_PIANO_URLS,
        eq: { low: -5, mid: 0, high: 8 },
        filterFrequency: 14000,
        attack: 0.004,
        release: 1.6
    },
    {
        id: 'fluid-music-box',
        name: 'Music Box',
        category: 'Electric & Keys',
        baseUrl: 'https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/music_box-mp3/',
        urls: MIDI_JS_PIANO_URLS,
        eq: { low: -6, mid: -1, high: 9 },
        filterFrequency: 13000,
        attack: 0.003,
        release: 2.1
    },
    {
        id: 'fluid-vibraphone',
        name: 'Vibraphone',
        category: 'Electric & Keys',
        baseUrl: 'https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/vibraphone-mp3/',
        urls: MIDI_JS_PIANO_URLS,
        eq: { low: -3, mid: 0, high: 5 },
        filterFrequency: 12000,
        attack: 0.004,
        release: 2.2
    },
    {
        id: 'casio',
        name: 'Casio Retro Keyboard',
        category: 'Electric & Keys',
        baseUrl: 'https://tonejs.github.io/audio/casio/',
        urls: CASIO_URLS,
        eq: { low: -2, mid: 2, high: 5 },
        release: 0.8
    },
    {
        id: 'fluid-warm-pad',
        name: 'Warm Pad',
        category: 'Synth & Pads',
        baseUrl: 'https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/pad_2_warm-mp3/',
        urls: MIDI_JS_PIANO_URLS,
        eq: { low: 2, mid: -2, high: -1 },
        filterFrequency: 5200,
        attack: 0.08,
        release: 3
    },
    {
        id: 'fluid-synth-strings',
        name: 'Synth Strings',
        category: 'Synth & Pads',
        baseUrl: 'https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/synth_strings_1-mp3/',
        urls: MIDI_JS_PIANO_URLS,
        eq: { low: 1, mid: -1, high: 1 },
        filterFrequency: 7000,
        attack: 0.06,
        release: 2.6
    },
    {
        id: 'fluid-new-age-pad',
        name: 'New Age Pad',
        category: 'Synth & Pads',
        baseUrl: 'https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/pad_1_new_age-mp3/',
        urls: MIDI_JS_PIANO_URLS,
        license: 'CC-BY-3.0',
        eq: { low: 0, mid: -2, high: 2 },
        filterFrequency: 6200,
        attack: 0.12,
        release: 3.4
    },
    {
        id: 'fluid-crystal',
        name: 'Crystal FX',
        category: 'Synth & Pads',
        baseUrl: 'https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/fx_3_crystal-mp3/',
        urls: MIDI_JS_PIANO_URLS,
        license: 'CC-BY-3.0',
        eq: { low: -5, mid: -1, high: 7 },
        filterFrequency: 15000,
        attack: 0.004,
        release: 2.9
    },
    {
        id: 'fluid-choir',
        name: 'Choir Aahs',
        category: 'Synth & Pads',
        baseUrl: 'https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/choir_aahs-mp3/',
        urls: MIDI_JS_PIANO_URLS,
        license: 'CC-BY-3.0',
        eq: { low: -1, mid: 0, high: 2 },
        filterFrequency: 9000,
        attack: 0.08,
        release: 2.8
    },
    {
        id: 'fluid-string-ensemble',
        name: 'String Ensemble',
        category: 'Synth & Pads',
        baseUrl: 'https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/string_ensemble_1-mp3/',
        urls: MIDI_JS_PIANO_URLS,
        license: 'CC-BY-3.0',
        eq: { low: 1, mid: -1, high: 1 },
        filterFrequency: 8500,
        attack: 0.07,
        release: 2.7
    }
];
