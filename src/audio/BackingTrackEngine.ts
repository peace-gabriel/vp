import * as Tone from 'tone';

export type BackingTrackSource =
    | { kind: 'none' }
    | { kind: 'preset-url'; id: string; name: string; url: string; durationSec: number }
    | { kind: 'builtin-violin'; name: string }
    | { kind: 'file'; name: string; url: string; durationSec: number };

export const PRESET_AUDIO_TRACKS = [
    {
        id: 'experience-violin',
        name: 'Experience — Violino',
        url: '/tracks/experience-violin.mp3',
        durationSec: 247
    }
] as const;

type ViolinNoteEvent = {
    beat: number;
    note: string;
    durationBeats: number;
    velocity: number;
};

/**
 * Original neoclassical violin duet phrase (F# minor / A major feel, 100% original royalty-free)
 * designed to accompany a steady piano ostinato pattern like [ep] u [tp] u / [wo] u [to] u.
 */
const BUILTIN_VIOLIN_PHRASE: ViolinNoteEvent[] = [
    // Phrase 1 (bars 1-4)
    { beat: 0, note: 'A4', durationBeats: 3.5, velocity: 0.62 },
    { beat: 4, note: 'B4', durationBeats: 1.8, velocity: 0.68 },
    { beat: 6, note: 'C5', durationBeats: 1.8, velocity: 0.72 },
    { beat: 8, note: 'E5', durationBeats: 3.6, velocity: 0.78 },
    { beat: 12, note: 'D5', durationBeats: 1.8, velocity: 0.7 },
    { beat: 14, note: 'C5', durationBeats: 1.8, velocity: 0.65 },
    // Phrase 2 (bars 5-8)
    { beat: 16, note: 'B4', durationBeats: 3.5, velocity: 0.66 },
    { beat: 20, note: 'G4', durationBeats: 1.8, velocity: 0.62 },
    { beat: 22, note: 'A4', durationBeats: 1.8, velocity: 0.7 },
    { beat: 24, note: 'E5', durationBeats: 2.8, velocity: 0.82 },
    { beat: 27, note: 'G5', durationBeats: 1.0, velocity: 0.85 },
    { beat: 28, note: 'F5', durationBeats: 1.8, velocity: 0.78 },
    { beat: 30, note: 'E5', durationBeats: 1.8, velocity: 0.72 }
];
const PHRASE_LENGTH_BEATS = 32;

class BackingTrackEngine {
    private audioEl: HTMLAudioElement | null = null;
    private objectUrl: string | null = null;
    private source: BackingTrackSource = {
        kind: 'preset-url',
        ...PRESET_AUDIO_TRACKS[0]
    };
    private volume = 0.78; // 0..1
    private offsetSec = 0; // Positive = audio starts later; Negative = audio starts earlier into track
    private playbackRate = 1.0;

    // Built-in expressive violin synth (Tone.js)
    private violinSynth: Tone.MonoSynth | null = null;
    private violinVibrato: Tone.Vibrato | null = null;
    private violinReverb: Tone.Reverb | null = null;
    private violinGain: Tone.Gain | null = null;
    private violinTimers: number[] = [];
    private isPlayingBuiltin = false;

    public getSource(): BackingTrackSource {
        return this.source;
    }

    public getVolume(): number {
        return this.volume;
    }

    public getOffsetSec(): number {
        return this.offsetSec;
    }

    public getPlaybackRate(): number {
        return this.playbackRate;
    }

    /**
     * Returns the exact sheet-space time (in seconds) locked to the real HTMLAudioElement clock
     * when playing an MP3/WAV track, preventing any drift between audio and Pacemaker.
     */
    public getAudioSheetTimeSec(): number | null {
        if ((this.source.kind === 'file' || this.source.kind === 'preset-url') && this.audioEl && !this.audioEl.paused) {
            return this.audioEl.currentTime + this.offsetSec;
        }
        return null;
    }

