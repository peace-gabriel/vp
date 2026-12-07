import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useAudioAnalyser } from '../../../hooks/useAudioAnalyser';
import { noteNameToMidiNumber } from '../../../audio/MidiManager';
import { SPECTRUM_PALETTES, type SpectrumPaletteId } from './SpikeSphere';

const GRID = 6;
const CUBE_COUNT = GRID * GRID * GRID; // 216 cubes in 1 draw call
const MIN_MIDI = 36;
const MAX_MIDI = 96;

interface SoundSculptureProps {
    musicUrl: string | null;
    cameraDistance: number;
    gravityStrength: number;
    explosionForce: number;
    spectrumPalette?: SpectrumPaletteId;
    activeNotes?: Set<string>;
    transpose?: number;
}

type CubeBody = {
    tx: number;
    ty: number;
    tz: number;
    px: number;
    py: number;
    pz: number;
    vx: number;
    vy: number;
    vz: number;
    rx: number;
    ry: number;
    rz: number;
    pitchNorm: number; // 0..1 mapped to C2..C7
    seed: number;
};

function samplePaletteColors(colors: THREE.Color[], t: number, out: THREE.Color): THREE.Color {
    const clamped = Math.max(0, Math.min(1, t));
    const scaled = clamped * (colors.length - 1);
    const idx = Math.min(colors.length - 2, Math.floor(scaled));
    const frac = scaled - idx;
    return out.copy(colors[idx]).lerp(colors[idx + 1], frac);
}

