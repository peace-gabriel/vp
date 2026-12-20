import React, { useEffect, useRef, useState } from 'react';
import {
    Check,
    Edit3,
    GripHorizontal,
    Maximize2,
    Minimize2,
    Pause,
    Play,
    Plus,
    RotateCcw,
    Save,
    SkipForward,
    Trash2,
    ZoomIn,
    ZoomOut,
    X
} from 'lucide-react';
import { BUILTIN_SHEETS, type SheetToken } from '../../music/sheetFollower';

type SavedSheet = {
    id: string;
    title: string;
    sheet: string;
    updatedAt: number;
};

const SAVED_SHEETS_KEY = 'vp_saved_sheets_v1';

const loadSavedSheets = (): SavedSheet[] => {
    try {
        const raw = localStorage.getItem(SAVED_SHEETS_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.filter(
            (s): s is SavedSheet =>
                Boolean(s && typeof s.id === 'string' && typeof s.title === 'string' && typeof s.sheet === 'string')
        );
    } catch {
        return [];
    }
};

const persistSavedSheets = (sheets: SavedSheet[]) => {
    try {
        localStorage.setItem(SAVED_SHEETS_KEY, JSON.stringify(sheets));
    } catch {
        // ignore quota errors
    }
};

type WindowBounds = {
    x: number;
    y: number;
    width: number;
    height: number;
};

interface SheetFollowerPanelProps {
    title: string;
    rawSheet: string;
    tokens: SheetToken[];
    cursor: number;
    chordMatchedNotes: Set<string>;
    stats: {
        total: number;
        hits: number;
        misses: number;
        accuracy: number;
        finished: boolean;
    };
    onLoadSheet: (text: string, title?: string) => void;
    onReset: () => void;
    onJumpTo: (index: number) => void;
    onClose: () => void;
    isAutoPlaying: boolean;
    autoPlayBpm: number;
    onAutoPlayBpmChange: (bpm: number) => void;
    onToggleAutoPlay: () => void;
    onStepPlay: () => void;
}

const MIN_WIDTH = 420;
const MIN_HEIGHT = 220;

const isShiftKeyChar = (ch: string) => {
    if (ch >= 'A' && ch <= 'Z') return true;
    return '!@$%^*('.includes(ch);
};

const getDefaultBounds = (): WindowBounds => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const width = Math.min(920, Math.max(MIN_WIDTH, vw - 48));
    const height = Math.min(350, Math.max(250, vh - 310));
    const x = Math.max(12, Math.round((vw - width) / 2));
    const y = 112;
    return { x, y, width, height };
};

const clampBounds = (b: WindowBounds): WindowBounds => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const width = Math.max(MIN_WIDTH, Math.min(vw - 16, b.width));
    const height = Math.max(MIN_HEIGHT, Math.min(vh - 80, b.height));
    const x = Math.max(8, Math.min(vw - Math.min(width, 160), b.x));
    const y = Math.max(8, Math.min(vh - 80, b.y));
    return { x, y, width, height };
};

const loadStoredBounds = (): WindowBounds => {
    const raw = localStorage.getItem('vp_sheet_bounds');
    if (raw) {
        try {
            const parsed = JSON.parse(raw) as Partial<WindowBounds>;
            if (
                typeof parsed.x === 'number' &&
                typeof parsed.y === 'number' &&
                typeof parsed.width === 'number' &&
                typeof parsed.height === 'number'
            ) {
                return clampBounds({
                    x: parsed.x,
                    y: parsed.y,
                    width: parsed.width,
                    height: parsed.height
                });
            }
        } catch {
            // ignore
        }
    }
    return getDefaultBounds();
};

interface PlayableTokenButtonProps {
    index: number;
    kind: 'note' | 'chord';
    openBracket?: '[' | '{';
    closeBracket?: ']' | '}';
    keys: string[];
    notes: string[];
    status: 'pending' | 'hit' | 'miss';
    rhythm: 'fast' | 'normal' | 'hold';
    leadInBeats: number;
    stepMs: number;
    timingActive: boolean;
    isCurrent: boolean;
    matchedMask: number; // bitmask of matched chord keys so memo comparison is primitive!
    onJumpTo: (index: number) => void;
    activeRef: React.RefObject<HTMLButtonElement | null>;
}

