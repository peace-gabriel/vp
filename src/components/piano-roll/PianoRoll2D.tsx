import React, { useMemo, useRef, useState } from 'react';
import { getAllNotes, NOTE_TO_PC_KEY } from '../../utils/keyMap';
import { useAudioAnalyser2D, type AudioBands2D } from '../../hooks/useAudioAnalyser2D';
import type { PlayedNote } from '../canvas/NoteColumns';
import type { TrainerNote } from '../../music/sheetParser';
import type { TrainerMode } from '../../hooks/useTrainer';
import type { KeyLabelMode, VjMode } from '../ui/Overlay';

interface PianoRoll2DProps {
    activeNotes: Set<string>;
    playedNotes: PlayedNote[];
    vjEnabled: boolean;
    vjIntensity: number;
    vjMode: VjMode;
    keyLabelMode: KeyLabelMode;
    zenMode: boolean;
    trainerMode: TrainerMode;
    trainerNotes: TrainerNote[];
    trainerCurrentTime: number;
    trainerWaitingNotes: Set<string>;
    onPlayNote: (note: string, velocity?: number) => void;
    onReleaseNote: (note: string) => void;
}

type NoteLayout = {
    note: string;
    isBlack: boolean;
    left: number;
    width: number;
    whiteIndex: number;
};

const NOTE_COLORS: Record<string, string> = {
    C: '#28d7ff',
    'C#': '#5878ff',
    D: '#7d5cff',
    'D#': '#bb4dff',
    E: '#ff48d0',
    F: '#ff5f86',
    'F#': '#ff9350',
    G: '#ffd84a',
    'G#': '#a8f04d',
    A: '#35e87b',
    'A#': '#2de6c2',
    B: '#38bdf8'
};

const NOTE_SPEED = 175;
const FALLING_SPEED = 195;
const MIN_NOTE_HEIGHT = 16;
const RELEASE_FADE_SECONDS = 4.6;
const MAX_VJ_PARTICLES = 130;

const getPitchName = (note: string) => note.slice(0, -1);

const buildLayout = () => {
    const notes = getAllNotes();
    const whiteNotes = notes.filter((note) => !note.includes('#'));
    const whiteCount = whiteNotes.length;
    const whiteWidth = 100 / whiteCount;
    let whiteIndex = 0;

    const layout = notes.map<NoteLayout>((note) => {
        const isBlack = note.includes('#');
        if (isBlack) {
            return {
                note,
                isBlack,
                left: Math.max(0, (whiteIndex - 0.34) * whiteWidth),
                width: whiteWidth * 0.52,
                whiteIndex: Math.max(0, whiteIndex - 1)
            };
        }

        const item = {
            note,
            isBlack,
            left: whiteIndex * whiteWidth,
            width: whiteWidth,
            whiteIndex
        };
        whiteIndex += 1;
        return item;
    });

    return { layout, whiteCount, whiteWidth };
};

type VjParticle = {
    x: number;
    y: number;
    vx: number;
    vy: number;
    size: number;
    age: number;
    life: number;
    color: string;
    shape: 'dot' | 'pixel';
};

type VjRipple = {
    x: number;
    y: number;
    age: number;
    life: number;
    color: string;
    chord: number;
};

function drawRoundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
) {
    const radius = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
}

const usePrefersReducedMotion = () => {
    const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

    React.useEffect(() => {
        const query = window.matchMedia('(prefers-reduced-motion: reduce)');
        setPrefersReducedMotion(query.matches);
        const handleChange = () => setPrefersReducedMotion(query.matches);
        query.addEventListener('change', handleChange);
        return () => query.removeEventListener('change', handleChange);
    }, []);

    return prefersReducedMotion;
};

interface RollCanvasProps {
    vjActive: boolean;
    intensity: number;
    mode: VjMode;
    playedNotes: PlayedNote[];
    activeNotes: Set<string>;
    layoutByNote: Map<string, NoteLayout>;
    audioBands: AudioBands2D;
    trainerMode: TrainerMode;
    trainerNotes: TrainerNote[];
    trainerCurrentTime: number;
}