    public setVolume(vol: number) {
        this.volume = Math.max(0, Math.min(1, vol));
        if (this.audioEl) {
            this.audioEl.volume = this.volume;
        }
        if (this.violinGain) {
            this.violinGain.gain.value = this.volume * 0.42;
        }
    }

    public setOffsetSec(sec: number) {
        this.offsetSec = Math.max(-60, Math.min(120, sec));
    }

    public setPlaybackRate(rate: number) {
        this.playbackRate = Math.max(0.5, Math.min(1.5, rate));
        if (this.audioEl) {
            this.audioEl.playbackRate = this.playbackRate;
        }
    }

    public selectNone(): BackingTrackSource {
        this.stop();
        this.source = { kind: 'none' };
        return this.source;
    }

    public selectBuiltinViolin(): BackingTrackSource {
        this.stop();
        this.source = { kind: 'builtin-violin', name: 'Violino Neoclássico (Teste)' };
        return this.source;
    }

    public selectPresetUrl(presetId: string): BackingTrackSource {
        this.stop();
        const found = PRESET_AUDIO_TRACKS.find((p) => p.id === presetId) ?? PRESET_AUDIO_TRACKS[0];
        if (!this.audioEl || !this.audioEl.src.endsWith(found.url)) {
            const el = new Audio(found.url);
            el.preload = 'auto';
            el.volume = this.volume;
            el.playbackRate = this.playbackRate;
            this.audioEl = el;
        }
        this.source = { kind: 'preset-url', ...found };
        return this.source;
    }

    public async loadAudioFile(file: File): Promise<BackingTrackSource> {
        this.stop();
        if (this.objectUrl) {
            URL.revokeObjectURL(this.objectUrl);
            this.objectUrl = null;
        }

        const url = URL.createObjectURL(file);
        this.objectUrl = url;

        const el = new Audio(url);
        el.preload = 'auto';
        el.volume = this.volume;
        el.playbackRate = this.playbackRate;

        const durationSec = await new Promise<number>((resolve, reject) => {
            const onLoaded = () => {
                cleanup();
                resolve(Number.isFinite(el.duration) ? el.duration : 0);
            };
            const onErr = () => {
                cleanup();
                reject(new Error('Não foi possível decodificar este arquivo de áudio.'));
            };
            const cleanup = () => {
                el.removeEventListener('loadedmetadata', onLoaded);
                el.removeEventListener('error', onErr);
            };
            el.addEventListener('loadedmetadata', onLoaded);
            el.addEventListener('error', onErr);
            el.load();
        });

        this.audioEl = el;
        this.source = {
            kind: 'file',
            name: file.name.replace(/\.[^.]+$/, ''),
            url,
            durationSec
        };
        return this.source;
    }

    private ensureViolinSynth() {
        if (this.violinSynth) return;

        this.violinGain = new Tone.Gain(this.volume * 0.42).toDestination();
        this.violinReverb = new Tone.Reverb({ decay: 2.6, wet: 0.42 }).connect(this.violinGain);
        this.violinVibrato = new Tone.Vibrato({ frequency: 5.2, depth: 0.14 }).connect(this.violinReverb);
        this.violinSynth = new Tone.MonoSynth({
            oscillator: { type: 'sawtooth' },
            filter: { Q: 2.2, type: 'lowpass', rolloff: -24 },
            envelope: { attack: 0.24, decay: 0.2, sustain: 0.72, release: 0.65 },
            filterEnvelope: {
                attack: 0.28,
                decay: 0.3,
                sustain: 0.55,
                release: 0.6,
                baseFrequency: 420,
                octaves: 2.4
            }
        }).connect(this.violinVibrato);
    }

