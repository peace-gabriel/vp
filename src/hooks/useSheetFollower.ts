import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    BUILTIN_SHEETS,
    extractSheetMeta,
    findNextPlayableIndex,
    tokenizeVirtualPianoSheet,
    type SheetToken
} from '../music/sheetFollower';

const CHORD_WINDOW_MS = 320;
const CHORD_MISS_COOLDOWN_MS = 140;
const BPM_BY_SHEET_KEY = 'vp_sheet_bpm_by_title_v1';

const loadSavedBpmForTitle = (sheetTitle: string): number | null => {
    try {
        const raw = localStorage.getItem(BPM_BY_SHEET_KEY);
        if (!raw) return null;
        const map = JSON.parse(raw) as Record<string, number>;
        const val = Number(map?.[sheetTitle]);
        return Number.isFinite(val) && val >= 30 && val <= 300 ? val : null;
    } catch {
        return null;
    }
};

const saveBpmForTitle = (sheetTitle: string, bpm: number) => {
    try {
        const raw = localStorage.getItem(BPM_BY_SHEET_KEY);
        const map = raw ? (JSON.parse(raw) as Record<string, number>) : {};
        map[sheetTitle] = bpm;
        localStorage.setItem(BPM_BY_SHEET_KEY, JSON.stringify(map));
    } catch {
        // ignore storage errors
    }
};

interface UseSheetFollowerOptions {
    onAutoPlayNote: (note: string, velocity?: number) => void;
    onAutoReleaseNote: (note: string) => void;
    onStopAll: () => void;
}

