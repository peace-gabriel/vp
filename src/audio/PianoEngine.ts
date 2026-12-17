import * as Tone from 'tone';
import { WorkletSynthesizer } from 'spessasynth_lib';
import { AVAILABLE_SOUNDFONTS, type PianoSoundfont } from './soundfonts';
import { AVAILABLE_FILTER_PRESETS, type AudioFilterPreset, type ImpulseProfile } from './filterPresets';

export type { PianoSoundfont, AudioFilterPreset, ImpulseProfile };

export type LoadingState = {
    status: 'idle' | 'loading' | 'ready' | 'error';
    label: string;
    error?: string;
};

export type MetronomeConfig = {
    enabled: boolean;
    bpm: number;
    beatsPerBar: 3 | 4 | 6;
};

export type AcousticSettings = {
    sympatheticResonance: number; // 0..1
    mechanicsAmount: number;      // 0..1 (hammer felt + pedal thump)
    stereoPerspective: number;    // 0..1 (bass left -> treble right)
    toneBrightness: number;       // 0..1 (user tone control)
    userEq: { low: number; mid: number; high: number }; // -6..+6 dB
};

export type AcousticPreset = {
    id: string;
    name: string;
    description: string;
    settings: AcousticSettings;
    reverb?: number;
};

export const ACOUSTIC_PRESETS: AcousticPreset[] = [
    {
        id: 'concert-grand',
        name: 'Concert Grand',
        description: 'Sala de concerto ampla com palco estéreo aberto e ressonância quente',
        reverb: 0.34,
        settings: {
            sympatheticResonance: 0.35,
            mechanicsAmount: 0,
            stereoPerspective: 0.85,
            toneBrightness: 0.85,
            userEq: { low: 0.5, mid: 0, high: 1 }
        }
    },
    {
        id: 'intimate-felt',
        name: 'Intimate Felt',
        description: 'Quente, aveludado e próximo (sem clique de tecla)',
        reverb: 0.26,
        settings: {
            sympatheticResonance: 0.3,
            mechanicsAmount: 0,
            stereoPerspective: 0.55,
            toneBrightness: 0.4,
            userEq: { low: 2.5, mid: -0.5, high: -3 }
        }
    },
    {
        id: 'studio-clean',
        name: 'Studio Clean',
        description: 'Som limpo, direto e cristalino para gravação',
        reverb: 0.16,
        settings: {
            sympatheticResonance: 0.12,
            mechanicsAmount: 0,
            stereoPerspective: 0.6,
            toneBrightness: 0.94,
            userEq: { low: 0, mid: 0, high: 0.5 }
        }
    },
    {
        id: 'cinematic-hall',
        name: 'Cinematic Hall',
        description: 'Ambiência ampla de sala de concerto com ressonância rica',
        reverb: 0.58,
        settings: {
            sympatheticResonance: 0.65,
            mechanicsAmount: 0,
            stereoPerspective: 1.0,
            toneBrightness: 0.72,
            userEq: { low: 3, mid: -1, high: 1.5 }
        }
    },
    {
        id: 'lofi-vintage',
        name: 'Lo-Fi Vintage',
        description: 'Timbre quente e abafado estilo fita analógica',
        reverb: 0.22,
        settings: {
            sympatheticResonance: 0.25,
            mechanicsAmount: 0,
            stereoPerspective: 0.35,
            toneBrightness: 0.26,
            userEq: { low: 1.5, mid: 2, high: -4.5 }
        }
    },
    {
        id: 'headphone-hifi',
        name: 'Headphone Hi-Fi',
        description: 'Curva limpa e encorpada calibrada para fones de ouvido (zero chiado)',
        reverb: 0.28,
        settings: {
            sympatheticResonance: 0.30,
            mechanicsAmount: 0,
            stereoPerspective: 0.72,
            toneBrightness: 0.68,
            userEq: { low: 2.0, mid: 0.5, high: -1.5 }
        }
    },
    {
        id: 'midnight-solo',
        name: 'Midnight Solo',
        description: 'Noturno, doce e suave sem agudos agressivos (estilo Evgeny Grinko)',
        reverb: 0.36,
        settings: {
            sympatheticResonance: 0.42,
            mechanicsAmount: 0,
            stereoPerspective: 0.62,
            toneBrightness: 0.34,
            userEq: { low: 2.8, mid: -0.5, high: -4.0 }
        }
    },
    {
        id: 'anime-ost',
        name: 'Bright Pop / Anime',
        description: 'Ataque definido, brilho limpo e presença forte para trilhas de jogos e animes',
        reverb: 0.30,
        settings: {
            sympatheticResonance: 0.28,
            mechanicsAmount: 0,
            stereoPerspective: 0.80,
            toneBrightness: 0.84,
            userEq: { low: 1.0, mid: 1.2, high: 1.0 }
        }
    },
    {
        id: 'cathedral-grand',
        name: 'Cathedral Grand',
        description: 'Reverb profundo e ressonância longa de catedral épica',
        reverb: 0.72,
        settings: {
            sympatheticResonance: 0.75,
            mechanicsAmount: 0,
            stereoPerspective: 1.0,
            toneBrightness: 0.64,
            userEq: { low: 3.0, mid: -1.0, high: -0.5 }
        }
    },
    {
        id: 'warm-wood-room',
        name: 'Warm Acoustic Room',
        description: 'Sala de madeira natural com graves cheios e timbre orgânico',
        reverb: 0.24,
        settings: {
            sympatheticResonance: 0.38,
            mechanicsAmount: 0,
            stereoPerspective: 0.65,
            toneBrightness: 0.56,
            userEq: { low: 2.2, mid: 0.8, high: -2.0 }
        }
    }
];

