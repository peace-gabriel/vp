import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useAudioAnalyser } from '../../../hooks/useAudioAnalyser';
import { noteNameToMidiNumber } from '../../../audio/MidiManager';
import { SPECTRUM_PALETTES, type SpectrumPaletteId } from './SpikeSphere';

const CORE_GRID = 6;
const CORE_COUNT = CORE_GRID * CORE_GRID * CORE_GRID; // 216 central monolith cubes
const ENV_COUNT = 520; // Full 360° surrounding 3D cube environment (rings, pillars, orbital debris)
const DUST_COUNT = 700; // Volumetric cosmic light motes spanning the entire 3D chamber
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
    baseScale: number;
    pitchNorm: number; // 0..1 mapped to C2..C7
    seed: number;
    layer: 'core' | 'ring' | 'pillar' | 'field';
    orbitRadius: number;
    orbitAngle: number;
    orbitSpeed: number;
    baseY: number;
};

function samplePaletteColors(colors: THREE.Color[], t: number, out: THREE.Color): THREE.Color {
    const clamped = Math.max(0, Math.min(1, t));
    const scaled = clamped * (colors.length - 1);
    const idx = Math.min(colors.length - 2, Math.floor(scaled));
    const frac = scaled - idx;
    return out.copy(colors[idx]).lerp(colors[idx + 1], frac);
}

// Deterministic pseudo-random helper so layout is consistent across re-renders
function seededRand(seed: number): number {
    const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
}

