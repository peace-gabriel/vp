import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import Scene from './components/canvas/Scene';
import Overlay, { type CameraPreset, type KeyLabelMode, type VjMode } from './components/ui/Overlay';
import Notepad from './components/ui/Notepad';
import MusicalHud from './components/ui/MusicalHud';
import TrainerDrawer from './components/ui/TrainerDrawer';
import SheetFollowerPanel from './components/ui/SheetFollowerPanel';
import ToastStack, { type ToastMessage } from './components/ui/Toast';
import PianoRoll2D from './components/piano-roll/PianoRoll2D';
import SoundSculpture from './components/canvas/SoundSculpture/SoundSculpture';
import SpikeSphere, { type SpectrumPaletteId, type SpikeColorMode } from './components/canvas/SoundSculpture/SpikeSphere';
import ShootingStars from './components/canvas/SoundSculpture/ShootingStars';
import HarmonicHelix from './components/canvas/SoundSculpture/HarmonicHelix';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { EffectComposer, Bloom, ChromaticAberration } from '@react-three/postprocessing';
import { BlendFunction } from 'postprocessing';
import { AnimatePresence } from 'motion/react';
import * as THREE from 'three';

const CHROMATIC_OFFSET = new THREE.Vector2(0.0018, 0.0018);
import { getNoteFromKey } from './utils/keyMap';
import { audioEngine, type LoadingState, type MetronomeConfig } from './audio/PianoEngine';
import { midiManager, type MidiDeviceInfo } from './audio/MidiManager';
import { sessionRecorder } from './audio/Recorder';
import { parseVirtualPianoSheet } from './music/sheetParser';
import { BUILTIN_SHEETS } from './music/sheetFollower';
import { useTrainer } from './hooks/useTrainer';
import { useSheetFollower } from './hooks/useSheetFollower';
import type { PlayedNote } from './components/canvas/NoteColumns';
import './index.css';

