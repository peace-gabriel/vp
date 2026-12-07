import React, { useState, useEffect, useRef } from 'react';
import {
    ChevronDown,
    ChevronUp,
    FileCheck2,
    GraduationCap,
    GripHorizontal,
    Play,
    Pause,
    ZoomIn,
    ZoomOut,
    X
} from 'lucide-react';

interface NotepadProps {
    onClose: () => void;
    onSendToTrainer?: (sheetText: string) => void;
    onSendToSheet?: (sheetText: string) => void;
}

type NotepadBounds = {
    x: number;
    y: number;
    width: number;
    height: number;
};

const MIN_WIDTH = 300;
const MIN_HEIGHT = 220;

const getDefaultBounds = (): NotepadBounds => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const width = Math.min(390, Math.max(MIN_WIDTH, vw - 32));
    const height = Math.min(480, Math.max(260, vh - 250));
    return {
        x: Math.max(12, vw - width - 16),
        y: 84,
        width,
        height
    };
};

const clampBounds = (b: NotepadBounds): NotepadBounds => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const width = Math.max(MIN_WIDTH, Math.min(vw - 16, b.width));
    const height = Math.max(MIN_HEIGHT, Math.min(vh - 80, b.height));
    const x = Math.max(8, Math.min(vw - Math.min(width, 160), b.x));
    const y = Math.max(8, Math.min(vh - 64, b.y));
    return { x, y, width, height };
};

