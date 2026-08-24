import { db, rtdb } from "../src/firebase/config.js";
import { pushIfReady } from "../src/firebase/rtdb.js";
import { getTodayString } from "../src/utils/lang.js";
import { getAnalytics, logEvent } from "firebase/analytics";
import { DEBUG } from "../src/core.js";
import { BadgeManager } from "../managers/badgeManager.js";
import { auth } from "../src/firebase/config.js";
const analytics = getAnalytics(db.app);

// 1. 방문자 기록 (새로고침 방지 포함)
export function logVisit() {
    if (sessionStorage.getItem('visited')) return;
    if (!rtdb) return;

    try {
        const today = getTodayString();

        pushIfReady('analytics_buffer', {
            docPath: 'stats/global',
            fields: { totalVisits: 1 }
        });

        pushIfReady('analytics_buffer', {
            docPath: `stats_daily/${today}`,
            fields: { visits: 1, date: today }
        });

        sessionStorage.setItem('visited', 'true');
        logEvent(analytics, 'visit');
        if (DEBUG) console.log("📝 [RTDB 버퍼] 방문자 기록 완료!");
    } catch (e) {
        console.error("logVisit 오류:", e);
    }
}

// 2. 다운로드 기록 (버튼 누를 때 실행)
// priceType: 'free' | 'point' | 'paid'
export function logDownload(id, title, priceType = 'free') {
    if (!rtdb) return;

    try {
        pushIfReady('analytics_buffer', {
            docPath: `stats_contents/${String(id)}`,
            fields: { id, title, downloads: 1 }
        });

        pushIfReady('analytics_buffer', {
            docPath: 'stats/global',
            fields: { totalDownloads: 1 }
        });

        logEvent(analytics, 'download', {
            content_id: id,
            content_title: title,
            price_type: priceType
        });

        // [v3 뱃지] 유저 로그인 상태면 BadgeManager에 전달
        const user = auth.currentUser;
        if (user) {
            BadgeManager.logDownload(user.uid, id, priceType);
        }

        if (DEBUG) console.log(`📝 [RTDB 버퍼] 다운로드 기록 완료: ${title} (${id}) [${priceType}]`);
    } catch (e) {
        console.error("logDownload 오류:", e);
    }
}

export function logAdEvent(type, position) {
    if (!rtdb) return;
    try {
        const today = getTodayString();
        const fieldName = `ad_${type}_${position}`;

        pushIfReady('analytics_buffer', {
            docPath: `stats_daily/${today}`,
            fields: { [fieldName]: 1, date: today }
        });
        logEvent(analytics, 'ad_event', {
            ad_type: type,
            ad_position: position
        });

        if (DEBUG) console.log(`📊 [RTDB 버퍼] 광고 ${type}: ${position}`);
    } catch (e) {
        console.error("logAdEvent 오류:", e);
    }
}

export function logContentAd(id, title, type, position) {
    if (!rtdb) return;
    try {
        const today = getTodayString();

        // (1) [누적] 전체 랭킹용
        pushIfReady('analytics_buffer', {
            docPath: `stats_contents/${String(id)}`,
            fields: { [`ad_${type}`]: 1, title, id }
        });

        // (2) [일별] 날짜별 추세용
        pushIfReady('analytics_buffer', {
            docPath: `stats_content_daily/${today}_${id}`,
            fields: { [`ad_${type}`]: 1, date: today, id, title }
        });

        logEvent(analytics, 'content_ad_event', {
            content_id: id,
            content_title: title,
            ad_type: type,
            ad_position: position
        });

        if (DEBUG) console.log(`🎯 [RTDB 버퍼] [${today}] 콘텐츠 광고 ${type}: [${id}]`);

        // (3) 대시보드 차트용 전체 집계
        logAdEvent(type, position);
    } catch (e) {
        console.error("logContentAd 오류:", e);
    }
}

export function logNewMember() {
    if (!rtdb) return;
    try {
        pushIfReady('analytics_buffer', {
            docPath: 'stats/global',
            fields: { totalMember: 1 }
        });

        logEvent(analytics, 'sign_up', { method: 'new_member' });

        if (DEBUG) console.log("🎉 [RTDB 버퍼] 신규 회원 가입 집계 완료!");
    } catch (e) {
        console.error("logNewMember 오류:", e);
    }
}

// 파일이 로드되면 자동으로 방문 체크 시작
window.addEventListener('load', () => {
    logVisit();
});
