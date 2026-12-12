import React, { useEffect, useRef, useState } from 'react';
import {
    Check,
    Clock,
    Edit3,
    GripHorizontal,
    Maximize2,
    Minimize2,
    Music,
    Pause,
    Play,
    RotateCcw,
    SlidersHorizontal,
    Square,
    Upload,
    Volume2,
    ZoomIn,
    ZoomOut,
    X
} from 'lucide-react';
import { BUILTIN_SHEETS, type SheetToken } from '../../music/sheetFollower';
import type { BackingTrackSource } from '../../audio/BackingTrackEngine';
import type { TimingMetrics } from '../../hooks/useSheetFollower';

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
    onSelectPreset: (presetId: string) => void;
    onReset: () => void;
    onJumpTo: (index: number) => void;
    onClose: () => void;
    isAutoPlaying: boolean;
    autoPlayBpm: number;
    onAutoPlayBpmChange: (bpm: number) => void;
    stepsPerBeat: 2 | 4;
    onStepsPerBeatChange: (sub: 2 | 4) => void;
    onToggleAutoPlay: () => void;
    // Duet & Timing Sync
    isSyncActive: boolean;
    countdown: number;
    elapsedSec: number;
    totalDurationSec: number;
    pacemakerIndex: number;
    timing: TimingMetrics;
    onToggleSyncMode: () => void;
    backingSource: BackingTrackSource;
    backingVolume: number;
    backingOffsetSec: number;
    backingSpeed: number;
    violinEntryIndex: number | null;
    onBackingVolumeChange: (vol: number) => void;
    onBackingOffsetChange: (sec: number) => void;
    onBackingSpeedChange: (rate: number) => void;
    onMarkViolinEntry: () => void;
    onAutoFitBpm: () => void;
    onSelectBackingPreset: (presetId: string) => void;
    onSelectBackingBuiltin: () => void;
    onSelectBackingNone: () => void;
    onLoadBackingFile: (file: File) => Promise<void>;
}