type BrowserAudioWindow = Window & typeof globalThis & {
    webkitAudioContext?: typeof AudioContext;
};

class PianoAudioEngine {
    private sampler: Tone.Sampler | null = null;
    private reverb: Tone.Reverb | null = null;
    private eq: Tone.EQ3 | null = null;
    private compressor: Tone.Compressor | null = null;
    private filter: Tone.Filter | null = null;
    private distortion: Tone.Distortion | null = null;
    private chorus: Tone.Chorus | null = null;
    private delay: Tone.FeedbackDelay | null = null;
    private widener: Tone.StereoWidener | null = null;
    private multibandCompressor: Tone.MultibandCompressor | null = null;
    private convolver: Tone.Convolver | null = null;
    private convolverGain: Tone.Gain | null = null;
    private masterMakeupGain: Tone.Gain | null = null;
    private limiter: Tone.Limiter | null = null;

    // Realistic Piano Acoustic Layers
    private stereoSplit: Tone.Split | null = null;
    private stereoMerge: Tone.Merge | null = null;
    private leftLowShelf: Tone.Filter | null = null;
    private leftHighShelf: Tone.Filter | null = null;
    private rightLowShelf: Tone.Filter | null = null;
    private rightHighShelf: Tone.Filter | null = null;
    private resonanceSynth: Tone.PolySynth | null = null;
    private resonanceFilter: Tone.Filter | null = null;
    private resonanceGain: Tone.Gain | null = null;

    private metronomeSynth: Tone.MembraneSynth | null = null;
    private metronomeTimer: number | null = null;
    private metronomeBeat = 0;

    public spessaSynth: WorkletSynthesizer | null = null;
    public spessaContext: AudioContext | null = null;
    public spessaMasterGain: GainNode | null = null;
    public analyser: Tone.Analyser | null = null;

    public isLoaded = false;
    public availableSoundfonts: PianoSoundfont[] = AVAILABLE_SOUNDFONTS;
    public availableFilterPresets: AudioFilterPreset[] = AVAILABLE_FILTER_PRESETS;
    public currentSoundfont = 'salamander';

    private currentVolume = 0;
    private currentReverbWet = 0.28;
    private activeAudioBackend: 'sampler' | 'spessa' = 'sampler';
    private currentSpessaBankId: string | null = null;
    private spessaConnectedToEffects = false;
    private loadRequestCounter = 0;

    // Advanced Features
    private currentTranspose = 0;
    private studioMode = true;
    private baseVelocity = 0.82;
    private currentEqConfig = { low: 0, mid: 1, high: 2 };
    private currentFilterFrequency = 20000;
    private baseCutoffFrequency = 16000;
    private currentFilterPresetId = 'studio-clean';
    private currentImpulseProfile: ImpulseProfile = 'room';
    private currentVelocityCurve = 0.88;
    private currentVelocityGain = 0.98;
    private currentHumanize = 0.1;
    private currentReleaseDelay = 0.1;
    private isSustainPedalDown = false;
    private isSustainToggleOn = false;
    private sustainedNotes: Set<string> = new Set();

    // Realistic Acoustic Controls (warm sympathetic resonance + stereo stage, zero key-click noise)
    private acoustics: AcousticSettings = {
        sympatheticResonance: 0.32,
        mechanicsAmount: 0,
        stereoPerspective: 0.7,
        toneBrightness: 0.82,
        userEq: { low: 0, mid: 0, high: 0 }
    };

    // Metronome
    private metronomeConfig: MetronomeConfig = { enabled: false, bpm: 100, beatsPerBar: 4 };
    private beatListeners: Set<(beat: number, totalBeats: number) => void> = new Set();

    // Observables
    private loadingState: LoadingState = { status: 'idle', label: '' };
    private loadingListeners: Set<(state: LoadingState) => void> = new Set();
    private sustainListeners: Set<(active: boolean) => void> = new Set();

    public getAcousticSettings(): AcousticSettings {
        return {
            ...this.acoustics,
            userEq: { ...this.acoustics.userEq }
        };
    }

