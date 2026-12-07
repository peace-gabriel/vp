import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const NOTE_EMISSIVE: Record<string, string> = {
    C: '#28d7ff',
    'C#': '#5878ff',
    D: '#7d5cff',
    'D#': '#bb4dff',
    E: '#ff48d0',
    F: '#ff5f86',
    'F#': '#ff9350',
    G: '#ffd84a',
    'G#': '#a8f04d',
    A: '#35e87b',
    'A#': '#2de6c2',
    B: '#38bdf8'
};

interface KeyProps {
    note: string;
    isBlack: boolean;
    position: [number, number, number];
    isPressed: boolean;
    isWaiting?: boolean;
    onPointerDown?: () => void;
    onPointerUp?: () => void;
    onPointerLeave?: () => void;
}

const PianoKey: React.FC<KeyProps> = ({
    note,
    isBlack,
    position,
    isPressed,
    isWaiting = false,
    onPointerDown,
    onPointerUp,
    onPointerLeave
}) => {
    const hingeRef = useRef<THREE.Group>(null);

    const width = isBlack ? 0.52 : 0.92;
    const height = isBlack ? 0.44 : 0.52;
    const depth = isBlack ? 3.55 : 5.65;

    const pitch = note.slice(0, -1);
    const glowColor = NOTE_EMISSIVE[pitch] ?? '#38bdf8';

    const baseColor = isBlack ? '#13161f' : '#f4f6fa';
    const pressedColor = isBlack ? '#1f293a' : '#dceeff';

    const targetRotationX = isPressed ? 0.068 : 0;

    useFrame((_, delta) => {
        if (hingeRef.current) {
            hingeRef.current.rotation.x = THREE.MathUtils.lerp(
                hingeRef.current.rotation.x,
                targetRotationX,
                Math.min(1, 18 * delta)
            );
        }
    });

    return (
        <group position={position}>
            <group ref={hingeRef}>
                <mesh
                    position={[0, 0, depth / 2]}
                    onPointerDown={(e) => { e.stopPropagation(); onPointerDown?.(); }}
                    onPointerUp={(e) => { e.stopPropagation(); onPointerUp?.(); }}
                    onPointerLeave={(e) => { e.stopPropagation(); onPointerLeave?.(); }}
                    castShadow
                    receiveShadow
                >
                    <boxGeometry args={[width, height, depth]} />
                    <meshStandardMaterial
                        color={isPressed ? pressedColor : baseColor}
                        emissive={isPressed ? glowColor : isWaiting ? '#38bdf8' : '#000000'}
                        emissiveIntensity={isPressed ? (isBlack ? 0.95 : 0.45) : isWaiting ? 0.55 : 0}
                        roughness={isBlack ? 0.18 : 0.14}
                        metalness={isBlack ? 0.28 : 0.06}
                    />
                </mesh>
            </group>
        </group>
    );
};

export default PianoKey;
