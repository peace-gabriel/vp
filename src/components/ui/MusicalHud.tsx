import React, { useMemo } from 'react';
import { detectChord } from '../../music/chordDetector';
import type { MidiDeviceInfo } from '../../audio/MidiManager';
import type { TrainerMode } from '../../hooks/useTrainer';
import { Cable, Disc3, Flame, Music2 } from 'lucide-react';

interface MusicalHudProps {
    activeNotes: Set<string>;
    sustainActive: boolean;
    transpose: number;
    midiDevices: MidiDeviceInfo[];
    metronomeEnabled: boolean;
    metronomeBeat: number;
    metronomeBeatsPerBar: number;
    isRecording: boolean;
    trainerMode: TrainerMode;
    trainerWaitingNotes: Set<string>;
    trainerStreak: number;
    trainerHitCount: number;
    trainerTotalNotes: number;
    zenMode: boolean;
}

const MusicalHud: React.FC<MusicalHudProps> = ({
    activeNotes,
    sustainActive,
    transpose,
    midiDevices,
    metronomeEnabled,
    metronomeBeat,
    metronomeBeatsPerBar,
    isRecording,
    trainerMode,
    trainerWaitingNotes,
    trainerStreak,
    trainerHitCount,
    trainerTotalNotes,
    zenMode
}) => {
    const chord = useMemo(() => detectChord(activeNotes), [activeNotes]);

    return (
        <div className={`musical-hud ${zenMode ? 'hud-zen' : ''}`} aria-live="polite">
            <div className="hud-pill hud-chord">
                <Music2 size={14} className="hud-icon" />
                {chord ? (
                    <div className="hud-chord-content">
                        <span className="hud-chord-name">{chord.name}</span>
                        <span className="hud-chord-notes">{chord.notes.slice(0, 5).join(' · ')}</span>
                    </div>
                ) : (
                    <span className="hud-placeholder">Toque uma nota ou acorde...</span>
                )}
            </div>

            <div className="hud-badges">
                {sustainActive && (
                    <span className="hud-badge hud-badge-sustain">SUSTAIN</span>
                )}

                {transpose !== 0 && (
                    <span className="hud-badge hud-badge-accent">
                        TRANSPOSE {transpose > 0 ? `+${transpose}` : transpose}
                    </span>
                )}

                {isRecording && (
                    <span className="hud-badge hud-badge-rec">
                        <Disc3 size={12} className="spin-slow" /> REC
                    </span>
                )}

                {midiDevices.length > 0 && (
                    <span className="hud-badge hud-badge-midi" title={midiDevices.map((d) => d.name).join(', ')}>
                        <Cable size={12} /> {midiDevices[0].name}
                    </span>
                )}

                {metronomeEnabled && (
                    <div className="hud-metronome-dots" aria-label="Metrônomo">
                        {Array.from({ length: metronomeBeatsPerBar }).map((_, idx) => (
                            <span
                                key={idx}
                                className={`hud-dot ${idx === metronomeBeat ? 'active' : ''} ${idx === 0 ? 'accent' : ''}`}
                            />
                        ))}
                    </div>
                )}

                {trainerMode === 'wait' && (
                    <span className="hud-badge hud-badge-trainer">
                        <Flame size={12} /> {trainerStreak} streak · {trainerHitCount}/{trainerTotalNotes}
                    </span>
                )}

                {trainerMode === 'wait' && trainerWaitingNotes.size > 0 && (
                    <span className="hud-badge hud-badge-wait">
                        Toque: {Array.from(trainerWaitingNotes).join(' + ')}
                    </span>
                )}
            </div>
        </div>
    );
};

export default MusicalHud;
