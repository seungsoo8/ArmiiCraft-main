import { getDoc, updateDoc, arrayUnion, increment } from "firebase/firestore";
import { getUserRef } from "../src/firebase/config.js";
import { getTodayString } from "../src/utils/lang.js";
import { BADGE_DEFINITIONS, BADGE_CATEGORIES, getGrade, PAID_REWARD_POINTS } from "../data/badgeData.js";
import { DEBUG } from "../src/core.js";

const STREAK_TARGET = 7;
// 일일 출석 포인트 (Day 1~7, Day 7은 주간 완주 보너스 포함)
const DAILY_POINTS = [0, 150, 180, 210, 240, 270, 300, 1000];

/**
 * BadgeManager
 *
 * 유저 활동을 추적하고 뱃지를 부여하는 핵심 매니저.
 *
 * [사용 방법]
 * BadgeManager.logDownload(uid, contentId, 'free' | 'point' | 'paid')
 * BadgeManager.logLogin(uid)
 * BadgeManager.logDownloadPageVisit(uid)
 *
 * [반환값] (공통)
 * { newBadges: string[], pointsEarned: number, streakBonus: boolean, streak: number }
 */

const EMPTY_RESULT = { newBadges: [], pointsEarned: 0, streakBonus: false, streak: 0, gradeUp: null };