const loadBounds = (): NotepadBounds => {
    const raw = localStorage.getItem('vp_notepad_bounds');
    if (raw) {
        try {
            const parsed = JSON.parse(raw) as Partial<NotepadBounds>;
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

const Notepad: React.FC<NotepadProps> = ({ onClose, onSendToTrainer, onSendToSheet }) => {
    const [text, setText] = useState<string>(() => localStorage.getItem('vp_notepad_text') ?? '');
    const [isPlaying, setIsPlaying] = useState(false);
    const [collapsed, setCollapsed] = useState(false);
    const [speed, setSpeed] = useState(0.05);
    const [fontFamily, setFontFamily] = useState<string>(() =>
        localStorage.getItem('vp_notepad_font') ?? "'JetBrains Mono', 'Cascadia Mono', 'Consolas', monospace"
    );
    const [fontSize, setFontSize] = useState<number>(() => {
        const stored = Number(localStorage.getItem('vp_notepad_font_size'));
        return Number.isFinite(stored) && stored >= 12 && stored <= 36 ? stored : 17;
    });
    const [bounds, setBounds] = useState<NotepadBounds>(loadBounds);
    const [isDragging, setIsDragging] = useState(false);
    const [isResizing, setIsResizing] = useState(false);

    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const requestRef = useRef<number | undefined>(undefined);
    const lastTimeRef = useRef<number | undefined>(undefined);
    const dragStateRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
    const resizeStateRef = useRef<{ startX: number; startY: number; origW: number; origH: number } | null>(null);

    const handleTextChange = (value: string) => {
        setText(value);
        localStorage.setItem('vp_notepad_text', value);
    };

    const updateFontSize = (next: number) => {
        const clamped = Math.max(12, Math.min(36, next));
        setFontSize(clamped);
        localStorage.setItem('vp_notepad_font_size', String(clamped));
    };

    useEffect(() => {
        localStorage.setItem('vp_notepad_bounds', JSON.stringify(bounds));
    }, [bounds]);

    useEffect(() => {
        if (!collapsed && textareaRef.current) {
            textareaRef.current.style.height = 'auto';
            textareaRef.current.style.height = `${Math.max(180, textareaRef.current.scrollHeight)}px`;
        }
    }, [collapsed, fontSize, fontFamily, text]);

    useEffect(() => {
        if (!isDragging && !isResizing) return;

        const onPointerMove = (e: PointerEvent) => {
            if (isDragging && dragStateRef.current) {
                const { startX, startY, origX, origY } = dragStateRef.current;
                setBounds((prev) => clampBounds({ ...prev, x: origX + (e.clientX - startX), y: origY + (e.clientY - startY) }));
            } else if (isResizing && resizeStateRef.current) {
                const { startX, startY, origW, origH } = resizeStateRef.current;
                setBounds((prev) => clampBounds({ ...prev, width: origW + (e.clientX - startX), height: origH + (e.clientY - startY) }));
            }
        };

        const onPointerUp = () => {
            setIsDragging(false);
            setIsResizing(false);
            dragStateRef.current = null;
            resizeStateRef.current = null;
        };

        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', onPointerUp);
        return () => {
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', onPointerUp);
        };
    }, [isDragging, isResizing]);

    useEffect(() => {
        if (!isPlaying || collapsed) {
            lastTimeRef.current = undefined;
            return;
        }

        const animate = (time: number) => {
            if (lastTimeRef.current !== undefined && scrollContainerRef.current) {
                const deltaTime = time - lastTimeRef.current;
                scrollContainerRef.current.scrollTop += deltaTime * speed;

                const { scrollTop, scrollHeight, clientHeight } = scrollContainerRef.current;
                if (scrollTop + clientHeight >= scrollHeight - 1 && scrollHeight > clientHeight) {
                    setIsPlaying(false);
                }
            }
            lastTimeRef.current = time;
            requestRef.current = requestAnimationFrame(animate);
        };

        requestRef.current = requestAnimationFrame(animate);
        return () => {
            if (requestRef.current) cancelAnimationFrame(requestRef.current);
        };
    }, [collapsed, isPlaying, speed]);

    const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        const target = e.target as HTMLElement;
        if (target.closest('button, select, input, textarea, label')) return;
        e.preventDefault();
        dragStateRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            origX: bounds.x,
            origY: bounds.y
        };
        setIsDragging(true);
    };

    const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        resizeStateRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            origW: bounds.width,
            origH: bounds.height
        };
        setIsResizing(true);
    };

    return (
        <div
            className={`floating-drawer notepad-drawer ${collapsed ? 'is-collapsed' : ''} ${isDragging ? 'is-dragging' : ''}`}
            style={{
                left: `${bounds.x}px`,
                top: `${bounds.y}px`,
                width: `${bounds.width}px`,
                height: collapsed ? 'auto' : `${bounds.height}px`
            }}
        >
            <div
                className="drawer-header sheet-drag-bar"
                onPointerDown={handleHeaderPointerDown}
                onDoubleClick={() => setCollapsed((c) => !c)}
                title="Arraste para mover · Duplo clique para colapsar/expandir"
            >
                <div className="drawer-title">
                    <span className="sheet-drag-grip" aria-hidden="true">
                        <GripHorizontal size={15} />
                    </span>
                    <span>Notepad Livre</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <button
                        type="button"
                        className="icon-btn"
                        onClick={() => setCollapsed((c) => !c)}
                        title={collapsed ? 'Expandir Notepad' : 'Colapsar Notepad'}
                    >
                        {collapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
                    </button>
                    <button type="button" className="icon-btn" onClick={onClose} title="Fechar">
                        <X size={15} />
                    </button>
                </div>
            </div>

            {!collapsed && (
                <>
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                        <button
                            type="button"
                            className={`btn compact-toggle ${isPlaying ? 'active' : ''}`}
                            onClick={() => setIsPlaying((p) => !p)}
                            style={{ flex: 1, justifyContent: 'center' }}
                        >
                            {isPlaying ? <Pause size={14} /> : <Play size={14} />}
                            {isPlaying ? 'Pausar' : 'Auto-Scroll'}
                        </button>

                        {onSendToSheet && (
                            <button
                                type="button"
                                className="btn btn-primary compact-toggle"
                                onClick={() => onSendToSheet(text)}
                                disabled={!text.trim()}
                                title="Abrir esta partitura no modo Sheet Interativo (segue as notas)"
                            >
                                <FileCheck2 size={14} /> Seguir Sheet
                            </button>
                        )}

                        {onSendToTrainer && (
                            <button
                                type="button"
                                className="btn compact-toggle"
                                onClick={() => onSendToTrainer(text)}
                                disabled={!text.trim()}
                                title="Converter para notas caindo no Synthesia"
                            >
                                <GraduationCap size={14} /> Synthesia
                            </button>
                        )}
                    </div>

                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                        <div className="control-group" style={{ flex: 1, minWidth: '100px' }}>
                            <label>Scroll: {speed.toFixed(2)}x</label>
                            <input
                                type="range"
                                min="0.01" max="0.45" step="0.01"
                                value={speed}
                                onChange={(e) => setSpeed(parseFloat(e.target.value))}
                                style={{ width: '100%' }}
                            />
                        </div>

                        <div className="pill-cluster">
                            <button type="button" className="icon-btn" onClick={() => updateFontSize(fontSize - 2)} title="Diminuir fonte">
                                <ZoomOut size={13} />
                            </button>
                            <span className="sheet-font-badge">{fontSize}px</span>
                            <button type="button" className="icon-btn" onClick={() => updateFontSize(fontSize + 2)} title="Aumentar fonte">
                                <ZoomIn size={13} />
                            </button>
                        </div>

                        <select
                            value={fontFamily}
                            onChange={(e) => {
                                setFontFamily(e.target.value);
                                localStorage.setItem('vp_notepad_font', e.target.value);
                                e.target.blur();
                            }}
                            className="select-control"
                            style={{ minWidth: 0, width: '118px', padding: '0.32rem 0.45rem', fontSize: '0.74rem' }}
                            aria-label="Fonte do Notepad"
                        >
                            <option value="'JetBrains Mono', 'Cascadia Mono', 'Consolas', monospace">JetBrains Mono</option>
                            <option value="'Inter', system-ui, sans-serif">Inter Clean</option>
                            <option value="'Cascadia Mono', 'Consolas', monospace">Consolas</option>
                            <option value="Georgia, serif">Georgia Serif</option>
                        </select>
                    </div>

                    <div
                        ref={scrollContainerRef}
                        className="notepad-scroll-area"
                    >
                        <textarea
                            ref={textareaRef}
                            value={text}
                            onChange={(e) => handleTextChange(e.target.value)}
                            placeholder="Cole sua partitura livre ou letra aqui...&#10;Ex: [ep] u [tp] u [ep] u [tp] u"
                            spellCheck={false}
                            className="notepad-textarea"
                            style={{
                                fontFamily,
                                fontSize: `${fontSize}px`
                            }}
                        />
                    </div>

                    <div
                        className="sheet-resize-handle"
                        onPointerDown={handleResizePointerDown}
                        title="Arraste para redimensionar"
                        aria-hidden="true"
                    />
                </>
            )}
        </div>
    );
};

export default Notepad;