/**
 * Single high-performance 60fps canvas rendering VJ effects, rising played notes,
 * and falling Synthesia trainer notes with zero React re-renders per frame.
 */
const RollStageCanvas: React.FC<RollCanvasProps> = ({
    vjActive,
    intensity,
    mode,
    playedNotes,
    activeNotes,
    layoutByNote,
    audioBands,
    trainerMode,
    trainerNotes,
    trainerCurrentTime
}) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const particlesRef = useRef<VjParticle[]>([]);
    const ripplesRef = useRef<VjRipple[]>([]);
    const seenIdsRef = useRef<Set<string>>(new Set());
    const bandsRef = useRef(audioBands);
    const modeRef = useRef(mode);
    const vjActiveRef = useRef(vjActive);
    const intensityRef = useRef(intensity);
    const activeNotesRef = useRef(activeNotes);
    const playedNotesRef = useRef(playedNotes);
    const trainerModeRef = useRef(trainerMode);
    const trainerNotesRef = useRef(trainerNotes);
    const trainerTimeRef = useRef(trainerCurrentTime);
    const reducedMotion = usePrefersReducedMotion();

    React.useEffect(() => { bandsRef.current = audioBands; }, [audioBands]);
    React.useEffect(() => { modeRef.current = mode; }, [mode]);
    React.useEffect(() => { vjActiveRef.current = vjActive; }, [vjActive]);
    React.useEffect(() => { intensityRef.current = intensity; }, [intensity]);
    React.useEffect(() => { activeNotesRef.current = activeNotes; }, [activeNotes]);
    React.useEffect(() => { playedNotesRef.current = playedNotes; }, [playedNotes]);
    React.useEffect(() => { trainerModeRef.current = trainerMode; }, [trainerMode]);
    React.useEffect(() => { trainerNotesRef.current = trainerNotes; }, [trainerNotes]);
    React.useEffect(() => { trainerTimeRef.current = trainerCurrentTime; }, [trainerCurrentTime]);

    // Spawn ripples & particles on new note attacks
    React.useEffect(() => {
        if (!vjActive || intensity <= 0) return;
        const canvas = canvasRef.current;
        if (!canvas) return;

        const rect = canvas.getBoundingClientRect();
        const recentIds = new Set(playedNotes.slice(-96).map((n) => n.id));
        seenIdsRef.current.forEach((id) => {
            if (!recentIds.has(id)) seenIdsRef.current.delete(id);
        });

        const newAttacks = playedNotes.slice(-18).filter((n) => !seenIdsRef.current.has(n.id));
        const chordSize = Math.min(8, newAttacks.length || 1);

        newAttacks.forEach((playedNote) => {
            const layout = layoutByNote.get(playedNote.note);
            if (!layout) return;
            seenIdsRef.current.add(playedNote.id);

            const color = NOTE_COLORS[getPitchName(playedNote.note)] ?? '#38bdf8';
            const x = ((layout.left + layout.width * 0.5) / 100) * rect.width;
            const y = Math.max(0, rect.height - 6);

            ripplesRef.current.push({ x, y, age: 0, life: 620 + intensity * 300, color, chord: chordSize });
            if (reducedMotion) return;

            const isPixel = mode === 'pixel-rain';
            const particleCount = mode === 'aurora'
                ? Math.ceil(2 + intensity * 4)
                : Math.ceil(4 + intensity * 10);

            for (let i = 0; i < particleCount; i += 1) {
                particlesRef.current.push({
                    x,
                    y,
                    vx: isPixel ? (Math.random() - 0.5) * 0.65 : (Math.random() - 0.5) * (0.8 + intensity * 2.2),
                    vy: isPixel ? -(0.4 + Math.random() * 1.1) : -(1.1 + Math.random() * (1.8 + intensity * 2.2)),
                    size: isPixel ? 2 + Math.random() * 4 : 1.4 + Math.random() * (1.8 + intensity * 2.1),
                    age: 0,
                    life: isPixel ? 720 + Math.random() * 820 : 520 + Math.random() * 560,
                    color,
                    shape: isPixel ? 'pixel' : 'dot'
                });
            }

            const maxParticles = reducedMotion ? 36 : MAX_VJ_PARTICLES;
            if (particlesRef.current.length > maxParticles) {
                particlesRef.current.splice(0, particlesRef.current.length - maxParticles);
            }
        });
    }, [intensity, layoutByNote, mode, playedNotes, reducedMotion, vjActive]);

    React.useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        let frame = 0;
        let tickCount = 0;
        let lastTime = performance.now();
        let width = 1;
        let height = 1;

        const resize = () => {
            const rect = canvas.getBoundingClientRect();
            const dpr = Math.min(2, window.devicePixelRatio || 1);
            width = Math.max(1, rect.width);
            height = Math.max(1, rect.height);
            canvas.width = Math.floor(width * dpr);
            canvas.height = Math.floor(height * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        };

        const drawPrismPulse = (time: number, bands: AudioBands2D, activeIntensity: number) => {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            const cx = width * 0.5;
            const cy = height * 0.68;
            const rings = 5;
            for (let i = 0; i < rings; i += 1) {
                const radius = 50 + i * 75 + ((time * 0.045) % 75) + bands.bass * 45;
                const alpha = Math.max(0, (0.22 - i * 0.032) * (0.4 + bands.peak) * activeIntensity);
                ctx.beginPath();
                ctx.ellipse(cx, cy, radius * 1.45, radius * 0.55, 0, 0, Math.PI * 2);
                ctx.strokeStyle = i % 2 === 0
                    ? `rgba(40, 215, 255, ${alpha})`
                    : `rgba(187, 77, 255, ${alpha})`;
                ctx.lineWidth = 1.5 + bands.mid * 2;
                ctx.stroke();
            }
            ctx.restore();
        };

        const drawSpectrum = (time: number, bands: AudioBands2D, activeMode: VjMode, activeIntensity: number) => {
            const barCount = Math.max(28, Math.floor(width / 22));
            const barWidth = width / barCount;
            const baseHeight = activeMode === 'pixel-rain' ? 84 : 52;

            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            for (let i = 0; i < barCount; i += 1) {
                const pos = i / Math.max(1, barCount - 1);
                const band = pos < 0.34 ? bands.bass : pos < 0.68 ? bands.mid : bands.treble;
                const flutter = 0.42 + Math.sin(time * 0.003 + i * 0.73) * 0.16;
                const barHeight = Math.max(3, (band * 72 + bands.average * 38 + baseHeight * flutter) * activeIntensity);
                const rgb = pos < 0.34 ? '53, 232, 123' : pos < 0.68 ? '40, 215, 255' : '255, 72, 208';
                ctx.fillStyle = `rgba(${rgb}, ${0.05 + band * activeIntensity * 0.28})`;
                ctx.fillRect(i * barWidth, height - barHeight, Math.max(2, barWidth - 3), barHeight);
            }
            ctx.restore();
        };

        const drawAurora = (time: number, bands: AudioBands2D, activeIntensity: number) => {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            const layers = [
                { color: '53, 232, 123', energy: bands.bass, offset: 0.18, speed: 0.0014 },
                { color: '40, 215, 255', energy: bands.mid, offset: 0.35, speed: 0.0019 },
                { color: '255, 72, 208', energy: bands.treble, offset: 0.52, speed: 0.0024 }
            ];
            layers.forEach((layer, index) => {
                const alpha = Math.min(0.28, (0.05 + layer.energy * 0.22) * activeIntensity);
                const grad = ctx.createLinearGradient(0, height * layer.offset, width, height * (layer.offset + 0.32));
                grad.addColorStop(0, `rgba(${layer.color}, 0)`);
                grad.addColorStop(0.5, `rgba(${layer.color}, ${alpha})`);
                grad.addColorStop(1, `rgba(${layer.color}, 0)`);

                ctx.beginPath();
                ctx.moveTo(0, height);
                for (let x = 0; x <= width; x += 18) {
                    const y = height * (0.34 + layer.offset * 0.34)
                        + Math.sin(x * 0.008 + time * layer.speed + index) * (22 + layer.energy * 65);
                    ctx.lineTo(x, y);
                }
                ctx.lineTo(width, height);
                ctx.closePath();
                ctx.fillStyle = grad;
                ctx.fill();
            });
            ctx.restore();
        };

        const tick = (time: number) => {
            const delta = Math.min(34, time - lastTime);
            const deltaScale = delta / 16.67;
            lastTime = time;
            tickCount += 1;

            ctx.clearRect(0, 0, width, height);

            const bands = bandsRef.current;
            const activeMode = modeRef.current;
            const activeVj = vjActiveRef.current && intensityRef.current > 0;
            const activeIntensity = intensityRef.current;

            if (activeVj) {
                if (activeMode === 'aurora') {
                    drawAurora(time, bands, activeIntensity);
                } else if (activeMode === 'prism') {
                    drawPrismPulse(time, bands, activeIntensity);
                    drawSpectrum(time, bands, activeMode, activeIntensity * 0.65);
                } else {
                    drawSpectrum(time, bands, activeMode, activeIntensity);
                }

                // Active note vertical light beams
                activeNotesRef.current.forEach((note) => {
                    const layout = layoutByNote.get(note);
                    if (!layout) return;
                    const pitchColor = NOTE_COLORS[getPitchName(note)] ?? '#38bdf8';
                    const cx = ((layout.left + layout.width * 0.5) / 100) * width;
                    const laneW = Math.max(5, (layout.width / 100) * width * (layout.isBlack ? 0.52 : 0.65));
                    const grad = ctx.createLinearGradient(cx, height, cx, 0);
                    grad.addColorStop(0, pitchColor);
                    grad.addColorStop(0.45, 'rgba(255,255,255,0.08)');
                    grad.addColorStop(1, 'rgba(255,255,255,0)');

                    ctx.save();
                    ctx.globalAlpha = 0.18 + activeIntensity * 0.22;
                    ctx.fillStyle = grad;
                    ctx.fillRect(cx - laneW * 0.5, 0, laneW, height);
                    ctx.restore();
                });

                if (activeMode === 'pixel-rain' && !reducedMotion && tickCount % 2 === 0) {
                    if (Math.random() < Math.min(0.7, 0.14 + bands.average * 1.1 + activeIntensity * 0.18)) {
                        particlesRef.current.push({
                            x: Math.random() * width,
                            y: -8,
                            vx: 0,
                            vy: 0.9 + Math.random() * (1.8 + bands.peak * 2.2),
                            size: 2 + Math.random() * 4,
                            age: 0,
                            life: 1000 + Math.random() * 800,
                            color: Math.random() > 0.5 ? '#28d7ff' : '#ff48d0',
                            shape: 'pixel'
                        });
                    }
                }

                // Ripples
                ripplesRef.current = ripplesRef.current.filter((ripple) => {
                    ripple.age += delta;
                    const progress = ripple.age / ripple.life;
                    if (progress >= 1) return false;
                    const boost = 1 + ripple.chord * 0.12;
                    ctx.save();
                    ctx.beginPath();
                    ctx.ellipse(
                        ripple.x,
                        ripple.y,
                        (18 + progress * (110 + activeIntensity * 125)) * boost,
                        (4 + progress * (22 + activeIntensity * 28)) * boost,
                        0,
                        0,
                        Math.PI * 2
                    );
                    ctx.strokeStyle = ripple.color;
                    ctx.globalAlpha = (1 - progress) * (0.48 + activeIntensity * 0.36);
                    ctx.lineWidth = 1.2 + activeIntensity * 2.2;
                    ctx.stroke();
                    ctx.restore();
                    return true;
                });

                // Particles
                particlesRef.current = particlesRef.current.filter((p) => {
                    p.age += delta;
                    if (p.age >= p.life) return false;
                    p.x += p.vx * deltaScale;
                    p.y += p.vy * deltaScale;
                    p.vy += (p.shape === 'pixel' ? 0.014 : 0.024) * deltaScale;

                    ctx.save();
                    ctx.fillStyle = p.color;
                    ctx.globalAlpha = (1 - p.age / p.life) * (0.42 + activeIntensity * 0.45);
                    if (p.shape === 'pixel') {
                        ctx.fillRect(p.x, p.y, p.size, p.size * 1.6);
                    } else {
                        ctx.beginPath();
                        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
                        ctx.fill();
                    }
                    ctx.restore();
                    return p.y > -20 && p.x > -24 && p.x < width + 24;
                });
            }

            // 1. Falling Synthesia Trainer Notes (when trainer mode is active)
            if (trainerModeRef.current !== 'off') {
                const tNow = trainerTimeRef.current;
                const notes = trainerNotesRef.current;
                const lookaheadSec = height / FALLING_SPEED + 0.5;

                for (let i = 0; i < notes.length; i += 1) {
                    const tn = notes[i];
                    const endSec = tn.startSec + tn.durationSec;
                    if (endSec < tNow - 0.12) continue;
                    if (tn.startSec > tNow + lookaheadSec) break;

                    const info = layoutByNote.get(tn.note);
                    if (!info) continue;

                    const x = ((info.left + info.width * (info.isBlack ? 0.14 : 0.1)) / 100) * width;
                    const w = Math.max(6, ((info.width * (info.isBlack ? 0.72 : 0.8)) / 100) * width);
                    const noteH = Math.max(18, tn.durationSec * FALLING_SPEED);
                    const bottomY = height - (tn.startSec - tNow) * FALLING_SPEED;
                    const topY = bottomY - noteH;

                    const color = NOTE_COLORS[getPitchName(tn.note)] ?? '#38bdf8';
                    const isDue = tn.startSec <= tNow + 0.06 && endSec >= tNow - 0.05;

                    ctx.save();
                    drawRoundedRect(ctx, x, topY, w, noteH, 6);
                    ctx.fillStyle = color;
                    ctx.globalAlpha = isDue ? 0.96 : 0.76;
                    ctx.shadowColor = color;
                    ctx.shadowBlur = isDue ? 22 : 10;
                    ctx.fill();

                    ctx.strokeStyle = isDue ? '#ffffff' : 'rgba(255,255,255,0.42)';
                    ctx.lineWidth = isDue ? 2 : 1;
                    ctx.stroke();

                    if (w >= 18 && noteH >= 20) {
                        ctx.shadowBlur = 0;
                        ctx.fillStyle = '#04070e';
                        ctx.font = '700 10px Inter, system-ui, sans-serif';
                        ctx.textAlign = 'center';
                        ctx.fillText(tn.note, x + w * 0.5, Math.min(height - 6, bottomY - 5));
                    }
                    ctx.restore();
                }
            }

            // 2. Rising Played Notes (only when Synthesia trainer is off so they never clash with falling notes)
            if (trainerModeRef.current === 'off') {
                const nowMs = performance.now();
                const recentPlayed = playedNotesRef.current.slice(-64);
                for (let i = 0; i < recentPlayed.length; i += 1) {
                    const pn = recentPlayed[i];
                    const info = layoutByNote.get(pn.note);
                    if (!info) continue;

                    const heldMs = pn.endTime ? pn.endTime - pn.startTime : nowMs - pn.startTime;
                    const releaseMs = pn.endTime ? Math.max(0, nowMs - pn.endTime) : 0;
                    const heldSec = Math.max(0, heldMs / 1000);
                    const releaseSec = releaseMs / 1000;
                    const noteH = Math.max(MIN_NOTE_HEIGHT, heldSec * NOTE_SPEED);
                    const bottomOffset = releaseSec * NOTE_SPEED;
                    const opacity = pn.endTime ? Math.max(0, 1 - releaseSec / RELEASE_FADE_SECONDS) : 1;

                    if (bottomOffset > height + 40 || opacity <= 0.01) continue;

                    const x = ((info.left + info.width * (info.isBlack ? 0.14 : 0.1)) / 100) * width;
                    const w = Math.max(6, ((info.width * (info.isBlack ? 0.72 : 0.8)) / 100) * width);
                    const y = height - bottomOffset - noteH;
                    const color = NOTE_COLORS[getPitchName(pn.note)] ?? '#38bdf8';

                    ctx.save();
                    ctx.globalAlpha = opacity * 0.94;
                    drawRoundedRect(ctx, x, y, w, noteH, 6);
                    const grad = ctx.createLinearGradient(x, y, x, y + noteH);
                    grad.addColorStop(0, '#ffffff');
                    grad.addColorStop(0.16, color);
                    grad.addColorStop(1, color);
                    ctx.fillStyle = grad;
                    ctx.shadowColor = color;
                    ctx.shadowBlur = 14 + (activeVj ? bands.peak * activeIntensity * 28 : 0);
                    ctx.fill();
                    ctx.restore();
                }
            }

            frame = requestAnimationFrame(tick);
        };

        resize();
        const observer = new ResizeObserver(resize);
        observer.observe(canvas);
        frame = requestAnimationFrame(tick);

        return () => {
            cancelAnimationFrame(frame);
            observer.disconnect();
        };
    }, [layoutByNote, reducedMotion]);

    return <canvas ref={canvasRef} className="vj-canvas" aria-hidden="true" />;
};

