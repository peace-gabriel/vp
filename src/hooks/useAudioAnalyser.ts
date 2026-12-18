import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { audioEngine } from '../audio/PianoEngine';

export type AudioAnalyserData = {
    bass: number;
    mid: number;
    treble: number;
    average: number;
    activeNotesCount: number;
    freqData: Float32Array | number[];
};

const EMPTY_FREQ: number[] = [];

export function useAudioAnalyser() {
    const audioDataRef = useRef<AudioAnalyserData>({
        bass: 0,
        mid: 0,
        treble: 0,
        average: 0,
        activeNotesCount: 0,
        freqData: EMPTY_FREQ
    });

    useFrame(() => {
        const data = audioDataRef.current;
        if (!audioEngine.analyser) {
            data.bass = 0;
            data.mid = 0;
            data.treble = 0;
            data.average = 0;
            data.freqData = EMPTY_FREQ;
            return;
        }

        const freqData = audioEngine.analyser.getValue() as Float32Array;
        const len = freqData.length;

        const normDb = (db: number) => {
            if (!Number.isFinite(db) || db <= -92) return 0;
            const raw = Math.min(1, Math.max(0, (db + 92) / 72));
            return Math.min(1.8, raw * raw * 1.6);
        };

        let bass = 0;
        for (let i = 0; i <= 3 && i < len; i++) {
            const v = normDb(freqData[i]);
            if (v > bass) bass = v;
        }

        let mid = 0;
        for (let i = 4; i <= 16 && i < len; i++) {
            const v = normDb(freqData[i]);
            if (v > mid) mid = v;
        }

        let treble = 0;
        const trebleEnd = Math.min(64, len - 1);
        for (let i = 17; i <= trebleEnd; i++) {
            const v = normDb(freqData[i]);
            if (v > treble) treble = v;
        }

        let totalSum = 0;
        const avgLimit = Math.min(72, len);
        for (let i = 0; i < avgLimit; i++) {
            totalSum += normDb(freqData[i]);
        }

        data.bass = bass;
        data.mid = mid;
        data.treble = treble;
        data.average = avgLimit > 0 ? totalSum / avgLimit : 0;
        data.freqData = freqData;
    });

    return { audioDataRef };
}