const SoundSculpture: React.FC<SoundSculptureProps> = React.memo(({
    gravityStrength,
    explosionForce,
    spectrumPalette = 'plasma',
    activeNotes,
    transpose = 0
}) => {
    const { audioDataRef } = useAudioAnalyser();
    const coreMeshRef = useRef<THREE.InstancedMesh>(null);
    const envMeshRef = useRef<THREE.InstancedMesh>(null);
    const coreWireRef = useRef<THREE.Mesh>(null);
    const ring1Ref = useRef<THREE.Mesh>(null);
    const ring2Ref = useRef<THREE.Mesh>(null);
    const ring3Ref = useRef<THREE.Mesh>(null);
    const dustRef = useRef<THREE.Points>(null);
    const keyLightRef = useRef<THREE.PointLight>(null);
    const rimLightRef = useRef<THREE.PointLight>(null);

    const prevNoteCountRef = useRef(0);
    const prevBassRef = useRef(0);
    const tonalPosRef = useRef(0.45);
    const smoothEnergyRef = useRef(0);
    const gravityFieldRef = useRef(0.2); // Dynamic music-driven gravity (-1.5 anti-gravity .. +2.5 singularity pull)
    const activeNotesRef = useRef<Set<string>>(activeNotes ?? new Set());
    activeNotesRef.current = activeNotes ?? new Set();

    const paletteColors = useMemo(() => {
        const stops = SPECTRUM_PALETTES.find((p) => p.id === spectrumPalette)?.stops ?? SPECTRUM_PALETTES[0].stops;
        return stops.map((hex) => new THREE.Color(hex));
    }, [spectrumPalette]);

    // 1. Central Chaos Cube Monolith (216 cubes)
    const coreCubes = useMemo<CubeBody[]>(() => {
        const list: CubeBody[] = [];
        const spacing = 1.75;
        const half = ((CORE_GRID - 1) * spacing) / 2;
        let idx = 0;

        for (let x = 0; x < CORE_GRID; x++) {
            for (let y = 0; y < CORE_GRID; y++) {
                for (let z = 0; z < CORE_GRID; z++) {
                    const tx = x * spacing - half;
                    const ty = y * spacing - half + 2;
                    const tz = z * spacing - half;
                    const r = Math.hypot(tx, tz);
                    const angle = Math.atan2(tz, tx);
                    list.push({
                        tx,
                        ty,
                        tz,
                        px: tx * 1.4,
                        py: ty * 1.4,
                        pz: tz * 1.4,
                        vx: 0,
                        vy: 0,
                        vz: 0,
                        rx: idx * 0.17,
                        ry: idx * 0.23,
                        rz: idx * 0.11,
                        baseScale: 0.92,
                        pitchNorm: idx / (CORE_COUNT - 1),
                        seed: seededRand(idx + 1),
                        layer: 'core',
                        orbitRadius: r,
                        orbitAngle: angle,
                        orbitSpeed: 0.22,
                        baseY: ty
                    });
                    idx += 1;
                }
            }
        }
        return list;
    }, []);

    // 2. Full 360° 3D Environment Cubes (orbiting rings + monumental architectural pillars + deep-space cube field)
    const envCubes = useMemo<CubeBody[]>(() => {
        const list: CubeBody[] = [];

        for (let i = 0; i < ENV_COUNT; i++) {
            const s1 = seededRand(i * 3 + 101);
            const s2 = seededRand(i * 3 + 202);
            const s3 = seededRand(i * 3 + 303);

            let tx = 0;
            let ty = 0;
            let tz = 0;
            let baseScale = 1.0;
            let layer: CubeBody['layer'] = 'field';
            let orbitRadius = 25;
            let orbitAngle = s1 * Math.PI * 2;
            let orbitSpeed = 0.08;

            if (i < 160) {
                // Inner & mid 3D orbital monolith rings surrounding the player
                layer = 'ring';
                const ringTier = i % 3;
                orbitRadius = ringTier === 0 ? 18 + s2 * 5 : ringTier === 1 ? 28 + s2 * 7 : 40 + s2 * 10;
                orbitAngle = (i / 160) * Math.PI * 2 * 3 + s1 * 0.5;
                tx = Math.cos(orbitAngle) * orbitRadius;
                tz = Math.sin(orbitAngle) * orbitRadius;
                ty = (ringTier - 1) * 9 + (s3 - 0.5) * 8 + 2;
                baseScale = 0.85 + s2 * 1.5;
                orbitSpeed = (ringTier % 2 === 0 ? 1 : -1) * (0.06 + s3 * 0.1);
            } else if (i < 300) {
                // Towering architectural brutalist cube pillars circling the horizon
                layer = 'pillar';
                const pillarIndex = (i - 160) % 14;
                const stackIndex = Math.floor((i - 160) / 14); // 0..9 vertically
                orbitAngle = (pillarIndex / 14) * Math.PI * 2;
                orbitRadius = 46 + (pillarIndex % 2) * 14;
                tx = Math.cos(orbitAngle) * orbitRadius;
                tz = Math.sin(orbitAngle) * orbitRadius;
                ty = -16 + stackIndex * 4.4;
                baseScale = 2.0 + (1 - stackIndex / 10) * 1.4;
                orbitSpeed = 0.02;
            } else {
                // Full 360° zero-gravity cosmic cube field (above, below, far horizon)
                layer = 'field';
                const theta = s1 * Math.PI * 2;
                const phi = Math.acos(2 * s2 - 1);
                orbitRadius = 22 + s3 * 68;
                tx = orbitRadius * Math.sin(phi) * Math.cos(theta);
                ty = orbitRadius * Math.cos(phi) * 0.65 + 4;
                tz = orbitRadius * Math.sin(phi) * Math.sin(theta);
                baseScale = 0.65 + seededRand(i * 7 + 5) * 2.1;
                orbitSpeed = (s1 > 0.5 ? 1 : -1) * (0.03 + s2 * 0.08);
                orbitAngle = Math.atan2(tz, tx);
            }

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
                rx: s1 * Math.PI,
                ry: s2 * Math.PI,
                rz: s3 * Math.PI,
                baseScale,
                pitchNorm: i / (ENV_COUNT - 1),
                seed: s1,
                layer,
                orbitRadius: Math.hypot(tx, tz),
                orbitAngle,
                orbitSpeed,
                baseY: ty
            });
        }

        return list;
    }, []);

    // 3. Volumetric 3D starfield / energy dust spanning radius 15..110
    const dustPositions = useMemo(() => {
        const arr = new Float32Array(DUST_COUNT * 3);
        for (let i = 0; i < DUST_COUNT; i++) {
            const r = 14 + seededRand(i * 5 + 1) * 95;
            const theta = seededRand(i * 5 + 2) * Math.PI * 2;
            const phi = Math.acos(2 * seededRand(i * 5 + 3) - 1);
            arr[i * 3] = r * Math.sin(phi) * Math.cos(theta);
            arr[i * 3 + 1] = r * Math.cos(phi) * 0.7 + 4;
            arr[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
        }
        return arr;
    }, []);

    const geometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
    const dummy = useMemo(() => new THREE.Object3D(), []);
    const tempColor = useMemo(() => new THREE.Color(), []);
    const lightColorA = useMemo(() => new THREE.Color(), []);
    const lightColorB = useMemo(() => new THREE.Color(), []);

    useFrame((state, rawDelta) => {
        const coreMesh = coreMeshRef.current;
        const envMesh = envMeshRef.current;
        if (!coreMesh || !envMesh) return;

        const delta = Math.min(0.033, rawDelta);
        const time = state.clock.elapsedTime;
        const { bass, mid, treble, average } = audioDataRef.current;

        const currentNotes = activeNotesRef.current;
        const noteCount = currentNotes.size;
        const justHit = noteCount > prevNoteCountRef.current;
        prevNoteCountRef.current = noteCount;

        // Track tonal center & bass/treble note presence directly from active MIDI notes
        // so gravity ALWAYS reacts even on quiet notes or instant key attacks!
        let targetTonal = tonalPosRef.current;
        let lowNoteEnergy = 0;
        let highNoteEnergy = 0;
        if (noteCount > 0) {
            let sum = 0;
            currentNotes.forEach((n) => {
                const midi = noteNameToMidiNumber(n) + transpose;
                const norm = Math.max(0, Math.min(1, (midi - MIN_MIDI) / (MAX_MIDI - MIN_MIDI)));
                sum += norm;
                if (norm < 0.42) lowNoteEnergy += 0.55;
                if (norm > 0.55) highNoteEnergy += 0.55;
            });
            targetTonal = sum / noteCount;
        }
        tonalPosRef.current = THREE.MathUtils.lerp(tonalPosRef.current, targetTonal, Math.min(1, delta * 9));

        // Combine FFT audio energy with direct note energy
        const effBass = Math.min(2.0, bass + lowNoteEnergy * 0.65);
        const effMid = Math.min(2.0, mid + (noteCount > 0 ? 0.25 : 0));
        const effTreble = Math.min(2.0, treble + highNoteEnergy * 0.65);
        const totalEnergy = Math.min(2.2, average * 1.4 + effBass * 0.45 + effTreble * 0.4 + Math.min(1, noteCount * 0.25));
        smoothEnergyRef.current = THREE.MathUtils.lerp(smoothEnergyRef.current, totalEnergy, Math.min(1, delta * 7));

        const bassTransient = Math.max(0, effBass - prevBassRef.current);
        prevBassRef.current = THREE.MathUtils.lerp(prevBassRef.current, effBass, Math.min(1, delta * 10));

        // === MUSIC-DRIVEN GRAVITY ENGINE ===
        // - Silence: near-zero gravity (0.15) -> cubes float weightlessly apart in 3D space
        // - Strong bass / low chords: NEGATIVE (anti-gravity) shockwave blasts everything outward!
        // - High notes / treble / sustained melody: POSITIVE high gravity pulls cubes into tight crystalline orbits!
        const gravSlider = Math.max(0.1, gravityStrength / 260); // default 300 -> ~1.15
        const blastSlider = Math.max(0.1, explosionForce / 140); // default 150 -> ~1.07

        const targetGravity =
            0.16 +
            effTreble * 2.1 * gravSlider +
            effMid * 0.65 * gravSlider -
            effBass * 1.85 * blastSlider -
            (justHit ? 1.1 * blastSlider : 0);

        gravityFieldRef.current = THREE.MathUtils.lerp(gravityFieldRef.current, targetGravity, Math.min(1, delta * 8));
        const dynGravity = gravityFieldRef.current;

        // Vertical world gravity wave (bass lifts cubes upward in anti-gravity; treble pulls down toward floor)
        const verticalGravityAccel = (effBass * 14 * blastSlider) - (effTreble * 9 * gravSlider);
        const damping = Math.exp(-2.1 * delta);

        // Update dynamic lights & singularity core
        samplePaletteColors(paletteColors, tonalPosRef.current, lightColorA);
        samplePaletteColors(paletteColors, (tonalPosRef.current + 0.45) % 1, lightColorB);
        if (keyLightRef.current) {
            keyLightRef.current.color.copy(lightColorA);
            keyLightRef.current.intensity = 2.5 + smoothEnergyRef.current * 8.0;
        }
        if (rimLightRef.current) {
            rimLightRef.current.color.copy(lightColorB);
            rimLightRef.current.intensity = 1.8 + effTreble * 5.5;
        }

        if (coreWireRef.current) {
            const coreScale = 1.6 + effBass * 2.6 * blastSlider + Math.sin(time * 2.2) * 0.25;
            coreWireRef.current.scale.setScalar(coreScale);
            coreWireRef.current.rotation.y += (0.5 + effMid * 2.5) * delta;
            coreWireRef.current.rotation.x += (0.3 + effTreble * 2.0) * delta;
        }

        // Horizon gravity rings expand/contract directly with music-driven gravity!
        const ringExpand = 1 + Math.max(-0.35, -dynGravity * 0.16) + effBass * 0.22;
        if (ring1Ref.current) {
            ring1Ref.current.scale.setScalar(ringExpand);
            ring1Ref.current.rotation.z += (0.18 + effMid * 0.8) * delta;
        }
        if (ring2Ref.current) {
            ring2Ref.current.scale.setScalar(ringExpand * (1 + effTreble * 0.14));
            ring2Ref.current.rotation.z -= (0.12 + effTreble * 0.7) * delta;
        }
        if (ring3Ref.current) {
            ring3Ref.current.scale.setScalar(1 + effBass * 0.35);
            ring3Ref.current.rotation.z += (0.08 + effBass * 0.5) * delta;
        }

        if (dustRef.current) {
            dustRef.current.rotation.y += (0.04 + smoothEnergyRef.current * 0.22) * delta;
            dustRef.current.rotation.x = Math.sin(time * 0.2) * 0.08;
        }

        // === 1. SIMULATE CENTRAL CHAOS MONOLITH (216 cubes) ===
        for (let i = 0; i < CORE_COUNT; i++) {
            const c = coreCubes[i];
            const distFromTonal = Math.abs(c.pitchNorm - tonalPosRef.current);
            const resonanceMatch = Math.max(0, 1 - distFromTonal * 3.0);

            // Goal expands dramatically in zero-G / anti-gravity and compresses in high treble gravity
            const zeroGSpread = dynGravity < 0.35 ? 1.55 + Math.abs(dynGravity) * 0.85 : Math.max(0.72, 1.35 - dynGravity * 0.22);
            const goalX = c.tx * zeroGSpread;
            const goalY = c.ty * zeroGSpread + Math.sin(time * 1.4 + c.seed * 6.28) * (1.4 + effBass * 2.2);
            const goalZ = c.tz * zeroGSpread;

            // Spring attraction scaled by positive music-driven gravity
            const pullStrength = Math.max(0.4, (1.2 + Math.max(0, dynGravity) * 4.5) * gravSlider);
            c.vx += (goalX - c.px) * pullStrength * delta;
            c.vy += (goalY - c.py) * pullStrength * delta;
            c.vz += (goalZ - c.pz) * pullStrength * delta;

            // Radial anti-gravity shockwave on bass, transients, or note attacks
            const rx = c.px;
            const ry = c.py - 2;
            const rz = c.pz;
            const dist = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1;

            if (dynGravity < 0 || justHit || bassTransient > 0.08 || effBass > 0.16) {
                const shock =
                    (Math.max(0, -dynGravity) * 14 +
                        (justHit ? 16 + resonanceMatch * 24 : 0) +
                        bassTransient * 38 +
                        effBass * 12) *
                    blastSlider *
                    delta;
                c.vx += (rx / dist) * shock;
                c.vy += (ry / dist) * shock + verticalGravityAccel * 0.25 * delta;
                c.vz += (rz / dist) * shock;
            }

            // Gravitational vortex swirl around Y-axis
            const swirl = (0.45 + effMid * 3.8 + Math.max(0, dynGravity) * 1.4) * delta;
            c.vx += (-c.pz / Math.max(2, dist)) * swirl * 4.2;
            c.vz += (c.px / Math.max(2, dist)) * swirl * 4.2;

            c.vx *= damping;
            c.vy *= damping;
            c.vz *= damping;

            c.px = THREE.MathUtils.clamp(c.px + c.vx * delta, -45, 45);
            c.py = THREE.MathUtils.clamp(c.py + c.vy * delta, -15, 34);
            c.pz = THREE.MathUtils.clamp(c.pz + c.vz * delta, -45, 45);

            c.rx += (0.4 + effMid * 2.8 + resonanceMatch * 2.2) * delta;
            c.ry += (0.35 + effTreble * 2.6) * delta;

            const scale = c.baseScale * (0.68 + resonanceMatch * (noteCount > 0 ? 0.65 : 0.15) + effTreble * 0.28);
            dummy.position.set(c.px, c.py, c.pz);
            dummy.rotation.set(c.rx, c.ry, c.rz);
            dummy.scale.set(scale, scale, scale);
            dummy.updateMatrix();
            coreMesh.setMatrixAt(i, dummy.matrix);

            const colorT = (c.pitchNorm * 0.6 + tonalPosRef.current * 0.4);
            samplePaletteColors(paletteColors, colorT, tempColor);
            const glow = 1.15 + resonanceMatch * (noteCount > 0 ? 2.1 : 0.45) + effBass * 0.9 + effTreble * 0.7;
            tempColor.multiplyScalar(glow);
            coreMesh.setColorAt(i, tempColor);
        }

        // === 2. SIMULATE FULL 360° 3D ENVIRONMENT CUBES (520 monoliths) ===
        for (let i = 0; i < ENV_COUNT; i++) {
            const c = envCubes[i];
            const distFromTonal = Math.abs(c.pitchNorm - tonalPosRef.current);
            const resonanceMatch = Math.max(0, 1 - distFromTonal * 2.6);

            // Orbit speed accelerates with music energy & gravity swirl
            c.orbitAngle += (c.orbitSpeed * (1 + smoothEnergyRef.current * 2.6)) * delta;

            // Radius breathes outward on anti-gravity / bass and pulls inward on high treble gravity
            const gravityRadiusFactor =
                c.layer === 'pillar'
                    ? 1 + effBass * 0.08 * blastSlider - Math.max(0, dynGravity) * 0.04
                    : 1 + Math.max(0, -dynGravity) * 0.28 * blastSlider - Math.max(0, dynGravity) * 0.16;

            const targetR = Math.max(12, c.orbitRadius * gravityRadiusFactor);
            const goalX = Math.cos(c.orbitAngle) * targetR;
            const goalZ = Math.sin(c.orbitAngle) * targetR;

            // Vertical levitation driven by music gravity!
            // Bass lifts cubes upward into anti-gravity; treble/high gravity pulls them toward the horizon plane
            const floatWave = Math.sin(time * (0.9 + c.seed * 0.8) + c.seed * 12) * (1.8 + effBass * 4.5);
            const antiGravLift =
                c.layer === 'pillar'
                    ? effBass * 5.5 * blastSlider * (0.4 + resonanceMatch)
                    : (effBass * 10 * blastSlider - effTreble * 5 * gravSlider) * (0.35 + c.seed * 0.65);

            const goalY = c.baseY + floatWave + antiGravLift;

            // Physics integration with music-scaled gravity spring
            const envPull = (c.layer === 'pillar' ? 3.2 : 1.5 + Math.max(0, dynGravity) * 2.4) * gravSlider;
            c.vx += (goalX - c.px) * envPull * delta;
            c.vy += (goalY - c.py) * envPull * delta;
            c.vz += (goalZ - c.pz) * envPull * delta;

            // Shockwave ripples out into the surrounding 3D architecture on hits!
            if (justHit || bassTransient > 0.1) {
                const rad = Math.hypot(c.px, c.pz) || 1;
                const push = ((justHit ? 10 : 0) + bassTransient * 26) * blastSlider * (0.3 + resonanceMatch * 0.7) * delta;
                c.vx += (c.px / rad) * push;
                c.vy += (c.seed - 0.3) * push * 0.8;
                c.vz += (c.pz / rad) * push;
            }

            c.vx *= damping;
            c.vy *= damping;
            c.vz *= damping;

            c.px += c.vx * delta;
            c.py = THREE.MathUtils.clamp(c.py + c.vy * delta, -17.5, 48);
            c.pz += c.vz * delta;

            if (c.layer === 'pillar') {
                c.ry += (0.15 + effMid * 1.2) * delta;
            } else {
                c.rx += (0.2 + effMid * 1.6 + resonanceMatch * 1.2) * delta;
                c.ry += (0.25 + effTreble * 1.8) * delta;
            }

            const pulseScale = c.baseScale * (0.9 + resonanceMatch * (noteCount > 0 ? 0.5 : 0.1) + effBass * 0.25);
            dummy.position.set(c.px, c.py, c.pz);
            dummy.rotation.set(c.rx, c.ry, c.rz);
            if (c.layer === 'pillar') {
                dummy.scale.set(pulseScale, pulseScale * (1.35 + effBass * 0.8), pulseScale);
            } else {
                dummy.scale.set(pulseScale, pulseScale, pulseScale);
            }
            dummy.updateMatrix();
            envMesh.setMatrixAt(i, dummy.matrix);

            const colorT = (c.pitchNorm * 0.7 + tonalPosRef.current * 0.3);
            samplePaletteColors(paletteColors, colorT, tempColor);
            const glow =
                c.layer === 'pillar'
                    ? 0.95 + resonanceMatch * (noteCount > 0 ? 1.8 : 0.35) + effBass * 0.85
                    : 1.05 + resonanceMatch * (noteCount > 0 ? 1.95 : 0.35) + effTreble * 0.75;
            tempColor.multiplyScalar(glow);
            envMesh.setColorAt(i, tempColor);
        }

        coreMesh.instanceMatrix.needsUpdate = true;
        if (coreMesh.instanceColor) coreMesh.instanceColor.needsUpdate = true;
        envMesh.instanceMatrix.needsUpdate = true;
        if (envMesh.instanceColor) envMesh.instanceColor.needsUpdate = true;
    });

    return (
        <group>
            {/* Hemisphere fill light so cube faces stay vivid and luminous from every angle (never dark/muddy) */}
            <hemisphereLight args={['#e0f2fe', '#312e81', 1.35]} />
            {/* Dynamic reactive lights illuminating the entire 3D cube world */}
            <pointLight ref={keyLightRef} position={[0, 4, 0]} intensity={4} distance={130} decay={1.4} color="#38bdf8" />
            <pointLight ref={rimLightRef} position={[0, 26, -24]} intensity={2.5} distance={140} decay={1.5} color="#c084fc" />

            {/* Central Singularity / Gravity Core Wireframe */}
            <mesh ref={coreWireRef} position={[0, 2, 0]}>
                <icosahedronGeometry args={[1, 1]} />
                <meshBasicMaterial color="#7dd3fc" wireframe transparent opacity={0.45} toneMapped={false} />
            </mesh>

            {/* Central Chaos Monolith (216 vibrant crystalline neon cubes) */}
            <instancedMesh ref={coreMeshRef} args={[geometry, undefined, CORE_COUNT]}>
                <meshStandardMaterial
                    roughness={0.22}
                    metalness={0.14}
                    emissive="#0f172a"
                    emissiveIntensity={0.35}
                    toneMapped={false}
                />
            </instancedMesh>

            {/* Full 360° 3D Environment Cubes (520 orbiting rings, horizon pillars & zero-G cube field) */}
            <instancedMesh ref={envMeshRef} args={[geometry, undefined, ENV_COUNT]}>
                <meshStandardMaterial
                    roughness={0.26}
                    metalness={0.16}
                    emissive="#0c1224"
                    emissiveIntensity={0.3}
                    toneMapped={false}
                />
            </instancedMesh>

            {/* Volumetric 3D Starfield / Energy Dust */}
            <points ref={dustRef}>
                <bufferGeometry>
                    <bufferAttribute attach="attributes-position" args={[dustPositions, 3]} />
                </bufferGeometry>
                <pointsMaterial color="#bae6fd" size={0.32} transparent opacity={0.65} sizeAttenuation depthWrite={false} />
            </points>

            {/* Gravity Well Floor & Horizon Perspective Grid */}
            <group position={[0, -18, 0]}>
                <mesh rotation={[-Math.PI / 2, 0, 0]}>
                    <planeGeometry args={[260, 260]} />
                    <meshStandardMaterial color="#03050a" roughness={0.22} metalness={0.72} />
                </mesh>
                <gridHelper args={[240, 60, '#2563eb', '#0b1528']} position={[0, 0.05, 0]} />

                {/* Concentric pulsing gravity-well rings on the floor */}
                <mesh ref={ring1Ref} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.12, 0]}>
                    <ringGeometry args={[17.6, 18.2, 64]} />
                    <meshBasicMaterial color="#38bdf8" transparent opacity={0.65} side={THREE.DoubleSide} toneMapped={false} />
                </mesh>
                <mesh ref={ring2Ref} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.14, 0]}>
                    <ringGeometry args={[32.5, 33.2, 72]} />
                    <meshBasicMaterial color="#a855f7" transparent opacity={0.45} side={THREE.DoubleSide} toneMapped={false} />
                </mesh>
                <mesh ref={ring3Ref} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.16, 0]}>
                    <ringGeometry args={[52.0, 52.8, 84]} />
                    <meshBasicMaterial color="#06b6d4" transparent opacity={0.3} side={THREE.DoubleSide} toneMapped={false} />
                </mesh>
            </group>

            {/* Upper Celestial Vault Grid (subtle inverted sky grid above the player) */}
            <gridHelper args={[240, 40, '#4c1d95', '#090b18']} position={[0, 44, 0]} />
        </group>
    );
});

export default SoundSculpture;
