import React, { useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import Piano from './Piano';
import NoteColumns from './NoteColumns';
import type { PlayedNote } from './NoteColumns';
import type { CameraPreset } from '../ui/Overlay';

interface SceneProps {
    activeNotes: Set<string>;
    waitingNotes?: Set<string>;
    playedNotes: PlayedNote[];
    cameraPreset: CameraPreset;
    onPlayNote: (note: string) => void;
    onReleaseNote: (note: string) => void;
}

const CAMERA_TARGETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
    classic: { pos: [0, 15.5, 21.5], target: [0, 1.2, 1] },
    top: { pos: [0, 29, 7.5], target: [0, 0, 2] },
    cinematic: { pos: [-14, 10.5, 19.5], target: [1, 1.5, 1] }
};

const CameraRig: React.FC<{ preset: CameraPreset }> = ({ preset }) => {
    const { camera } = useThree();
    const desiredPos = useRef(new THREE.Vector3(...CAMERA_TARGETS[preset].pos));
    const animating = useRef(false);

    useEffect(() => {
        desiredPos.current.set(...CAMERA_TARGETS[preset].pos);
        animating.current = true;
    }, [preset]);

    useFrame((_, delta) => {
        if (!animating.current) return;
        camera.position.lerp(desiredPos.current, Math.min(1, delta * 4.5));
        if (camera.position.distanceTo(desiredPos.current) < 0.08) {
            animating.current = false;
        }
    });

    return null;
};

const StageBackground: React.FC<{ hasActiveNotes: boolean }> = ({ hasActiveNotes }) => (
    <group>
        {/* Back stage backdrop */}
        <mesh position={[0, 11, -24]}>
            <planeGeometry args={[110, 48]} />
            <meshStandardMaterial color="#060d19" roughness={0.85} metalness={0.1} />
        </mesh>

        {/* Subtle glowing horizon bar */}
        <mesh position={[0, 0.2, -16]}>
            <planeGeometry args={[76, 0.14]} />
            <meshBasicMaterial color={hasActiveNotes ? '#38bdf8' : '#1b3554'} toneMapped={false} />
        </mesh>

        {/* Reflective dark studio floor */}
        <mesh position={[0, -1.0, 2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[120, 88]} />
            <meshStandardMaterial color="#06080e" roughness={0.28} metalness={0.55} />
        </mesh>

        <gridHelper args={[84, 42, '#1f3656', '#0e1624']} position={[0, -0.97, 2]} />
    </group>
);

const Scene: React.FC<SceneProps> = ({
    activeNotes,
    waitingNotes,
    playedNotes,
    cameraPreset,
    onPlayNote,
    onReleaseNote
}) => {
    const hasActiveNotes = activeNotes.size > 0;

    return (
        <Canvas
            camera={{ position: CAMERA_TARGETS.classic.pos, fov: 44 }}
            dpr={[1, 1.75]}
            gl={{ antialias: true, powerPreference: 'high-performance' }}
            shadows
        >
            <color attach="background" args={['#04060c']} />
            <fog attach="fog" args={['#04060c', 26, 78]} />

            <hemisphereLight args={['#a9ccff', '#070a12', 0.65]} />
            <directionalLight
                position={[8, 22, 14]}
                intensity={1.35}
                castShadow
                shadow-mapSize={[1024, 1024]}
            />
            <pointLight position={[-18, 9, 8]} intensity={hasActiveNotes ? 1.8 : 0.9} color="#28d7ff" distance={45} />
            <pointLight position={[18, 9, 8]} intensity={hasActiveNotes ? 1.8 : 0.9} color="#ff48d0" distance={45} />

            <StageBackground hasActiveNotes={hasActiveNotes} />
            <CameraRig preset={cameraPreset} />

            <Piano
                activeNotes={activeNotes}
                waitingNotes={waitingNotes}
                onPlayNote={onPlayNote}
                onReleaseNote={onReleaseNote}
            />

            <NoteColumns playedNotes={playedNotes} speed={1.45} />

            <OrbitControls
                minPolarAngle={0.08}
                maxPolarAngle={Math.PI / 2 - 0.08}
                minDistance={8}
                maxDistance={52}
                target={[0, 1.2, 1]}
            />
        </Canvas>
    );
};

export default Scene;