const SoundSculpture: React.FC<SoundSculptureProps> = React.memo(({
    gravityStrength,
    explosionForce,
    spectrumPalette = 'plasma',
    activeNotes,
    transpose = 0
}) => {
    const { audioDataRef } = useAudioAnalyser();
    const meshRef = useRef<THREE.InstancedMesh>(null);
    const groupRef = useRef<THREE.Group>(null);
    const prevNoteCountRef = useRef(0);
    const tonalPosRef = useRef(0.45);
    const activeNotesRef = useRef<Set<string>>(activeNotes ?? new Set());
    activeNotesRef.current = activeNotes ?? new Set();

    const paletteColors = useMemo(() => {
        const stops = SPECTRUM_PALETTES.find((p) => p.id === spectrumPalette)?.stops ?? SPECTRUM_PALETTES[0].stops;
        return stops.map((hex) => new THREE.Color(hex));
    }, [spectrumPalette]);

    const cubes = useMemo<CubeBody[]>(() => {
        const list: CubeBody[] = [];
        const spacing = 1.65;
        const half = ((GRID - 1) * spacing) / 2;
        let idx = 0;

        for (let x = 0; x < GRID; x++) {
            for (let y = 0; y < GRID; y++) {
                for (let z = 0; z < GRID; z++) {
                    const tx = x * spacing - half;
                    const ty = y * spacing - half + 2;
                    const tz = z * spacing - half;
                    list.push({
                        tx,
                        ty,
                        tz,
                        px: tx,
                        py: ty,
                        pz: tz,
                        vx: 0,
                        vy: 0,
                        vz: 0,
                        rx: idx * 0.17,
                        ry: idx * 0.23,
                        rz: idx * 0.11,
                        pitchNorm: idx / (CUBE_COUNT - 1),
                        seed: ((idx * 37) % 97) / 97
                    });
                    idx += 1;
                }
            }
        }
        return list;
    }, []);

    const geometry = useMemo(() => new THREE.BoxGeometry(0.92, 0.92, 0.92), []);
    const dummy = useMemo(() => new THREE.Object3D(), []);
    const tempColor = useMemo(() => new THREE.Color(), []);

    useFrame((state, rawDelta) => {
        const mesh = meshRef.current;
        if (!mesh) return;

        const delta = Math.min(0.033, rawDelta);
        const time = state.clock.elapsedTime;
        const { bass, mid, treble } = audioDataRef.current;

        const currentNotes = activeNotesRef.current;
        const noteCount = currentNotes.size;
        const justHit = noteCount > prevNoteCountRef.current;
        prevNoteCountRef.current = noteCount;

        // Track tonal center of active notes (0 = low bass, 1 = high treble)
        let targetTonal = tonalPosRef.current;
        if (noteCount > 0) {
            let sum = 0;
            currentNotes.forEach((n) => {
                const midi = noteNameToMidiNumber(n) + transpose;
                sum += Math.max(0, Math.min(1, (midi - MIN_MIDI) / (MAX_MIDI - MIN_MIDI)));
            });
            targetTonal = sum / noteCount;
        }
        tonalPosRef.current = THREE.MathUtils.lerp(tonalPosRef.current, targetTonal, Math.min(1, delta * 8));

        if (groupRef.current) {
            groupRef.current.rotation.y += (0.22 + mid * 0.7) * delta;
            groupRef.current.rotation.x = Math.sin(time * 0.35) * 0.22;
        }

        // Spring constant from gravityStrength (0..1000 -> 1.5..14)
        const springK = 1.6 + (gravityStrength / 1000) * 12;
        // Outward burst from explosionForce (0..500 -> 0..22)
        const burstPower = (explosionForce / 500) * 22;
        const damping = Math.exp(-3.4 * delta);

        for (let i = 0; i < CUBE_COUNT; i++) {
            const c = cubes[i];

            // Spring attraction back toward sculpted cube lattice
            const breath = 1 + Math.sin(time * 1.6 + c.seed * 6.28) * 0.08 + bass * 0.22;
            const goalX = c.tx * breath;
            const goalY = c.ty * breath;
            const goalZ = c.tz * breath;

            c.vx += (goalX - c.px) * springK * delta;
            c.vy += (goalY - c.py) * springK * delta;
            c.vz += (goalZ - c.pz) * springK * delta;

            // Outward radial explosion on new note attack or strong bass
            const distFromTonal = Math.abs(c.pitchNorm - tonalPosRef.current);
            const resonanceMatch = Math.max(0, 1 - distFromTonal * 3.4);

            if ((justHit && resonanceMatch > 0.25) || bass > 0.35) {
                const len = Math.sqrt(c.px * c.px + (c.py - 2) * (c.py - 2) + c.pz * c.pz) || 1;
                const impulse = (justHit ? 0.8 + resonanceMatch * 1.4 : bass * 0.7) * burstPower * delta * 3.2;
                c.vx += (c.px / len) * impulse;
                c.vy += ((c.py - 2) / len) * impulse;
                c.vz += (c.pz / len) * impulse;
            }

            // Gentle vortex swirl driven by mids
            const swirl = (0.6 + mid * 4.5) * delta;
            c.vx += -c.pz * swirl * 0.22;
            c.vz += c.px * swirl * 0.22;

            c.vx *= damping;
            c.vy *= damping;
            c.vz *= damping;

            c.px = THREE.MathUtils.clamp(c.px + c.vx * delta, -26, 26);
            c.py = THREE.MathUtils.clamp(c.py + c.vy * delta, -16, 24);
            c.pz = THREE.MathUtils.clamp(c.pz + c.vz * delta, -26, 26);

            c.rx += (0.4 + mid * 2.5 + resonanceMatch * 1.8) * delta;
            c.ry += (0.3 + treble * 2.2) * delta;

            const scale = 0.62 + resonanceMatch * (noteCount > 0 ? 0.65 : 0.15) + treble * 0.25;
            dummy.position.set(c.px, c.py, c.pz);
            dummy.rotation.set(c.rx, c.ry, c.rz);
            dummy.scale.set(scale, scale, scale);
            dummy.updateMatrix();
            mesh.setMatrixAt(i, dummy.matrix);

            const colorT = (c.pitchNorm * 0.65 + tonalPosRef.current * 0.35);
            samplePaletteColors(paletteColors, colorT, tempColor);
            const glow = 0.75 + resonanceMatch * (noteCount > 0 ? 1.85 : 0.35) + bass * 0.6 + treble * 0.5;
            tempColor.multiplyScalar(glow);
            mesh.setColorAt(i, tempColor);
        }

        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });

    return (
        <group ref={groupRef} position={[0, 2, 0]}>
            <instancedMesh ref={meshRef} args={[geometry, undefined, CUBE_COUNT]}>
                <meshStandardMaterial
                    roughness={0.18}
                    metalness={0.75}
                    toneMapped={false}
                />
            </instancedMesh>
        </group>
    );
});

export default SoundSculpture;
