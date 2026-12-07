import React, { useState } from 'react';
import { motion } from 'motion/react';
import { FileAudio, GraduationCap, Pause, Play, RotateCcw, Upload, X } from 'lucide-react';
import { parseMidiArrayBuffer, parseVirtualPianoSheet, type TrainerSong } from '../../music/sheetParser';
import type { TrainerMode } from '../../hooks/useTrainer';

interface TrainerDrawerProps {
    songs: TrainerSong[];
    selectedSong: TrainerSong;
    mode: TrainerMode;
    isPlaying: boolean;
    currentTime: number;
    speed: number;
    onSelectSong: (song: TrainerSong) => void;
    onAddCustomSong: (song: TrainerSong) => void;
    onModeChange: (mode: TrainerMode) => void;
    onTogglePlay: () => void;
    onStop: () => void;
    onSeek: (timeSec: number) => void;
    onSpeedChange: (speed: number) => void;
    onClose: () => void;
    onNotify: (type: 'info' | 'success' | 'error', text: string) => void;
}

const formatTime = (sec: number) => {
    const clamped = Math.max(0, Math.floor(sec));
    const m = Math.floor(clamped / 60);
    const s = clamped % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
};

const TrainerDrawer: React.FC<TrainerDrawerProps> = ({
    songs,
    selectedSong,
    mode,
    isPlaying,
    currentTime,
    speed,
    onSelectSong,
    onAddCustomSong,
    onModeChange,
    onTogglePlay,
    onStop,
    onSeek,
    onSpeedChange,
    onClose,
    onNotify
}) => {
    const [sheetText, setSheetText] = useState('');
    const [sheetTitle, setSheetTitle] = useState('');
    const [showSheetImport, setShowSheetImport] = useState(false);

    const handleMidiUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            const buffer = await file.arrayBuffer();
            const song = parseMidiArrayBuffer(buffer, file.name);
            if (song.notes.length === 0) {
                onNotify('error', 'Nenhuma nota encontrada no arquivo MIDI.');
                return;
            }
            onAddCustomSong(song);
            onNotify('success', `MIDI "${song.title}" carregado (${song.notes.length} notas).`);
        } catch (err) {
            onNotify('error', err instanceof Error ? err.message : 'Erro ao ler arquivo MIDI.');
        } finally {
            e.target.value = '';
        }
    };

    const handleImportSheet = () => {
        if (!sheetText.trim()) return;
        const song = parseVirtualPianoSheet(sheetText, sheetTitle.trim() || 'Partitura VP', 96);
        if (song.notes.length === 0) {
            onNotify('error', 'Não encontrei teclas válidas de Virtual Piano nessa partitura.');
            return;
        }
        onAddCustomSong(song);
        setSheetText('');
        setSheetTitle('');
        setShowSheetImport(false);
        onNotify('success', `Partitura "${song.title}" pronta (${song.notes.length} notas).`);
    };

    return (
        <motion.aside
            className="floating-drawer trainer-drawer"
            initial={{ opacity: 0, x: -18, scale: 0.98 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -18, scale: 0.98 }}
            transition={{ duration: 0.2 }}
        >
            <div className="drawer-header">
                <div className="drawer-title">
                    <GraduationCap size={17} />
                    <span>Modo Treino / Synthesia</span>
                </div>
                <button type="button" className="icon-btn" onClick={onClose} title="Fechar">
                    <X size={16} />
                </button>
            </div>

            <div className="segmented-control">
                <button
                    type="button"
                    className={`seg-btn ${mode === 'wait' ? 'active' : ''}`}
                    onClick={() => onModeChange('wait')}
                >
                    Wait Mode (Treino)
                </button>
                <button
                    type="button"
                    className={`seg-btn ${mode === 'autoplay' ? 'active' : ''}`}
                    onClick={() => onModeChange('autoplay')}
                >
                    Auto-Play
                </button>
                <button
                    type="button"
                    className={`seg-btn ${mode === 'off' ? 'active' : ''}`}
                    onClick={() => {
                        onStop();
                        onModeChange('off');
                    }}
                >
                    Off
                </button>
            </div>

            <div className="trainer-song-list">
                {songs.map((song) => (
                    <button
                        key={song.id}
                        type="button"
                        className={`song-item ${selectedSong.id === song.id ? 'active' : ''}`}
                        onClick={() => onSelectSong(song)}
                    >
                        <div className="song-item-main">
                            <span className="song-title">{song.title}</span>
                            <span className="song-composer">{song.composer}</span>
                        </div>
                        <span className="song-meta">{song.difficulty} · {song.notes.length}n</span>
                    </button>
                ))}
            </div>

            <div className="trainer-transport">
                <button type="button" className="btn btn-primary" onClick={onTogglePlay} style={{ flex: 1, justifyContent: 'center' }}>
                    {isPlaying ? <Pause size={15} /> : <Play size={15} />}
                    {isPlaying ? 'Pausar' : 'Iniciar'}
                </button>
                <button type="button" className="btn" onClick={onStop} title="Reiniciar">
                    <RotateCcw size={15} />
                </button>
            </div>

            <div className="trainer-progress-row">
                <span>{formatTime(currentTime)}</span>
                <input
                    type="range"
                    min="0"
                    max={selectedSong.durationSec}
                    step="0.05"
                    value={Math.min(currentTime, selectedSong.durationSec)}
                    onChange={(e) => onSeek(parseFloat(e.target.value))}
                    style={{ flex: 1, width: 'auto' }}
                />
                <span>{formatTime(selectedSong.durationSec)}</span>
            </div>

            <div className="trainer-speed-row">
                <label>Velocidade: {speed.toFixed(2)}x</label>
                <input
                    type="range"
                    min="0.4"
                    max="1.6"
                    step="0.05"
                    value={speed}
                    onChange={(e) => onSpeedChange(parseFloat(e.target.value))}
                />
            </div>

            <div className="trainer-import-actions">
                <label className="btn compact-toggle" style={{ flex: 1, justifyContent: 'center' }}>
                    <FileAudio size={14} /> Importar .MID
                    <input type="file" accept=".mid,.midi" onChange={handleMidiUpload} style={{ display: 'none' }} />
                </label>
                <button
                    type="button"
                    className={`btn compact-toggle ${showSheetImport ? 'active' : ''}`}
                    style={{ flex: 1, justifyContent: 'center' }}
                    onClick={() => setShowSheetImport(!showSheetImport)}
                >
                    <Upload size={14} /> Colar Partitura VP
                </button>
            </div>

            {showSheetImport && (
                <div className="sheet-import-box">
                    <input
                        type="text"
                        placeholder="Nome da música (opcional)"
                        value={sheetTitle}
                        onChange={(e) => setSheetTitle(e.target.value)}
                        className="text-input"
                    />
                    <textarea
                        rows={3}
                        placeholder="Ex: [tuo] f d s | [eyp] d s a"
                        value={sheetText}
                        onChange={(e) => setSheetText(e.target.value)}
                        className="text-input"
                    />
                    <button type="button" className="btn btn-primary" onClick={handleImportSheet} style={{ justifyContent: 'center' }}>
                        Carregar no Synthesia
                    </button>
                </div>
            )}
        </motion.aside>
    );
};

export default TrainerDrawer;