export function useSheetFollower({
    onAutoPlayNote,
    onAutoReleaseNote,
    onStopAll
}: UseSheetFollowerOptions) {
    const [enabled, setEnabled] = useState(false);
    const [isAutoPlaying, setIsAutoPlaying] = useState(false);
    const [autoPlayBpm, setAutoPlayBpm] = useState<number>(() => {
        const stored = Number(localStorage.getItem('vp_sheet_bpm'));
        return Number.isFinite(stored) && stored >= 30 && stored <= 300 ? stored : 110;
    });
    const [rawSheet, setRawSheet] = useState<string>(() => {
        return localStorage.getItem('vp_sheet_follower_text') ?? BUILTIN_SHEETS[3].sheet;
    });
    const [sheetTitle, setSheetTitle] = useState<string>(() => {
        return localStorage.getItem('vp_sheet_follower_title') ?? BUILTIN_SHEETS[3].title;
    });

    const [tokens, setTokens] = useState<SheetToken[]>(() => tokenizeVirtualPianoSheet(rawSheet));
    const [cursor, setCursor] = useState<number>(() => findNextPlayableIndex(tokenizeVirtualPianoSheet(rawSheet), 0));
    const [chordMatchedNotes, setChordMatchedNotes] = useState<Set<string>>(new Set());
    const [lastErrorFlash, setLastErrorFlash] = useState(0);

    const tokensRef = useRef(tokens);
    const cursorRef = useRef(cursor);
    const chordMatchedRef = useRef<Set<string>>(new Set());
    const chordStartedAtRef = useRef<number | null>(null);
    const chordTimeoutRef = useRef<number | null>(null);
    const missCooldownUntilRef = useRef<number>(0);

    tokensRef.current = tokens;
    cursorRef.current = cursor;

    const clearChordWindow = useCallback(() => {
        if (chordTimeoutRef.current !== null) {
            window.clearTimeout(chordTimeoutRef.current);
            chordTimeoutRef.current = null;
        }
        chordStartedAtRef.current = null;
        chordMatchedRef.current = new Set();
        setChordMatchedNotes(new Set());
    }, []);

    const loadSheet = useCallback((text: string, title = 'Partitura Customizada') => {
        setIsAutoPlaying(false);
        clearChordWindow();
        const parsed = tokenizeVirtualPianoSheet(text);
        const firstIdx = findNextPlayableIndex(parsed, 0);
        const meta = extractSheetMeta(text);
        const savedTitleBpm = loadSavedBpmForTitle(title);
        const nextBpm = savedTitleBpm ?? meta.bpm;
        if (nextBpm) {
            setAutoPlayBpm(nextBpm);
            localStorage.setItem('vp_sheet_bpm', String(nextBpm));
        }
        setRawSheet(text);
        setSheetTitle(title);
        setTokens(parsed);
        setCursor(firstIdx);
        tokensRef.current = parsed;
        cursorRef.current = firstIdx;
        localStorage.setItem('vp_sheet_follower_text', text);
        localStorage.setItem('vp_sheet_follower_title', title);
    }, [clearChordWindow]);

    const reset = useCallback(() => {
        setIsAutoPlaying(false);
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
    }, [clearChordWindow, onStopAll]);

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
    }, [clearChordWindow]);

    const advanceWithStatus = useCallback((index: number, status: 'hit' | 'miss') => {
        clearChordWindow();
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
    }, [clearChordWindow]);

    /**
     * Called whenever the user presses a note (via PC keyboard, mouse, or MIDI).
     * - Single note token: exact match -> green & advance; wrong note -> red & advance.
     * - Chord token [ep]: all chord notes must be pressed together (within CHORD_WINDOW_MS) -> green & advance;
     *   pressing a wrong note or failing to complete the chord in time -> red & advance.
     */
    const handleNotePlayed = useCallback((note: string, currentlyHeldNotes: Set<string>) => {
        if (!enabled) return;

        const idx = cursorRef.current;
        const currentTokens = tokensRef.current;
        if (idx >= currentTokens.length) return;

        const token = currentTokens[idx];
        if (token.kind !== 'note' && token.kind !== 'chord') return;

        const now = performance.now();

        // After a chord miss, ignore leftover simultaneous fingers from that same chord press
        // unless the user already pressed the exact next expected note.
        if (now < missCooldownUntilRef.current) {
            const expectedNext = new Set(token.notes);
            if (!expectedNext.has(note)) {
                return;
            }
        }

        // Single note
        if (token.notes.length === 1) {
            if (token.notes[0] === note) {
                advanceWithStatus(idx, 'hit');
            } else {
                advanceWithStatus(idx, 'miss');
            }
            return;
        }

        // Chord token (e.g. [ep] or {leu})
        const expectedSet = new Set(token.notes);
        if (!expectedSet.has(note)) {
            // Wrong note pressed during chord -> mark red once, advance, and shield the next token
            // from the other simultaneous fingers of this same chord press.
            missCooldownUntilRef.current = now + CHORD_MISS_COOLDOWN_MS;
            advanceWithStatus(idx, 'miss');
            return;
        }

        if (chordStartedAtRef.current === null || now - chordStartedAtRef.current > CHORD_WINDOW_MS) {
            chordStartedAtRef.current = now;
            chordMatchedRef.current = new Set();
        }

        // Include both newly pressed note and any currently held notes that belong to the chord
        chordMatchedRef.current.add(note);
        currentlyHeldNotes.forEach((held) => {
            if (expectedSet.has(held)) chordMatchedRef.current.add(held);
        });

        const matchedCopy = new Set(chordMatchedRef.current);
        setChordMatchedNotes(matchedCopy);

        const allMatched = token.notes.every((n) => matchedCopy.has(n));
        if (allMatched) {
            advanceWithStatus(idx, 'hit');
            return;
        }

        // If the user doesn't press the remaining notes of the chord within CHORD_WINDOW_MS,
        // mark as miss (red) and move on automatically so it feels responsive like Virtual Piano
        if (chordTimeoutRef.current !== null) {
            window.clearTimeout(chordTimeoutRef.current);
        }
        chordTimeoutRef.current = window.setTimeout(() => {
            if (cursorRef.current === idx && chordMatchedRef.current.size < token.notes.length) {
                advanceWithStatus(idx, 'miss');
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
        const clamped = Math.max(30, Math.min(300, Math.round(bpm) || 110));
        setAutoPlayBpm(clamped);
        localStorage.setItem('vp_sheet_bpm', String(clamped));
        saveBpmForTitle(sheetTitle, clamped);
    }, [sheetTitle]);

    const stopAutoPlay = useCallback(() => {
        setIsAutoPlaying(false);
        onStopAll();
    }, [onStopAll]);

    const stepPlayNext = useCallback(() => {
        setIsAutoPlaying(false);
        let idx = cursorRef.current;
        let list = tokensRef.current;

        if (idx >= list.length) {
            const resetTokens = list.map((tok) =>
                tok.kind === 'note' || tok.kind === 'chord' ? { ...tok, status: 'pending' as const } : tok
            );
            tokensRef.current = resetTokens;
            setTokens(resetTokens);
            idx = findNextPlayableIndex(resetTokens, 0);
            cursorRef.current = idx;
            setCursor(idx);
            list = resetTokens;
        }

        idx = findNextPlayableIndex(list, idx);
        if (idx >= list.length) return;

        const tok = list[idx];
        if (tok.kind !== 'note' && tok.kind !== 'chord') return;

        tok.notes.forEach((n) => onAutoPlayNote(n, 0.82));
        window.setTimeout(() => {
            tok.notes.forEach((n) => onAutoReleaseNote(n));
        }, 420);

        advanceWithStatus(idx, 'hit');
    }, [advanceWithStatus, onAutoPlayNote, onAutoReleaseNote]);

    const toggleAutoPlay = useCallback(() => {
        setIsAutoPlaying((prev) => {
            if (prev) {
                onStopAll();
                return false;
            }
            if (cursorRef.current >= tokensRef.current.length) {
                // Restart from beginning if already finished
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
    }, [onStopAll]);

    // Stop autoplay automatically if Sheet panel is closed
    useEffect(() => {
        if (!enabled && isAutoPlaying) {
            setIsAutoPlaying(false);
            onStopAll();
        }
    }, [enabled, isAutoPlaying, onStopAll]);

    // Sheet Auto-Play scheduler driven by autoPlayBpm
    useEffect(() => {
        if (!isAutoPlaying || !enabled) return;

        let cancelled = false;
        const timers: number[] = [];

        const scheduleNextStep = () => {
            if (cancelled) return;

            const idx = cursorRef.current;
            const list = tokensRef.current;
            if (idx >= list.length) {
                setIsAutoPlaying(false);
                onStopAll();
                return;
            }

            const tok = list[idx];
            if (tok.kind !== 'note' && tok.kind !== 'chord') {
                const nextPlayable = findNextPlayableIndex(list, idx + 1);
                cursorRef.current = nextPlayable;
                setCursor(nextPlayable);
                const t = window.setTimeout(scheduleNextStep, 40);
                timers.push(t);
                return;
            }

            // Play all notes in this token (chord or single note) respecting fast/normal/hold rhythm!
            const baseStepMs = Math.max(85, Math.round((60 / autoPlayBpm / 2) * 1000));
            const rhythmFactor = tok.rhythm === 'fast' ? 0.55 : 1.0;

            // Sum only real pause markers (-, --, ..., ,) — newlines & '|' are purely visual and must NOT cause hiccups!
            let extraPauseBeats = 0;
            const nextPlayable = findNextPlayableIndex(list, idx + 1);
            for (let k = idx + 1; k < nextPlayable; k++) {
                const between = list[k];
                if (between.kind === 'pause' && between.pauseBeats > 0) {
                    extraPauseBeats += between.pauseBeats;
                }
            }

            const nextDelay = Math.max(60, Math.round(baseStepMs * Math.min(4.5, rhythmFactor + extraPauseBeats)));
            const holdMs = Math.max(65, Math.round(nextDelay * 0.88));

            tok.notes.forEach((n) => onAutoPlayNote(n, 0.8));
            const relTimer = window.setTimeout(() => {
                tok.notes.forEach((n) => onAutoReleaseNote(n));
            }, holdMs);
            timers.push(relTimer);

            advanceWithStatus(idx, 'hit');

            const nextTimer = window.setTimeout(scheduleNextStep, nextDelay);
            timers.push(nextTimer);
        };

        scheduleNextStep();

        return () => {
            cancelled = true;
            timers.forEach((id) => window.clearTimeout(id));
        };
    }, [advanceWithStatus, autoPlayBpm, enabled, isAutoPlaying, onAutoPlayNote, onAutoReleaseNote, onStopAll]);

    return {
        enabled,
        setEnabled,
        isAutoPlaying,
        autoPlayBpm,
        setAutoPlayBpm: handleSetBpm,
        toggleAutoPlay,
        stopAutoPlay,
        stepPlayNext,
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
