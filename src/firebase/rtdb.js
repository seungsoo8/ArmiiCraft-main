/**
 * Firebase Realtime Database 공통 유틸리티
 * - runTransaction 패턴 통합 (increment/decrement)
 */
import { ref, runTransaction, push } from "firebase/database";
import { rtdb } from "./config.js";

/**
 * RTDB 카운터 증감 (0 미만 방지)
 * @param {string} path - RTDB 경로 (e.g. 'board_counts/1/like')
 * @param {number} delta - 증감값 (1 또는 -1)
 * @returns {Promise} runTransaction 결과
 */
/**
 * RTDB null 체크 후 push — 로깅용 래퍼
 * @param {string} path - RTDB 경로
 * @param {object} data - push할 데이터
 */
export function pushIfReady(path, data) {
    if (!rtdb) return;
    return push(ref(rtdb, path), data);
}

export function updateCounter(path, delta = 1) {
    return runTransaction(ref(rtdb, path), (current) => {
        const next = (current || 0) + delta;
        return next < 0 ? 0 : next;
    });
}
