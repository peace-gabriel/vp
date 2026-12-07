import React, { useMemo, useRef, useEffect } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useAudioAnalyser } from '../../../hooks/useAudioAnalyser';

const STAR_COUNT = 360;

interface StarData {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    baseH: number;
    baseL: number;
    scale: number;
}

const ShootingStars: React.FC = React.memo(() => {
    const { audioDataRef } = useAudioAnalyser();
    const instancedMeshRef = useRef<THREE.InstancedMesh>(null);
    const groupRef = useRef<THREE.Group>(null);
    const frameRef = useRef(0);

    const starsData = useMemo<StarData[]>(() => {
        const list: StarData[] = [];
        for (let i = 0; i < STAR_COUNT; i++) {
            list.push({
                x: (Math.random() - 0.5) * 250,
                y: (Math.random() - 0.5) * 150 + 10,
                z: (Math.random() - 0.5) * 150 - 80,
                vx: (Math.random() - 0.5) * 0.5,
                vy: (Math.random() - 0.5) * 0.5,
                vz: (Math.random() - 0.5) * 0.5,
                baseH: (0.5 + Math.random() * 0.2) % 1,
                baseL: 0.5 + Math.random() * 0.45,
                scale: 0.55 + Math.random() * 1.4
            });
        }
        return list;
    }, []);

    // Lightweight octahedron (8 faces vs 128 faces of SphereGeometry)
    const geometry = useMemo(() => new THREE.OctahedronGeometry(0.32, 0), []);
    const dummy = useMemo(() => new THREE.Object3D(), []);
    const tempColor = useMemo(() => new THREE.Color(), []);

    useEffect(() => {
        if (!instancedMeshRef.current) return;
        for (let i = 0; i < STAR_COUNT; i++) {
            const star = starsData[i];
            tempColor.setHSL(star.baseH, 0.9, star.baseL);
            instancedMeshRef.current.setColorAt(i, tempColor);
        }
        if (instancedMeshRef.current.instanceColor) {
            instancedMeshRef.current.instanceColor.needsUpdate = true;
        }
    }, [starsData, tempColor]);

    useFrame((state, delta) => {
        const { treble, bass } = audioDataRef.current;
        frameRef.current += 1;

        if (groupRef.current) {
            groupRef.current.rotation.y = Math.sin(state.clock.elapsedTime * 0.1) * 0.1;
            groupRef.current.rotation.x = Math.sin(state.clock.elapsedTime * 0.15) * 0.05;
        }

        const mesh = instancedMeshRef.current;
        if (!mesh) return;

        const updateColors = frameRef.current % 3 === 0;
        const hueShift = bass * 0.06;
        const boost = 1 + treble * 1.35;
        const scaleMult = 1 + treble * 0.75;

        for (let i = 0; i < STAR_COUNT; i++) {
            const star = starsData[i];

            star.x += star.vx * delta;
            star.y += star.vy * delta;
            star.z += star.vz * delta;

            if (star.x > 150) star.x = -150;
            else if (star.x < -150) star.x = 150;
            if (star.y > 100) star.y = -80;
            else if (star.y < -80) star.y = 100;

            const s = star.scale * scaleMult;
            dummy.position.set(star.x, star.y, star.z);
            dummy.scale.set(s, s, s);
            dummy.updateMatrix();
            mesh.setMatrixAt(i, dummy.matrix);

            if (updateColors) {
                tempColor.setHSL((star.baseH + hueShift) % 1, 0.9, star.baseL).multiplyScalar(boost);
                mesh.setColorAt(i, tempColor);
            }
        }

        mesh.instanceMatrix.needsUpdate = true;
        if (updateColors && mesh.instanceColor) {
            mesh.instanceColor.needsUpdate = true;
        }
    });

    return (
        <group ref={groupRef}>
            <instancedMesh ref={instancedMeshRef} args={[undefined, undefined, STAR_COUNT]}>
                <primitive object={geometry} attach="geometry" />
                <meshBasicMaterial toneMapped={false} />
            </instancedMesh>
        </group>
    );
});

export default ShootingStars;
