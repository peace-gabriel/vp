import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useAudioAnalyser } from '../../../hooks/useAudioAnalyser';
import { noteNameToMidiNumber } from '../../../audio/MidiManager';
import ShootingStars from './ShootingStars';

const SPHERE_RADIUS = 5;
const MIN_MIDI = 36; // C2
const MAX_MIDI = 96; // C7

export type SpikeColorMode = 'espectro' | 'reativo' | 'onda' | 'strobe' | 'rgb' | 'notas';
export type SpectrumPaletteId = 'plasma' | 'aurora' | 'sunset' | 'cyber' | 'prism';

export const SPECTRUM_PALETTES: Array<{
    id: SpectrumPaletteId;
    name: string;
    stops: string[];
}> = [
    {
        id: 'plasma',
        name: 'Thermal Plasma',
        stops: ['#3b0764', '#1d4ed8', '#06b6d4', '#facc15', '#ff48d0', '#ffffff']
    },
    {
        id: 'aurora',
        name: 'Aurora Boreal',
        stops: ['#1e1b4b', '#0f4c81', '#10b981', '#22d3ee', '#c084fc']
    },
    {
        id: 'sunset',
        name: 'Sunset Synth',
        stops: ['#450a0a', '#dc2626', '#f97316', '#fde047', '#f472b6']
    },
    {
        id: 'cyber',
        name: 'Cyber Neon',
        stops: ['#4c1d95', '#2563eb', '#00f5ff', '#34d399', '#ff2bd6']
    },
    {
        id: 'prism',
        name: 'Prism Rainbow',
        stops: ['#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#6366f1', '#ec4899']
    }
];

function samplePaletteColors(colors: THREE.Color[], t: number, out: THREE.Color): THREE.Color {
    const clamped = Math.max(0, Math.min(1, t));
    if (colors.length === 0) return out.set('#00ffff');
    if (colors.length === 1) return out.copy(colors[0]);

    const scaled = clamped * (colors.length - 1);
    const idx = Math.min(colors.length - 2, Math.floor(scaled));
    const frac = scaled - idx;
    return out.copy(colors[idx]).lerp(colors[idx + 1], frac);
}

interface SpikeSphereProps {
    colorMode?: SpikeColorMode;
    baseColor?: string;
    spectrumPalette?: SpectrumPaletteId;
    activeNotes?: Set<string>;
    transpose?: number;
}

