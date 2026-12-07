import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useAudioAnalyser } from '../../../hooks/useAudioAnalyser';
import { noteNameToMidiNumber } from '../../../audio/MidiManager';
import { SPECTRUM_PALETTES, type SpectrumPaletteId } from './SpikeSphere';

const KEY_COUNT = 61; // C2 (36) .. C7 (96)
const MIN_MIDI = 36;
const INSTANCE_COUNT = KEY_COUNT * 2; // Double helix (strand A + strand B)

interface HarmonicHelixProps {
    spectrumPalette?: SpectrumPaletteId;
    activeNotes?: Set<string>;
    transpose?: number;
}

function samplePaletteColors(colors: THREE.Color[], t: number, out: THREE.Color): THREE.Color {
    const clamped = Math.max(0, Math.min(1, t));
    const scaled = clamped * (colors.length - 1);
    const idx = Math.min(colors.length - 2, Math.floor(scaled));
    const frac = scaled - idx;
    return out.copy(colors[idx]).lerp(colors[idx + 1], frac);
}

const HarmonicHelix: React.FC<HarmonicHelixProps> = React.memo(({
    spectrumPalette = 'plasma',
    activeNotes,
    transpose = 0
}) => {
    const { audioDataRef } = useAudioAnalyser();
    const nodesRef = useRef<THREE.InstancedMesh>(null);
    const rungsRef = useRef<THREE.InstancedMesh>(null);
    const groupRef = useRef<THREE.Group>(null);

    const activeNotesRef = useRef<Set<string>>(activeNotes ?? new Set());
    activeNotesRef.current = activeNotes ?? new Set();

    // Per-key energy buffer (decays smoothly + propagates wave to neighbors)
    const energyRef = useRef<Float32Array>(new Float32Array(KEY_COUNT));

    const paletteColors = useMemo(() => {
        const stops = SPECTRUM_PALETTES.find((p) => p.id === spectrumPalette)?.stops ?? SPECTRUM_PALETTES[0].stops;
        return stops.map((hex) => new THREE.Color(hex));
    }, [spectrumPalette]);

    const nodeGeometry = useMemo(() => new THREE.OctahedronGeometry(0.46, 1), []);
    const rungGeometry = useMemo(() => new THREE.CylinderGeometry(0.06, 0.06, 1, 6), []);
    const dummy = useMemo(() => new THREE.Object3D(), []);
    const tempColor = useMemo(() => new THREE.Color(), []);
    const posA = useMemo(() => new THREE.Vector3(), []);
    const posB = useMemo(() => new THREE.Vector3(), []);
    const midPt = useMemo(() => new THREE.Vector3(), []);
    const upVec = useMemo(() => new THREE.Vector3(0, 1, 0), []);
    const dirVec = useMemo(() => new THREE.Vector3(), []);
    const quat = useMemo(() => new THREE.Quaternion(), []);

    useFrame((state, rawDelta) => {
        const nodesMesh = nodesRef.current;
        const rungsMesh = rungsRef.current;
        if (!nodesMesh || !rungsMesh) return;

        const delta = Math.min(0.033, rawDelta);
        const time = state.clock.elapsedTime;
        const { bass, mid, treble } = audioDataRef.current;
        const energies = energyRef.current;

        // Excite exact helix rungs corresponding to currently pressed keys
        const active = activeNotesRef.current;
        active.forEach((n) => {
            const idx = Math.max(0, Math.min(KEY_COUNT - 1, noteNameToMidiNumber(n) + transpose - MIN_MIDI));
            energies[idx] = 1.0;
        });

        // Smooth decay + neighbor wave propagation
        const decay = Math.exp(-3.2 * delta);
        for (let i = 0; i < KEY_COUNT; i++) {
            const left = i > 0 ? energies[i - 1] : 0;
            const right = i < KEY_COUNT - 1 ? energies[i + 1] : 0;
            energies[i] = Math.min(1.2, energies[i] * decay + (left + right) * 0.9 * delta);
        }

        if (groupRef.current) {
            groupRef.current.rotation.y = Math.sin(time * 0.25) * 0.35;
            groupRef.current.rotation.z = Math.cos(time * 0.18) * 0.08;
        }

        const spanX = 34;
        const baseRadius = 4.2;

        for (let i = 0; i < KEY_COUNT; i++) {
            const t = i / (KEY_COUNT - 1); // 0 = C2 (left/bass), 1 = C7 (right/treble)
            const e = energies[i];
            const x = (t - 0.5) * spanX;
            const angle = t * Math.PI * 6.5 + time * (0.9 + mid * 0.8);
            const radius = baseRadius + e * 2.8 + bass * 0.9;

            const ay = Math.sin(angle) * radius;
            const az = Math.cos(angle) * radius;
            const by = Math.sin(angle + Math.PI) * radius;
            const bz = Math.cos(angle + Math.PI) * radius;

            posA.set(x, ay, az);
            posB.set(x, by, bz);

            const nodeScale = 0.65 + e * 1.45 + treble * 0.25;
            samplePaletteColors(paletteColors, t, tempColor);
            tempColor.multiplyScalar(0.75 + e * 2.4 + bass * 0.4);

            // Strand A node
            dummy.position.copy(posA);
            dummy.rotation.set(time + i * 0.1, time * 0.7, 0);
            dummy.scale.set(nodeScale, nodeScale, nodeScale);
            dummy.updateMatrix();
            nodesMesh.setMatrixAt(i * 2, dummy.matrix);
            nodesMesh.setColorAt(i * 2, tempColor);

            // Strand B node
            dummy.position.copy(posB);
            dummy.rotation.set(-time, time * 0.5 + i * 0.1, 0);
            dummy.scale.set(nodeScale, nodeScale, nodeScale);
            dummy.updateMatrix();
            nodesMesh.setMatrixAt(i * 2 + 1, dummy.matrix);
            nodesMesh.setColorAt(i * 2 + 1, tempColor);

            // Connecting energy rung between Strand A and Strand B
            midPt.addVectors(posA, posB).multiplyScalar(0.5);
            dirVec.subVectors(posB, posA);
            const len = dirVec.length() || 0.01;
            dirVec.divideScalar(len);
            quat.setFromUnitVectors(upVec, dirVec);

            dummy.position.copy(midPt);
            dummy.quaternion.copy(quat);
            dummy.scale.set(0.6 + e * 1.8, len, 0.6 + e * 1.8);
            dummy.updateMatrix();
            rungsMesh.setMatrixAt(i, dummy.matrix);
            rungsMesh.setColorAt(i, tempColor);
        }

        nodesMesh.instanceMatrix.needsUpdate = true;
        if (nodesMesh.instanceColor) nodesMesh.instanceColor.needsUpdate = true;
        rungsMesh.instanceMatrix.needsUpdate = true;
        if (rungsMesh.instanceColor) rungsMesh.instanceColor.needsUpdate = true;
    });

    return (
        <group ref={groupRef} position={[0, 4, 0]}>
            <instancedMesh ref={nodesRef} args={[nodeGeometry, undefined, INSTANCE_COUNT]}>
                <meshStandardMaterial roughness={0.15} metalness={0.5} toneMapped={false} />
            </instancedMesh>
            <instancedMesh ref={rungsRef} args={[rungGeometry, undefined, KEY_COUNT]}>
                <meshBasicMaterial transparent opacity={0.55} toneMapped={false} />
            </instancedMesh>
        </group>
    );
});

export default HarmonicHelix;
