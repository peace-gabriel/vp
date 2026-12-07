import React, { useMemo } from 'react';
import { getAllNotes } from '../../utils/keyMap';
import PianoKey from './PianoKey';

interface PianoProps {
    activeNotes: Set<string>;
    waitingNotes?: Set<string>;
    onPlayNote: (note: string) => void;
    onReleaseNote: (note: string) => void;
}

const Piano: React.FC<PianoProps> = ({ activeNotes, waitingNotes, onPlayNote, onReleaseNote }) => {
    const notes = useMemo(() => getAllNotes(), []);

    const { keyLayout, totalWidth } = useMemo(() => {
        let whiteX = 0;
        const layout: Array<{
            note: string;
            isBlack: boolean;
            position: [number, number, number];
        }> = [];

        notes.forEach((note) => {
            const isBlack = note.includes('#');

            if (isBlack) {
                layout.push({
                    note,
                    isBlack: true,
                    position: [whiteX - 0.5, 0.28, -0.05]
                });
            } else {
                layout.push({
                    note,
                    isBlack: false,
                    position: [whiteX, 0, 0]
                });
                whiteX += 1;
            }
        });

        const offsetX = -whiteX / 2 + 0.5;
        return {
            totalWidth: whiteX,
            keyLayout: layout.map((k) => ({
                ...k,
                position: [k.position[0] + offsetX, k.position[1], k.position[2]] as [number, number, number]
            }))
        };
    }, [notes]);

    return (
        <group>
            {/* Grand Piano Lacquered Chassis */}
            <group>
                {/* Keybed base */}
                <mesh position={[0, -0.58, 2.75]} receiveShadow castShadow>
                    <boxGeometry args={[totalWidth + 2.2, 0.72, 6.7]} />
                    <meshStandardMaterial color="#0b0d14" roughness={0.18} metalness={0.35} />
                </mesh>

                {/* Back fallboard / rail */}
                <mesh position={[0, 0.58, -0.55]} receiveShadow castShadow>
                    <boxGeometry args={[totalWidth + 2.2, 1.85, 1.15]} />
                    <meshStandardMaterial color="#080a10" roughness={0.12} metalness={0.42} />
                </mesh>

                {/* Classic red felt strip behind keys */}
                <mesh position={[0, 0.28, 0.05]}>
                    <boxGeometry args={[totalWidth + 0.2, 0.14, 0.14]} />
                    <meshStandardMaterial color="#8f1122" roughness={0.92} metalness={0} />
                </mesh>

                {/* Left & Right cheek blocks */}
                <mesh position={[-(totalWidth / 2 + 0.55), 0.12, 2.75]} castShadow receiveShadow>
                    <boxGeometry args={[1.1, 1.35, 6.7]} />
                    <meshStandardMaterial color="#0a0c12" roughness={0.15} metalness={0.38} />
                </mesh>
                <mesh position={[totalWidth / 2 + 0.55, 0.12, 2.75]} castShadow receiveShadow>
                    <boxGeometry args={[1.1, 1.35, 6.7]} />
                    <meshStandardMaterial color="#0a0c12" roughness={0.15} metalness={0.38} />
                </mesh>

                {/* Subtle cyan accent strip along the top of the fallboard */}
                <mesh position={[0, 1.52, 0.02]}>
                    <boxGeometry args={[totalWidth + 1.8, 0.04, 0.05]} />
                    <meshBasicMaterial color="#38bdf8" toneMapped={false} />
                </mesh>
            </group>

            {keyLayout.map(({ note, isBlack, position }) => (
                <PianoKey
                    key={note}
                    note={note}
                    isBlack={isBlack}
                    position={position}
                    isPressed={activeNotes.has(note)}
                    isWaiting={waitingNotes?.has(note) ?? false}
                    onPointerDown={() => onPlayNote(note)}
                    onPointerUp={() => onReleaseNote(note)}
                    onPointerLeave={() => {
                        if (activeNotes.has(note)) {
                            onReleaseNote(note);
                        }
                    }}
                />
            ))}
        </group>
    );
};

export default Piano;