function App() {
  const [started, setStarted] = useState(false);
  const [showNotepad, setShowNotepad] = useState(false);
  const [showTrainer, setShowTrainer] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [sculptureMode, setSculptureMode] = useState(false);
  const [visualMode, setVisualMode] = useState<'2d' | '3d'>(() => {
    const stored = localStorage.getItem('vp_visualMode');
    return stored === '3d' ? '3d' : '2d';
  });
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('classic');
  const [keyLabelMode, setKeyLabelMode] = useState<KeyLabelMode>(() => {
    const stored = localStorage.getItem('vp_keyLabelMode');
    return stored === 'note' || stored === 'pc' || stored === 'none' ? stored : 'note';
  });
  const [vjEnabled, setVjEnabled] = useState<boolean>(() => {
    const stored = localStorage.getItem('vp_vjEnabled');
    if (stored === null) return true;
    try { return JSON.parse(stored); } catch { return true; }
  });
  const [vjIntensity, setVjIntensity] = useState<number>(() => {
    const stored = localStorage.getItem('vp_vjIntensity');
    if (stored === null) return 0.72;
    try {
      const parsed = Number(JSON.parse(stored));
      return Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : 0.72;
    } catch {
      return 0.72;
    }
  });
  const [vjMode, setVjMode] = useState<VjMode>(() => {
    const stored = localStorage.getItem('vp_vjMode');
    return stored === 'clean' || stored === 'aurora' || stored === 'pixel-rain' || stored === 'cyber' || stored === 'prism'
      ? stored
      : 'cyber';
  });
  const [transpose, setTranspose] = useState<number>(() => {
    const stored = localStorage.getItem('vp_transpose');
    if (stored === null) return 0;
    try { return Number(JSON.parse(stored)) || 0; } catch { return 0; }
  });

  // Sculpture settings
  const [sculptureType, setSculptureType] = useState<'cubes' | 'sphere' | 'stars' | 'helix'>('sphere');
  const [bloomIntensity, setBloomIntensity] = useState(1.5);
  const [cameraDistance, setCameraDistance] = useState(30);
  const [gravityStrength, setGravityStrength] = useState(300);
  const [explosionForce, setExplosionForce] = useState(120);
  const [spikeColorMode, setSpikeColorMode] = useState<SpikeColorMode>(() => {
    const stored = localStorage.getItem('vp_spikeColorMode');
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (['espectro', 'reativo', 'onda', 'strobe', 'rgb', 'notas'].includes(parsed)) return parsed;
      } catch { /* ignore */ }
    }
    return 'espectro';
  });
  const [spikeSpectrum, setSpikeSpectrum] = useState<SpectrumPaletteId>(() => {
    const stored = localStorage.getItem('vp_spikeSpectrum');
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (['plasma', 'aurora', 'sunset', 'cyber', 'prism'].includes(parsed)) return parsed;
      } catch { /* ignore */ }
    }
    return 'plasma';
  });
  const [spikeColor, setSpikeColor] = useState('#00ffff');

  // Engine & Device reactive states
  const [loadingState, setLoadingState] = useState<LoadingState>(() => audioEngine.getLoadingState());
  const [sustainActive, setSustainActive] = useState(false);
  const [midiDevices, setMidiDevices] = useState<MidiDeviceInfo[]>([]);
  const [metronome, setMetronome] = useState<MetronomeConfig>(() => audioEngine.getMetronomeConfig());
  const [metronomeBeat, setMetronomeBeat] = useState(0);

  // Recorder states
  const [isRecording, setIsRecording] = useState(false);
  const [isPlayingRecording, setIsPlayingRecording] = useState(false);
  const [hasRecording, setHasRecording] = useState(false);

  // Toasts
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const notify = useCallback((type: 'info' | 'success' | 'error', text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Notes state
  const [activeNotes, setActiveNotes] = useState<Set<string>>(new Set());
  const [playedNotes, setPlayedNotes] = useState<PlayedNote[]>([]);

  const activeNotesRef = useRef<Set<string>>(new Set());
  const pressedKeysRef = useRef<Map<string, string>>(new Map());

  const addNote = useCallback((note: string) => {
    setActiveNotes((prev) => {
      const next = new Set(prev);
      next.add(note);
      activeNotesRef.current = next;
      return next;
    });

    const newPlayedNote: PlayedNote = {
      id: Math.random().toString(36).slice(2, 11),
      note,
      startTime: performance.now(),
      endTime: null
    };

    setPlayedNotes((prev) => [...prev, newPlayedNote].slice(-64));
  }, []);

  const removeNote = useCallback((note: string) => {
    setActiveNotes((prev) => {
      const next = new Set(prev);
      next.delete(note);
      activeNotesRef.current = next;
      return next;
    });

    setPlayedNotes((prev) => {
      const now = performance.now();
      return prev.map((pn) =>
        pn.note === note && pn.endTime === null
          ? { ...pn, endTime: now }
          : pn
      );
    });
  }, []);

  const releaseAllActiveNotes = useCallback(() => {
    audioEngine.releaseAllNotes();
    pressedKeysRef.current.clear();
    setActiveNotes(new Set());
    activeNotesRef.current = new Set();
    setPlayedNotes((prev) => {
      const now = performance.now();
      return prev.map((pn) => ({ ...pn, endTime: pn.endTime || now }));
    });
  }, []);

  const handleAutoPlayNoteDirect = useCallback((note: string, velocity?: number) => {
    if (!activeNotesRef.current.has(note)) {
      addNote(note);
      audioEngine.playNote(note, velocity);
    }
  }, [addNote]);

  const handleAutoReleaseNoteDirect = useCallback((note: string) => {
    if (activeNotesRef.current.has(note)) {
      removeNote(note);
      audioEngine.releaseNote(note);
    }
  }, [removeNote]);

  const sheetFollower = useSheetFollower({
    transpose,
    onAutoPlayNote: handleAutoPlayNoteDirect,
    onAutoReleaseNote: handleAutoReleaseNoteDirect,
    onStopAll: releaseAllActiveNotes
  });

  const handlePlayNote = useCallback((note: string, velocity?: number) => {
    if (!activeNotesRef.current.has(note)) {
      addNote(note);
      audioEngine.playNote(note, velocity);
      sessionRecorder.recordNoteOn(note, velocity ?? 0.8);
      if (!sheetFollower.isAutoPlaying) {
        sheetFollower.handleNotePlayed(note, activeNotesRef.current);
      }
    }
  }, [addNote, sheetFollower]);

  const handleReleaseNote = useCallback((note: string) => {
    if (activeNotesRef.current.has(note)) {
      removeNote(note);
      audioEngine.releaseNote(note);
      sessionRecorder.recordNoteOff(note);
    }
  }, [removeNote]);

  // Trainer hook (Synthesia Auto-Play & Wait Mode)
  const trainer = useTrainer({
    activeNotesRef,
    onAutoPlayNote: handlePlayNote,
    onAutoReleaseNote: handleReleaseNote,
    onStopAll: releaseAllActiveNotes
  });

  // Subscribe to audioEngine observables
  useEffect(() => {
    const unsubLoading = audioEngine.subscribeLoading(setLoadingState);
    const unsubSustain = audioEngine.subscribeSustain(setSustainActive);
    const unsubBeat = audioEngine.subscribeMetronomeBeat((beat) => setMetronomeBeat(beat));
    return () => {
      unsubLoading();
      unsubSustain();
      unsubBeat();
    };
  }, []);

  // Connect Web MIDI once started
  useEffect(() => {
    if (!started) return;
    let firstConnect = true;
    midiManager.connect({
      onNoteOn: (note, vel) => handlePlayNote(note, vel),
      onNoteOff: (note) => handleReleaseNote(note),
      onSustainChange: (down) => {
        audioEngine.setSustainPedal(down);
        sessionRecorder.recordSustain(down);
      },
      onDevicesChange: (devices) => {
        setMidiDevices(devices);
        if (devices.length > 0 && !firstConnect) {
          notify('success', `MIDI conectado: ${devices[0].name}`);
        }
        firstConnect = false;
      }
    });
    return () => midiManager.disconnect();
  }, [handlePlayNote, handleReleaseNote, notify, started]);

  // Keyboard bindings
  useEffect(() => {
    if (!started) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;

      if (e.code === 'Tab') {
        e.preventDefault();
        setZenMode((prev) => !prev);
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        audioEngine.setSustainPedal(true);
        sessionRecorder.recordSustain(true);
        return;
      }

      const keyId = e.code || e.key;
      if (e.repeat || pressedKeysRef.current.has(keyId)) return;

      const note = getNoteFromKey(e);
      if (note) {
        e.preventDefault();
        pressedKeysRef.current.set(keyId, note);
        handlePlayNote(note);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        audioEngine.setSustainPedal(false);
        sessionRecorder.recordSustain(false);
        return;
      }

      const keyId = e.code || e.key;
      const note = pressedKeysRef.current.get(keyId) ?? getNoteFromKey(e);
      pressedKeysRef.current.delete(keyId);

      if (note) {
        e.preventDefault();
        handleReleaseNote(note);
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') releaseAllActiveNotes();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', releaseAllActiveNotes);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', releaseAllActiveNotes);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [started, handlePlayNote, handleReleaseNote, releaseAllActiveNotes]);

  const handleMetronomeChange = useCallback((partial: Partial<MetronomeConfig>) => {
    audioEngine.setMetronome(partial);
    setMetronome(audioEngine.getMetronomeConfig());
  }, []);

  const handleToggleRecord = useCallback(() => {
    if (isRecording) {
      sessionRecorder.stop();
      setIsRecording(false);
      const count = sessionRecorder.getNoteCount();
      setHasRecording(count > 0);
      notify(count > 0 ? 'success' : 'info', count > 0 ? `Gravação salva (${count} notas).` : 'Gravação vazia descartada.');
    } else {
      sessionRecorder.start();
      setIsRecording(true);
      setIsPlayingRecording(false);
      notify('info', 'Gravando sessão... toque no piano!');
    }
  }, [isRecording, notify]);

  const handleTogglePlayRecording = useCallback(() => {
    if (isPlayingRecording) {
      sessionRecorder.stopPlayback();
      releaseAllActiveNotes();
      setIsPlayingRecording(false);
    } else {
      setIsPlayingRecording(true);
      sessionRecorder.play({
        onNoteOn: (note, vel) => handlePlayNote(note, vel),
        onNoteOff: (note) => handleReleaseNote(note),
        onSustain: (down) => audioEngine.setSustainPedal(down),
        onEnd: () => {
          setIsPlayingRecording(false);
          releaseAllActiveNotes();
        }
      });
    }
  }, [handlePlayNote, handleReleaseNote, isPlayingRecording, releaseAllActiveNotes]);

  const handleExportMidi = useCallback(() => {
    if (!sessionRecorder.hasRecording()) return;
    const blob = sessionRecorder.exportMidiBlob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `virtual-piano-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.mid`;
    a.click();
    URL.revokeObjectURL(url);
    notify('success', 'Arquivo MIDI (.mid) exportado!');
  }, [notify]);

  const handleSendNotepadToTrainer = useCallback((sheetText: string) => {
    const song = parseVirtualPianoSheet(sheetText, 'Partitura do Notepad', 96);
    if (song.notes.length === 0) {
      notify('error', 'Nenhuma tecla válida de Virtual Piano encontrada no Notepad.');
      return;
    }
    trainer.addCustomSong(song);
    setShowTrainer(true);
    if (sculptureMode) setSculptureMode(false);
    setVisualMode('2d');
    notify('success', `Partitura enviada ao Modo Treino (${song.notes.length} notas).`);
  }, [notify, sculptureMode, trainer]);

  const handleSendNotepadToSheet = useCallback((sheetText: string) => {
    if (!sheetText.trim()) return;
    sheetFollower.loadSheet(sheetText, 'Partitura do Notepad');
    sheetFollower.setEnabled(true);
    setShowNotepad(false);
    notify('success', 'Partitura aberta no modo Sheet Interativo!');
  }, [notify, sheetFollower]);

  const handleCloseSheetFollower = useCallback(() => {
    sheetFollower.setEnabled(false);
  }, [sheetFollower]);

  const handleLoadBackingFile = useCallback(async (file: File) => {
    try {
      const src = await sheetFollower.loadBackingFile(file);
      if (src.kind === 'file') {
        notify('success', `Faixa carregada: ${src.name}`);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erro ao carregar áudio.');
    }
  }, [notify, sheetFollower]);

  const handleSelectSheetPreset = useCallback((presetId: string) => {
    const preset = BUILTIN_SHEETS.find((s) => s.id === presetId);
    if (!preset) return;
    sheetFollower.loadSheet(preset.sheet, preset.title);
    if (preset.defaultBpm !== undefined) sheetFollower.setAutoPlayBpm(preset.defaultBpm);
    if (preset.defaultStepsPerBeat !== undefined) sheetFollower.setStepsPerBeat(preset.defaultStepsPerBeat);
    if (preset.defaultOffsetSec !== undefined) sheetFollower.setBackingOffsetSec(preset.defaultOffsetSec);
    if (preset.defaultSpeed !== undefined) sheetFollower.setBackingSpeed(preset.defaultSpeed);
    if (preset.defaultBackingPresetId) sheetFollower.selectBackingPreset(preset.defaultBackingPresetId);
    sheetFollower.setViolinEntryByPlayableOrder(preset.defaultViolinEntryNoteNumber ?? null);
    if (preset.defaultTranspose !== undefined) {
      setTranspose(preset.defaultTranspose);
      audioEngine.setTranspose(preset.defaultTranspose);
      localStorage.setItem('vp_transpose', JSON.stringify(preset.defaultTranspose));
    }
    notify('success', `Preset carregado: ${preset.title}`);
  }, [notify, sheetFollower]);

  const handleMarkViolinEntry = useCallback(() => {
    const res = sheetFollower.markViolinEntryAtCursor();
    if (res) {
      notify('success', `🎻 Violino marcado para entrar aos ${res.entrySec.toFixed(1)}s! Volte ao início e aperte Play.`);
    }
  }, [notify, sheetFollower]);

  const handleAutoFitBpm = useCallback(() => {
    const res = sheetFollower.autoFitBpmToTrack();
    if (res) {
      notify('success', `Auto-Sync aplicado: ${res.bpm} BPM (${res.stepsPerBeat === 4 ? '1/16' : '1/8'})`);
    }
  }, [notify, sheetFollower]);

  const handleToggleSheetFollower = useCallback(() => {
    sheetFollower.setEnabled((prev) => {
      const next = !prev;
      if (next) {
        setShowNotepad(false);
        setShowTrainer(false);
      }
      return next;
    });
  }, [sheetFollower]);

  const cycleKeyLabelMode = useCallback(() => {
    setKeyLabelMode((prev) => {
      const next: KeyLabelMode = prev === 'note' ? 'pc' : prev === 'pc' ? 'none' : 'note';
      localStorage.setItem('vp_keyLabelMode', next);
      return next;
    });
  }, []);

  const combinedWaitingNotes = useMemo(() => {
    const merged = new Set<string>();
    trainer.waitingNotes.forEach((n) => merged.add(n));
    sheetFollower.expectedNotes.forEach((n) => merged.add(n));
    return merged;
  }, [sheetFollower.expectedNotes, trainer.waitingNotes]);

  return (
    <>
      <Overlay
        onStart={() => setStarted(true)}
        started={started}
        loadingState={loadingState}
        onOpenNotepad={() => setShowNotepad((prev) => !prev)}
        showNotepad={showNotepad}
        onToggleSheetFollower={handleToggleSheetFollower}
        showSheetFollower={sheetFollower.enabled}
        onToggleTrainer={() => setShowTrainer((prev) => !prev)}
        showTrainer={showTrainer}
        zenMode={zenMode}
        onToggleZenMode={() => setZenMode((prev) => !prev)}
        sculptureMode={sculptureMode}
        onToggleSculptureMode={() => setSculptureMode((prev) => !prev)}
        sculptureType={sculptureType}
        onSculptureTypeChange={setSculptureType}
        bloomIntensity={bloomIntensity}
        onBloomChange={setBloomIntensity}
        cameraDistance={cameraDistance}
        onCameraDistanceChange={setCameraDistance}
        gravityStrength={gravityStrength}
        onGravityChange={setGravityStrength}
        explosionForce={explosionForce}
        onExplosionChange={setExplosionForce}
        spikeColorMode={spikeColorMode}
        onSpikeColorModeChange={setSpikeColorMode}
        spikeSpectrum={spikeSpectrum}
        onSpikeSpectrumChange={setSpikeSpectrum}
        spikeColor={spikeColor}
        onSpikeColorChange={setSpikeColor}
        visualMode={visualMode}
        onSetVisualMode={(mode) => {
          setVisualMode(mode);
          localStorage.setItem('vp_visualMode', mode);
        }}
        cameraPreset={cameraPreset}
        onCameraPresetChange={setCameraPreset}
        keyLabelMode={keyLabelMode}
        onCycleKeyLabelMode={cycleKeyLabelMode}
        vjEnabled={vjEnabled}
        onToggleVj={() => {
          const next = !vjEnabled;
          setVjEnabled(next);
          localStorage.setItem('vp_vjEnabled', JSON.stringify(next));
        }}
        vjIntensity={vjIntensity}
        onVjIntensityChange={(value) => {
          setVjIntensity(value);
          localStorage.setItem('vp_vjIntensity', JSON.stringify(value));
        }}
        vjMode={vjMode}
        onVjModeChange={(value) => {
          setVjMode(value);
          localStorage.setItem('vp_vjMode', value);
        }}
        transpose={transpose}
        onTransposeChange={setTranspose}
        metronome={metronome}
        onMetronomeChange={handleMetronomeChange}
        isRecording={isRecording}
        isPlayingRecording={isPlayingRecording}
        hasRecording={hasRecording}
        onToggleRecord={handleToggleRecord}
        onTogglePlayRecording={handleTogglePlayRecording}
        onExportMidi={handleExportMidi}
        onNotify={notify}
      />

      {started && (
        <MusicalHud
          activeNotes={activeNotes}
          sustainActive={sustainActive}
          transpose={transpose}
          midiDevices={midiDevices}
          metronomeEnabled={metronome.enabled}
          metronomeBeat={metronomeBeat}
          metronomeBeatsPerBar={metronome.beatsPerBar}
          isRecording={isRecording}
          trainerMode={trainer.mode}
          trainerWaitingNotes={trainer.waitingNotes}
          trainerStreak={trainer.streak}
          trainerHitCount={trainer.hitCount}
          trainerTotalNotes={trainer.selectedSong.notes.length}
          zenMode={zenMode}
        />
      )}

      <AnimatePresence>
        {started && showTrainer && !zenMode && (
          <TrainerDrawer
            songs={trainer.songs}
            selectedSong={trainer.selectedSong}
            mode={trainer.mode}
            isPlaying={trainer.isPlaying}
            currentTime={trainer.currentTime}
            speed={trainer.speed}
            onSelectSong={trainer.selectSong}
            onAddCustomSong={trainer.addCustomSong}
            onModeChange={(m) => {
              trainer.setMode(m);
              if (m !== 'off' && sculptureMode) setSculptureMode(false);
            }}
            onTogglePlay={trainer.togglePlay}
            onStop={trainer.stop}
            onSeek={trainer.seek}
            onSpeedChange={trainer.setSpeed}
            onClose={() => setShowTrainer(false)}
            onNotify={notify}
          />
        )}
      </AnimatePresence>

      {started && sheetFollower.enabled && !zenMode && (
        <SheetFollowerPanel
          title={sheetFollower.sheetTitle}
          rawSheet={sheetFollower.rawSheet}
          tokens={sheetFollower.tokens}
          cursor={sheetFollower.cursor}
          chordMatchedNotes={sheetFollower.chordMatchedNotes}
          stats={sheetFollower.stats}
          onLoadSheet={sheetFollower.loadSheet}
          onSelectPreset={handleSelectSheetPreset}
          onReset={sheetFollower.reset}
          onJumpTo={sheetFollower.jumpTo}
          onClose={handleCloseSheetFollower}
          isAutoPlaying={sheetFollower.isAutoPlaying}
          autoPlayBpm={sheetFollower.autoPlayBpm}
          onAutoPlayBpmChange={sheetFollower.setAutoPlayBpm}
          stepsPerBeat={sheetFollower.stepsPerBeat}
          onStepsPerBeatChange={sheetFollower.setStepsPerBeat}
          onToggleAutoPlay={sheetFollower.toggleAutoPlay}
          isSyncActive={sheetFollower.isSyncActive}
          countdown={sheetFollower.countdown}
          elapsedSec={sheetFollower.elapsedSec}
          totalDurationSec={sheetFollower.totalDurationSec}
          pacemakerIndex={sheetFollower.pacemakerIndex}
          timing={sheetFollower.timing}
          onToggleSyncMode={sheetFollower.toggleSyncMode}
          backingSource={sheetFollower.backingSource}
          backingVolume={sheetFollower.backingVolume}
          backingOffsetSec={sheetFollower.backingOffsetSec}
          backingSpeed={sheetFollower.backingSpeed}
          violinEntryIndex={sheetFollower.violinEntryIndex}
          onBackingVolumeChange={sheetFollower.setBackingVolume}
          onBackingOffsetChange={sheetFollower.setBackingOffsetSec}
          onBackingSpeedChange={sheetFollower.setBackingSpeed}
          onMarkViolinEntry={handleMarkViolinEntry}
          onAutoFitBpm={handleAutoFitBpm}
          onSelectBackingPreset={sheetFollower.selectBackingPreset}
          onSelectBackingBuiltin={sheetFollower.selectBackingBuiltin}
          onSelectBackingNone={sheetFollower.selectBackingNone}
          onLoadBackingFile={handleLoadBackingFile}
        />
      )}

      {started && showNotepad && !zenMode && (
        <Notepad
          onClose={() => setShowNotepad(false)}
          onSendToTrainer={handleSendNotepadToTrainer}
          onSendToSheet={handleSendNotepadToSheet}
        />
      )}

      {started && !sculptureMode && visualMode === '2d' && (
        <PianoRoll2D
          activeNotes={activeNotes}
          playedNotes={playedNotes}
          vjEnabled={vjEnabled}
          vjIntensity={vjIntensity}
          vjMode={vjMode}
          keyLabelMode={keyLabelMode}
          zenMode={zenMode}
          trainerMode={trainer.mode}
          trainerNotes={trainer.selectedSong.notes}
          trainerCurrentTime={trainer.currentTime}
          trainerWaitingNotes={combinedWaitingNotes}
          onPlayNote={handlePlayNote}
          onReleaseNote={handleReleaseNote}
        />
      )}

      {started && !sculptureMode && visualMode === '3d' && (
        <Scene
          activeNotes={activeNotes}
          waitingNotes={combinedWaitingNotes}
          playedNotes={playedNotes}
          cameraPreset={cameraPreset}
          onPlayNote={handlePlayNote}
          onReleaseNote={handleReleaseNote}
        />
      )}

      {started && sculptureMode && (
        <Canvas
          camera={{ position: [0, 15, 30], fov: 45 }}
          dpr={[1, 1.25]}
          gl={{ antialias: false, powerPreference: 'high-performance' }}
        >
          <color attach="background" args={['#010103']} />
          {sculptureType === 'cubes' && <fog attach="fog" args={['#010103', 10, 60]} />}
          <ambientLight intensity={0.3} />
          <directionalLight position={[10, 20, 10]} intensity={1.5} castShadow />

          {sculptureType === 'cubes' && (
            <SoundSculpture
              musicUrl={null}
              cameraDistance={cameraDistance}
              gravityStrength={gravityStrength}
              explosionForce={explosionForce}
              spectrumPalette={spikeSpectrum}
              activeNotes={activeNotes}
              transpose={transpose}
            />
          )}
          {sculptureType === 'sphere' && (
            <SpikeSphere
              colorMode={spikeColorMode}
              baseColor={spikeColor}
              spectrumPalette={spikeSpectrum}
              activeNotes={activeNotes}
              transpose={transpose}
            />
          )}
          {sculptureType === 'helix' && (
            <HarmonicHelix
              spectrumPalette={spikeSpectrum}
              activeNotes={activeNotes}
              transpose={transpose}
            />
          )}
          {sculptureType === 'stars' && <ShootingStars />}

          <OrbitControls
            makeDefault
            minPolarAngle={0}
            maxPolarAngle={Math.PI / 2 + 0.1}
            minDistance={10}
            maxDistance={80}
          />
          <EffectComposer enableNormalPass={false} multisampling={0}>
            <Bloom luminanceThreshold={0.25} mipmapBlur intensity={bloomIntensity} />
            <ChromaticAberration
              blendFunction={BlendFunction.NORMAL}
              offset={CHROMATIC_OFFSET}
            />
          </EffectComposer>
        </Canvas>
      )}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

export default App;