const BadgeManager = {

    /**
     * 다운로드 시 호출
     * @param {string} uid
     * @param {string|number} contentId
     * @param {'free'|'point'|'paid'} priceType
     * @returns {Promise<{newBadges: string[], pointsEarned: number, streakBonus: boolean, streak: number}>}
     */
    async logDownload(uid, contentId, priceType) {
        if (!uid || !contentId) return { ...EMPTY_RESULT };
        const idStr = String(contentId);

        try {
            const userRef = getUserRef(uid);
            const snap = await getDoc(userRef);
            if (!snap.exists()) return { ...EMPTY_RESULT };

            const data = snap.data();
            const stats = data.stats || {};
            const earnedBadges = data.badges || [];
            const updatePayload = {};
            const newBadges = [];

            // ── 유료 도안: 즉시 1:1 뱃지 ─────────────────────────
            // 중복 판정 기준은 badges.includes(paid_item_{id}) — stats.paidDownloadIds 가 아님.
            // 서버 consumeGemForContent 가 gem 차감과 함께 stats.paidDownloadIds 에
            // id 를 먼저 넣으므로, stats 기준으로 판정하면 여기서 항상 early return 되어
            // paid_item_{id} 뱃지가 영영 부여되지 않는 레이스 버그가 생김.
            if (priceType === 'paid') {
                const paidBadgeId = `paid_item_${idStr}`;
                const alreadyHas = earnedBadges.includes(paidBadgeId);
                if (alreadyHas) {
                    if (DEBUG) console.log(`ℹ️ [중복] 유료 도안 ${idStr} 이미 보유 (badge 존재)`);
                    return { ...EMPTY_RESULT };
                }
                updatePayload['stats.paidDownloadIds'] = arrayUnion(idStr);
                updatePayload.badges = arrayUnion(paidBadgeId);
                updatePayload.point = increment(PAID_REWARD_POINTS);
                newBadges.push(paidBadgeId);
                if (DEBUG) console.log(`💎 [유료 뱃지] ${uid}: paid_item_${idStr} +${PAID_REWARD_POINTS}P`);
            }

            // ── 무료 도안 ─────────────────────────────────────────
            else if (priceType === 'free') {
                const alreadyDL = (stats.freeDownloadIds || []).includes(idStr);
                if (!alreadyDL) {
                    updatePayload['stats.freeDownloadIds'] = arrayUnion(idStr);
                    const newCount = (stats.freeDownloadIds?.length || 0) + 1;
                    const milestones = this._checkMilestoneBadges(BADGE_CATEGORIES.FREE_DL, newCount, earnedBadges);
                    newBadges.push(...milestones);
                }
            }

            // ── 포인트 도안 ───────────────────────────────────────
            // 서버 consumePointForContent 가 이미 stats.pointDownloadIds 에 id 를 추가함.
            // 따라서 여기서 arrayUnion 하지 않고, "이 id 이미 받았는지" 가드도 의미 없음
            // (milestone 뱃지 pointDL_N 은 1:1 이 아니라 누적 개수 기반).
            // stats.pointDownloadIds.length 를 그대로 넘기면 _checkMilestoneBadges 가
            // earnedBadges 로 중복 필터하므로 이미 획득한 마일스톤은 자동 제외됨.
            else if (priceType === 'point') {
                const currentCount = stats.pointDownloadIds?.length || 0;
                const milestones = this._checkMilestoneBadges(BADGE_CATEGORIES.POINT_DL, currentCount, earnedBadges);
                newBadges.push(...milestones);
            }

            // point 분기는 updatePayload 를 비운 채 newBadges 만 채울 수 있으므로
            // newBadges 도 비어있을 때에만 early return.
            if (Object.keys(updatePayload).length === 0 && newBadges.length === 0) return { ...EMPTY_RESULT };

            // 뱃지 포인트 합산 (paid 는 위 분기에서 PAID_REWARD_POINTS 를 별도 increment, 여기선 마일스톤만)
            const milestonePoints = this._sumBadgePoints(newBadges);

            if (newBadges.length > 0 && priceType !== 'paid') {
                updatePayload.badges = arrayUnion(...newBadges);
                if (DEBUG) console.log(`🏅 [뱃지 획득] ${uid}: ${newBadges.join(', ')}`);
            }

            if (milestonePoints > 0) {
                updatePayload.point = increment(milestonePoints);
                if (DEBUG) console.log(`💰 [뱃지 포인트] +${milestonePoints}P`);
            }

            await updateDoc(userRef, updatePayload);

            let gradeUp = null;
            if (newBadges.length > 0) {
                gradeUp = await this._recalculateGrade(userRef, earnedBadges.length, [...earnedBadges, ...newBadges]);
            }

            const pointsEarned = priceType === 'paid' ? PAID_REWARD_POINTS : milestonePoints;
            // streak 0 고정 — rewardPopup 의 streak>0 분기는 출석 전용. 다운로드 플로우에서 흘리면 "Day N 출석!" 오팝업.
            return { newBadges, pointsEarned, streakBonus: false, streak: 0, gradeUp };
        } catch (e) {
            console.error("BadgeManager.logDownload 오류:", e);
            return { ...EMPTY_RESULT };
        }
    },

    /**
     * 로그인 시 호출 (하루 1회)
     * totalLoginDays +1 → attend_N 뱃지 체크
     * 7일 연속 스트릭 → 보너스 포인트
     * @returns {Promise<{newBadges: string[], pointsEarned: number, streakBonus: boolean, streak: number}>}
     */
    async logLogin(uid) {
        if (!uid) return { ...EMPTY_RESULT };
        try {
            const userRef = getUserRef(uid);
            const snap = await getDoc(userRef);
            if (!snap.exists()) return { ...EMPTY_RESULT };

            const data = snap.data();
            const today = getTodayString();

            // 오늘 이미 체크했으면 스킵
            if (data.lastLoginDate === today) {
                return { ...EMPTY_RESULT, streak: data.streak || 0, alreadyLoggedIn: true };
            }

            const newLoginDays = (data.totalLoginDays || 0) + 1;
            const earnedBadges = data.badges || [];
            const newBadges = this._checkMilestoneBadges(BADGE_CATEGORIES.ATTENDANCE, newLoginDays, earnedBadges);

            // ── 스트릭 계산 ──────────────────────────────────────
            const lastLogin = data.lastLoginDate; // 'YYYY-MM-DD'
            let prevStreak = data.streak || 0;
            let newStreak;

            if (lastLogin) {
                const diffMs = new Date(today).getTime() - new Date(lastLogin).getTime();
                const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
                newStreak = diffDays === 1 ? prevStreak + 1 : 1;
            } else {
                newStreak = 1;
            }

            let streakBonus = false;
            const dailyPoints = DAILY_POINTS[newStreak] || DAILY_POINTS[1];

            if (newStreak >= STREAK_TARGET) {
                streakBonus = true;
                newStreak = 0; // 리셋
                if (DEBUG) console.log(`🔥 [7일 스트릭 달성] ${uid}: +${dailyPoints}P (주간 완주 보너스 포함)`);
            } else {
                if (DEBUG) console.log(`📅 [출석 Day ${newStreak}] ${uid}: +${dailyPoints}P`);
            }

            // ── 뱃지 포인트 합산 ────────────────────────────────
            const badgePoints = this._sumBadgePoints(newBadges);
            const totalPoints = badgePoints + dailyPoints;

            const updatePayload = {
                lastLoginDate: today,
                totalLoginDays: newLoginDays,
                streak: newStreak,
            };

            if (totalPoints > 0) {
                updatePayload.point = increment(totalPoints);
                if (DEBUG) console.log(`💰 [포인트] 출석 ${dailyPoints}P + 뱃지 ${badgePoints}P = ${totalPoints}P`);
            }

            if (newBadges.length > 0) {
                updatePayload.badges = arrayUnion(...newBadges);
                if (DEBUG) console.log(`🏅 [출석 뱃지] ${uid}: ${newBadges.join(', ')}`);
            }

            await updateDoc(userRef, updatePayload);

            let gradeUp = null;
            if (newBadges.length > 0) {
                gradeUp = await this._recalculateGrade(userRef, earnedBadges.length, [...earnedBadges, ...newBadges]);
            }

            return { newBadges, pointsEarned: totalPoints, dailyPoints, streakBonus, streak: newStreak, gradeUp };
        } catch (e) {
            console.error("BadgeManager.logLogin 오류:", e);
            return { ...EMPTY_RESULT };
        }
    },

    /**
     * 다운로드 페이지 방문 시 호출
     * stats.downloadPageVisitCount +1 → visitDL_N 뱃지 체크
     * @returns {Promise<{newBadges: string[], pointsEarned: number, streakBonus: boolean, streak: number}>}
     */
    async logDownloadPageVisit(uid) {
        if (!uid) return { ...EMPTY_RESULT };
        try {
            const userRef = getUserRef(uid);
            const snap = await getDoc(userRef);
            if (!snap.exists()) return { ...EMPTY_RESULT };

            const data = snap.data();
            const stats = data.stats || {};
            const earnedBadges = data.badges || [];
            const newCount = (stats.downloadPageVisitCount || 0) + 1;

            const newBadges = this._checkMilestoneBadges(BADGE_CATEGORIES.VISIT_DL, newCount, earnedBadges);

            // 뱃지 포인트 합산
            const pointsEarned = this._sumBadgePoints(newBadges);

            const updatePayload = {
                'stats.downloadPageVisitCount': increment(1),
            };

            if (pointsEarned > 0) {
                updatePayload.point = increment(pointsEarned);
                if (DEBUG) console.log(`💰 [방문 뱃지 포인트] +${pointsEarned}P`);
            }

            if (newBadges.length > 0) {
                updatePayload.badges = arrayUnion(...newBadges);
                if (DEBUG) console.log(`🏅 [방문 뱃지] ${uid}: ${newBadges.join(', ')}`);
            }

            await updateDoc(userRef, updatePayload);

            let gradeUp = null;
            if (newBadges.length > 0) {
                gradeUp = await this._recalculateGrade(userRef, earnedBadges.length, [...earnedBadges, ...newBadges]);
            }

            // streak 0 고정 (다운로드 페이지 방문은 출석 이벤트가 아님 — 위 logDownload 동일 사유)
            return { newBadges, pointsEarned, streakBonus: false, streak: 0, gradeUp };
        } catch (e) {
            console.error("BadgeManager.logDownloadPageVisit 오류:", e);
            return { ...EMPTY_RESULT };
        }
    },

    // ─── Private Helpers ────────────────────────────────────

    /**
     * 특정 카테고리에서 새로 달성한 뱃지 ID 목록 반환
     */
    _checkMilestoneBadges(category, currentValue, earnedBadges) {
        const newBadges = [];
        for (const [id, def] of Object.entries(BADGE_DEFINITIONS)) {
            if (def.category !== category) continue;
            if (earnedBadges.includes(id)) continue;
            if (currentValue >= def.threshold) {
                newBadges.push(id);
            }
        }
        return newBadges;
    },

    /**
     * 뱃지 ID 배열에서 BADGE_DEFINITIONS[id].points 합산
     */
    _sumBadgePoints(badgeIds) {
        let total = 0;
        for (const id of badgeIds) {
            const def = BADGE_DEFINITIONS[id];
            if (def && def.points) total += def.points;
        }
        return total;
    },

    /**
     * 전체 뱃지 수 기반으로 grade 필드 재계산 후 업데이트
     * @returns {{ grade, label } | null} 등급이 변경되었으면 새 등급 정보, 아니면 null
     */
    async _recalculateGrade(userRef, prevBadgeCount, allBadges) {
        const prev = getGrade(prevBadgeCount);
        const next = getGrade(allBadges.length);
        const gradePayload = { grade: `${next.grade} (${next.label})` };

        if (next.grade !== prev.grade && next.points > 0) {
            gradePayload.point = increment(next.points);
            if (DEBUG) console.log(`⬆️ [등급 상승!] ${prev.grade} → ${next.grade} (${next.label}) +${next.points}P / 뱃지 ${allBadges.length}개`);
        } else {
            if (DEBUG) console.log(`📊 [등급 유지] ${next.grade} (${next.label}) / 뱃지 ${allBadges.length}개`);
        }

        await updateDoc(userRef, gradePayload);

        if (next.grade !== prev.grade) {
            return { grade: next.grade, label: next.label, img: next.img || '', i18n: next.i18n || {}, points: next.points || 0 };
        }
        return null;
    },
};

window.BadgeManager = BadgeManager;
export { BadgeManager };