const PlayableTokenButton = React.memo<PlayableTokenButtonProps>(({
    index,
    kind,
    openBracket,
    closeBracket,
    keys,
    notes,
    status,
    rhythm,
    leadInBeats,
    stepMs,
    timingActive,
    isCurrent,
    matchedMask,
    onJumpTo,
    activeRef
}) => {
    const showBrackets = Boolean(openBracket && closeBracket);
    const rhythmTitle = rhythm === 'fast' ? ' · Rápida (½ tempo)' : rhythm === 'hold' ? ' · Segurar' : '';
    // Total heat cycle = 1.55x target interval so 0-58% (up to ~0.95x beat) stays green, 58-78% amber, 78-100% (>1.25x) red
    const timingMs = Math.max(180, Math.round(stepMs * leadInBeats * 1.55));
    return (
        <button
            ref={isCurrent ? activeRef : undefined}
            type="button"
            onClick={() => onJumpTo(index)}
            className={`sheet-token ${kind === 'chord' ? 'is-chord' : 'is-note'} rhythm-${rhythm} status-${status} ${isCurrent ? 'is-current' : ''} ${isCurrent && timingActive ? 'is-timing-active' : ''}`}
            style={isCurrent && timingActive ? ({ '--timing-ms': `${timingMs}ms` } as React.CSSProperties) : undefined}
            title={`Notas: ${notes.join(' + ')}${rhythmTitle} (clique para pular aqui)`}
        >
            {showBrackets && <span className="sheet-bracket">{openBracket}</span>}
            {keys.map((k, kIdx) => {
                const keyHitNow = isCurrent && ((matchedMask & (1 << kIdx)) !== 0);
                const needsShift = isShiftKeyChar(k);
                return (
                    <span
                        key={kIdx}
                        className={`sheet-char ${keyHitNow ? 'char-matched' : ''} ${needsShift ? 'char-shift' : ''}`}
                    >
                        {k}
                    </span>
                );
            })}
            {showBrackets && <span className="sheet-bracket">{closeBracket}</span>}
        </button>
    );
});

