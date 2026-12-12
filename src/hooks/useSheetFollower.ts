import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    BUILTIN_SHEETS,
    computeSheetTimeline,
    findNextPlayableIndex,
    tokenizeVirtualPianoSheet,
    type SheetToken
} from '../music/sheetFollower';
import { backingTrackEngine, type BackingTrackSource } from '../audio/BackingTrackEngine';

const CHORD_WINDOW_MS = 320;
const CHORD_MISS_COOLDOWN_MS = 140;
const ON_TIME_TOLERANCE_MS = 240;

export type TimingStatus = 'idle' | 'on-time' | 'early' | 'late';

export type TimingMetrics = {
    status: TimingStatus;
    lastDeltaMs: number;      // negative = early, positive = late
    onTimeCount: number;
    timedCount: number;
    timingAccuracy: number;   // 0..100%
    avgAbsDeltaMs: number;
};

interface UseSheetFollowerOptions {
    transpose: number;
    onAutoPlayNote: (note: string, velocity?: number) => void;
    onAutoReleaseNote: (note: string) => void;
    onStopAll: () => void;
}

const INITIAL_TIMING: TimingMetrics = {
    status: 'idle',
    lastDeltaMs: 0,
    onTimeCount: 0,
    timedCount: 0,
    timingAccuracy: 100,
    avgAbsDeltaMs: 0
};

