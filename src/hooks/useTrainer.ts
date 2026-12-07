import { useCallback, useEffect, useRef, useState } from 'react';
import { BUILTIN_SONGS, type TrainerSong } from '../music/sheetParser';

export type TrainerMode = 'off' | 'autoplay' | 'wait';

export type TrainerState = {
    songs: TrainerSong[];
    selectedSong: TrainerSong;
    mode: TrainerMode;
    isPlaying: boolean;
    currentTime: number;
    speed: number;
    waitingNotes: Set<string>;
    hitCount: number;
    streak: number;
};

interface UseTrainerOptions {
    activeNotesRef: React.RefObject<Set<string>>;
    onAutoPlayNote: (note: string, velocity: number) => void;
    onAutoReleaseNote: (note: string) => void;
    onStopAll: () => void;
}

export function useTrainer({
    activeNotesRef,
    onAutoPlayNote,
    onAutoReleaseNote,
    onStopAll
}: UseTrainerOptions) {
    const [songs, setSongs] = useState<TrainerSong[]>(BUILTIN_SONGS);
    const [selectedSong, setSelectedSong] = useState<TrainerSong>(BUILTIN_SONGS[0]);
    const [mode, setMode] = useState<TrainerMode>('off');
    const [isPlaying, setIsPlaying] = useState(false);
    const [currentTime, setCurrentTime] = useState(0);
    const [speed, setSpeed] = useState(1);
    const [waitingNotes, setWaitingNotes] = useState<Set<string>>(new Set());
    const [hitCount, setHitCount] = useState(0);
    const [streak, setStreak] = useState(0);

    const currentTimeRef = useRef(0);
    const triggeredIdsRef = useRef<Set<string>>(new Set());
    const releasedIdsRef = useRef<Set<string>>(new Set());
    const hitIdsRef = useRef<Set<string>>(new Set());
    const waitingNotesRef = useRef<Set<string>>(new Set());

    const resetPlaybackState = useCallback(() => {
        currentTimeRef.current = 0;
        triggeredIdsRef.current.clear();
        releasedIdsRef.current.clear();
        hitIdsRef.current.clear();
        waitingNotesRef.current = new Set();
        setWaitingNotes(new Set());
        setCurrentTime(0);
        setHitCount(0);
        setStreak(0);
        onStopAll();
    }, [onStopAll]);

    const selectSong = useCallback((song: TrainerSong) => {
        setIsPlaying(false);
        setSelectedSong(song);
        resetPlaybackState();
    }, [resetPlaybackState]);

    const addCustomSong = useCallback((song: TrainerSong) => {
        setSongs((prev) => [song, ...prev]);
        setSelectedSong(song);
        setMode((prev) => (prev === 'off' ? 'wait' : prev));
        setIsPlaying(false);
        resetPlaybackState();
    }, [resetPlaybackState]);

    const togglePlay = useCallback(() => {
        if (mode === 'off') {
            setMode('autoplay');
        }
        setIsPlaying((prev) => {
            if (prev) {
                onStopAll();
                return false;
            }
            if (currentTimeRef.current >= selectedSong.durationSec - 0.1) {
                resetPlaybackState();
            }
            return true;
        });
    }, [mode, onStopAll, resetPlaybackState, selectedSong.durationSec]);

    const stop = useCallback(() => {
        setIsPlaying(false);
        resetPlaybackState();
    }, [resetPlaybackState]);

    const seek = useCallback((timeSec: number) => {
        const clamped = Math.max(0, Math.min(selectedSong.durationSec, timeSec));
        currentTimeRef.current = clamped;
        triggeredIdsRef.current.clear();
        releasedIdsRef.current.clear();
        hitIdsRef.current.clear();
        selectedSong.notes.forEach((n) => {
            if (n.startSec < clamped) {
                triggeredIdsRef.current.add(n.id);
                releasedIdsRef.current.add(n.id);
                hitIdsRef.current.add(n.id);
            }
        });
        waitingNotesRef.current = new Set();
        setWaitingNotes(new Set());
        setCurrentTime(clamped);
        onStopAll();
    }, [onStopAll, selectedSong]);

    useEffect(() => {
        if (!isPlaying || mode === 'off') return;

        let rafId = 0;
        let lastFrameTime = performance.now();

        const tick = (now: number) => {
            const deltaSec = Math.min(0.05, (now - lastFrameTime) / 1000) * speed;
            lastFrameTime = now;

            const t = currentTimeRef.current;

            if (mode === 'wait') {
                // Find any unhit notes that have reached the hit line (within small tolerance)
                const dueNotes = selectedSong.notes.filter(
                    (n) => !hitIdsRef.current.has(n.id) && n.startSec <= t + 0.04
                );

                if (dueNotes.length > 0) {
                    const active = activeNotesRef.current;
                    let newlyHit = 0;
                    const stillWaiting = new Set<string>();

                    dueNotes.forEach((n) => {
                        if (active.has(n.note)) {
                            hitIdsRef.current.add(n.id);
                            newlyHit += 1;
                        } else {
                            stillWaiting.add(n.note);
                        }
                    });

                    if (newlyHit > 0) {
                        setHitCount((c) => c + newlyHit);
                        setStreak((s) => s + newlyHit);
                    }

                    if (stillWaiting.size > 0) {
                        // Pause timeline progression until user hits the waiting notes
                        const prev = waitingNotesRef.current;
                        const changed = prev.size !== stillWaiting.size || Array.from(stillWaiting).some((n) => !prev.has(n));
                        if (changed) {
                            waitingNotesRef.current = stillWaiting;
                            setWaitingNotes(new Set(stillWaiting));
                        }
                        rafId = requestAnimationFrame(tick);
                        return;
                    } else if (waitingNotesRef.current.size > 0) {
                        waitingNotesRef.current = new Set();
                        setWaitingNotes(new Set());
                    }
                }
            }

            const nextT = t + deltaSec;
            currentTimeRef.current = nextT;
            setCurrentTime(nextT);

            if (mode === 'autoplay') {
                selectedSong.notes.forEach((n) => {
                    if (!triggeredIdsRef.current.has(n.id) && nextT >= n.startSec) {
                        triggeredIdsRef.current.add(n.id);
                        onAutoPlayNote(n.note, n.velocity);
                    }
                    if (
                        triggeredIdsRef.current.has(n.id) &&
                        !releasedIdsRef.current.has(n.id) &&
                        nextT >= n.startSec + n.durationSec
                    ) {
                        releasedIdsRef.current.add(n.id);
                        onAutoReleaseNote(n.note);
                    }
                });
            }

            if (nextT >= selectedSong.durationSec) {
                setIsPlaying(false);
                onStopAll();
                return;
            }

            rafId = requestAnimationFrame(tick);
        };

        rafId = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(rafId);
    }, [activeNotesRef, isPlaying, mode, onAutoPlayNote, onAutoReleaseNote, onStopAll, selectedSong, speed]);

    return {
        songs,
        selectedSong,
        mode,
        setMode,
        isPlaying,
        currentTime,
        speed,
        setSpeed,
        waitingNotes,
        hitCount,
        streak,
        selectSong,
        addCustomSong,
        togglePlay,
        stop,
        seek
    };
}
