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

        let bass = 0;
        for (let i = 0; i <= 2 && i < len; i++) {
            const raw = freqData[i] > -100 ? (freqData[i] + 100) * 0.01 : 0;
            const v = raw * raw * raw * 2;
            if (v > bass) bass = v;
        }

        let mid = 0;
        for (let i = 3; i <= 12 && i < len; i++) {
            const raw = freqData[i] > -100 ? (freqData[i] + 100) * 0.01 : 0;
            const v = raw * raw * raw * 2;
            if (v > mid) mid = v;
        }

        let treble = 0;
        const trebleEnd = Math.min(60, len - 1);
        for (let i = 13; i <= trebleEnd; i++) {
            const raw = freqData[i] > -100 ? (freqData[i] + 100) * 0.01 : 0;
            const v = raw * raw * raw * 2;
            if (v > treble) treble = v;
        }

        let totalSum = 0;
        const avgLimit = Math.min(72, len);
        for (let i = 0; i < avgLimit; i++) {
            const raw = freqData[i] > -100 ? (freqData[i] + 100) * 0.01 : 0;
            totalSum += raw * raw * raw * 2;
        }

        data.bass = bass;
        data.mid = mid;
        data.treble = treble;
        data.average = avgLimit > 0 ? totalSum / avgLimit : 0;
        data.freqData = freqData;
    });

    return { audioDataRef };
}