const SpikeSphere: React.FC<SpikeSphereProps> = React.memo(({
    colorMode = 'espectro',
    baseColor = '#00ffff',
    spectrumPalette = 'plasma',
    activeNotes,
    transpose = 0
}) => {
    const { audioDataRef } = useAudioAnalyser();
    const groupRef = useRef<THREE.Group>(null);
    const sphereMaterialRef = useRef<THREE.MeshPhysicalMaterial>(null);
    const ringRef = useRef<THREE.Mesh>(null);
    const ringMaterialRef = useRef<THREE.MeshStandardMaterial>(null);

    const tonalPosRef = useRef(0.45);
    const targetTonalPosRef = useRef(0.45);
    const frameCounterRef = useRef(0);
    const activeNotesRef = useRef<Set<string>>(activeNotes ?? new Set());
    activeNotesRef.current = activeNotes ?? new Set();

    // Pre-parse palette colors once per palette change (0 allocations per frame)
    const paletteColors = useMemo(() => {
        const stops = SPECTRUM_PALETTES.find((p) => p.id === spectrumPalette)?.stops ?? SPECTRUM_PALETTES[0].stops;
        return stops.map((hex) => new THREE.Color(hex));
    }, [spectrumPalette]);

    // Optimized detail (8 instead of 16 -> ~4x fewer vertices, precomputed unit directions)
    const geometryData = useMemo(() => {
        const geom = new THREE.IcosahedronGeometry(SPHERE_RADIUS, 8);
        const posAttribute = geom.attributes.position;
        const count = posAttribute.count;
        const positions = new Float32Array(count * 3);
        const dirs = new Float32Array(count * 3);
        const indices = new Uint8Array(count);
        const v = new THREE.Vector3();

        for (let i = 0; i < count; i++) {
            const x = posAttribute.getX(i);
            const y = posAttribute.getY(i);
            const z = posAttribute.getZ(i);
            const i3 = i * 3;
            positions[i3] = x;
            positions[i3 + 1] = y;
            positions[i3 + 2] = z;

            v.set(x, y, z).normalize();
            dirs[i3] = v.x;
            dirs[i3 + 1] = v.y;
            dirs[i3 + 2] = v.z;

            const latitude = Math.acos(v.y);
            const longitude = Math.atan2(v.z, v.x);
            const hash = Math.abs(Math.sin(latitude * 5.0) + Math.cos(longitude * 5.0));
            indices[i] = Math.floor((hash / 2) * 60) % 60;
        }
        return { geom, positions, dirs, indices, count };
    }, []);

    const tempColor = useMemo(() => new THREE.Color(), []);
    const ringColor = useMemo(() => new THREE.Color(), []);
    const auxColor = useMemo(() => new THREE.Color(), []);
    const tempScale = useMemo(() => new THREE.Vector3(), []);

    useFrame((state, delta) => {
        const { bass, mid, treble, freqData } = audioDataRef.current;
        frameCounterRef.current += 1;

        // Compute real-time tonal position from active piano notes (0 = bass, 1 = treble)
        const currentNotes = activeNotesRef.current;
        if (currentNotes.size > 0) {
            let sumNorm = 0;
            currentNotes.forEach((n) => {
                const midi = noteNameToMidiNumber(n) + transpose;
                const norm = Math.max(0, Math.min(1, (midi - MIN_MIDI) / (MAX_MIDI - MIN_MIDI)));
                sumNorm += norm;
            });
            targetTonalPosRef.current = sumNorm / currentNotes.size;
        }
        tonalPosRef.current = THREE.MathUtils.lerp(
            tonalPosRef.current,
            targetTonalPosRef.current,
            Math.min(1, delta * 7)
        );
        const tonalT = tonalPosRef.current;

        if (groupRef.current) {
            groupRef.current.rotation.y += (0.1 + mid * 0.5 + tonalT * 0.12) * delta;
            groupRef.current.rotation.x += (0.05 + mid * 0.2) * delta;
        }

        // Fast vertex displacement without per-vertex Vector3 allocations
        const posArr = geometryData.geom.attributes.position.array as Float32Array;
        const basePos = geometryData.positions;
        const dirs = geometryData.dirs;
        const indices = geometryData.indices;
        const count = geometryData.count;
        const bassOffset = bass * 0.5;

        for (let i = 0; i < count; i++) {
            const rawVal = freqData[indices[i]] ?? -100;
            const norm = rawVal > -100 ? (rawVal + 100) * 0.01 : 0;
            const norm2 = norm * norm;
            const offset = bassOffset + norm2 * norm2 * 3.0;
            const i3 = i * 3;
            posArr[i3] = basePos[i3] + dirs[i3] * offset;
            posArr[i3 + 1] = basePos[i3 + 1] + dirs[i3 + 1] * offset;
            posArr[i3 + 2] = basePos[i3 + 2] + dirs[i3 + 2] * offset;
        }
        geometryData.geom.attributes.position.needsUpdate = true;
        // Recompute normals every 2nd frame for smooth lighting at half the CPU cost
        if (frameCounterRef.current % 2 === 0) {
            geometryData.geom.computeVertexNormals();
        }

        const targetColor = tempColor.set(baseColor);
        let finalIntensity = 0;

        if (ringRef.current) {
            ringRef.current.rotation.x -= (0.2 + treble * 1.1) * delta;
            ringRef.current.rotation.y += (0.1 + mid * 0.5) * delta;
            ringRef.current.rotation.z += (0.05 + bass * 0.3) * delta;
            tempScale.set(1 + bass * 0.4, 1 + mid * 0.4, 1 + treble * 0.4);
            ringRef.current.scale.lerp(tempScale, Math.min(1, delta * 10));
        }

        if (sphereMaterialRef.current) {
            const time = state.clock.elapsedTime;

            if (colorMode === 'espectro') {
                samplePaletteColors(paletteColors, tonalT, targetColor);
                const noteBoost = currentNotes.size > 0 ? 0.9 : 0.28;
                finalIntensity = noteBoost + bass * 1.8 + mid * 1.2 + treble * 1.1;
            } else if (colorMode === 'reativo') {
                auxColor.setHSL(0.5 + bass * 0.2, 0.8, 0.5);
                targetColor.lerp(auxColor, bass * 0.5);
                finalIntensity = bass * 2 + mid * 1;
            } else if (colorMode === 'onda') {
                const wave = Math.sin(time * 2) * 0.5 + 0.5;
                finalIntensity = wave * 2 + bass * 0.5;
                const hsl = { h: 0, s: 0, l: 0 };
                targetColor.getHSL(hsl);
                targetColor.setHSL((hsl.h + wave * 0.1) % 1, hsl.s, hsl.l);
            } else if (colorMode === 'strobe') {
                const flash = bass > 0.7 || treble > 0.7 ? 1 : 0;
                finalIntensity = flash * 5;
                if (flash) targetColor.setHex(0xffffff);
            } else if (colorMode === 'notas') {
                targetColor.setHSL((0.72 - tonalT * 0.72 + 1) % 1, 0.95, 0.52);
                finalIntensity = (currentNotes.size > 0 ? 1.1 : 0.25) + bass * 1.6 + mid * 1.1;
            } else if (colorMode === 'rgb') {
                const hue = (time * 0.1 + bass * 0.5) % 1;
                targetColor.setHSL(hue, 1, 0.5);
                finalIntensity = bass * 3 + mid * 1;
            }

            if (colorMode === 'strobe') {
                sphereMaterialRef.current.emissive.copy(targetColor);
            } else {
                sphereMaterialRef.current.emissive.lerp(targetColor, Math.min(1, delta * 7));
            }
            sphereMaterialRef.current.emissiveIntensity = THREE.MathUtils.lerp(
                sphereMaterialRef.current.emissiveIntensity,
                finalIntensity,
                Math.min(1, delta * 10)
            );
        }

        if (ringMaterialRef.current) {
            const time = state.clock.elapsedTime;
            if (colorMode === 'espectro') {
                const shiftedT = tonalT > 0.5 ? Math.max(0, tonalT - 0.24) : Math.min(1, tonalT + 0.24);
                samplePaletteColors(paletteColors, shiftedT, ringColor);
                ringMaterialRef.current.color.lerp(ringColor, Math.min(1, delta * 8));
                ringMaterialRef.current.emissive.lerp(ringColor, Math.min(1, delta * 8));
            } else if (colorMode === 'rgb') {
                const hue = (time * 0.1 + bass * 0.5 + 0.5) % 1;
                ringMaterialRef.current.color.setHSL(hue, 1, 0.5);
                ringMaterialRef.current.emissive.setHSL(hue, 1, 0.5);
            } else if (colorMode === 'notas') {
                const hsl = { h: 0, s: 0, l: 0 };
                targetColor.getHSL(hsl);
                ringColor.setHSL((hsl.h + 0.35) % 1, 1, 0.55);
                ringMaterialRef.current.color.lerp(ringColor, Math.min(1, delta * 10));
                ringMaterialRef.current.emissive.lerp(ringColor, Math.min(1, delta * 10));
            } else {
                ringColor.set(baseColor);
                ringMaterialRef.current.color.lerp(ringColor, Math.min(1, delta * 5));
                ringMaterialRef.current.emissive.lerp(ringColor, Math.min(1, delta * 5));
            }

            const ringIntensityBase = colorMode === 'strobe' && finalIntensity > 0 ? 5 : 2;
            ringMaterialRef.current.emissiveIntensity = ringIntensityBase + treble * 8 + bass * 3;
        }
    });

    return (
        <>
            <group position={[0, 0, -50]}>
                <ShootingStars />
            </group>

            <group ref={groupRef} position={[0, 10, 0]}>
                <mesh>
                    <primitive object={geometryData.geom} attach="geometry" />
                    <meshPhysicalMaterial
                        ref={sphereMaterialRef}
                        color="#101828"
                        emissive="#00ffff"
                        emissiveIntensity={0.4}
                        roughness={0.14}
                        metalness={0.22}
                        clearcoat={1}
                        clearcoatRoughness={0.12}
                    />
                </mesh>

                <mesh ref={ringRef}>
                    <torusGeometry args={[SPHERE_RADIUS + 3, 0.2, 14, 72]} />
                    <meshStandardMaterial
                        ref={ringMaterialRef}
                        color={baseColor}
                        emissive={baseColor}
                        emissiveIntensity={2}
                        roughness={0.15}
                        metalness={0.85}
                    />
                </mesh>
            </group>
        </>
    );
});

export default SpikeSphere;