    public start(fromSheetSec: number, bpm: number, transpose = 0) {
        this.stop();

        if (this.source.kind === 'none') return;

        if (this.source.kind === 'preset-url') {
            if (!this.audioEl || !this.audioEl.src.endsWith(this.source.url)) {
                const el = new Audio(this.source.url);
                el.preload = 'auto';
                el.volume = this.volume;
                el.playbackRate = this.playbackRate;
                this.audioEl = el;
            }
        }

        if ((this.source.kind === 'file' || this.source.kind === 'preset-url') && this.audioEl) {
            const el = this.audioEl;
            const targetAudioSec = fromSheetSec - this.offsetSec;
            el.volume = this.volume;
            el.playbackRate = this.playbackRate;

            const seekAndPlay = (sec: number) => {
                const apply = () => {
                    const safeSec = Number.isFinite(el.duration) && el.duration > 0
                        ? Math.min(el.duration - 0.05, Math.max(0, sec))
                        : Math.max(0, sec);
                    try {
                        el.currentTime = safeSec;
                    } catch {
                        // ignore
                    }
                    el.playbackRate = this.playbackRate;
                    void el.play().catch((err) => console.warn('Audio play blocked:', err));
                };

                if (el.readyState >= 1) {
                    apply();
                } else {
                    const onReady = () => {
                        el.removeEventListener('loadedmetadata', onReady);
                        apply();
                    };
                    el.addEventListener('loadedmetadata', onReady);
                    el.load();
                }
            };

            if (targetAudioSec >= 0) {
                seekAndPlay(targetAudioSec);
            } else {
                // Delay start until sheet reaches offsetSec (scaled by playbackRate)
                const delayMs = Math.round((Math.abs(targetAudioSec) / this.playbackRate) * 1000);
                const id = window.setTimeout(() => {
                    seekAndPlay(0);
                }, delayMs);
                this.violinTimers.push(id);
            }
            return;
        }

        if (this.source.kind === 'builtin-violin') {
            this.ensureViolinSynth();
            this.isPlayingBuiltin = true;
            const secPerBeat = 60 / Math.max(30, bpm);
            const startBeat = Math.max(0, (fromSheetSec - this.offsetSec) / secPerBeat);

            const scheduleLoop = (loopIndex: number) => {
                if (!this.isPlayingBuiltin) return;
                const loopBaseBeat = loopIndex * PHRASE_LENGTH_BEATS;

                BUILTIN_VIOLIN_PHRASE.forEach((evt) => {
                    const absBeat = loopBaseBeat + evt.beat;
                    if (absBeat < startBeat - 0.1) return;
                    const delayMs = Math.max(0, Math.round((absBeat - startBeat) * secPerBeat * 1000));
                    const durSec = Math.max(0.25, evt.durationBeats * secPerBeat);

                    const id = window.setTimeout(() => {
                        if (!this.isPlayingBuiltin || !this.violinSynth) return;
                        try {
                            const noteName = transpose !== 0
                                ? Tone.Frequency(evt.note).transpose(transpose).toNote()
                                : evt.note;
                            this.violinSynth.triggerAttackRelease(noteName, durSec, Tone.now(), evt.velocity);
                        } catch {
                            // ignore
                        }
                    }, delayMs);
                    this.violinTimers.push(id);
                });

                // Schedule next loop seamlessly
                const nextLoopBeat = (loopIndex + 1) * PHRASE_LENGTH_BEATS;
                const nextLoopMs = Math.max(200, Math.round((nextLoopBeat - startBeat) * secPerBeat * 1000));
                const loopTimer = window.setTimeout(() => scheduleLoop(loopIndex + 1), nextLoopMs);
                this.violinTimers.push(loopTimer);
            };

            const initialLoop = Math.floor(startBeat / PHRASE_LENGTH_BEATS);
            scheduleLoop(initialLoop);
        }
    }

    public stop() {
        this.isPlayingBuiltin = false;
        this.violinTimers.forEach((id) => window.clearTimeout(id));
        this.violinTimers = [];

        if (this.audioEl) {
            this.audioEl.pause();
        }
        if (this.violinSynth) {
            try {
                this.violinSynth.triggerRelease(Tone.now());
            } catch {
                // ignore
            }
        }
    }
}

export const backingTrackEngine = new BackingTrackEngine();