const PianoRoll2D: React.FC<PianoRoll2DProps> = ({
    activeNotes,
    playedNotes,
    vjEnabled,
    vjIntensity,
    vjMode,
    keyLabelMode,
    zenMode,
    trainerMode,
    trainerNotes,
    trainerCurrentTime,
    trainerWaitingNotes,
    onPlayNote,
    onReleaseNote
}) => {
    const [{ layout, whiteCount, whiteWidth }] = useState(buildLayout);
    const pointerDownRef = useRef(false);
    const pointerNoteRef = useRef<string | null>(null);

    const vjActive = vjEnabled && vjMode !== 'clean' && vjIntensity > 0;
    const audioBands = useAudioAnalyser2D(vjActive);

    const whiteKeys = useMemo(() => layout.filter((item) => !item.isBlack), [layout]);
    const blackKeys = useMemo(() => layout.filter((item) => item.isBlack), [layout]);
    const layoutByNote = useMemo(() => new Map(layout.map((item) => [item.note, item])), [layout]);
    const visualPulse = vjActive ? Math.min(1, (audioBands.average * 2.2 + audioBands.peak * 0.35) * vjIntensity) : 0;

    React.useEffect(() => {
        const handleGlobalPointerUp = () => {
            pointerDownRef.current = false;
            if (pointerNoteRef.current) {
                onReleaseNote(pointerNoteRef.current);
                pointerNoteRef.current = null;
            }
        };
        window.addEventListener('pointerup', handleGlobalPointerUp);
        window.addEventListener('pointercancel', handleGlobalPointerUp);
        return () => {
            window.removeEventListener('pointerup', handleGlobalPointerUp);
            window.removeEventListener('pointercancel', handleGlobalPointerUp);
        };
    }, [onReleaseNote]);

    const handleKeyDown = (note: string, e: React.PointerEvent<HTMLButtonElement>) => {
        const rect = e.currentTarget.getBoundingClientRect();
        // Vertical position on key subtly shapes velocity (closer to bottom = slightly louder)
        const relY = Math.min(1, Math.max(0.25, (e.clientY - rect.top) / Math.max(1, rect.height)));
        const vel = 0.55 + relY * 0.42;
        pointerDownRef.current = true;
        pointerNoteRef.current = note;
        onPlayNote(note, vel);
    };

    const handleKeyEnter = (note: string) => {
        if (!pointerDownRef.current) return;
        if (pointerNoteRef.current && pointerNoteRef.current !== note) {
            onReleaseNote(pointerNoteRef.current);
        }
        pointerNoteRef.current = note;
        onPlayNote(note, 0.78);
    };

    const renderLabel = (note: string) => {
        if (keyLabelMode === 'none') return null;
        if (keyLabelMode === 'pc') return <span className="key-label">{NOTE_TO_PC_KEY[note] ?? ''}</span>;
        return <span className="key-label">{note}</span>;
    };

    return (
        <div
            className={`piano-roll-2d vj-mode-${vjMode} ${vjActive ? 'vj-on' : ''} ${zenMode ? 'zen-layout' : ''}`}
            style={{
                '--vj-intensity': vjActive ? vjIntensity : 0,
                '--vj-pulse': visualPulse
            } as React.CSSProperties}
        >
            <div className="roll-glow" />
            <div className="vj-stage-wash" />

            <div
                className="roll-lanes"
                style={{
                    backgroundSize: `${whiteWidth}% 100%, 100% 72px`
                }}
            >
                <div className="vj-lane-energy" />
                {Array.from({ length: whiteCount + 1 }).map((_, index) => (
                    <span
                        key={index}
                        className="roll-lane-line"
                        style={{ left: `${index * whiteWidth}%` }}
                    />
                ))}
                <RollStageCanvas
                    vjActive={vjActive}
                    intensity={vjIntensity}
                    mode={vjMode}
                    playedNotes={playedNotes}
                    activeNotes={activeNotes}
                    layoutByNote={layoutByNote}
                    audioBands={audioBands}
                    trainerMode={trainerMode}
                    trainerNotes={trainerNotes}
                    trainerCurrentTime={trainerCurrentTime}
                />
                <div className="roll-hit-line" />
            </div>

            <div className="piano-2d">
                <div className="white-key-row">
                    {whiteKeys.map((key) => {
                        const isWaiting = trainerWaitingNotes.has(key.note);
                        return (
                            <button
                                key={key.note}
                                type="button"
                                className={`piano-2d-key white-key ${activeNotes.has(key.note) ? 'active' : ''} ${isWaiting ? 'waiting-key' : ''}`}
                                style={{
                                    '--key-color': NOTE_COLORS[getPitchName(key.note)] ?? '#38bdf8'
                                } as React.CSSProperties}
                                onPointerDown={(e) => handleKeyDown(key.note, e)}
                                onPointerEnter={() => handleKeyEnter(key.note)}
                            >
                                {renderLabel(key.note)}
                            </button>
                        );
                    })}
                </div>
                <div className="black-key-row">
                    {blackKeys.map((key) => {
                        const isWaiting = trainerWaitingNotes.has(key.note);
                        return (
                            <button
                                key={key.note}
                                type="button"
                                className={`piano-2d-key black-key ${activeNotes.has(key.note) ? 'active' : ''} ${isWaiting ? 'waiting-key' : ''}`}
                                style={{
                                    left: `${key.left + key.width * 0.18}%`,
                                    width: `${key.width * 0.72}%`,
                                    '--key-color': NOTE_COLORS[getPitchName(key.note)] ?? '#38bdf8'
                                } as React.CSSProperties}
                                onPointerDown={(e) => handleKeyDown(key.note, e)}
                                onPointerEnter={() => handleKeyEnter(key.note)}
                            >
                                {renderLabel(key.note)}
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>
    );
};

export default PianoRoll2D;