    public setAcousticSettings(partial: Partial<AcousticSettings>) {
        this.acoustics = {
            ...this.acoustics,
            ...partial,
            userEq: partial.userEq ? { ...this.acoustics.userEq, ...partial.userEq } : this.acoustics.userEq
        };
        this.applyAcousticLayers();
        this.applyEffectProfile();
    }

    public getLoadingState(): LoadingState {
        return this.loadingState;
    }

    public subscribeLoading(listener: (state: LoadingState) => void): () => void {
        this.loadingListeners.add(listener);
        listener(this.loadingState);
        return () => this.loadingListeners.delete(listener);
    }

    private emitLoading(state: LoadingState) {
        this.loadingState = state;
        this.loadingListeners.forEach((listener) => listener(state));
    }

    public subscribeSustain(listener: (active: boolean) => void): () => void {
        this.sustainListeners.add(listener);
        listener(this.isSustainPedalDown || this.isSustainToggleOn);
        return () => this.sustainListeners.delete(listener);
    }

    private emitSustain() {
        const active = this.isSustainPedalDown || this.isSustainToggleOn;
        this.sustainListeners.forEach((listener) => listener(active));
    }

    public subscribeMetronomeBeat(listener: (beat: number, totalBeats: number) => void): () => void {
        this.beatListeners.add(listener);
        return () => this.beatListeners.delete(listener);
    }

    public getMetronomeConfig(): MetronomeConfig {
        return { ...this.metronomeConfig };
    }

    public setMetronome(partial: Partial<MetronomeConfig>) {
        const prev = this.metronomeConfig;
        this.metronomeConfig = { ...prev, ...partial };

        if (!this.metronomeConfig.enabled) {
            this.stopMetronomeTimer();
            return;
        }

        if (!prev.enabled || prev.bpm !== this.metronomeConfig.bpm || prev.beatsPerBar !== this.metronomeConfig.beatsPerBar) {
            this.restartMetronomeTimer();
        }
    }

    private ensureMetronomeSynth() {
        if (this.metronomeSynth) return;
        this.metronomeSynth = new Tone.MembraneSynth({
            pitchDecay: 0.008,
            octaves: 2,
            envelope: { attack: 0.001, decay: 0.06, sustain: 0, release: 0.03 }
        }).toDestination();
        this.metronomeSynth.volume.value = -10;
    }

    private stopMetronomeTimer() {
        if (this.metronomeTimer !== null) {
            window.clearInterval(this.metronomeTimer);
            this.metronomeTimer = null;
        }
        this.metronomeBeat = 0;
    }

    private restartMetronomeTimer() {
        this.stopMetronomeTimer();
        this.ensureMetronomeSynth();
        const intervalMs = Math.max(200, Math.round((60 / this.metronomeConfig.bpm) * 1000));

        const triggerBeat = () => {
            const currentBeat = this.metronomeBeat % this.metronomeConfig.beatsPerBar;
            const isAccent = currentBeat === 0;
            try {
                this.metronomeSynth?.triggerAttackRelease(isAccent ? 'C6' : 'G5', '32n', Tone.now(), isAccent ? 0.9 : 0.45);
            } catch {
                // Ignore if context is suspended
            }
            this.beatListeners.forEach((listener) => listener(currentBeat, this.metronomeConfig.beatsPerBar));
            this.metronomeBeat = (currentBeat + 1) % this.metronomeConfig.beatsPerBar;
        };

        triggerBeat();
        this.metronomeTimer = window.setInterval(triggerBeat, intervalMs);
    }

    /**
     * Generates a warm, realistic wooden room/plate/hall impulse response
     * with true stereo early reflections and progressive high-frequency air absorption.
     */
    private createImpulseBuffer(profile: Exclude<ImpulseProfile, 'none'>): AudioBuffer {
        const context = Tone.getContext().rawContext as BaseAudioContext;
        const seconds = profile === 'room' ? 0.55 : profile === 'plate' ? 1.1 : 1.75;
        const length = Math.max(1, Math.floor(context.sampleRate * seconds));
        const buffer = context.createBuffer(2, length, context.sampleRate);
        const decayCurve = profile === 'room' ? 4.2 : profile === 'plate' ? 2.4 : 2.6;
        const gain = profile === 'room' ? 0.2 : profile === 'plate' ? 0.16 : 0.13;

        const earlyTapMs = profile === 'room'
            ? [7, 13, 19, 27, 38]
            : profile === 'plate'
                ? [5, 11, 17, 29, 44]
                : [12, 23, 37, 54, 78];

        for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
            const data = buffer.getChannelData(channel);
            const stereoSkew = channel === 0 ? 0.96 : 1.04;
            let lpState = 0;

            for (let i = 0; i < length; i += 1) {
                const progress = i / length;
                const env = Math.pow(1 - progress, decayCurve);
                const white = Math.random() * 2 - 1;
                // Progressive low-pass damping (real wood rooms absorb highs faster than lows)
                const damping = Math.max(0.08, 0.58 * (1 - progress * 0.82));
                lpState += (white - lpState) * damping;
                data[i] = lpState * env * gain;
            }

            // Inject discrete stereo early reflections
            earlyTapMs.forEach((ms, idx) => {
                const sampleIdx = Math.floor((ms * stereoSkew * context.sampleRate) / 1000);
                if (sampleIdx < length) {
                    const sign = (idx + channel) % 2 === 0 ? 1 : -1;
                    data[sampleIdx] += sign * (0.26 / (idx + 1.2)) * gain;
                }
            });
        }

