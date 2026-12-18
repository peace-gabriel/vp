import React, { useEffect, useMemo, useState } from 'react';
import { ACOUSTIC_PRESETS, audioEngine, type AcousticPreset, type AcousticSettings, type LoadingState, type MetronomeConfig } from '../../audio/PianoEngine';
import type { SoundfontCategory } from '../../audio/soundfonts';
import { SPECTRUM_PALETTES, type SpectrumPaletteId, type SpikeColorMode } from '../canvas/SoundSculpture/SpikeSphere';
import {
    Box,
    Download,
    Eye,
    EyeOff,
    FileText,
    GraduationCap,
    Loader2,
    PanelsTopLeft,
    Play,
    Radio,
    SlidersHorizontal,
    Sparkles,
    Square,
    Timer,
    Upload,
    Volume2,
    X
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

export type VjMode = 'clean' | 'cyber' | 'aurora' | 'pixel-rain' | 'prism';
export type KeyLabelMode = 'none' | 'note' | 'pc';
export type CameraPreset = 'classic' | 'top' | 'cinematic';

const FX_MODE_OPTIONS: Array<{ id: VjMode; name: string }> = [
    { id: 'clean', name: 'Clean' },
    { id: 'cyber', name: 'Cyber Stage' },
    { id: 'aurora', name: 'Aurora' },
    { id: 'pixel-rain', name: 'Pixel Rain' },
    { id: 'prism', name: 'Prism Pulse' }
];

const CATEGORY_ORDER: SoundfontCategory[] = [
    'Studio SF2 (Multi-Velocity)',
    'Acoustic',
    'Felt & Intimate',
    'Electric & Keys',
    'Synth & Pads',
    'Local CC0'
];

interface OverlayProps {
    onStart: () => void;
    started: boolean;
    loadingState: LoadingState;
    onOpenNotepad: () => void;
    showNotepad: boolean;
    onToggleSheetFollower: () => void;
    showSheetFollower: boolean;
    onToggleTrainer: () => void;
    showTrainer: boolean;
    zenMode: boolean;
    onToggleZenMode: () => void;
    sculptureMode: boolean;
    onToggleSculptureMode: () => void;
    sculptureType: 'cubes' | 'sphere' | 'stars' | 'helix';
    onSculptureTypeChange: (val: 'cubes' | 'sphere' | 'stars' | 'helix') => void;
    bloomIntensity: number;
    onBloomChange: (val: number) => void;
    cameraDistance: number;
    onCameraDistanceChange: (val: number) => void;
    gravityStrength: number;
    onGravityChange: (val: number) => void;
    explosionForce: number;
    onExplosionChange: (val: number) => void;
    spikeColorMode: SpikeColorMode;
    onSpikeColorModeChange: (val: SpikeColorMode) => void;
    spikeSpectrum: SpectrumPaletteId;
    onSpikeSpectrumChange: (val: SpectrumPaletteId) => void;
    spikeColor: string;
    onSpikeColorChange: (val: string) => void;
    visualMode: '2d' | '3d';
    onSetVisualMode: (mode: '2d' | '3d') => void;
    cameraPreset: CameraPreset;
    onCameraPresetChange: (preset: CameraPreset) => void;
    keyLabelMode: KeyLabelMode;
    onCycleKeyLabelMode: () => void;
    vjEnabled: boolean;
    onToggleVj: () => void;
    vjIntensity: number;
    onVjIntensityChange: (val: number) => void;
    vjMode: VjMode;
    onVjModeChange: (val: VjMode) => void;
    transpose: number;
    onTransposeChange: (val: number) => void;
    metronome: MetronomeConfig;
    onMetronomeChange: (partial: Partial<MetronomeConfig>) => void;
    isRecording: boolean;
    isPlayingRecording: boolean;
    hasRecording: boolean;
    onToggleRecord: () => void;
    onTogglePlayRecording: () => void;
    onExportMidi: () => void;
    onNotify: (type: 'info' | 'success' | 'error', text: string) => void;
}

const getStored = <T,>(key: string, fallback: T): T => {
    const stored = localStorage.getItem(`vp_${key}`);
    if (stored !== null) {
        try {
            return JSON.parse(stored);
        } catch {
            return fallback;
        }
    }
    return fallback;
};

const saveStored = (key: string, val: unknown) => localStorage.setItem(`vp_${key}`, JSON.stringify(val));

const Overlay: React.FC<OverlayProps> = ({
    onStart,
    started,
    loadingState,
    onOpenNotepad,
    showNotepad,
    onToggleSheetFollower,
    showSheetFollower,
    onToggleTrainer,
    showTrainer,
    zenMode,
    onToggleZenMode,
    sculptureMode,
    onToggleSculptureMode,
    sculptureType,
    onSculptureTypeChange,
    bloomIntensity,
    onBloomChange,
    cameraDistance,
    onCameraDistanceChange,
    gravityStrength,
    onGravityChange,
    explosionForce,
    onExplosionChange,
    spikeColorMode,
    onSpikeColorModeChange,
    spikeSpectrum,
    onSpikeSpectrumChange,
    spikeColor,
    onSpikeColorChange,
    visualMode,
    onSetVisualMode,
    cameraPreset,
    onCameraPresetChange,
    keyLabelMode,
    onCycleKeyLabelMode,
    vjEnabled,
    onToggleVj,
    vjIntensity,
    onVjIntensityChange,
    vjMode,
    onVjModeChange,
    transpose,
    onTransposeChange,
    metronome,
    onMetronomeChange,
    isRecording,
    isPlayingRecording,
    hasRecording,
    onToggleRecord,
    onTogglePlayRecording,
    onExportMidi,
    onNotify
}) => {
    const query = new URLSearchParams(window.location.search);

    const [volume, setVolume] = useState<number>(() => getStored('volume_v2', 0));
    const [reverb, setReverb] = useState<number>(() => getStored('reverb', 0.28));
    const [velocity, setVelocity] = useState<number>(() => getStored('velocity', 0.88));
    const [starting, setStarting] = useState(false);
    const [showFxDrawer, setShowFxDrawer] = useState(false);
    const [showFineTune, setShowFineTune] = useState(false);
    const [soundfont, setSoundfont] = useState<string>(() => {
        const sf = query.get('soundfont') ?? getStored('soundfont', 'salamander');
        if (sf.startsWith('custom-sf2-')) return 'salamander';
        return audioEngine.availableSoundfonts.some((available) => available.id === sf) ? sf : 'salamander';
    });
    const [sustainToggle, setSustainToggle] = useState<boolean>(() => getStored('sustainToggle', false));
    const [acoustics, setAcoustics] = useState<AcousticSettings>(() => {
        const defaults = audioEngine.getAcousticSettings();
        const stored = getStored<Partial<AcousticSettings> | null>('acoustics_v2', null);
        return stored ? { ...defaults, ...stored, userEq: { ...defaults.userEq, ...(stored.userEq ?? {}) } } : defaults;
    });

    const [activeAcousticPreset, setActiveAcousticPreset] = useState<string>(() => getStored('acousticPreset', 'concert-grand'));

    const updateAcoustics = (partial: Partial<AcousticSettings>, presetId = 'custom') => {
        setActiveAcousticPreset(presetId);
        saveStored('acousticPreset', presetId);
        setAcoustics((prev) => {
            const next: AcousticSettings = {
                ...prev,
                ...partial,
                userEq: partial.userEq ? { ...prev.userEq, ...partial.userEq } : prev.userEq
            };
            audioEngine.setAcousticSettings(next);
            saveStored('acoustics_v2', next);
            return next;
        });
    };

    const applyAcousticPreset = (preset: AcousticPreset) => {
        updateAcoustics(preset.settings, preset.id);
        // Sync underlying DSP cleanly so Filter Preset & Studio DSP never fight the chosen Acoustic Preset
        audioEngine.setStudioMode(true);
        audioEngine.setFilterPreset('natural');
        if (typeof preset.reverb === 'number') {
            setReverb(preset.reverb);
            audioEngine.setReverb(preset.reverb);
            saveStored('reverb', preset.reverb);
        }
        onNotify('info', `Perfil Sonoro: ${preset.name}`);
    };

    const groupedSoundfonts = useMemo(() => {
        return CATEGORY_ORDER.map((category) => ({
            category,
            items: audioEngine.availableSoundfonts.filter((sf) => sf.category === category)
        })).filter((group) => group.items.length > 0);
    }, []);

    const handleStart = async () => {
        if (starting) return;
        setStarting(true);

        try {
            await audioEngine.startAudioContext();
            audioEngine.setVolume(volume);
            audioEngine.setReverb(reverb);
            audioEngine.setBaseVelocity(velocity);
            audioEngine.setTranspose(transpose);
            audioEngine.setStudioMode(true);
            audioEngine.setFilterPreset('natural');
            audioEngine.setSustainToggle(sustainToggle);
            audioEngine.setAcousticSettings(acoustics);
            await audioEngine.loadSoundfont(soundfont, true);
            onStart();
        } catch (err) {
            console.error('Failed to start selected soundfont', err);
            setSoundfont('freepats-upright-kw');
            saveStored('soundfont', 'freepats-upright-kw');
            onNotify('info', 'Instrumento remoto indisponível. Usando FreePats Upright local.');
            onStart();
        } finally {
            setStarting(false);
        }
    };

    const [chaosAutoDrift, setChaosAutoDrift] = useState<boolean>(false);

    // Smoothly randomize all 4 Chaos Cube sliders (Bloom, Distance, Gravity, Explosion) when Auto-Drift is active
    useEffect(() => {
        if (!chaosAutoDrift || !sculptureMode || sculptureType !== 'cubes') return;

        let curBloom = bloomIntensity;
        let curDist = cameraDistance;
        let curGrav = gravityStrength;
        let curExp = explosionForce;

        const pickTargets = () => ({
            bloom: 0.7 + Math.random() * 2.5,
            dist: 16 + Math.random() * 58,
            grav: 50 + Math.random() * 880,
            exp: 60 + Math.random() * 410
        });
        let targets = pickTargets();
        let ticks = 0;

        const id = window.setInterval(() => {
            ticks += 1;
            if (ticks % 42 === 0) {
                targets = pickTargets();
            }
            curBloom += (targets.bloom - curBloom) * 0.06;
            curDist += (targets.dist - curDist) * 0.05;
            curGrav += (targets.grav - curGrav) * 0.06;
            curExp += (targets.exp - curExp) * 0.06;

            onBloomChange(Number(curBloom.toFixed(1)));
            onCameraDistanceChange(Math.round(curDist));
            onGravityChange(Math.round(curGrav / 10) * 10);
            onExplosionChange(Math.round(curExp / 10) * 10);
        }, 75);

        return () => window.clearInterval(id);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [chaosAutoDrift, sculptureMode, sculptureType]);

    const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = parseFloat(e.target.value);
        setVolume(val);
        audioEngine.setVolume(val);
        saveStored('volume_v2', val);
    };

    const handleReverbChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = parseFloat(e.target.value);
        setReverb(val);
        audioEngine.setReverb(val);
        saveStored('reverb', val);
    };

    const handleVelocityChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = parseFloat(e.target.value);
        setVelocity(val);
        audioEngine.setBaseVelocity(val);
        saveStored('velocity', val);
    };

    const handleTransposeSlider = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = parseInt(e.target.value, 10);
        onTransposeChange(val);
        audioEngine.setTranspose(val);
        saveStored('transpose', val);
    };

    const handleSoundfontChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
        const val = e.target.value;
        setSoundfont(val);
        try {
            await audioEngine.loadSoundfont(val);
            saveStored('soundfont', val);
            const found = audioEngine.availableSoundfonts.find((s) => s.id === val);
            onNotify('success', `Instrumento carregado: ${found?.name ?? val}`);
        } catch {
            setSoundfont(audioEngine.currentSoundfont);
            onNotify('error', 'Falha ao carregar instrumento remoto. Fallback local ativado.');
        }
        e.target.blur();
    };

    const handleFileLoad = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        try {
            const buffer = await file.arrayBuffer();
            await audioEngine.loadCustomSoundfont(buffer, file.name);
            setSoundfont(`custom-sf2-${file.name}`);
            onNotify('success', `Soundfont customizado "${file.name}" carregado!`);
        } catch {
            onNotify('error', 'Não foi possível carregar o arquivo .SF2/.SF3.');
        }

        e.target.value = '';
        e.target.blur();
    };

    const handleSustainToggleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.checked;
        setSustainToggle(val);
        audioEngine.setSustainToggle(val);
        saveStored('sustainToggle', val);
        e.target.blur();
    };

    if (!started) {
        return (
            <div className="start-hero">
                <div className="start-hero-bg" />
                <motion.div
                    className="start-card"
                    initial={{ opacity: 0, y: 20, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.42, ease: 'easeOut' }}
                >
                    <div className="start-badge">VIRTUAL PIANO STUDIO · NEXT-GEN</div>
                    <h1 className="start-title">Toque, treine e visualize em 2D &amp; 3D.</h1>
                    <p className="start-subtitle">
                        Motor de áudio com DSP de estúdio, suporte a teclado MIDI físico, gravação com exportação .MID,
                        detector de acordes em tempo real e modo Synthesia interativo.
                    </p>

                    <div className="start-feature-grid">
                        <div className="start-feature-pill">Web MIDI &amp; Sustain</div>
                        <div className="start-feature-pill">Synthesia Wait Mode</div>
                        <div className="start-feature-pill">Gravação &amp; Export .MID</div>
                        <div className="start-feature-pill">Palco 3D + Shaders VJ</div>
                    </div>

                    <div className="start-picker-row">
                        <label htmlFor="start-instrument">Instrumento Inicial</label>
                        <select
                            id="start-instrument"
                            value={soundfont}
                            onChange={(e) => setSoundfont(e.target.value)}
                            className="select-control"
                        >
                            {groupedSoundfonts.map((group) => (
                                <optgroup key={group.category} label={group.category}>
                                    {group.items.map((sf) => (
                                        <option key={sf.id} value={sf.id}>{sf.name}</option>
                                    ))}
                                </optgroup>
                            ))}
                        </select>
                    </div>

                    <motion.button
                        type="button"
                        className="btn btn-primary start-cta"
                        onClick={handleStart}
                        disabled={starting}
                        whileHover={{ y: -2, scale: 1.015 }}
                        whileTap={{ y: 1, scale: 0.985 }}
                    >
                        {starting ? <Loader2 size={20} className="spin" /> : <Play size={20} />}
                        {starting ? 'Preparando Estúdio...' : 'Iniciar Virtual Piano'}
                    </motion.button>

                    <div className="start-mini-keys" aria-hidden="true">
                        {Array.from({ length: 14 }).map((_, idx) => (
                            <span key={idx} className="mini-white-key" />
                        ))}
                    </div>
                </motion.div>
            </div>
        );
    }

    if (zenMode) {
        return (
            <div className="zen-restore-container">
                <button type="button" className="btn compact-toggle zen-restore-btn" onClick={onToggleZenMode} title="Mostrar controles (Tab)">
                    <Eye size={15} /> Controles
                </button>
            </div>
        );
    }

    const labelModeText = keyLabelMode === 'none' ? 'Off' : keyLabelMode === 'note' ? 'Notas' : 'PC';

    return (
        <div className="ui-container">
            <motion.header
                className="panel top-bar"
                initial={{ opacity: 0, y: -14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, ease: 'easeOut' }}
            >
                <div className="top-bar-group">
                    <div className="brand-dot" />
                    <div className="instrument-picker">
                        <select
                            value={soundfont}
                            onChange={handleSoundfontChange}
                            className="select-control instrument-select"
                            aria-label="Selecionar instrumento"
                        >
                            {groupedSoundfonts.map((group) => (
                                <optgroup key={group.category} label={group.category}>
                                    {group.items.map((sf) => (
                                        <option key={sf.id} value={sf.id}>{sf.name}</option>
                                    ))}
                                </optgroup>
                            ))}
                            {soundfont.startsWith('custom-sf2-') && (
                                <option value={soundfont}>[Custom] {soundfont.replace('custom-sf2-', '')}</option>
                            )}
                        </select>
                        {loadingState.status === 'loading' && (
                            <span className="loading-chip" title={`Carregando ${loadingState.label}`}>
                                <Loader2 size={13} className="spin" />
                            </span>
                        )}
                        <label className="icon-btn" title="Carregar Soundfont .SF2 / .SF3">
                            <Upload size={14} />
                            <input
                                type="file"
                                accept=".sf2,.sf3,.sfpack,.dls"
                                onChange={handleFileLoad}
                                style={{ display: 'none' }}
                            />
                        </label>
                    </div>
                </div>

                <div className="segmented-control view-switcher">
                    <button
                        type="button"
                        className={`seg-btn ${!sculptureMode && visualMode === '2d' ? 'active' : ''}`}
                        onClick={() => {
                            if (sculptureMode) onToggleSculptureMode();
                            onSetVisualMode('2d');
                        }}
                    >
                        <PanelsTopLeft size={14} /> 2D
                    </button>
                    <button
                        type="button"
                        className={`seg-btn ${!sculptureMode && visualMode === '3d' ? 'active' : ''}`}
                        onClick={() => {
                            if (sculptureMode) onToggleSculptureMode();
                            onSetVisualMode('3d');
                        }}
                    >
                        <Box size={14} /> 3D
                    </button>
                    <button
                        type="button"
                        className={`seg-btn ${sculptureMode ? 'active' : ''}`}
                        onClick={() => {
                            if (!sculptureMode) onToggleSculptureMode();
                        }}
                    >
                        <Sparkles size={14} /> Sculpture
                    </button>
                </div>

                <div className="top-bar-group top-bar-actions">
                    <button
                        type="button"
                        className={`btn compact-toggle ${showFxDrawer ? 'active' : ''}`}
                        onClick={() => setShowFxDrawer(!showFxDrawer)}
                        title="Áudio, DSP, VJ e Câmera"
                    >
                        <SlidersHorizontal size={14} /> Studio FX
                    </button>

                    <button
                        type="button"
                        className={`btn compact-toggle ${showSheetFollower ? 'active' : ''}`}
                        onClick={onToggleSheetFollower}
                        title="Seguir Partitura (Sheet Interativo)"
                    >
                        <FileText size={14} /> Sheet
                    </button>

                    <button
                        type="button"
                        className={`btn compact-toggle ${showTrainer ? 'active' : ''}`}
                        onClick={onToggleTrainer}
                        title="Modo Treino / Synthesia"
                    >
                        <GraduationCap size={14} /> Treino
                    </button>

                    <div className="pill-cluster transpose-cluster" title="Transpose em semitons (clique no número para zerar)">
                        <button
                            type="button"
                            className="icon-btn compact-step-btn"
                            onClick={() => {
                                const next = Math.max(-12, transpose - 1);
                                onTransposeChange(next);
                                audioEngine.setTranspose(next);
                                saveStored('transpose', next);
                            }}
                            title="Diminuir Transpose (-1)"
                        >
                            −
                        </button>
                        <button
                            type="button"
                            className={`transpose-readout ${transpose !== 0 ? 'active' : ''}`}
                            onClick={() => {
                                onTransposeChange(0);
                                audioEngine.setTranspose(0);
                                saveStored('transpose', 0);
                            }}
                            title="Resetar Transpose para 0"
                        >
                            Tr {transpose > 0 ? `+${transpose}` : transpose}
                        </button>
                        <button
                            type="button"
                            className="icon-btn compact-step-btn"
                            onClick={() => {
                                const next = Math.min(12, transpose + 1);
                                onTransposeChange(next);
                                audioEngine.setTranspose(next);
                                saveStored('transpose', next);
                            }}
                            title="Aumentar Transpose (+1)"
                        >
                            +
                        </button>
                    </div>

                    <div className="pill-cluster">
                        <button
                            type="button"
                            className={`icon-btn ${isRecording ? 'btn-danger-active' : ''}`}
                            onClick={onToggleRecord}
                            title={isRecording ? 'Parar gravação' : 'Gravar sessão'}
                        >
                            {isRecording ? <Square size={13} /> : <Radio size={14} />}
                        </button>
                        {hasRecording && (
                            <>
                                <button
                                    type="button"
                                    className={`icon-btn ${isPlayingRecording ? 'active' : ''}`}
                                    onClick={onTogglePlayRecording}
                                    title={isPlayingRecording ? 'Parar reprodução' : 'Ouvir gravação'}
                                >
                                    {isPlayingRecording ? <Square size={13} /> : <Play size={13} />}
                                </button>
                                <button
                                    type="button"
                                    className="icon-btn"
                                    onClick={onExportMidi}
                                    title="Exportar gravação como .MID"
                                >
                                    <Download size={13} />
                                </button>
                            </>
                        )}
                    </div>

                    <div className="pill-cluster">
                        <button
                            type="button"
                            className={`icon-btn ${metronome.enabled ? 'active' : ''}`}
                            onClick={() => onMetronomeChange({ enabled: !metronome.enabled })}
                            title="Ativar/Desativar Metrônomo"
                        >
                            <Timer size={14} />
                        </button>
                        <input
                            type="number"
                            min={40}
                            max={240}
                            value={metronome.bpm}
                            onChange={(e) => {
                                const val = Math.max(40, Math.min(240, Number(e.target.value) || 100));
                                onMetronomeChange({ bpm: val });
                            }}
                            className="bpm-input"
                            aria-label="BPM do metrônomo"
                        />
                    </div>

                    {!sculptureMode && visualMode === '2d' && (
                        <button
                            type="button"
                            className="btn compact-toggle"
                            onClick={onCycleKeyLabelMode}
                            title="Alternar rótulos nas teclas"
                        >
                            {labelModeText}
                        </button>
                    )}

                    <button
                        type="button"
                        className={`icon-btn ${showNotepad ? 'active' : ''}`}
                        onClick={onOpenNotepad}
                        title="Partitura / Notepad"
                    >
                        <FileText size={15} />
                    </button>

                    <button
                        type="button"
                        className="icon-btn"
                        onClick={onToggleZenMode}
                        title="Modo Foco (ocultar barra)"
                    >
                        <EyeOff size={15} />
                    </button>
                </div>
            </motion.header>

            <AnimatePresence>
                {showFxDrawer && (
                    <motion.div
                        className="floating-drawer fx-drawer"
                        initial={{ opacity: 0, y: -10, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -10, scale: 0.98 }}
                        transition={{ duration: 0.18 }}
                    >
                        <div className="drawer-header">
                            <div className="drawer-title">
                                <Volume2 size={16} />
                                <span>Studio DSP &amp; Visual FX</span>
                            </div>
                            <button type="button" className="icon-btn" onClick={() => setShowFxDrawer(false)}>
                                <X size={15} />
                            </button>
                        </div>

                        <div className="fx-grid">
                            <div className="control-group">
                                <label>Volume ({volume > 0 ? `+${volume}` : volume} dB)</label>
                                <input type="range" min="-24" max="12" step="1" value={volume} onChange={handleVolumeChange} />
                            </div>
                            <div className="control-group">
                                <label>Reverb ({Math.round(reverb * 100)}%)</label>
                                <input type="range" min="0" max="1" step="0.05" value={reverb} onChange={handleReverbChange} />
                            </div>
                            <div className="control-group">
                                <label>Dinâmica ({Math.round(velocity * 100)}%)</label>
                                <input type="range" min="0.25" max="1" step="0.05" value={velocity} onChange={handleVelocityChange} />
                            </div>
                            <div className="control-group">
                                <label>Transpose ({transpose > 0 ? `+${transpose}` : transpose})</label>
                                <input type="range" min="-12" max="12" step="1" value={transpose} onChange={handleTransposeSlider} />
                            </div>
                        </div>

                        <div className="fx-row fx-toggles">
                            <label className="checkbox-row">
                                <input type="checkbox" checked={sustainToggle} onChange={handleSustainToggleChange} />
                                <span>Sustain Sempre Ativo (ou segure Espaço)</span>
                            </label>
                        </div>

                        <div className="fx-subsection">
                            <div className="fx-row" style={{ justifyContent: 'space-between' }}>
                                <div className="fx-subtitle">Perfil Sonoro &amp; Acústica</div>
                                <button
                                    type="button"
                                    className={`acoustic-preset-btn ${showFineTune ? 'active' : ''}`}
                                    onClick={() => setShowFineTune((v) => !v)}
                                >
                                    {showFineTune ? 'Ocultar Ajuste Fino' : 'Ajuste Fino'}
                                </button>
                            </div>
                            <div className="acoustic-preset-grid">
                                {ACOUSTIC_PRESETS.map((preset) => (
                                    <button
                                        key={preset.id}
                                        type="button"
                                        className={`acoustic-preset-btn ${activeAcousticPreset === preset.id ? 'active' : ''}`}
                                        onClick={() => applyAcousticPreset(preset)}
                                        title={preset.description}
                                    >
                                        {preset.name}
                                    </button>
                                ))}
                            </div>

                            {showFineTune && (
                                <>
                                <div className="fx-grid">
                                        <div className="control-group">
                                            <label>Ressonância ({Math.round(acoustics.sympatheticResonance * 100)}%)</label>
                                            <input
                                                type="range" min="0" max="1" step="0.05"
                                                value={acoustics.sympatheticResonance}
                                                onChange={(e) => updateAcoustics({ sympatheticResonance: parseFloat(e.target.value) })}
                                            />
                                        </div>
                                        <div className="control-group">
                                            <label>Palco Estéreo ({Math.round(acoustics.stereoPerspective * 100)}%)</label>
                                            <input
                                                type="range" min="0" max="1" step="0.05"
                                                value={acoustics.stereoPerspective}
                                                onChange={(e) => updateAcoustics({ stereoPerspective: parseFloat(e.target.value) })}
                                            />
                                        </div>
                                        <div className="control-group">
                                            <label>Brilho / Tone ({Math.round(acoustics.toneBrightness * 100)}%)</label>
                                            <input
                                                type="range" min="0" max="1" step="0.05"
                                                value={acoustics.toneBrightness}
                                                onChange={(e) => updateAcoustics({ toneBrightness: parseFloat(e.target.value) })}
                                            />
                                        </div>
                                    </div>
                                    <div className="fx-eq-row">
                                        <div className="control-group" style={{ flex: 1 }}>
                                            <label>Grave ({acoustics.userEq.low > 0 ? `+${acoustics.userEq.low}` : acoustics.userEq.low})</label>
                                            <input
                                                type="range" min="-6" max="6" step="0.5"
                                                value={acoustics.userEq.low}
                                                onChange={(e) => updateAcoustics({ userEq: { ...acoustics.userEq, low: parseFloat(e.target.value) } })}
                                                style={{ width: '100%' }}
                                            />
                                        </div>
                                        <div className="control-group" style={{ flex: 1 }}>
                                            <label>Médio ({acoustics.userEq.mid > 0 ? `+${acoustics.userEq.mid}` : acoustics.userEq.mid})</label>
                                            <input
                                                type="range" min="-6" max="6" step="0.5"
                                                value={acoustics.userEq.mid}
                                                onChange={(e) => updateAcoustics({ userEq: { ...acoustics.userEq, mid: parseFloat(e.target.value) } })}
                                                style={{ width: '100%' }}
                                            />
                                        </div>
                                        <div className="control-group" style={{ flex: 1 }}>
                                            <label>Agudo ({acoustics.userEq.high > 0 ? `+${acoustics.userEq.high}` : acoustics.userEq.high})</label>
                                            <input
                                                type="range" min="-6" max="6" step="0.5"
                                                value={acoustics.userEq.high}
                                                onChange={(e) => updateAcoustics({ userEq: { ...acoustics.userEq, high: parseFloat(e.target.value) } })}
                                                style={{ width: '100%' }}
                                            />
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>

                        {!sculptureMode && visualMode === '2d' && (
                            <div className="fx-subsection">
                                <div className="fx-subtitle">Visualizador VJ 2D</div>
                                <div className="fx-row">
                                    <button
                                        type="button"
                                        className={`btn compact-toggle ${vjEnabled ? 'active' : ''}`}
                                        onClick={onToggleVj}
                                    >
                                        VJ {vjEnabled ? 'ON' : 'OFF'}
                                    </button>
                                    <select
                                        value={vjMode}
                                        onChange={(e) => {
                                            onVjModeChange(e.target.value as VjMode);
                                            e.target.blur();
                                        }}
                                        className="select-control"
                                        style={{ minWidth: 0, flex: 1 }}
                                        disabled={!vjEnabled}
                                    >
                                        {FX_MODE_OPTIONS.map((m) => (
                                            <option key={m.id} value={m.id}>{m.name}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="control-group">
                                    <label>Intensidade VJ ({Math.round(vjIntensity * 100)}%)</label>
                                    <input
                                        type="range"
                                        min="0"
                                        max="1"
                                        step="0.05"
                                        value={vjIntensity}
                                        onChange={(e) => onVjIntensityChange(parseFloat(e.target.value))}
                                        disabled={!vjEnabled}
                                        style={{ width: '100%' }}
                                    />
                                </div>
                            </div>
                        )}

                        {!sculptureMode && visualMode === '3d' && (
                            <div className="fx-subsection">
                                <div className="fx-subtitle">Câmera do Palco 3D</div>
                                <div className="segmented-control">
                                    <button type="button" className={`seg-btn ${cameraPreset === 'classic' ? 'active' : ''}`} onClick={() => onCameraPresetChange('classic')}>Clássica</button>
                                    <button type="button" className={`seg-btn ${cameraPreset === 'top' ? 'active' : ''}`} onClick={() => onCameraPresetChange('top')}>Topo</button>
                                    <button type="button" className={`seg-btn ${cameraPreset === 'cinematic' ? 'active' : ''}`} onClick={() => onCameraPresetChange('cinematic')}>Cinematográfica</button>
                                </div>
                            </div>
                        )}

                        {sculptureMode && (
                            <div className="fx-subsection">
                                <div className="fx-subtitle">Sound Sculpture 3D</div>
                                <div className="fx-row">
                                    <select
                                        className="select-control"
                                        style={{ minWidth: 0, flex: 1 }}
                                        value={sculptureType}
                                        onChange={(e) => {
                                            const val = e.target.value as 'cubes' | 'sphere' | 'stars' | 'helix';
                                            onSculptureTypeChange(val);
                                            saveStored('sculptureType', val);
                                            e.target.blur();
                                        }}
                                    >
                                        <option value="sphere">Spike Sphere</option>
                                        <option value="cubes">Chaos Cubes 2.0</option>
                                        <option value="helix">Harmonic DNA Helix (Novo)</option>
                                        <option value="stars">Shooting Stars</option>
                                    </select>
                                    {sculptureType === 'sphere' && (
                                        <select
                                            className="select-control"
                                            style={{ minWidth: 0, flex: 1 }}
                                            value={spikeColorMode}
                                            onChange={(e) => {
                                                const val = e.target.value as SpikeColorMode;
                                                onSpikeColorModeChange(val);
                                                saveStored('spikeColorMode', val);
                                                e.target.blur();
                                            }}
                                        >
                                            <option value="espectro">Espectro Tonal (Grave ↔ Agudo)</option>
                                            <option value="reativo">Reactive</option>
                                            <option value="notas">Pitch Hue</option>
                                            <option value="onda">Wave</option>
                                            <option value="strobe">Strobe</option>
                                            <option value="rgb">RGB Loop</option>
                                        </select>
                                    )}
                                </div>
                                {(sculptureType === 'cubes' || sculptureType === 'helix' || (sculptureType === 'sphere' && spikeColorMode === 'espectro')) && (
                                    <div className="spectrum-picker">
                                        <div className="spectrum-picker-labels">
                                            <span>Grave (C2)</span>
                                            <span>Espectro de Cores</span>
                                            <span>Agudo (C7)</span>
                                        </div>
                                        <div className="spectrum-palette-list">
                                            {SPECTRUM_PALETTES.map((palette) => (
                                                <button
                                                    key={palette.id}
                                                    type="button"
                                                    className={`spectrum-swatch-btn ${spikeSpectrum === palette.id ? 'active' : ''}`}
                                                    onClick={() => {
                                                        onSpikeSpectrumChange(palette.id);
                                                        saveStored('spikeSpectrum', palette.id);
                                                    }}
                                                    title={palette.name}
                                                >
                                                    <span className="spectrum-swatch-name">{palette.name}</span>
                                                    <span
                                                        className="spectrum-swatch-bar"
                                                        style={{
                                                            background: `linear-gradient(90deg, ${palette.stops.join(', ')})`
                                                        }}
                                                    />
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}
                                {sculptureType === 'cubes' && (
                                    <div className="control-group" style={{ marginBottom: '0.5rem' }}>
                                        <label className="checkbox-label" style={{ cursor: 'pointer' }}>
                                            <input
                                                type="checkbox"
                                                checked={chaosAutoDrift}
                                                onChange={(e) => setChaosAutoDrift(e.target.checked)}
                                            />
                                            <span>🎲 Auto-Caos (alternar os 4 sliders aleatoriamente)</span>
                                        </label>
                                    </div>
                                )}
                                <div className="fx-grid">
                                    <div className="control-group">
                                        <label>Bloom ({bloomIntensity.toFixed(1)})</label>
                                        <input type="range" min="0" max="4" step="0.1" value={bloomIntensity} onChange={(e) => {
                                            const val = parseFloat(e.target.value);
                                            onBloomChange(val);
                                            saveStored('bloomIntensity', val);
                                        }} />
                                    </div>
                                    <div className="control-group">
                                        <label>Distance ({cameraDistance})</label>
                                        <input type="range" min="15" max="80" step="1" value={cameraDistance} onChange={(e) => {
                                            const val = parseFloat(e.target.value);
                                            onCameraDistanceChange(val);
                                            saveStored('cameraDistance', val);
                                        }} />
                                    </div>
                                    {sculptureType === 'cubes' && (
                                        <>
                                            <div className="control-group">
                                                <label>Gravity ({gravityStrength})</label>
                                                <input type="range" min="0" max="1000" step="10" value={gravityStrength} onChange={(e) => {
                                                    const val = parseFloat(e.target.value);
                                                    onGravityChange(val);
                                                    saveStored('gravityStrength', val);
                                                }} />
                                            </div>
                                            <div className="control-group">
                                                <label>Explosion ({explosionForce})</label>
                                                <input type="range" min="0" max="500" step="10" value={explosionForce} onChange={(e) => {
                                                    const val = parseFloat(e.target.value);
                                                    onExplosionChange(val);
                                                    saveStored('explosionForce', val);
                                                }} />
                                            </div>
                                        </>
                                    )}
                                    {sculptureType === 'sphere' && spikeColorMode !== 'rgb' && spikeColorMode !== 'espectro' && (
                                        <div className="control-group">
                                            <label>Base Color</label>
                                            <input type="color" value={spikeColor} onChange={(e) => {
                                                onSpikeColorChange(e.target.value);
                                                saveStored('spikeColor', e.target.value);
                                            }} />
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default Overlay;