const SheetFollowerPanel: React.FC<SheetFollowerPanelProps> = React.memo(({
    title,
    rawSheet,
    tokens,
    cursor,
    chordMatchedNotes,
    stats,
    onLoadSheet,
    onReset,
    onJumpTo,
    onClose,
    isAutoPlaying,
    autoPlayBpm,
    onAutoPlayBpmChange,
    onToggleAutoPlay,
    onStepPlay
}) => {
    const [fontSize, setFontSize] = useState<number>(() => {
        const stored = Number(localStorage.getItem('vp_sheet_font_size'));
        return Number.isFinite(stored) && stored >= 16 && stored <= 56 ? stored : 26;
    });
    const [bounds, setBounds] = useState<WindowBounds>(loadStoredBounds);
    const [isExpanded, setIsExpanded] = useState(false);
    const [editing, setEditing] = useState(false);
    const [isCreatingNew, setIsCreatingNew] = useState(false);
    const [savedSheets, setSavedSheets] = useState<SavedSheet[]>(loadSavedSheets);
    const [activeSavedId, setActiveSavedId] = useState<string | null>(() => {
        const stored = loadSavedSheets();
        const match = stored.find((s) => s.title === title);
        return match ? match.id : null;
    });
    const [draftText, setDraftText] = useState(rawSheet);
    const [draftTitle, setDraftTitle] = useState(title);
    const [bpmDraft, setBpmDraft] = useState<string>(String(autoPlayBpm));

    useEffect(() => {
        setBpmDraft(String(autoPlayBpm));
    }, [autoPlayBpm]);

    const tapTimestampsRef = useRef<number[]>([]);

    const handleTapBpm = () => {
        const now = performance.now();
        const recent = tapTimestampsRef.current.filter((t) => now - t < 2400);
        recent.push(now);
        tapTimestampsRef.current = recent.slice(-6);
        if (recent.length >= 2) {
            const diffs: number[] = [];
            for (let i = 1; i < recent.length; i += 1) {
                diffs.push(recent[i] - recent[i - 1]);
            }
            diffs.sort((a, b) => a - b);
            const medMs = diffs[Math.floor(diffs.length / 2)];
            if (medMs >= 100 && medMs <= 2000) {
                // Match baseStepMs = (60 / bpm / 2) * 1000 => bpm = 30000 / stepMs
                const estimatedBpm = Math.max(30, Math.min(300, Math.round(30000 / medMs)));
                onAutoPlayBpmChange(estimatedBpm);
            }
        }
    };

    const commitBpmDraft = () => {
        const parsed = Number(bpmDraft.replace(/[^\d]/g, ''));
        if (Number.isFinite(parsed) && parsed > 0) {
            const clamped = Math.max(30, Math.min(300, Math.round(parsed)));
            onAutoPlayBpmChange(clamped);
            setBpmDraft(String(clamped));
        } else {
            setBpmDraft(String(autoPlayBpm));
        }
    };

    const panelRef = useRef<HTMLElement | null>(null);
    const viewportRef = useRef<HTMLDivElement | null>(null);
    const activeTokenRef = useRef<HTMLButtonElement | null>(null);
    const lastScrolledLineYRef = useRef<number>(-1);
    const prevBoundsRef = useRef<WindowBounds | null>(null);
    const liveBoundsRef = useRef<WindowBounds>(bounds);
    liveBoundsRef.current = bounds;

    useEffect(() => {
        setDraftText(rawSheet);
        setDraftTitle(title);
    }, [rawSheet, title]);

    useEffect(() => {
        const onWindowResize = () => {
            setBounds((prev) => {
                const next = clampBounds(prev);
                localStorage.setItem('vp_sheet_bounds', JSON.stringify(next));
                return next;
            });
        };
        window.addEventListener('resize', onWindowResize);
        return () => window.removeEventListener('resize', onWindowResize);
    }, []);

    // Smart lookahead auto-scroll: keeps +1 previous line visible above the current line, plus 3-4 upcoming lines below
    useEffect(() => {
        if (editing) return;
        const viewport = viewportRef.current;
        const activeEl = activeTokenRef.current;
        if (!viewport || !activeEl) return;

        const tokenTop = activeEl.offsetTop;
        // Only scroll when the cursor moves to a new visual line (avoids horizontal jitter)
        if (Math.abs(tokenTop - lastScrolledLineYRef.current) < 6) return;
        lastScrolledLineYRef.current = tokenTop;

        const oneLineHeight = Math.round(fontSize * 1.95);
        const targetScrollTop = Math.max(0, tokenTop - oneLineHeight - 14);
        viewport.scrollTo({
            top: targetScrollTop,
            behavior: 'smooth'
        });
    }, [cursor, editing, fontSize]);

    // Ensure at least ~4 lines of height when increasing font size if needed
    const updateFontSize = (next: number) => {
        const clamped = Math.max(16, Math.min(56, next));
        setFontSize(clamped);
        localStorage.setItem('vp_sheet_font_size', String(clamped));
        lastScrolledLineYRef.current = -1;
    };

    // Zero-React-rerender GPU drag via direct DOM transform, committing state & localStorage only on pointerup
    const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        const target = e.target as HTMLElement;
        if (target.closest('button, select, input, textarea, label')) return;
        e.preventDefault();

        const panel = panelRef.current;
        if (!panel) return;

        const startX = e.clientX;
        const startY = e.clientY;
        const orig = { ...liveBoundsRef.current };
        let latest = orig;

        panel.classList.add('is-dragging');
        setIsExpanded(false);

        const onMove = (ev: PointerEvent) => {
            latest = clampBounds({
                ...orig,
                x: orig.x + (ev.clientX - startX),
                y: orig.y + (ev.clientY - startY)
            });
            panel.style.transform = `translate3d(${latest.x}px, ${latest.y}px, 0)`;
        };

        const onUp = () => {
            panel.classList.remove('is-dragging');
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            setBounds(latest);
            localStorage.setItem('vp_sheet_bounds', JSON.stringify(latest));
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    };

    // Zero-React-rerender resize via direct DOM width/height, committing only on pointerup
    const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();

        const panel = panelRef.current;
        if (!panel) return;

        const startX = e.clientX;
        const startY = e.clientY;
        const orig = { ...liveBoundsRef.current };
        let latest = orig;

        panel.classList.add('is-resizing');
        setIsExpanded(false);

        const onMove = (ev: PointerEvent) => {
            latest = clampBounds({
                ...orig,
                width: orig.width + (ev.clientX - startX),
                height: orig.height + (ev.clientY - startY)
            });
            panel.style.width = `${latest.width}px`;
            panel.style.height = `${latest.height}px`;
        };

        const onUp = () => {
            panel.classList.remove('is-resizing');
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            setBounds(latest);
            localStorage.setItem('vp_sheet_bounds', JSON.stringify(latest));
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    };

    const handleToggleExpand = () => {
        if (isExpanded && prevBoundsRef.current) {
            const restored = clampBounds(prevBoundsRef.current);
            setBounds(restored);
            localStorage.setItem('vp_sheet_bounds', JSON.stringify(restored));
            setIsExpanded(false);
        } else {
            prevBoundsRef.current = bounds;
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const expanded: WindowBounds = {
                x: 16,
                y: 80,
                width: vw - 32,
                height: Math.max(280, vh - 255)
            };
            setBounds(expanded);
            localStorage.setItem('vp_sheet_bounds', JSON.stringify(expanded));
            setIsExpanded(true);
        }
    };

    const handleNewSheet = () => {
        setIsCreatingNew(true);
        setDraftTitle('');
        setDraftText('');
        setEditing(true);
    };

    const handleSaveToLibrary = () => {
        const cleanText = draftText.trim();
        if (!cleanText) return;
        const cleanTitle = draftTitle.trim() || `Minha Sheet ${savedSheets.length + 1}`;
        const now = Date.now();

        let nextList: SavedSheet[];
        let targetId: string;

        if (!isCreatingNew && activeSavedId && savedSheets.some((s) => s.id === activeSavedId)) {
            targetId = activeSavedId;
            nextList = savedSheets.map((s) =>
                s.id === activeSavedId ? { ...s, title: cleanTitle, sheet: cleanText, updatedAt: now } : s
            );
        } else {
            targetId = `sheet_${now}_${Math.random().toString(36).slice(2, 6)}`;
            nextList = [{ id: targetId, title: cleanTitle, sheet: cleanText, updatedAt: now }, ...savedSheets];
        }

        setSavedSheets(nextList);
        persistSavedSheets(nextList);
        setActiveSavedId(targetId);
        setIsCreatingNew(false);
        onLoadSheet(cleanText, cleanTitle);
        lastScrolledLineYRef.current = -1;
        setEditing(false);
    };

    const handleDeleteSavedSheet = (idToDelete: string) => {
        const nextList = savedSheets.filter((s) => s.id !== idToDelete);
        setSavedSheets(nextList);
        persistSavedSheets(nextList);
        if (activeSavedId === idToDelete) {
            setActiveSavedId(null);
            if (nextList.length > 0) {
                setActiveSavedId(nextList[0].id);
                onLoadSheet(nextList[0].sheet, nextList[0].title);
            } else if (BUILTIN_SHEETS.length > 0) {
                onLoadSheet(BUILTIN_SHEETS[0].sheet, BUILTIN_SHEETS[0].title);
            }
        }
        setIsCreatingNew(false);
        setEditing(false);
    };

    const handleSaveEdit = () => {
        if (!draftText.trim()) return;
        onLoadSheet(draftText, draftTitle.trim() || 'Minha Partitura');
        lastScrolledLineYRef.current = -1;
        setIsCreatingNew(false);
        setEditing(false);
    };

    const currentSelectValue = (() => {
        if (activeSavedId && savedSheets.some((s) => s.id === activeSavedId)) {
            return `saved:${activeSavedId}`;
        }
        const builtin = BUILTIN_SHEETS.find((s) => s.title === title);
        if (builtin) return `builtin:${builtin.id}`;
        return '__custom__';
    })();

    // Compute bitmask only for the active token
    let currentMatchedMask = 0;
    const currentTok = tokens[cursor];
    if (currentTok && (currentTok.kind === 'note' || currentTok.kind === 'chord') && chordMatchedNotes.size > 0) {
        currentTok.notes.forEach((n, idx) => {
            if (chordMatchedNotes.has(n)) currentMatchedMask |= (1 << idx);
        });
    }

    return (
        <section
            ref={panelRef}
            className="sheet-follower-panel"
            style={{
                transform: `translate3d(${bounds.x}px, ${bounds.y}px, 0)`,
                width: `${bounds.width}px`,
                height: `${bounds.height}px`
            }}
            aria-label="Seguidor de Partitura"
        >
            <div
                className="sheet-header sheet-drag-bar"
                onPointerDown={handleHeaderPointerDown}
                onDoubleClick={() => {
                    const def = getDefaultBounds();
                    setBounds(def);
                    localStorage.setItem('vp_sheet_bounds', JSON.stringify(def));
                }}
                title="Arraste para mover a janela · Duplo clique para centralizar"
            >
                <div className="sheet-header-left">
                    <span className="sheet-drag-grip" aria-hidden="true">
                        <GripHorizontal size={16} />
                    </span>

                    <select
                        className="select-control sheet-preset-select"
                        value={currentSelectValue}
                        onChange={(e) => {
                            const val = e.target.value;
                            if (val.startsWith('saved:')) {
                                const id = val.slice(6);
                                const found = savedSheets.find((s) => s.id === id);
                                if (found) {
                                    setActiveSavedId(found.id);
                                    setIsCreatingNew(false);
                                    onLoadSheet(found.sheet, found.title);
                                    lastScrolledLineYRef.current = -1;
                                    setEditing(false);
                                }
                            } else if (val.startsWith('builtin:')) {
                                const id = val.slice(8);
                                const preset = BUILTIN_SHEETS.find((s) => s.id === id);
                                if (preset) {
                                    setActiveSavedId(null);
                                    setIsCreatingNew(false);
                                    onLoadSheet(preset.sheet, preset.title);
                                    lastScrolledLineYRef.current = -1;
                                    setEditing(false);
                                }
                            }
                            e.target.blur();
                        }}
                    >
                        {savedSheets.length > 0 && (
                            <optgroup label={`Minhas Sheets Salvas (${savedSheets.length})`}>
                                {savedSheets.map((s) => (
                                    <option key={s.id} value={`saved:${s.id}`}>
                                        ★ {s.title}
                                    </option>
                                ))}
                            </optgroup>
                        )}
                        <optgroup label="Biblioteca Padrão">
                            {BUILTIN_SHEETS.map((preset) => (
                                <option key={preset.id} value={`builtin:${preset.id}`}>
                                    {preset.title} — {preset.composer}
                                </option>
                            ))}
                        </optgroup>
                        {currentSelectValue === '__custom__' && (
                            <option value="__custom__">{title}</option>
                        )}
                    </select>

                    <div className="sheet-stats">
                        <span className="sheet-stat-hit">{stats.hits} ✓</span>
                        <span className="sheet-stat-miss">{stats.misses} ✕</span>
                        <span className="sheet-stat-acc">{stats.accuracy}%</span>
                    </div>
                </div>

                <div className="sheet-header-right">
                    <div className="pill-cluster" title="Auto-Play da partitura com velocidade em BPM">
                        <button
                            type="button"
                            className={`btn compact-toggle ${isAutoPlaying ? 'active' : ''}`}
                            onClick={onToggleAutoPlay}
                            style={{ minHeight: '28px', padding: '0.25rem 0.55rem' }}
                            title={isAutoPlaying ? 'Pausar Auto-Play' : 'Tocar partitura automaticamente'}
                        >
                            {isAutoPlaying ? <Pause size={13} /> : <Play size={13} />}
                            {isAutoPlaying ? 'Pausar' : 'Auto'}
                        </button>
                        <button
                            type="button"
                            className="btn compact-toggle"
                            onPointerDown={(e) => {
                                e.preventDefault();
                                onStepPlay();
                            }}
                            style={{ minHeight: '28px', padding: '0.25rem 0.55rem' }}
                            title="Tocar a nota/acorde atual no seu ritmo (clique a cada batida!)"
                        >
                            <SkipForward size={13} />
                            Passo
                        </button>
                        <input
                            type="range"
                            min={35}
                            max={240}
                            step={1}
                            value={autoPlayBpm}
                            onChange={(e) => onAutoPlayBpmChange(Number(e.target.value))}
                            style={{ width: '74px', accentColor: '#38bdf8', cursor: 'pointer' }}
                            aria-label="Velocidade do Auto-Play em BPM"
                            title={`Velocidade: ${autoPlayBpm} BPM (arraste para ajustar)`}
                        />
                        <input
                            type="text"
                            inputMode="numeric"
                            value={bpmDraft}
                            onChange={(e) => setBpmDraft(e.target.value.replace(/[^\d]/g, '').slice(0, 3))}
                            onBlur={commitBpmDraft}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    commitBpmDraft();
                                    (e.target as HTMLInputElement).blur();
                                }
                            }}
                            className="bpm-input"
                            style={{ width: '40px', textAlign: 'center' }}
                            aria-label="Digitar BPM exato"
                            title="Digite o BPM exato e aperte Enter"
                        />
                        <span className="sheet-bpm-unit">BPM</span>
                        <button
                            type="button"
                            className="btn compact-toggle"
                            onPointerDown={(e) => {
                                e.preventDefault();
                                handleTapBpm();
                            }}
                            style={{ minHeight: '26px', padding: '0.18rem 0.45rem', fontSize: '0.72rem' }}
                            title="Clique no ritmo das notas (2 a 4x) para calibrar o BPM exato da música"
                        >
                            Tap
                        </button>
                    </div>

                    <div className="pill-cluster">
                        <button
                            type="button"
                            className="icon-btn"
                            onClick={() => updateFontSize(fontSize - 3)}
                            title="Diminuir fonte"
                        >
                            <ZoomOut size={14} />
                        </button>
                        <span className="sheet-font-badge">{fontSize}px</span>
                        <button
                            type="button"
                            className="icon-btn"
                            onClick={() => updateFontSize(fontSize + 3)}
                            title="Aumentar fonte"
                        >
                            <ZoomIn size={14} />
                        </button>
                    </div>

                    <button
                        type="button"
                        className="btn compact-toggle"
                        onClick={handleToggleExpand}
                        title={isExpanded ? 'Restaurar tamanho' : 'Expandir janela'}
                    >
                        {isExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                        {isExpanded ? 'Restaurar' : 'Expandir'}
                    </button>

                    <button
                        type="button"
                        className="btn compact-toggle"
                        onClick={handleNewSheet}
                        title="Criar nova folha e salvar na sua lista de sheets"
                    >
                        <Plus size={14} /> Nova
                    </button>

                    <button
                        type="button"
                        className={`btn compact-toggle ${editing && !isCreatingNew ? 'active' : ''}`}
                        onClick={() => {
                            if (editing) {
                                setEditing(false);
                                setIsCreatingNew(false);
                            } else {
                                setIsCreatingNew(false);
                                setDraftTitle(title);
                                setDraftText(rawSheet);
                                setEditing(true);
                            }
                        }}
                        title="Colar ou editar partitura atual"
                    >
                        <Edit3 size={14} /> {editing ? 'Ver' : 'Editar'}
                    </button>

                    <button
                        type="button"
                        className="icon-btn"
                        onClick={() => {
                            lastScrolledLineYRef.current = -1;
                            onReset();
                        }}
                        title="Reiniciar partitura"
                    >
                        <RotateCcw size={14} />
                    </button>

                    <button
                        type="button"
                        className="icon-btn"
                        onClick={onClose}
                        title="Fechar Sheet"
                    >
                        <X size={15} />
                    </button>
                </div>
            </div>

            {editing ? (
                <div className="sheet-editor">
                    <input
                        type="text"
                        className="text-input"
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        placeholder="Nome da música"
                    />
                    <textarea
                        className="text-input sheet-textarea"
                        value={draftText}
                        onChange={(e) => setDraftText(e.target.value)}
                        placeholder="Cole sua partitura Virtual Piano aqui. Ex: [ep] u [tp] u | f D f D f a d s"
                        spellCheck={false}
                    />
                    <div className="sheet-editor-footer">
                        <span className="sheet-hint">
                            {isCreatingNew
                                ? 'Nova folha: dê um nome, cole sua sheet e clique em Salvar na Lista.'
                                : 'Dica: colchetes [ep] exigem apertar juntas; maiúsculas usam Shift.'}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            {!isCreatingNew && activeSavedId && (
                                <button
                                    type="button"
                                    className="btn compact-toggle"
                                    onClick={() => handleDeleteSavedSheet(activeSavedId)}
                                    title="Remover esta sheet da sua lista salva"
                                    style={{ color: '#fda4af', borderColor: 'rgba(244,63,94,0.4)' }}
                                >
                                    <Trash2 size={14} /> Excluir
                                </button>
                            )}
                            {!isCreatingNew && (
                                <button
                                    type="button"
                                    className="btn compact-toggle"
                                    onClick={handleSaveEdit}
                                    disabled={!draftText.trim()}
                                    title="Aplicar só nesta sessão sem salvar na lista"
                                >
                                    <Check size={14} /> Só Aplicar
                                </button>
                            )}
                            <button
                                type="button"
                                className="btn btn-primary"
                                onClick={handleSaveToLibrary}
                                disabled={!draftText.trim()}
                                title="Salvar permanentemente no seletor de sheets"
                            >
                                <Save size={15} /> {isCreatingNew || !activeSavedId ? 'Salvar na Lista' : 'Atualizar Salva'}
                            </button>
                        </div>
                    </div>
                </div>
            ) : (
                <div
                    ref={viewportRef}
                    className="sheet-viewport"
                    style={{ fontSize: `${fontSize}px` }}
                >
                    {tokens.map((tok, idx) => {
                        if (tok.kind === 'newline') {
                            return <div key={tok.id} className="sheet-line-break" />;
                        }

                        if (tok.kind === 'meta') {
                            return (
                                <div key={tok.id} className="sheet-meta-line">
                                    {tok.raw}
                                </div>
                            );
                        }

                        if (tok.kind === 'pause') {
                            return (
                                <span
                                    key={tok.id}
                                    className={`sheet-pause-token ${tok.raw.startsWith('.') ? 'is-dots' : tok.raw.startsWith('-') ? 'is-dash' : ''}`}
                                    aria-hidden="true"
                                >
                                    {tok.raw}
                                </span>
                            );
                        }

                        if (tok.kind !== 'note' && tok.kind !== 'chord') return null;

                        const isCurrent = idx === cursor;
                        const baseStepMs = Math.max(85, Math.round((60 / autoPlayBpm / 2) * 1000));
                        // Lead-in time BEFORE this note comes from the PREVIOUS playable token's duration/pause!
                        let leadInBeats = 1.0;
                        if (isCurrent) {
                            for (let p = idx - 1; p >= 0; p -= 1) {
                                const prevTok = tokens[p];
                                if (prevTok.kind === 'note' || prevTok.kind === 'chord') {
                                    leadInBeats = prevTok.rhythm === 'fast' ? 0.55 : prevTok.durationBeats;
                                    break;
                                }
                            }
                        }
                        const timingActive = isAutoPlaying || (stats.hits + stats.misses > 0);
                        return (
                            <PlayableTokenButton
                                key={tok.id}
                                index={idx}
                                kind={tok.kind}
                                openBracket={tok.openBracket}
                                closeBracket={tok.closeBracket}
                                keys={tok.keys}
                                notes={tok.notes}
                                status={tok.status}
                                rhythm={tok.rhythm}
                                leadInBeats={leadInBeats}
                                stepMs={baseStepMs}
                                timingActive={timingActive}
                                isCurrent={isCurrent}
                                matchedMask={isCurrent ? currentMatchedMask : 0}
                                onJumpTo={onJumpTo}
                                activeRef={activeTokenRef}
                            />
                        );
                    })}

                    {stats.finished && (
                        <div className="sheet-finished-banner">
                            <div className="sheet-summary-top">
                                <div>
                                    <div className="sheet-summary-title">Resultado Final da Partitura</div>
                                    <div className="sheet-summary-counts">
                                        <span className="sheet-stat-hit">{stats.hits} acertos</span>
                                        <span>·</span>
                                        <span className="sheet-stat-miss">{stats.misses} erros</span>
                                        <span>·</span>
                                        <span className="sheet-stat-acc">{stats.accuracy}% precisão ({stats.total} passos)</span>
                                    </div>
                                </div>
                                <button type="button" className="btn btn-primary compact-toggle" onClick={onReset}>
                                    <RotateCcw size={13} /> Tocar Novamente
                                </button>
                            </div>
                            <div className="sheet-summary-bar" aria-label="Proporção de acertos e erros">
                                <div
                                    className="sheet-summary-bar-hit"
                                    style={{ width: `${stats.accuracy}%` }}
                                />
                            </div>
                        </div>
                    )}
                </div>
            )}

            <div className="sheet-legend">
                <span><i className="legend-dot dot-hit" /> No tempo → <i className="legend-dot dot-miss" /> Atrasado</span>
                <span><i className="legend-dot dot-shift" /> Shift</span>
                <span><i className="legend-dot dot-fast" /> Rápida ( )</span>
                <span><i className="legend-dot dot-hold" /> Segurar - / ...</span>
            </div>

            <div
                className="sheet-resize-handle"
                onPointerDown={handleResizePointerDown}
                title="Arraste para redimensionar"
                aria-hidden="true"
            />
        </section>
    );
});

export default SheetFollowerPanel;