        return buffer;
    }

    private setImpulseProfile(profile: ImpulseProfile) {
        if (!this.convolver || profile === this.currentImpulseProfile) return;

        if (profile === 'none') {
            this.convolver.buffer = null;
            this.currentImpulseProfile = profile;
            return;
        }

        try {
            this.convolver.buffer = new Tone.ToneAudioBuffer(this.createImpulseBuffer(profile));
            this.currentImpulseProfile = profile;
        } catch (err) {
            console.warn('Could not create convolution impulse response', err);
            if (this.convolverGain) this.convolverGain.gain.value = 0;
        }
    }

    private ensureToneEffects() {
        if (this.reverb) return;

        this.analyser = new Tone.Analyser('fft', 256);
        this.limiter = new Tone.Limiter(-0.8).connect(this.analyser);
        this.analyser.toDestination();

        // Clean +7.6 dB master makeup gain stage before the soft limiter so headphones get full studio loudness without clipping
        this.masterMakeupGain = new Tone.Gain(2.4).connect(this.limiter);

        // Player-perspective Stereo Field (Bass slightly Left, Treble slightly Right)
        this.stereoMerge = new Tone.Merge().connect(this.masterMakeupGain);
        this.leftHighShelf = new Tone.Filter({ type: 'highshelf', frequency: 1400, gain: -2 });
        this.leftLowShelf = new Tone.Filter({ type: 'lowshelf', frequency: 320, gain: 2.2 }).connect(this.leftHighShelf);
        this.leftHighShelf.connect(this.stereoMerge, 0, 0);

        this.rightHighShelf = new Tone.Filter({ type: 'highshelf', frequency: 1200, gain: 2.4 });
        this.rightLowShelf = new Tone.Filter({ type: 'lowshelf', frequency: 320, gain: -2 }).connect(this.rightHighShelf);
        this.rightHighShelf.connect(this.stereoMerge, 0, 1);

        this.stereoSplit = new Tone.Split();
        this.stereoSplit.connect(this.leftLowShelf, 0, 0);
        this.stereoSplit.connect(this.rightLowShelf, 1, 0);

        this.reverb = new Tone.Reverb({
            decay: 2.9,
            preDelay: 0.06,
            wet: this.currentReverbWet
        }).connect(this.stereoSplit);

        this.delay = new Tone.FeedbackDelay({
            delayTime: '8n',
            feedback: 0.08,
            wet: 0
        }).connect(this.reverb);

        this.convolverGain = new Tone.Gain(0).connect(this.stereoSplit);
        this.convolver = new Tone.Convolver(this.createImpulseBuffer('room')).connect(this.convolverGain);
        this.convolver.normalize = true;
        this.delay.connect(this.convolver);

        this.widener = new Tone.StereoWidener(0.5).connect(this.delay);

        this.chorus = new Tone.Chorus({
            frequency: 0.35,
            delayTime: 2.8,
            depth: 0,
            wet: 0
        }).connect(this.widener);
        this.chorus.start();

        this.distortion = new Tone.Distortion({
            distortion: 0,
            wet: 0
        }).connect(this.chorus);

        this.eq = new Tone.EQ3({
            low: 0,
            mid: 1,
            high: 2
        }).connect(this.distortion);

        this.compressor = new Tone.Compressor({
            threshold: -18,
            ratio: 2.0,
            attack: 0.008,
            release: 0.25
        }).connect(this.eq);

        this.multibandCompressor = new Tone.MultibandCompressor({
            lowFrequency: 180,
            highFrequency: 2600,
            low: { threshold: -18, ratio: 1.35, attack: 0.012, release: 0.22 },
            mid: { threshold: -20, ratio: 1.3, attack: 0.008, release: 0.2 },
            high: { threshold: -18, ratio: 1.25, attack: 0.006, release: 0.16 }
        }).connect(this.compressor);

        this.filter = new Tone.Filter({
            type: 'lowpass',
            frequency: 16000,
            rolloff: -12
        }).connect(this.multibandCompressor);

        // --- Sympathetic String Resonance Layer ---
        this.resonanceGain = new Tone.Gain(0.06).connect(this.reverb);
        this.resonanceFilter = new Tone.Filter({ type: 'lowpass', frequency: 2100 }).connect(this.resonanceGain);
        this.resonanceSynth = new Tone.PolySynth(Tone.Synth, {
            oscillator: { type: 'sine' },
            envelope: { attack: 0.18, decay: 1.6, sustain: 0.12, release: 2.8 }
        }).connect(this.resonanceFilter);
        this.resonanceSynth.maxPolyphony = 12;

        this.applyAcousticLayers();
    }

    private applyAcousticLayers() {
        const { stereoPerspective, sympatheticResonance } = this.acoustics;

        // Stereo player perspective: 0 = mono-centered, 1 = wide concert grand perspective
        const tilt = stereoPerspective * 3.8;
        if (this.leftLowShelf) this.leftLowShelf.gain.value = tilt;
        if (this.leftHighShelf) this.leftHighShelf.gain.value = -tilt * 0.85;
        if (this.rightLowShelf) this.rightLowShelf.gain.value = -tilt * 0.85;
        if (this.rightHighShelf) this.rightHighShelf.gain.value = tilt * 1.05;

        if (this.resonanceGain) {
            this.resonanceGain.gain.value = sympatheticResonance * 0.12;
        }
    }

    private applyEffectProfile(sfConfig?: PianoSoundfont) {
        this.currentEqConfig = sfConfig?.eq ?? this.currentEqConfig;
        this.currentFilterFrequency = sfConfig?.filterFrequency ?? 20000;
        const filterPreset = this.availableFilterPresets.find((preset) => preset.id === this.currentFilterPresetId)
            ?? this.availableFilterPresets[0];

        const studioLow = this.studioMode ? 1.2 : 0;
        const studioMid = this.studioMode ? -0.4 : 0;
        const studioHigh = 0; // Never add blind high-shelf boost (prevents headphone hiss on sample banks!)

        if (this.eq) {
            this.eq.low.value = this.currentEqConfig.low + filterPreset.eq.low + studioLow + this.acoustics.userEq.low;
            this.eq.mid.value = this.currentEqConfig.mid + filterPreset.eq.mid + studioMid + this.acoustics.userEq.mid;
            this.eq.high.value = this.currentEqConfig.high + filterPreset.eq.high + studioHigh + this.acoustics.userEq.high;
        }

        // Combine soundfont ceiling, filter preset ceiling, and user Tone Brightness (1.2kHz..19kHz)
        const toneHz = 1200 * Math.pow(16, this.acoustics.toneBrightness);
        const studioCeiling = this.studioMode ? 16500 : 20000;
        this.baseCutoffFrequency = Math.min(this.currentFilterFrequency, filterPreset.filterFrequency, studioCeiling, toneHz);

        if (this.filter) {
            this.filter.frequency.value = this.baseCutoffFrequency;
        }

        if (this.compressor) {
            this.compressor.threshold.value = this.studioMode ? -18 : -16;
            this.compressor.ratio.value = this.studioMode ? 2.0 : 2.6;
            this.compressor.attack.value = this.studioMode ? 0.008 : 0.005;
            this.compressor.release.value = this.studioMode ? 0.28 : 0.22;
        }

        if (this.multibandCompressor) {
            const amount = Math.min(1, Math.max(0, filterPreset.multibandAmount ?? (this.studioMode ? 0.12 : 0)));
            this.multibandCompressor.low.threshold.value = -18 - amount * 6;
            this.multibandCompressor.mid.threshold.value = -20 - amount * 5;
            this.multibandCompressor.high.threshold.value = -18 - amount * 5;
            this.multibandCompressor.low.ratio.value = 1.2 + amount * 1.4;
            this.multibandCompressor.mid.ratio.value = 1.15 + amount * 1.2;
            this.multibandCompressor.high.ratio.value = 1.15 + amount * 1.1;
            this.multibandCompressor.low.release.value = 0.22 + amount * 0.1;
            this.multibandCompressor.mid.release.value = 0.16 + amount * 0.08;
            this.multibandCompressor.high.release.value = 0.12 + amount * 0.06;
        }

        if (this.distortion) {
            this.distortion.distortion = filterPreset.distortionAmount;
            this.distortion.wet.value = filterPreset.distortionWet;
        }

        if (this.chorus) {
            this.chorus.depth = filterPreset.chorusDepth;
            this.chorus.wet.value = filterPreset.chorusWet;
        }

        if (this.widener) {
            const width = filterPreset.width ?? 0.5;
            this.widener.width.value = Math.min(0.9, Math.max(0.2, this.studioMode ? width : Math.min(width, 0.6)));
        }

        if (this.delay) {
            this.delay.feedback.value = filterPreset.delayFeedback;
            this.delay.wet.value = filterPreset.delayWet;
        }

        const impulse = filterPreset.impulse ?? 'none';
        this.setImpulseProfile(impulse);

        if (this.convolverGain) {
            const wet = impulse === 'none' ? 0 : (filterPreset.convolverWet ?? 0);
            this.convolverGain.gain.value = Math.min(0.22, Math.max(0, wet * (this.studioMode ? 1.15 : 0.78)));
        }

        if (this.reverb) {
            const wet = this.currentReverbWet + filterPreset.reverbBoost + (this.studioMode ? 0.12 : 0);
            this.reverb.wet.value = Math.min(0.88, Math.max(0, wet));
        }

        this.currentVelocityCurve = filterPreset.velocityCurve ?? (this.studioMode ? 0.88 : 1);
        this.currentVelocityGain = filterPreset.velocityGain ?? (this.studioMode ? 0.98 : 1);
        this.currentHumanize = filterPreset.humanize ?? (this.studioMode ? 0.12 : 0.08);
        this.currentReleaseDelay = filterPreset.releaseDelay ?? (this.studioMode ? 0.1 : 0.08);
    }

    private async withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
        let timeoutId: number | undefined;
        const timeout = new Promise<never>((_, reject) => {
            timeoutId = window.setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs / 1000}s`)), timeoutMs);
        });

        try {
            return await Promise.race([promise, timeout]);
        } finally {
            if (timeoutId !== undefined) window.clearTimeout(timeoutId);
        }
    }

    private async fetchSoundfontBuffer(url: string, displayName: string) {
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 30000);

        try {
            const response = await fetch(url, { signal: controller.signal });
            if (!response.ok) {
                throw new Error(`Could not download ${displayName}: ${response.status} ${response.statusText}`);
            }
            return await this.withTimeout(response.arrayBuffer(), 30000, `${displayName} download`);
        } finally {
            window.clearTimeout(timeoutId);
        }
    }

    private async init(soundfontId: string) {
        const requestId = ++this.loadRequestCounter;
        const sfConfig = this.availableSoundfonts.find((s) => s.id === soundfontId) || this.availableSoundfonts[0];

        this.isLoaded = false;
        this.releaseAllNotes();
        this.emitLoading({ status: 'loading', label: sfConfig.name });

        this.ensureToneEffects();
        this.applyEffectProfile(sfConfig);

        try {
            if (sfConfig.spessaUrl) {
                const buffer = await this.fetchSoundfontBuffer(sfConfig.spessaUrl, sfConfig.name);
                if (requestId !== this.loadRequestCounter) return;
                await this.loadSpessaSoundfont(buffer, `remote-${sfConfig.id}`, sfConfig.name, sfConfig.spessaProgram ?? 0);
                this.currentSoundfont = sfConfig.id;
                this.emitLoading({ status: 'ready', label: sfConfig.name });
                return;
            }

            if (!sfConfig.baseUrl || !sfConfig.urls) {
                throw new Error(`Sampler soundfont "${sfConfig.name}" is missing sample URLs.`);
            }

            this.activeAudioBackend = 'sampler';
            const attackTime = sfConfig.attack ?? 0;
            const releaseTime = sfConfig.release ?? 1.2;

            if (this.sampler) {
                this.sampler.dispose();
                this.sampler = null;
            }

            let resolveSamplerLoad!: () => void;
            let rejectSamplerLoad!: (error: Error) => void;
            const samplerLoad = new Promise<void>((resolve, reject) => {
                resolveSamplerLoad = resolve;
                rejectSamplerLoad = reject;
            });

            const sampler = new Tone.Sampler({
                urls: sfConfig.urls,
                baseUrl: sfConfig.baseUrl,
                attack: attackTime,
                release: releaseTime,
                volume: this.currentVolume,
                onload: () => resolveSamplerLoad(),
                onerror: (error) => rejectSamplerLoad(error)
            });

            this.sampler = sampler;
            if (this.filter) sampler.connect(this.filter);

            await this.withTimeout(samplerLoad, 30000, `${sfConfig.name} sample load`);

            if (requestId !== this.loadRequestCounter) {
                sampler.dispose();
                return;
            }

            this.currentSoundfont = sfConfig.id;
            this.isLoaded = true;
            this.emitLoading({ status: 'ready', label: sfConfig.name });
        } catch (err) {
            if (requestId !== this.loadRequestCounter) return;
            const message = err instanceof Error ? err.message : 'Failed to load soundfont';
            this.emitLoading({ status: 'error', label: sfConfig.name, error: message });
            throw err;
        }
    }

    private getTransposedNote(note: string): string {
        if (this.currentTranspose === 0) return note;
        try {
            return Tone.Frequency(note).transpose(this.currentTranspose).toNote();
        } catch {
            return note;
        }
    }

    public playNote(note: string, velocity?: number) {
        if (!this.isLoaded) return;

        const inputVel = velocity ?? this.baseVelocity;
        const finalNote = this.getTransposedNote(note);
        const humanize = Math.min(0.2, Math.max(0, this.currentHumanize));
        const humanVelocity = inputVel * (1 - humanize * 0.5 + Math.random() * humanize);
        const shapedVelocity = Math.pow(humanVelocity, this.currentVelocityCurve) * this.currentVelocityGain;
        const expressiveVelocity = Math.min(1, Math.max(0.05, shapedVelocity));
        const now = Tone.now();

        if (this.sustainedNotes.has(finalNote)) {
            this.sustainedNotes.delete(finalNote);
        }

        // Dynamic velocity-sensitive brightness (soft touch = warmer, hard strike = brighter harmonics)
        if (this.filter) {
            const velFactor = 0.52 + expressiveVelocity * 0.55;
            const dynamicHz = Math.max(600, Math.min(20000, this.baseCutoffFrequency * velFactor));
            this.filter.frequency.cancelScheduledValues(now);
            this.filter.frequency.setValueAtTime(dynamicHz, now);
            this.filter.frequency.exponentialRampToValueAtTime(
                Math.max(500, this.baseCutoffFrequency * 0.85),
                now + 0.55
            );
        }

        // Hammer noise removed permanently so no typing-like "tec tec" sound ever plays over the piano.

        // Sympathetic string resonance (only when explicitly enabled by user; octave-only so it never clashes harmonically)
        if (this.resonanceSynth && this.acoustics.sympatheticResonance > 0.04) {
            const sustainBoost = (this.isSustainPedalDown || this.isSustainToggleOn) ? 1.0 : 0.25;
            try {
                const octaveUp = Tone.Frequency(finalNote).transpose(12).toNote();
                this.resonanceSynth.triggerAttackRelease(
                    octaveUp,
                    sustainBoost > 0.5 ? '2n' : '4n',
                    now + 0.02,
                    expressiveVelocity * 0.14 * sustainBoost
                );
            } catch {
                // ignore out-of-range harmonic
            }
        }

        if (this.activeAudioBackend === 'spessa' && this.spessaSynth) {
            const midiNote = Math.round(Tone.Frequency(finalNote).toMidi());
            this.spessaSynth.noteOn(0, midiNote, Math.round(expressiveVelocity * 127));
        } else if (this.sampler) {
            this.sampler.triggerAttack(finalNote, now, expressiveVelocity);
        }
    }

    public releaseNote(note: string) {
        if (!this.isLoaded) return;

        const finalNote = this.getTransposedNote(note);

        if (this.isSustainPedalDown || this.isSustainToggleOn) {
            this.sustainedNotes.add(finalNote);
        } else {
            if (this.activeAudioBackend === 'spessa' && this.spessaSynth) {
                const midiNote = Math.round(Tone.Frequency(finalNote).toMidi());
                this.spessaSynth.noteOff(0, midiNote);
            } else if (this.sampler) {
                this.sampler.triggerRelease(finalNote, Tone.now() + this.currentReleaseDelay);
            }
            this.sustainedNotes.delete(finalNote);
        }
    }

    public setBaseVelocity(vel: number) {
        this.baseVelocity = Math.min(1, Math.max(0.2, vel));
    }

    public setReverb(wet: number) {
        this.currentReverbWet = wet;
        this.applyEffectProfile();
    }

    public setStudioMode(enabled: boolean) {
        this.studioMode = enabled;
        this.applyEffectProfile();
    }

    public setFilterPreset(filterPresetId: string) {
        const preset = this.availableFilterPresets.find((item) => item.id === filterPresetId);
        if (!preset) return;
        this.currentFilterPresetId = preset.id;
        this.applyEffectProfile();
    }

    public setVolume(vol: number) {
        this.currentVolume = vol;
        if (this.sampler) this.sampler.volume.value = vol;
        if (this.spessaMasterGain) {
            this.spessaMasterGain.gain.value = Math.pow(10, vol / 20);
        }
    }

    public setTranspose(semitones: number) {
        this.currentTranspose = semitones;
    }

    public setSustainPedal(isDown: boolean) {
        if (this.isSustainPedalDown === isDown) return;
        this.isSustainPedalDown = isDown;
        this.emitSustain();
        this.checkSustainRelease();
    }

    public setSustainToggle(isOn: boolean) {
        if (this.isSustainToggleOn === isOn) return;
        this.isSustainToggleOn = isOn;
        this.emitSustain();
        this.checkSustainRelease();
    }

    private checkSustainRelease() {
        const isSustainActive = this.isSustainPedalDown || this.isSustainToggleOn;
        if (!isSustainActive) {
            this.sustainedNotes.forEach((noteToRelease) => {
                if (this.activeAudioBackend === 'spessa' && this.spessaSynth) {
                    const midiNote = Math.round(Tone.Frequency(noteToRelease).toMidi());
                    this.spessaSynth.noteOff(0, midiNote);
                } else if (this.sampler) {
                    this.sampler.triggerRelease(noteToRelease, Tone.now() + this.currentReleaseDelay);
                }
            });
            this.sustainedNotes.clear();
        }
    }

    public releaseAllNotes() {
        if (this.sampler) this.sampler.releaseAll(Tone.now());
        if (this.resonanceSynth) this.resonanceSynth.releaseAll(Tone.now());
        if (this.spessaSynth) this.spessaSynth.stopAll();
        this.sustainedNotes.clear();
    }

    public async loadSoundfont(soundfontId: string, force = false) {
        if (!force && this.isLoaded && this.currentSoundfont === soundfontId) return;
        try {
            await this.init(soundfontId);
        } catch (err) {
            if (soundfontId !== 'freepats-upright-kw') {
                console.warn(`Fallback to local FreePats Upright after "${soundfontId}" failed:`, err);
                await this.init('freepats-upright-kw');
                throw err;
            }
            throw err;
        }
    }

    public async startAudioContext() {
        try {
            await this.withTimeout(Tone.start(), 5000, 'Audio context start');
        } catch (err) {
            console.warn('Audio context did not start immediately', err);
        }

        if (this.spessaContext && this.spessaContext.state !== 'running') {
            await this.withTimeout(this.spessaContext.resume(), 5000, 'SpessaSynth audio context resume');
        }
    }

    private async ensureSpessaSynth() {
        this.ensureToneEffects();

        if (!this.spessaContext) {
            const AudioContextConstructor = window.AudioContext || (window as BrowserAudioWindow).webkitAudioContext;
            if (!AudioContextConstructor) {
                throw new Error('Web Audio API is not supported in this browser.');
            }
            const toneRawContext = Tone.getContext().rawContext;
            this.spessaContext = toneRawContext instanceof AudioContextConstructor
                ? toneRawContext
                : new AudioContextConstructor();
            this.spessaMasterGain = this.spessaContext.createGain();
            this.spessaMasterGain.gain.value = Math.pow(10, this.currentVolume / 20);
        }

        if (!this.spessaConnectedToEffects && this.spessaMasterGain && this.filter) {
            Tone.connect(this.spessaMasterGain, this.filter);
            this.spessaConnectedToEffects = true;
        }

        if (this.spessaContext.state !== 'running') {
            try {
                await this.withTimeout(this.spessaContext.resume(), 5000, 'SpessaSynth audio context resume');
            } catch (err) {
                console.warn('SpessaSynth audio context did not resume immediately', err);
            }
        }

        if (!this.spessaSynth) {
            await this.withTimeout(
                this.spessaContext.audioWorklet.addModule('/spessasynth_processor.min.js'),
                15000,
                'SpessaSynth worklet load'
            );
            this.spessaSynth = new WorkletSynthesizer(this.spessaContext);
            this.spessaSynth.disconnect();
            this.spessaSynth.connect(this.spessaMasterGain!);
        }
    }

    private async loadSpessaSoundfont(buffer: ArrayBuffer, bankId: string, displayName: string, program = 0) {
        await this.ensureSpessaSynth();

        if (this.currentSpessaBankId && this.currentSpessaBankId !== bankId) {
            try {
                await this.spessaSynth!.soundBankManager.deleteSoundBank(this.currentSpessaBankId);
            } catch (err) {
                console.warn('Could not unload previous SpessaSynth bank', err);
            }
        }

        if (this.currentSpessaBankId !== bankId) {
            await this.withTimeout(
                this.spessaSynth!.soundBankManager.addSoundBank(buffer, bankId),
                30000,
                `${displayName} SpessaSynth import`
            );
            this.currentSpessaBankId = bankId;
        }

        const priorityOrder = this.spessaSynth!.soundBankManager.priorityOrder.filter((id) => id !== bankId);
        this.spessaSynth!.soundBankManager.priorityOrder = [bankId, ...priorityOrder];

        await this.withTimeout(this.spessaSynth!.isReady, 30000, `${displayName} SpessaSynth ready`);
        this.spessaSynth!.programChange(0, program);
        this.spessaSynth!.stopAll(true);

        if (this.sampler) {
            this.sampler.dispose();
            this.sampler = null;
        }

        this.activeAudioBackend = 'spessa';
        this.isLoaded = true;
    }

    public async loadCustomSoundfont(buffer: ArrayBuffer, name: string) {
        this.emitLoading({ status: 'loading', label: name });
        try {
            const bankId = `custom-${name.replace(/[^a-z0-9.-]+/gi, '-')}`;
            await this.loadSpessaSoundfont(buffer, bankId, `Custom Soundfont ${name}`);
            this.currentSoundfont = `custom-sf2-${name}`;
            this.emitLoading({ status: 'ready', label: name });
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Failed to load custom soundfont';
            this.emitLoading({ status: 'error', label: name, error: message });
            throw err;
        }
    }
}

export const audioEngine = new PianoAudioEngine();
