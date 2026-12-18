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
    private eq: Tone.EQ3 | null = null;
    private warmBodyFilter: Tone.Filter | null = null;
    private compressor: Tone.Compressor | null = null;
    private filter: Tone.Filter | null = null;
    private dryGain: Tone.Gain | null = null;
    private reverbHighpass: Tone.Filter | null = null;
    private reverbLowpass: Tone.Filter | null = null;
    private hallConvolver: Tone.Convolver | null = null;
    private reverbReturnGain: Tone.Gain | null = null;
    private masterMakeupGain: Tone.Gain | null = null;
    private limiter: Tone.Limiter | null = null;
    private effectsInitialized = false;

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
     * Generates a silky, zero-hiss wooden concert-hall impulse response with
     * 2-pole progressive high-frequency air absorption, smooth pre-delay, and decorrelated stereo early reflections.
     */
    private createImpulseBuffer(profile: Exclude<ImpulseProfile, 'none'>): AudioBuffer {
        const context = Tone.getContext().rawContext as BaseAudioContext;
        const seconds = profile === 'room' ? 1.55 : profile === 'plate' ? 2.2 : 2.85;
        const length = Math.max(1, Math.floor(context.sampleRate * seconds));
        const buffer = context.createBuffer(2, length, context.sampleRate);
        const decayCurve = profile === 'room' ? 3.4 : profile === 'plate' ? 2.5 : 2.3;
        const preDelaySamples = Math.floor((profile === 'room' ? 0.014 : 0.028) * context.sampleRate);
        const gain = profile === 'room' ? 0.32 : profile === 'plate' ? 0.28 : 0.26;

        const earlyTapMs = profile === 'room'
            ? [11, 19, 29, 41, 56]
            : profile === 'plate'
                ? [9, 17, 27, 43, 62]
                : [16, 29, 44, 65, 89];

        for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
            const data = buffer.getChannelData(channel);
            const stereoSkew = channel === 0 ? 0.94 : 1.06;
            let lp1 = 0;
            let lp2 = 0;

            for (let i = preDelaySamples; i < length; i += 1) {
                const progress = (i - preDelaySamples) / Math.max(1, length - preDelaySamples);
                // Smooth attack fade-in over first 25ms so the reverb blooms organically without a click
                const attackFade = Math.min(1, (i - preDelaySamples) / Math.max(1, context.sampleRate * 0.025));
                const env = Math.pow(1 - progress, decayCurve) * attackFade;
                const white = Math.random() * 2 - 1;
                // 2-pole progressive low-pass damping: removes harsh white-noise hiss while keeping warm wooden bloom!
                const alpha = Math.max(0.035, 0.24 * (1 - progress * 0.85));
                lp1 += (white - lp1) * alpha;
                lp2 += (lp1 - lp2) * alpha;
                data[i] = lp2 * env * gain;
            }

            // Soft, warm stereo early reflections (filtered by neighboring samples so zero metallic ping)
            earlyTapMs.forEach((ms, idx) => {
                const sampleIdx = Math.floor((ms * stereoSkew * context.sampleRate) / 1000);
                if (sampleIdx + 2 < length) {
                    const sign = (idx + channel) % 2 === 0 ? 1 : -1;
                    const amp = sign * (0.14 / (idx + 1.4)) * gain;
                    data[sampleIdx] += amp * 0.5;
                    data[sampleIdx + 1] += amp;
                    data[sampleIdx + 2] += amp * 0.5;
                }
            });
        }

        return buffer;
    }

    private setImpulseProfile(profile: ImpulseProfile) {
        if (!this.hallConvolver || profile === this.currentImpulseProfile) return;
        const resolved = profile === 'none' ? 'hall' : profile;

        try {
            this.hallConvolver.buffer = new Tone.ToneAudioBuffer(this.createImpulseBuffer(resolved));
            this.currentImpulseProfile = resolved;
        } catch (err) {
            console.warn('Could not create concert hall impulse response', err);
        }
    }

    private ensureToneEffects() {
        if (this.effectsInitialized) return;
        this.effectsInitialized = true;

        // Clean, transparent YouTube/studio mastering bus (NO white-noise Tone.Reverb, NO MultibandCompressor, NO Distortion!)
        this.analyser = new Tone.Analyser('fft', 256);
        this.limiter = new Tone.Limiter(-0.8).connect(this.analyser);
        this.analyser.toDestination();

        // Clean +3.8 dB master makeup gain (keeps big chords well below limiter threshold -> zero crackle/clipping!)
        this.masterMakeupGain = new Tone.Gain(1.55).connect(this.limiter);

        // Single gentle bus-glue compressor (keeps piano attack crisp & dynamic!)
        this.compressor = new Tone.Compressor({
            threshold: -14,
            ratio: 1.8,
            attack: 0.012,
            release: 0.26
        }).connect(this.masterMakeupGain);

        // Player-perspective Stereo Field (subtle Bass Left, Treble Right)
        this.stereoMerge = new Tone.Merge().connect(this.compressor);
        this.leftHighShelf = new Tone.Filter({ type: 'highshelf', frequency: 1600, gain: -1.5 });
        this.leftLowShelf = new Tone.Filter({ type: 'lowshelf', frequency: 300, gain: 1.6 }).connect(this.leftHighShelf);
        this.leftHighShelf.connect(this.stereoMerge, 0, 0);

        this.rightHighShelf = new Tone.Filter({ type: 'highshelf', frequency: 1400, gain: 1.6 });
        this.rightLowShelf = new Tone.Filter({ type: 'lowshelf', frequency: 300, gain: -1.5 }).connect(this.rightHighShelf);
        this.rightHighShelf.connect(this.stereoMerge, 0, 1);

        this.stereoSplit = new Tone.Split();
        this.stereoSplit.connect(this.leftLowShelf, 0, 0);
        this.stereoSplit.connect(this.rightLowShelf, 1, 0);

        // --- Parallel Path 1: Direct Dry Signal (crystal clear, zero phase smear) ---
        this.dryGain = new Tone.Gain(1.0).connect(this.stereoSplit);

        // --- Parallel Path 2: Silky Band-Limited Concert Hall Reverb (140 Hz - 3.0 kHz = ZERO HISS!) ---
        this.reverbReturnGain = new Tone.Gain(this.currentReverbWet * 0.72).connect(this.stereoSplit);
        this.hallConvolver = new Tone.Convolver(this.createImpulseBuffer('hall')).connect(this.reverbReturnGain);
        this.hallConvolver.normalize = false;
        this.currentImpulseProfile = 'hall';
        this.reverbLowpass = new Tone.Filter({ type: 'lowpass', frequency: 3000, rolloff: -24 }).connect(this.hallConvolver);
        this.reverbHighpass = new Tone.Filter({ type: 'highpass', frequency: 140, rolloff: -12 }).connect(this.reverbLowpass);

        // --- Input Tone Shaping: Velocity-Sensitive Lowpass -> Warm Wooden Body (+1.8 dB @ 240Hz) -> 3-Band Musical EQ ---
        this.eq = new Tone.EQ3({
            low: 0,
            mid: 0,
            high: 0
        });
        this.eq.connect(this.dryGain);
        this.eq.connect(this.reverbHighpass);

        this.warmBodyFilter = new Tone.Filter({
            type: 'peaking',
            frequency: 240,
            Q: 0.8,
            gain: 1.8
        }).connect(this.eq);

        this.filter = new Tone.Filter({
            type: 'lowpass',
            frequency: 14500,
            rolloff: -12
        }).connect(this.warmBodyFilter);

        // --- Subtle Sympathetic String Resonance Layer (warm lowpassed sine into hall reverb) ---
        this.resonanceGain = new Tone.Gain(0.05).connect(this.reverbHighpass);
        this.resonanceFilter = new Tone.Filter({ type: 'lowpass', frequency: 1400 }).connect(this.resonanceGain);
        this.resonanceSynth = new Tone.PolySynth(Tone.Synth, {
            oscillator: { type: 'sine' },
            envelope: { attack: 0.22, decay: 1.8, sustain: 0.1, release: 3.0 }
        }).connect(this.resonanceFilter);
        this.resonanceSynth.maxPolyphony = 10;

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
            this.compressor.threshold.value = this.studioMode ? -14 : -12;
            this.compressor.ratio.value = this.studioMode ? 1.8 : 2.2;
            this.compressor.attack.value = 0.012;
            this.compressor.release.value = 0.26;
        }

        if (this.warmBodyFilter) {
            this.warmBodyFilter.gain.value = this.studioMode ? 1.8 : 0.8;
        }

        const impulse = filterPreset.impulse && filterPreset.impulse !== 'none' ? filterPreset.impulse : 'hall';
        this.setImpulseProfile(impulse);

        if (this.reverbReturnGain) {
            const wet = Math.min(1.0, Math.max(0, this.currentReverbWet + filterPreset.reverbBoost));
            // Smooth musical send level (fills headphones richly with zero white-noise hiss or limiter overload!)
            this.reverbReturnGain.gain.value = wet * 0.72;
        }

        if (this.reverbLowpass) {
            // Keep reverb tail silky and warm (1.8 kHz - 3.4 kHz depending on toneBrightness)
            this.reverbLowpass.frequency.value = 1800 + this.acoustics.toneBrightness * 1600;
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
        // 1. Check permanent browser Cache API first (instant load after 1st download!)
        try {
            if (typeof caches !== 'undefined') {
                const cache = await caches.open('vp-sf2-cache-v1');
                const cached = await cache.match(url);
                if (cached && cached.ok) {
                    this.emitLoading({ status: 'loading', label: `${displayName} (cache local)` });
                    return await cached.arrayBuffer();
                }
            }
        } catch {
            // Cache API unavailable (e.g. private mode), proceed with network fetch
        }

        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 90000);

        try {
            const response = await fetch(url, { signal: controller.signal });
            if (!response.ok) {
                throw new Error(`Could not download ${displayName}: ${response.status} ${response.statusText}`);
            }

            const totalBytes = Number(response.headers.get('content-length') || 0);
            let arrayBuffer: ArrayBuffer;

            if (response.body && totalBytes > 0) {
                const reader = response.body.getReader();
                const chunks: Uint8Array[] = [];
                let received = 0;
                let lastPct = -1;
                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    if (value) {
                        chunks.push(value);
                        received += value.byteLength;
                        const pct = Math.min(99, Math.round((received / totalBytes) * 100));
                        if (pct !== lastPct && (pct % 5 === 0 || pct >= 95)) {
                            lastPct = pct;
                            const mbDone = (received / 1048576).toFixed(1);
                            const mbTot = (totalBytes / 1048576).toFixed(1);
                            this.emitLoading({ status: 'loading', label: `${displayName} (${mbDone}/${mbTot} MB)` });
                        }
                    }
                }
                const merged = new Uint8Array(received);
                let offset = 0;
                for (const c of chunks) {
                    merged.set(c, offset);
                    offset += c.byteLength;
                }
                arrayBuffer = merged.buffer;
            } else {
                arrayBuffer = await this.withTimeout(response.arrayBuffer(), 90000, `${displayName} download`);
            }

            // Save to browser Cache API for instant loading on future visits
            try {
                if (typeof caches !== 'undefined') {
                    const cache = await caches.open('vp-sf2-cache-v1');
                    await cache.put(url, new Response(arrayBuffer.slice(0), { headers: { 'Content-Type': 'application/octet-stream' } }));
                }
            } catch {
                // ignore cache quota errors
            }

            return arrayBuffer;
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

        // Smooth velocity-sensitive brightness (gentle glide instead of instant jump -> eliminates BiquadFilter zipper clicks!)
        if (this.filter) {
            const velFactor = 0.65 + expressiveVelocity * 0.4;
            const dynamicHz = Math.max(800, Math.min(18000, this.baseCutoffFrequency * velFactor));
            this.filter.frequency.cancelScheduledValues(now);
            this.filter.frequency.setTargetAtTime(dynamicHz, now, 0.018);
            this.filter.frequency.setTargetAtTime(
                Math.max(650, this.baseCutoffFrequency * 0.88),
                now + 0.12,
                0.28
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
            // Tone.js uses standardized-audio-context: unwrap _nativeContext so SpessaSynth shares the EXACT same AudioContext!
            const rawCtx = Tone.getContext().rawContext as AudioContext & { _nativeContext?: AudioContext };
            const nativeToneCtx = rawCtx?._nativeContext ?? rawCtx;
            this.spessaContext = nativeToneCtx instanceof AudioContextConstructor
                ? nativeToneCtx
                : new AudioContextConstructor();
            this.spessaMasterGain = this.spessaContext.createGain();
            this.spessaMasterGain.gain.value = Math.pow(10, this.currentVolume / 20);
        }

        if (!this.spessaConnectedToEffects && this.spessaMasterGain) {
            let connectedToTone = false;
            if (this.filter) {
                try {
                    // Unwrap Tone.Filter's underlying native WebAudio node so native GainNode connects into the full DSP chain!
                    const filterInput = (this.filter as unknown as { input?: { _nativeAudioNode?: AudioNode; _gainNode?: { _nativeAudioNode?: AudioNode } } }).input;
                    const nativeTarget =
                        filterInput?._nativeAudioNode ??
                        filterInput?._gainNode?._nativeAudioNode ??
                        (filterInput as unknown as AudioNode | undefined);

                    if (nativeTarget && typeof this.spessaMasterGain.connect === 'function') {
                        this.spessaMasterGain.connect(nativeTarget);
                        connectedToTone = true;
                    } else {
                        Tone.connect(this.spessaMasterGain, this.filter);
                        connectedToTone = true;
                    }
                } catch (err) {
                    console.warn('SpessaSynth -> Tone.Filter direct native connect failed, falling back:', err);
                }
            }
            if (!connectedToTone) {
                this.spessaMasterGain.connect(this.spessaContext.destination);
            }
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
            try {
                this.spessaSynth.disconnect();
            } catch {
                // ignore if not connected yet
            }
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