const formatClock = (sec: number) => {
    const clamped = Math.max(0, Math.floor(sec));
    const m = Math.floor(clamped / 60);
    const s = clamped % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
};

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
    isCurrent: boolean;
    isPacemaker: boolean;
    isViolinEntry: boolean;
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
    isCurrent,
    isPacemaker,
    isViolinEntry,
    matchedMask,
    onJumpTo,
    activeRef
}) => {
    const showBrackets = Boolean(openBracket && closeBracket);
    return (
        <button
            ref={isCurrent ? activeRef : undefined}
            type="button"
            onClick={(e) => {
                onJumpTo(index);
                e.currentTarget.blur();
            }}
            className={`sheet-token ${kind === 'chord' ? 'is-chord' : 'is-note'} status-${status} ${isCurrent ? 'is-current' : ''} ${isPacemaker ? 'is-pacemaker' : ''} ${isViolinEntry ? 'is-violin-entry' : ''}`}
            title={isViolinEntry ? `🎻 Violino entra aqui · Notas: ${notes.join(' + ')}` : `Notas: ${notes.join(' + ')} (clique para pular aqui)`}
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
    onSelectPreset,
    onReset,
    onJumpTo,
    onClose,
    isAutoPlaying,
    autoPlayBpm,
    onAutoPlayBpmChange,
    stepsPerBeat,
    onStepsPerBeatChange,
    onToggleAutoPlay,
    isSyncActive,
    countdown,
    elapsedSec,
    totalDurationSec,
    pacemakerIndex,
    timing,
    onToggleSyncMode,
    backingSource,
    backingVolume,
    backingOffsetSec,
    backingSpeed,
    violinEntryIndex,
    onBackingVolumeChange,
    onBackingOffsetChange,
    onBackingSpeedChange,
    onMarkViolinEntry,
    onAutoFitBpm,
    onSelectBackingPreset,
    onSelectBackingBuiltin,
    onSelectBackingNone,
    onLoadBackingFile
}) => {
    const [fontSize, setFontSize] = useState<number>(() => {
        const stored = Number(localStorage.getItem('vp_sheet_font_size'));
        return Number.isFinite(stored) && stored >= 16 && stored <= 56 ? stored : 26;
    });
    const [bounds, setBounds] = useState<WindowBounds>(loadStoredBounds);
    const [isExpanded, setIsExpanded] = useState(false);
    const [editing, setEditing] = useState(false);
    const [showAdvancedSync, setShowAdvancedSync] = useState(false);
    const [draftText, setDraftText] = useState(rawSheet);
    const [draftTitle, setDraftTitle] = useState(title);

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

        // Measure actual rendered row height (token + flex gap + line-break spacer) so exactly 1 full previous line stays visible
        const realRowHeight = activeEl.offsetHeight + 30;
        const targetScrollTop = Math.max(0, tokenTop - realRowHeight - 12);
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

    const handleSaveEdit = () => {
        if (!draftText.trim()) return;
        onLoadSheet(draftText, draftTitle.trim() || 'Minha Partitura');
        lastScrolledLineYRef.current = -1;
        setEditing(false);
    };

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
                        value={BUILTIN_SHEETS.some((s) => s.title === title) ? title : '__custom__'}
                        onChange={(e) => {
                            const preset = BUILTIN_SHEETS.find((s) => s.title === e.target.value);
                            if (preset) {
                                onSelectPreset(preset.id);
                                lastScrolledLineYRef.current = -1;
                                setEditing(false);
                            }
                            e.target.blur();
                        }}
                    >
                        {BUILTIN_SHEETS.map((preset) => (
                            <option key={preset.id} value={preset.title}>
                                {preset.title} — {preset.composer}
                            </option>
                        ))}
                        {!BUILTIN_SHEETS.some((s) => s.title === title) && (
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
                        className="icon-btn"
                        onClick={handleToggleExpand}
                        title={isExpanded ? 'Restaurar tamanho' : 'Expandir janela'}
                    >
                        {isExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                    </button>

                    <button
                        type="button"
                        className={`btn compact-toggle ${editing ? 'active' : ''}`}
                        onClick={() => setEditing(!editing)}
                        title="Colar ou editar partitura"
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

            {!editing && (
                <>
                    <div className="sheet-duet-bar">
                        <button
                            type="button"
                            className="btn btn-primary compact-toggle"
                            onClick={onToggleSyncMode}
                            style={{ minHeight: '30px', padding: '0.28rem 0.72rem' }}
                            title="Tocar junto com o violino seguindo o Guia de Tempo"
                        >
                            {countdown > 0 ? (
                                <>Começando em {countdown}...</>
                            ) : isSyncActive ? (
                                <><Square size={12} /> Parar</>
                            ) : (
                                <><Music size={13} /> Tocar com Violino</>
                            )}
                        </button>

                        <button
                            type="button"
                            className={`btn compact-toggle ${isAutoPlaying ? 'active' : ''}`}
                            onClick={onToggleAutoPlay}
                            style={{ minHeight: '30px', padding: '0.28rem 0.65rem' }}
                            title="Ouvir o piano + violino tocando juntos automaticamente"
                        >
                            {isAutoPlaying ? <Pause size={13} /> : <Play size={13} />}
                            {isAutoPlaying ? 'Pausar Demo' : 'Ouvir Demo'}
                        </button>

                        <div className="pill-cluster" title="Andamento do piano e do guia (BPM)">
                            <button
                                type="button"
                                className="icon-btn compact-step-btn"
                                onClick={() => onAutoPlayBpmChange(autoPlayBpm - 5)}
                                title="Mais devagar (-5 BPM)"
                            >
                                −
                            </button>
                            <span className="sheet-font-badge" style={{ minWidth: '54px' }}>{autoPlayBpm} BPM</span>
                            <button
                                type="button"
                                className="icon-btn compact-step-btn"
                                onClick={() => onAutoPlayBpmChange(autoPlayBpm + 5)}
                                title="Mais rápido (+5 BPM)"
                            >
                                +
                            </button>
                        </div>

                        <select
                            className="select-control"
                            style={{ minWidth: 0, width: '74px', padding: '0.28rem 0.35rem', fontSize: '0.75rem', fontWeight: 700 }}
                            value={backingSpeed}
                            onChange={(e) => {
                                onBackingSpeedChange(Number(e.target.value));
                                e.target.blur();
                            }}
                            title="Velocidade do violino e do guia de tempo juntos"
                            aria-label="Velocidade"
                        >
                            <option value={0.6}>0.6x</option>
                            <option value={0.75}>0.75x</option>
                            <option value={0.85}>0.85x</option>
                            <option value={1}>1.0x</option>
                            <option value={1.15}>1.15x</option>
                        </select>

                        {backingSource.kind !== 'none' && (
                            <div className="sheet-duet-vol" title="Volume do violino">
                                <Volume2 size={13} />
                                <input
                                    type="range"
                                    min="0"
                                    max="1"
                                    step="0.05"
                                    value={backingVolume}
                                    onChange={(e) => onBackingVolumeChange(parseFloat(e.target.value))}
                                    style={{ width: '56px' }}
                                />
                            </div>
                        )}

                        <button
                            type="button"
                            className={`btn compact-toggle ${violinEntryIndex !== null ? 'active' : ''}`}
                            onClick={onMarkViolinEntry}
                            style={{ minHeight: '30px', padding: '0.26rem 0.58rem', fontSize: '0.73rem' }}
                            title="Clique em qualquer nota da partitura e depois aqui para definir exatamente onde o violino deve entrar"
                        >
                            🎻 Violino entra aqui
                        </button>

                        <button
                            type="button"
                            className={`icon-btn ${showAdvancedSync ? 'active' : ''}`}
                            onClick={() => setShowAdvancedSync((v) => !v)}
                            title="Ajustes avançados (trocar faixa MP3, BPM, 1/8 vs 1/16, Offset)"
                        >
                            <SlidersHorizontal size={14} />
                        </button>

                        <div className="sheet-clock-group">
                            <span className="sheet-clock">
                                <Clock size={12} /> {formatClock(elapsedSec)} / {formatClock(totalDurationSec)}
                            </span>

                            {isSyncActive && timing.status !== 'idle' && (
                                <span className={`sheet-timing-badge timing-${timing.status}`}>
                                    {timing.status === 'on-time'
                                        ? 'No tempo'
                                        : timing.status === 'late'
                                            ? `Atrasado +${(timing.lastDeltaMs / 1000).toFixed(1)}s`
                                            : `Adiantado ${(timing.lastDeltaMs / 1000).toFixed(1)}s`}
                                </span>
                            )}
                        </div>
                    </div>

                    {showAdvancedSync && (
                        <div className="sheet-duet-bar sheet-advanced-bar">
                            <select
                                className="select-control sheet-track-select"
                                value={backingSource.kind === 'preset-url' ? `preset:${backingSource.id}` : backingSource.kind}
                                onChange={(e) => {
                                    const v = e.target.value;
                                    if (v.startsWith('preset:')) onSelectBackingPreset(v.replace('preset:', ''));
                                    else if (v === 'builtin-violin') onSelectBackingBuiltin();
                                    else if (v === 'none') onSelectBackingNone();
                                    e.target.blur();
                                }}
                                aria-label="Faixa de acompanhamento"
                            >
                                <option value="preset:experience-violin">🎻 Experience — Violino</option>
                                <option value="builtin-violin">Violino Neoclássico (Sintético)</option>
                                <option value="none">Sem áudio (só guia de tempo)</option>
                                {backingSource.kind === 'file' && (
                                    <option value="file">🎵 {backingSource.name}</option>
                                )}
                            </select>

                            <label className="btn compact-toggle" style={{ minHeight: '26px', padding: '0.2rem 0.5rem' }} title="Carregar faixa própria (.mp3, .wav, .ogg)">
                                <Upload size={12} /> + MP3/WAV
                                <input
                                    type="file"
                                    accept="audio/*,.mp3,.wav,.ogg,.m4a"
                                    style={{ display: 'none' }}
                                    onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        if (file) void onLoadBackingFile(file);
                                        e.target.value = '';
                                    }}
                                />
                            </label>

                            <div className="pill-cluster">
                                <input
                                    type="number"
                                    min={30}
                                    max={300}
                                    step={1}
                                    value={autoPlayBpm}
                                    onChange={(e) => onAutoPlayBpmChange(Number(e.target.value))}
                                    className="bpm-input"
                                    aria-label="BPM"
                                />
                                <span className="sheet-bpm-unit">BPM</span>
                                <button
                                    type="button"
                                    className="icon-btn"
                                    style={{ width: 'auto', padding: '0 0.38rem', fontSize: '0.7rem', fontWeight: 700 }}
                                    onClick={() => onStepsPerBeatChange(stepsPerBeat === 4 ? 2 : 4)}
                                >
                                    {stepsPerBeat === 4 ? '1/16' : '1/8'}
                                </button>
                            </div>

                            {(backingSource.kind === 'file' || backingSource.kind === 'preset-url') && (
                                <>
                                    <div className="sheet-duet-offset">
                                        <span>Offset</span>
                                        <input
                                            type="number"
                                            min={-30}
                                            max={30}
                                            step={0.5}
                                            value={backingOffsetSec}
                                            onChange={(e) => onBackingOffsetChange(Number(e.target.value) || 0)}
                                            className="bpm-input"
                                            style={{ width: '44px' }}
                                        />
                                        <span>s</span>
                                    </div>
                                    <button
                                        type="button"
                                        className="btn compact-toggle"
                                        style={{ minHeight: '26px', padding: '0.2rem 0.45rem', fontSize: '0.72rem' }}
                                        onClick={onAutoFitBpm}
                                    >
                                        Auto-Sync
                                    </button>
                                </>
                            )}
                        </div>
                    )}
                </>
            )}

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
                            Dica: colchetes <code>[ep]</code> exigem apertar as teclas juntas; maiúsculas usam <code>Shift</code>.
                        </span>
                        <button type="button" className="btn btn-primary" onClick={handleSaveEdit}>
                            <Check size={15} /> Aplicar Partitura
                        </button>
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
                        const isPacemaker = isSyncActive && idx === pacemakerIndex;
                        const isViolinEntry = violinEntryIndex === idx;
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
                                isCurrent={isCurrent}
                                isPacemaker={isPacemaker}
                                isViolinEntry={isViolinEntry}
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
                                        <span className="sheet-stat-acc">{stats.accuracy}% notas</span>
                                        {timing.timedCount > 0 && (
                                            <>
                                                <span>·</span>
                                                <span className="sheet-stat-timing">
                                                    {timing.timingAccuracy}% no tempo (±{timing.avgAbsDeltaMs}ms)
                                                </span>
                                            </>
                                        )}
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
                <span><i className="legend-dot dot-current" /> Atual</span>
                <span><i className="legend-dot dot-pacemaker" /> Guia de Tempo</span>
                <span><i className="legend-dot dot-hit" /> Acerto</span>
                <span><i className="legend-dot dot-miss" /> Erro</span>
                <span><i className="legend-dot dot-shift" /> Shift</span>
                <span className="sheet-legend-tip">Suba seu MP3/WAV de violino ou teste com o Violino Embutido</span>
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