export function useSheetFollower({
    transpose,
    onAutoPlayNote,
    onAutoReleaseNote,
    onStopAll
}: UseSheetFollowerOptions) {
    const [enabled, setEnabled] = useState(false);
    const [isAutoPlaying, setIsAutoPlaying] = useState(false);
    const [autoPlayBpm, setAutoPlayBpm] = useState<number>(() => {
        const stored = Number(localStorage.getItem('vp_sheet_bpm_v2'));
        return Number.isFinite(stored) && stored >= 30 && stored <= 240 ? stored : 68;
    });
    const [stepsPerBeat, setStepsPerBeatState] = useState<2 | 4>(() => {
        const stored = Number(localStorage.getItem('vp_sheet_subdivision_v2'));
        return stored === 4 ? 4 : 2;
    });
    const [rawSheet, setRawSheet] = useState<string>(() => {
        return localStorage.getItem('vp_sheet_follower_text') ?? BUILTIN_SHEETS[0].sheet;
    });
    const [sheetTitle, setSheetTitle] = useState<string>(() => {
        return localStorage.getItem('vp_sheet_follower_title') ?? BUILTIN_SHEETS[0].title;
    });

    const [tokens, setTokens] = useState<SheetToken[]>(() => tokenizeVirtualPianoSheet(rawSheet));
    const [cursor, setCursor] = useState<number>(() => findNextPlayableIndex(tokenizeVirtualPianoSheet(rawSheet), 0));
    const [chordMatchedNotes, setChordMatchedNotes] = useState<Set<string>>(new Set());
    const [lastErrorFlash, setLastErrorFlash] = useState(0);

    // Backing Track & Real-Time Sync (Pacemaker + Timing Accuracy)
    const [backingSource, setBackingSource] = useState<BackingTrackSource>(() => backingTrackEngine.getSource());
    const [backingVolume, setBackingVolumeState] = useState<number>(() => backingTrackEngine.getVolume());
    const [backingOffsetSec, setBackingOffsetSecState] = useState<number>(() => backingTrackEngine.getOffsetSec());
    const [backingSpeed, setBackingSpeedState] = useState<number>(() => backingTrackEngine.getPlaybackRate());
    const [violinEntryIndex, setViolinEntryIndex] = useState<number | null>(() => {
        const stored = localStorage.getItem('vp_sheet_violin_entry_idx');
        if (stored === null) return null;
        const parsed = Number(stored);
        return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
    });
    const [isSyncActive, setIsSyncActive] = useState(false);
    const [countdown, setCountdown] = useState<number>(0);
    const [elapsedSec, setElapsedSec] = useState<number>(0);
    const [pacemakerIndex, setPacemakerIndex] = useState<number>(-1);
    const [timing, setTiming] = useState<TimingMetrics>(INITIAL_TIMING);

    const tokensRef = useRef(tokens);
    const cursorRef = useRef(cursor);
    const chordMatchedRef = useRef<Set<string>>(new Set());
    const chordStartedAtRef = useRef<number | null>(null);
    const chordTimeoutRef = useRef<number | null>(null);
    const missCooldownUntilRef = useRef<number>(0);
    const syncStartPerfRef = useRef<number>(0);
    const syncBaseSheetSecRef = useRef<number>(0);
    const timingAccumRef = useRef({ onTime: 0, total: 0, absSumMs: 0 });
    const isSyncActiveRef = useRef(false);

    tokensRef.current = tokens;
    cursorRef.current = cursor;
    isSyncActiveRef.current = isSyncActive;

    const timeline = useMemo(
        () => computeSheetTimeline(tokens, autoPlayBpm, stepsPerBeat),
        [tokens, autoPlayBpm, stepsPerBeat]
    );
    const timelineRef = useRef(timeline);
    timelineRef.current = timeline;

    const totalDurationSec = useMemo(() => {
        if ((backingSource.kind === 'file' || backingSource.kind === 'preset-url') && backingSource.durationSec > 0) {
            return Math.max(timeline.totalDurationSec, backingSource.durationSec);
        }
        return timeline.totalDurationSec;
    }, [backingSource, timeline.totalDurationSec]);

    const clearChordWindow = useCallback(() => {
        if (chordTimeoutRef.current !== null) {
            window.clearTimeout(chordTimeoutRef.current);
            chordTimeoutRef.current = null;
        }
        chordStartedAtRef.current = null;
        chordMatchedRef.current = new Set();
        setChordMatchedNotes(new Set());
    }, []);

    const stopSync = useCallback(() => {
        setIsSyncActive(false);
        setCountdown(0);
        setPacemakerIndex(-1);
        backingTrackEngine.stop();
    }, []);

    const resetTimingMetrics = useCallback(() => {
        timingAccumRef.current = { onTime: 0, total: 0, absSumMs: 0 };
        setTiming(INITIAL_TIMING);
    }, []);

    const loadSheet = useCallback((text: string, title = 'Partitura Customizada') => {
        setIsAutoPlaying(false);
        stopSync();
        resetTimingMetrics();
        clearChordWindow();
        const parsed = tokenizeVirtualPianoSheet(text);
        const firstIdx = findNextPlayableIndex(parsed, 0);
        setRawSheet(text);
        setSheetTitle(title);
        setTokens(parsed);
        setCursor(firstIdx);
        setElapsedSec(0);
        tokensRef.current = parsed;
        cursorRef.current = firstIdx;
        localStorage.setItem('vp_sheet_follower_text', text);
        localStorage.setItem('vp_sheet_follower_title', title);
    }, [clearChordWindow, resetTimingMetrics, stopSync]);

    const reset = useCallback(() => {
        setIsAutoPlaying(false);
        stopSync();
        resetTimingMetrics();
        setElapsedSec(0);
        onStopAll();
        clearChordWindow();
        setTokens((prev) => {
            const next = prev.map((tok) =>
                tok.kind === 'note' || tok.kind === 'chord' ? { ...tok, status: 'pending' as const } : tok
            );
            tokensRef.current = next;
            const firstIdx = findNextPlayableIndex(next, 0);
            cursorRef.current = firstIdx;
            setCursor(firstIdx);
            return next;
        });
    }, [clearChordWindow, onStopAll, resetTimingMetrics, stopSync]);

    const jumpTo = useCallback((index: number) => {
        clearChordWindow();
        const currentTokens = tokensRef.current;
        const target = findNextPlayableIndex(currentTokens, index);
        setTokens((prev) => {
            const next = prev.map((tok, i) => {
                if (tok.kind !== 'note' && tok.kind !== 'chord') return tok;
                if (i >= target) return { ...tok, status: 'pending' as const };
                return tok;
            });
            tokensRef.current = next;
            return next;
        });
        cursorRef.current = target;
        setCursor(target);

        const targetSec = timelineRef.current.tokenTimes.get(target) ?? 0;
        setElapsedSec(targetSec);
        if (isSyncActiveRef.current) {
            syncBaseSheetSecRef.current = targetSec;
            syncStartPerfRef.current = performance.now();
            backingTrackEngine.start(targetSec, autoPlayBpm, transpose);
        }
    }, [autoPlayBpm, clearChordWindow, transpose]);

    const getLiveSyncSec = useCallback(() => {
        const audioSec = backingTrackEngine.getAudioSheetTimeSec();
        if (audioSec !== null) return audioSec;
        return syncBaseSheetSecRef.current + ((performance.now() - syncStartPerfRef.current) / 1000) * backingSpeed;
    }, [backingSpeed]);

    const recordTimingForToken = useCallback((tokenIndex: number) => {
        if (!isSyncActiveRef.current) return;
        const expectedSec = timelineRef.current.tokenTimes.get(tokenIndex);
        if (expectedSec === undefined) return;

        const actualSec = getLiveSyncSec();
        const deltaMs = Math.round((actualSec - expectedSec) * 1000);
        const absDelta = Math.abs(deltaMs);
        const status: TimingStatus =
            absDelta <= ON_TIME_TOLERANCE_MS ? 'on-time' : deltaMs < 0 ? 'early' : 'late';

        const acc = timingAccumRef.current;
        acc.total += 1;
        acc.absSumMs += absDelta;
        if (status === 'on-time') acc.onTime += 1;

        setTiming({
            status,
            lastDeltaMs: deltaMs,
            onTimeCount: acc.onTime,
            timedCount: acc.total,
            timingAccuracy: Math.round((acc.onTime / acc.total) * 100),
            avgAbsDeltaMs: Math.round(acc.absSumMs / acc.total)
        });
    }, []);

    const advanceWithStatus = useCallback((index: number, status: 'hit' | 'miss', trackTiming = false) => {
        clearChordWindow();
        if (trackTiming) {
            recordTimingForToken(index);
        }

        setTokens((prev) => {
            const next = prev.map((tok, i) => {
                if (i === index && (tok.kind === 'note' || tok.kind === 'chord')) {
                    return { ...tok, status };
                }
                return tok;
            });
            tokensRef.current = next;
            return next;
        });

        if (status === 'miss') {
            setLastErrorFlash((c) => c + 1);
        }

        const nextIdx = findNextPlayableIndex(tokensRef.current, index + 1);
        cursorRef.current = nextIdx;
        setCursor(nextIdx);
    }, [clearChordWindow, recordTimingForToken]);

    const handleNotePlayed = useCallback((note: string, currentlyHeldNotes: Set<string>) => {
        if (!enabled) return;

        const idx = cursorRef.current;
        const currentTokens = tokensRef.current;
        if (idx >= currentTokens.length) return;

        const token = currentTokens[idx];
        if (token.kind !== 'note' && token.kind !== 'chord') return;

        const now = performance.now();

        if (now < missCooldownUntilRef.current) {
            const expectedNext = new Set(token.notes);
            if (!expectedNext.has(note)) return;
        }

        // Single note
        if (token.notes.length === 1) {
            if (token.notes[0] === note) {
                advanceWithStatus(idx, 'hit', true);
            } else {
                advanceWithStatus(idx, 'miss', true);
            }
            return;
        }

        // Chord token (e.g. [ep] or {leu})
        const expectedSet = new Set(token.notes);
        if (!expectedSet.has(note)) {
            missCooldownUntilRef.current = now + CHORD_MISS_COOLDOWN_MS;
            advanceWithStatus(idx, 'miss', true);
            return;
        }

        if (chordStartedAtRef.current === null || now - chordStartedAtRef.current > CHORD_WINDOW_MS) {
            chordStartedAtRef.current = now;
            chordMatchedRef.current = new Set();
        }

        chordMatchedRef.current.add(note);
        currentlyHeldNotes.forEach((held) => {
            if (expectedSet.has(held)) chordMatchedRef.current.add(held);
        });

        const matchedCopy = new Set(chordMatchedRef.current);
        setChordMatchedNotes(matchedCopy);

        const allMatched = token.notes.every((n) => matchedCopy.has(n));
        if (allMatched) {
            advanceWithStatus(idx, 'hit', true);
            return;
        }

        if (chordTimeoutRef.current !== null) {
            window.clearTimeout(chordTimeoutRef.current);
        }
        chordTimeoutRef.current = window.setTimeout(() => {
            if (cursorRef.current === idx && chordMatchedRef.current.size < token.notes.length) {
                advanceWithStatus(idx, 'miss', true);
            }
        }, CHORD_WINDOW_MS);
    }, [advanceWithStatus, enabled]);

    const stats = useMemo(() => {
        let total = 0;
        let hits = 0;
        let misses = 0;
        for (const tok of tokens) {
            if (tok.kind === 'note' || tok.kind === 'chord') {
                total += 1;
                if (tok.status === 'hit') hits += 1;
                else if (tok.status === 'miss') misses += 1;
            }
        }
        const attempted = hits + misses;
        const accuracy = attempted > 0 ? Math.round((hits / attempted) * 100) : 100;
        const finished = total > 0 && cursor >= tokens.length;
        return { total, hits, misses, accuracy, finished };
    }, [cursor, tokens]);

    const expectedNotes = useMemo(() => {
        if (!enabled) return new Set<string>();
        const tok = tokens[cursor];
        if (!tok || (tok.kind !== 'note' && tok.kind !== 'chord')) return new Set<string>();
        return new Set(tok.notes);
    }, [cursor, enabled, tokens]);

    const handleSetBpm = useCallback((bpm: number) => {
        const clamped = Math.max(30, Math.min(240, Math.round(bpm) || 68));
        setAutoPlayBpm(clamped);
        localStorage.setItem('vp_sheet_bpm_v2', String(clamped));
    }, []);

    const handleSetStepsPerBeat = useCallback((sub: 2 | 4) => {
        setStepsPerBeatState(sub);
        localStorage.setItem('vp_sheet_subdivision_v2', String(sub));
    }, []);

    const stopAutoPlay = useCallback(() => {
        setIsAutoPlaying(false);
        onStopAll();
    }, [onStopAll]);

    const toggleAutoPlay = useCallback(() => {
        stopSync();
        setIsAutoPlaying((prev) => {
            if (prev) {
                onStopAll();
                return false;
            }
            if (cursorRef.current >= tokensRef.current.length) {
                const next = tokensRef.current.map((tok) =>
                    tok.kind === 'note' || tok.kind === 'chord' ? { ...tok, status: 'pending' as const } : tok
                );
                tokensRef.current = next;
                setTokens(next);
                const firstIdx = findNextPlayableIndex(next, 0);
                cursorRef.current = firstIdx;
                setCursor(firstIdx);
            }
            return true;
        });
    }, [onStopAll, stopSync]);

    // Toggle Duet / Timed Sync Mode (3-2-1 countdown -> backing track + Pacemaker + timing accuracy)
    const toggleSyncMode = useCallback(() => {
        if (isSyncActive || countdown > 0) {
            stopSync();
            return;
        }

        setIsAutoPlaying(false);
        resetTimingMetrics();

        if (cursorRef.current >= tokensRef.current.length) {
            const next = tokensRef.current.map((tok) =>
                tok.kind === 'note' || tok.kind === 'chord' ? { ...tok, status: 'pending' as const } : tok
            );
            tokensRef.current = next;
            setTokens(next);
            const firstIdx = findNextPlayableIndex(next, 0);
            cursorRef.current = firstIdx;
            setCursor(firstIdx);
        }

        setCountdown(3);
    }, [countdown, isSyncActive, resetTimingMetrics, stopSync]);

    // Countdown effect (3 -> 2 -> 1 -> start backing track & clock)
    useEffect(() => {
        if (countdown <= 0) return;

        const beatMs = Math.max(350, Math.min(750, Math.round((60 / autoPlayBpm) * 1000)));
        const id = window.setTimeout(() => {
            if (countdown === 1) {
                setCountdown(0);
                const startSec = timelineRef.current.tokenTimes.get(cursorRef.current) ?? 0;
                syncBaseSheetSecRef.current = startSec;
                syncStartPerfRef.current = performance.now();
                setElapsedSec(startSec);
                setIsSyncActive(true);
                backingTrackEngine.start(startSec, autoPlayBpm, transpose);
            } else {
                setCountdown((c) => c - 1);
            }
        }, beatMs);

        return () => window.clearTimeout(id);
    }, [autoPlayBpm, countdown, transpose]);

    // Lightweight 10Hz Pacemaker & clock tick locked to real audio clock when playing an MP3/WAV
    useEffect(() => {
        if (!isSyncActive || !enabled) return;

        const interval = window.setInterval(() => {
            const nowSec = getLiveSyncSec();
            setElapsedSec(nowSec);

            const { playableIndices, tokenTimes } = timelineRef.current;
            let paceIdx = playableIndices[0] ?? -1;
            for (let i = 0; i < playableIndices.length; i += 1) {
                const idx = playableIndices[i];
                const t = tokenTimes.get(idx) ?? 0;
                if (t <= nowSec) paceIdx = idx;
                else break;
            }
            setPacemakerIndex(paceIdx);

            if (nowSec >= totalDurationSec + 1.5 && totalDurationSec > 0) {
                stopSync();
            }
        }, 80);

        return () => window.clearInterval(interval);
    }, [enabled, getLiveSyncSec, isSyncActive, stopSync, totalDurationSec]);

    // Stop everything if Sheet is closed
    useEffect(() => {
        if (!enabled) {
            if (isAutoPlaying) {
                setIsAutoPlaying(false);
                onStopAll();
            }
            if (isSyncActive || countdown > 0) {
                stopSync();
            }
        }
    }, [countdown, enabled, isAutoPlaying, isSyncActive, onStopAll, stopSync]);

    // Backing Track controls
    const setBackingVolume = useCallback((vol: number) => {
        backingTrackEngine.setVolume(vol);
        setBackingVolumeState(backingTrackEngine.getVolume());
    }, []);

    const setBackingOffsetSec = useCallback((sec: number) => {
        backingTrackEngine.setOffsetSec(sec);
        setBackingOffsetSecState(backingTrackEngine.getOffsetSec());
    }, []);

    // Keep backingOffsetSec automatically synced whenever BPM or subdivision changes if user marked a violin entry note
    useEffect(() => {
        if (violinEntryIndex === null) return;
        const entrySec = timeline.tokenTimes.get(violinEntryIndex);
        if (entrySec === undefined) return;
        const leadSilence = backingSource.kind === 'preset-url' && backingSource.id === 'experience-violin' ? 4.5 : 0;
        const computedOffset = Math.round((entrySec - leadSilence) * 10) / 10;
        backingTrackEngine.setOffsetSec(computedOffset);
        setBackingOffsetSecState(backingTrackEngine.getOffsetSec());
    }, [backingSource, timeline, violinEntryIndex]);

    const markViolinEntryAtCursor = useCallback(() => {
        const idx = cursorRef.current;
        const entrySec = timelineRef.current.tokenTimes.get(idx);
        if (entrySec === undefined) return null;
        setViolinEntryIndex(idx);
        localStorage.setItem('vp_sheet_violin_entry_idx', String(idx));
        const leadSilence = backingSource.kind === 'preset-url' && backingSource.id === 'experience-violin' ? 4.5 : 0;
        const computedOffset = Math.round((entrySec - leadSilence) * 10) / 10;
        backingTrackEngine.setOffsetSec(computedOffset);
        setBackingOffsetSecState(backingTrackEngine.getOffsetSec());
        return { index: idx, entrySec, offsetSec: computedOffset };
    }, [backingSource]);

    const setViolinEntryByPlayableOrder = useCallback((playableOrder: number | null) => {
        if (playableOrder === null) {
            setViolinEntryIndex(null);
            localStorage.removeItem('vp_sheet_violin_entry_idx');
            return;
        }
        let count = 0;
        let foundIdx: number | null = null;
        for (let i = 0; i < tokensRef.current.length; i++) {
            const t = tokensRef.current[i];
            if (t.kind === 'note' || t.kind === 'chord') {
                if (count === playableOrder) {
                    foundIdx = i;
                    break;
                }
                count += 1;
            }
        }
        setViolinEntryIndex(foundIdx);
        if (foundIdx !== null) {
            localStorage.setItem('vp_sheet_violin_entry_idx', String(foundIdx));
        } else {
            localStorage.removeItem('vp_sheet_violin_entry_idx');
        }
    }, []);

    const clearViolinEntry = useCallback(() => {
        setViolinEntryIndex(null);
        localStorage.removeItem('vp_sheet_violin_entry_idx');
    }, []);

    const setBackingSpeed = useCallback((rate: number) => {
        backingTrackEngine.setPlaybackRate(rate);
        setBackingSpeedState(backingTrackEngine.getPlaybackRate());
    }, []);

    /**
     * Automatically calculates the exact BPM so the current sheet's total steps
     * match the active audio track's duration.
     */
    const autoFitBpmToTrack = useCallback(() => {
        if (backingSource.kind !== 'file' && backingSource.kind !== 'preset-url') return null;
        const trackDur = backingSource.durationSec;
        if (!trackDur || trackDur <= 5) return null;

        // Effective musical duration (subtract ~5s silence/tail if it's the preset Experience violin)
        const targetDur = backingSource.kind === 'preset-url' && backingSource.id === 'experience-violin'
            ? 237
            : Math.max(10, trackDur - Math.abs(backingOffsetSec));

        // Count total step units (playable tokens + pauses)
        let totalStepUnits = 0;
        let seenFirst = false;
        for (const tok of tokensRef.current) {
            if (tok.kind === 'note' || tok.kind === 'chord') {
                if (seenFirst) totalStepUnits += 1;
                seenFirst = true;
            } else if (seenFirst && tok.kind === 'pause') {
                totalStepUnits += Math.min(3.5, tok.pauseBeats);
            }
        }
        if (totalStepUnits <= 0) return null;

        // totalStepUnits * (60 / bpm / stepsPerBeat) = targetDur
        // => bpm = (totalStepUnits * 60) / (targetDur * stepsPerBeat)
        const rawBpm = (totalStepUnits * 60) / (targetDur * stepsPerBeat);
        let chosenSub: 2 | 4 = stepsPerBeat;
        let chosenBpm = Math.round(rawBpm);

        // If BPM is outside comfortable 50..165 range, auto-switch subdivision (1/8 <-> 1/16)
        if (chosenBpm < 50 && chosenSub === 4) {
            chosenSub = 2;
            chosenBpm = Math.round((totalStepUnits * 60) / (targetDur * 2));
        } else if (chosenBpm > 165 && chosenSub === 2) {
            chosenSub = 4;
            chosenBpm = Math.round((totalStepUnits * 60) / (targetDur * 4));
        }

        chosenBpm = Math.max(30, Math.min(300, chosenBpm));
        handleSetStepsPerBeat(chosenSub);
        handleSetBpm(chosenBpm);

        if (backingSource.kind === 'preset-url' && backingSource.id === 'experience-violin') {
            setBackingOffsetSec(-4.5);
        }

        return { bpm: chosenBpm, stepsPerBeat: chosenSub };
    }, [backingOffsetSec, backingSource, handleSetBpm, handleSetStepsPerBeat, setBackingOffsetSec, stepsPerBeat]);

    const selectBackingPreset = useCallback((presetId: string) => {
        stopSync();
        setBackingSource(backingTrackEngine.selectPresetUrl(presetId));
    }, [stopSync]);

    const selectBackingBuiltin = useCallback(() => {
        stopSync();
        setBackingSource(backingTrackEngine.selectBuiltinViolin());
    }, [stopSync]);

    const selectBackingNone = useCallback(() => {
        stopSync();
        setBackingSource(backingTrackEngine.selectNone());
    }, [stopSync]);

    const loadBackingFile = useCallback(async (file: File) => {
        stopSync();
        const src = await backingTrackEngine.loadAudioFile(file);
        setBackingSource(src);
        return src;
    }, [stopSync]);

    // Drift-free Sheet Auto-Play scheduler locked to absolute timeline (and real audio clock when active)
    useEffect(() => {
        if (!isAutoPlaying || !enabled) return;

        let cancelled = false;
        const timers: number[] = [];
        const startSec = timelineRef.current.tokenTimes.get(cursorRef.current) ?? 0;
        const startPerf = performance.now();
        backingTrackEngine.start(startSec, autoPlayBpm, transpose);

        const scheduleNextStep = () => {
            if (cancelled) return;

            const idx = cursorRef.current;
            const list = tokensRef.current;
            if (idx >= list.length) {
                setIsAutoPlaying(false);
                backingTrackEngine.stop();
                onStopAll();
                return;
            }

            const tok = list[idx];
            if (tok.kind !== 'note' && tok.kind !== 'chord') {
                const nextPlayable = findNextPlayableIndex(list, idx + 1);
                cursorRef.current = nextPlayable;
                setCursor(nextPlayable);
                const t = window.setTimeout(scheduleNextStep, 16);
                timers.push(t);
                return;
            }

            const baseStepMs = Math.max(45, Math.round(((60 / autoPlayBpm) / stepsPerBeat / backingSpeed) * 1000));
            const holdMs = Math.max(40, Math.round(baseStepMs * 0.85));

            tok.notes.forEach((n) => onAutoPlayNote(n, 0.8));
            const relTimer = window.setTimeout(() => {
                tok.notes.forEach((n) => onAutoReleaseNote(n));
            }, holdMs);
            timers.push(relTimer);

            advanceWithStatus(idx, 'hit');

            const nextPlayable = findNextPlayableIndex(list, idx + 1);
            if (nextPlayable >= list.length) {
                const endTimer = window.setTimeout(() => {
                    if (cancelled) return;
                    setIsAutoPlaying(false);
                    backingTrackEngine.stop();
                    onStopAll();
                }, holdMs + 150);
                timers.push(endTimer);
                return;
            }

            // Compute exact delay to next token using monotonic performance clock (never spikes to 16ms on audio seek)
            const nextExpectedSec = timelineRef.current.tokenTimes.get(nextPlayable) ?? (startSec + baseStepMs / 1000);
            const currentSheetSec = startSec + ((performance.now() - startPerf) / 1000) * backingSpeed;
            const remainingSheetSec = nextExpectedSec - currentSheetSec;
            const minSafeDelay = Math.max(40, Math.round(baseStepMs * 0.5));
            const nextDelay = Math.max(minSafeDelay, Math.round((remainingSheetSec / backingSpeed) * 1000));

            const nextTimer = window.setTimeout(scheduleNextStep, nextDelay);
            timers.push(nextTimer);
        };

        scheduleNextStep();

        return () => {
            cancelled = true;
            timers.forEach((id) => window.clearTimeout(id));
            backingTrackEngine.stop();
        };
    }, [advanceWithStatus, autoPlayBpm, backingSpeed, enabled, isAutoPlaying, onAutoPlayNote, onAutoReleaseNote, onStopAll, stepsPerBeat, transpose]);

    return {
        enabled,
        setEnabled,
        isAutoPlaying,
        autoPlayBpm,
        setAutoPlayBpm: handleSetBpm,
        stepsPerBeat,
        setStepsPerBeat: handleSetStepsPerBeat,
        toggleAutoPlay,
        stopAutoPlay,
        // Duet / Timing Sync
        isSyncActive,
        countdown,
        elapsedSec,
        totalDurationSec,
        pacemakerIndex,
        timing,
        toggleSyncMode,
        backingSource,
        backingVolume,
        backingOffsetSec,
        backingSpeed,
        violinEntryIndex,
        setBackingVolume,
        setBackingOffsetSec,
        setBackingSpeed,
        markViolinEntryAtCursor,
        setViolinEntryByPlayableOrder,
        clearViolinEntry,
        autoFitBpmToTrack,
        selectBackingPreset,
        selectBackingBuiltin,
        selectBackingNone,
        loadBackingFile,
        // Sheet state
        rawSheet,
        sheetTitle,
        tokens,
        cursor,
        chordMatchedNotes,
        expectedNotes,
        stats,
        lastErrorFlash,
        loadSheet,
        reset,
        jumpTo,
        handleNotePlayed
    };
}
