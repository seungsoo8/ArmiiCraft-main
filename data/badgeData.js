/**
 * Badge Definitions for Armii Gamification System
 * 
 * v3 구조 기반 - 5가지 카테고리, 총 63개 고정 뱃지 + 유료 도안 동적 뱃지 무한 확장
 *
 * [카테고리]
 * - attendance  : 성실회원 (공작소 단골 손님) - 16개
 * - freeDL      : 도안수집가 (도안 콜렉터) - 10개
 * - pointDL     : 희귀 도안수집가 (보물 사냥꾼) - 13개
 * - visitDL     : 사색가 (다운로드 페이지 방문자) - 15개  ← NEW
 * - paid        : 전설 도안수집가 (프리미엄 파트너) - 1~500개 (동적)
 * - event       : 특별 이벤트 뱃지 (수시)
 *
 * [v3 Stats 필드 매핑]
 * - attendance  → totalLoginDays
 * - freeDL      → stats.freeDownloadIds.length
 * - pointDL     → stats.pointDownloadIds.length
 * - visitDL     → stats.downloadPageVisitCount          ← NEW
 * - paid        → stats.paidDownloadIds (ID당 1:1 뱃지)
 *
 * [points 필드]
 * - 각 뱃지 최초 달성 시 지급할 포인트 양 (경제 시스템 v1 기준)
 */

export const BADGE_CATEGORIES = {
    ATTENDANCE: 'attendance',
    FREE_DL: 'freeDL',
    POINT_DL: 'pointDL',
    VISIT_DL: 'visitDL',
    PAID: 'paid',
    EVENT: 'event',
};

// ─────────────────────────────────────────────
//  뱃지 아이콘 이미지 임포트
// ─────────────────────────────────────────────
import _bEmpty from '../src/assets/img_badge_empty.webp';

import _bAttend1 from '../src/assets/badge_attend_1.webp';
import _bAttend7 from '../src/assets/badge_attend_7.webp';
import _bAttend30 from '../src/assets/badge_attend_30.webp';
import _bAttend100 from '../src/assets/badge_attend_100.webp';
import _bAttend300 from '../src/assets/badge_attend_300.webp';
import _bAttend365 from '../src/assets/badge_attend_365.webp';
import _bAttend500 from '../src/assets/badge_attend_500.webp';
import _bAttend730 from '../src/assets/badge_attend_730.webp';
import _bAttend1095 from '../src/assets/badge_attend_1095.webp';
import _bAttend1460 from '../src/assets/badge_attend_1460.webp';
import _bAttend1825 from '../src/assets/badge_attend_1825.webp';
import _bAttend2190 from '../src/assets/badge_attend_2190.webp';
import _bAttend2555 from '../src/assets/badge_attend_2555.webp';
import _bAttend2920 from '../src/assets/badge_attend_2920.webp';
import _bAttend3285 from '../src/assets/badge_attend_3285.webp';
import _bAttend3650 from '../src/assets/badge_attend_3650.webp';

import _bFree1 from '../src/assets/badge_freeDL_1.webp';
import _bFree10 from '../src/assets/badge_freeDL_10.webp';
import _bFree30 from '../src/assets/badge_freeDL_30.webp';
import _bFree50 from '../src/assets/badge_freeDL_50.webp';
import _bFree100 from '../src/assets/badge_freeDL_100.webp';
import _bFree200 from '../src/assets/badge_freeDL_200.webp';
import _bFree300 from '../src/assets/badge_freeDL_300.webp';
import _bFree400 from '../src/assets/badge_freeDL_400.webp';
import _bFree500 from '../src/assets/badge_freeDL_500.webp';
import _bFree600 from '../src/assets/badge_freeDL_600.webp';

import _bPoint1 from '../src/assets/badge_pointDL_1.webp';
import _bPoint10 from '../src/assets/badge_pointDL_10.webp';
import _bPoint30 from '../src/assets/badge_pointDL_30.webp';
import _bPoint50 from '../src/assets/badge_pointDL_50.webp';
import _bPoint100 from '../src/assets/badge_pointDL_100.webp';
import _bPoint150 from '../src/assets/badge_pointDL_150.webp';
import _bPoint200 from '../src/assets/badge_pointDL_200.webp';
import _bPoint250 from '../src/assets/badge_pointDL_250.webp';
import _bPoint300 from '../src/assets/badge_pointDL_300.webp';
import _bPoint350 from '../src/assets/badge_pointDL_350.webp';
import _bPoint400 from '../src/assets/badge_pointDL_400.webp';
import _bPoint450 from '../src/assets/badge_pointDL_450.webp';
import _bPoint500 from '../src/assets/badge_pointDL_500.webp';

import _bVisit1 from '../src/assets/badge_visitDL_1.webp';
import _bVisit5 from '../src/assets/badge_visitDL_5.webp';
import _bVisit15 from '../src/assets/badge_visitDL_15.webp';
import _bVisit30 from '../src/assets/badge_visitDL_30.webp';
import _bVisit50 from '../src/assets/badge_visitDL_50.webp';
import _bVisit75 from '../src/assets/badge_visitDL_75.webp';
import _bVisit100 from '../src/assets/badge_visitDL_100.webp';
import _bVisit150 from '../src/assets/badge_visitDL_150.webp';
import _bVisit200 from '../src/assets/badge_visitDL_200.webp';
import _bVisit300 from '../src/assets/badge_visitDL_300.webp';
import _bVisit400 from '../src/assets/badge_visitDL_400.webp';
import _bVisit500 from '../src/assets/badge_visitDL_500.webp';
import _bVisit700 from '../src/assets/badge_visitDL_700.webp';
import _bVisit1000 from '../src/assets/badge_visitDL_1000.webp';
import _bVisit2000 from '../src/assets/badge_visitDL_2000.webp';

import _bPaid1 from '../src/assets/badge_paid_1.webp';

export const BADGE_EMPTY_IMG = _bEmpty;

// 유료 도안 1건 구매 시 지급 포인트 (paid_item_* 동적 뱃지의 단일 진실)
// badgeManager(실제 지급) 와 rewardPopup(팝업 표시) 양쪽에서 import.
export const PAID_REWARD_POINTS = 1000;

// ─────────────────────────────────────────────
//  고정 뱃지 정의 (총 63개)
// ─────────────────────────────────────────────
export const BADGE_DEFINITIONS = {

    // ── 성실회원 (공작소 단골 손님) ─ 16개 ─────────────
    "attend_1": {
        title: "첫 발걸음", icon: _bAttend1, category: BADGE_CATEGORIES.ATTENDANCE, threshold: 1, points: 50, desc: "공작소에 처음 방문했어요!",
        i18n: {
            en: { title: "First Step", desc: "Your first visit to the workshop!" },
            ja: { title: "最初の一歩", desc: "工房に初めて訪れました!" }
        }
    },
    "attend_7": {
        title: "일주일 단골", icon: _bAttend7, category: BADGE_CATEGORIES.ATTENDANCE, threshold: 7, points: 100, desc: "7일을 꾸준히 방문했어요.",
        i18n: {
            en: { title: "Weekly Regular", desc: "Visited consistently for 7 days." },
            ja: { title: "週間常連", desc: "7日間続けて訪れました。" }
        }
    },
    "attend_30": {
        title: "한 달 완성", icon: _bAttend30, category: BADGE_CATEGORIES.ATTENDANCE, threshold: 30, points: 200, desc: "30일 방문 달성!",
        i18n: {
            en: { title: "Month Complete", desc: "30-day visit achieved!" },
            ja: { title: "ひと月達成", desc: "30日間訪問達成!" }
        }
    },
    "attend_100": {
        title: "100일의 약속", icon: _bAttend100, category: BADGE_CATEGORIES.ATTENDANCE, threshold: 100, points: 500, desc: "100일 방문을 채웠어요.",
        i18n: {
            en: { title: "100-Day Promise", desc: "Reached 100 days of visits." },
            ja: { title: "100日の約束", desc: "100日間の訪問を達成しました。" }
        }
    },
    "attend_300": {
        title: "단골 크리에이터", icon: _bAttend300, category: BADGE_CATEGORIES.ATTENDANCE, threshold: 300, points: 1000, desc: "300일 방문의 진짜 단골!",
        i18n: {
            en: { title: "Regular Creator", desc: "A true regular with 300 visits!" },
            ja: { title: "常連クリエイター", desc: "300日訪問の真の常連!" }
        }
    },
    "attend_365": {
        title: "1년 기념", icon: _bAttend365, category: BADGE_CATEGORIES.ATTENDANCE, threshold: 365, points: 1500, desc: "딱 1년을 함께했어요.",
        i18n: {
            en: { title: "1 Year Anniversary", desc: "We've spent a full year together." },
            ja: { title: "1周年記念", desc: "ちょうど1年を共にしました。" }
        }
    },
    "attend_500": {
        title: "500일의 기록", icon: _bAttend500, category: BADGE_CATEGORIES.ATTENDANCE, threshold: 500, points: 2000, desc: "500일 방문 대기록 달성!",
        i18n: {
            en: { title: "500-Day Record", desc: "500-day visit milestone reached!" },
            ja: { title: "500日の記録", desc: "500日訪問の大記録達成!" }
        }
    },
    "attend_730": {
        title: "2년 기념", icon: _bAttend730, category: BADGE_CATEGORIES.ATTENDANCE, threshold: 730, points: 2500, desc: "2년을 함께한 진짜 팬.",
        i18n: {
            en: { title: "2 Year Anniversary", desc: "A true fan for 2 years." },
            ja: { title: "2周年記念", desc: "2年を共にした真のファン。" }
        }
    },
    "attend_1095": {
        title: "3년 기념", icon: _bAttend1095, category: BADGE_CATEGORIES.ATTENDANCE, threshold: 1095, points: 3000, desc: "3년, 변함없는 발자국.",
        i18n: {
            en: { title: "3 Year Anniversary", desc: "3 years of unwavering steps." },
            ja: { title: "3周年記念", desc: "3年、変わらぬ足跡。" }
        }
    },
    "attend_1460": {
        title: "4년 기념", icon: _bAttend1460, category: BADGE_CATEGORIES.ATTENDANCE, threshold: 1460, points: 3500, desc: "4년의 인연을 이어왔어요.",
        i18n: {
            en: { title: "4 Year Anniversary", desc: "Carried on a bond of 4 years." },
            ja: { title: "4周年記念", desc: "4年の縁を続けてきました。" }
        }
    },
    "attend_1825": {
        title: "5년 기념", icon: _bAttend1825, category: BADGE_CATEGORIES.ATTENDANCE, threshold: 1825, points: 4000, desc: "5년, 전설의 시작.",
        i18n: {
            en: { title: "5 Year Anniversary", desc: "5 years, a legend begins." },
            ja: { title: "5周年記念", desc: "5年、伝説の始まり。" }
        }
    },
    "attend_2190": {
        title: "6년 기념", icon: _bAttend2190, category: BADGE_CATEGORIES.ATTENDANCE, threshold: 2190, points: 4500, desc: "6년의 빛나는 여정.",
        i18n: {
            en: { title: "6 Year Anniversary", desc: "6 years of a shining journey." },
            ja: { title: "6周年記念", desc: "6年の輝く旅。" }
        }
    },
    "attend_2555": {
        title: "7년 기념", icon: _bAttend2555, category: BADGE_CATEGORIES.ATTENDANCE, threshold: 2555, points: 5000, desc: "7년, 영광의 왕관.",
        i18n: {
            en: { title: "7 Year Anniversary", desc: "7 years, the crown of glory." },
            ja: { title: "7周年記念", desc: "7年、栄光の王冠。" }
        }
    },
    "attend_2920": {
        title: "8년 기념", icon: _bAttend2920, category: BADGE_CATEGORIES.ATTENDANCE, threshold: 2920, points: 5500, desc: "8년의 우주적 꾸준함.",
        i18n: {
            en: { title: "8 Year Anniversary", desc: "8 years of cosmic dedication." },
            ja: { title: "8周年記念", desc: "8年の宇宙的な継続。" }
        }
    },
    "attend_3285": {
        title: "9년 기념", icon: _bAttend3285, category: BADGE_CATEGORIES.ATTENDANCE, threshold: 3285, points: 6000, desc: "9년, 전설 그 이상.",
        i18n: {
            en: { title: "9 Year Anniversary", desc: "9 years, beyond legendary." },
            ja: { title: "9周年記念", desc: "9年、伝説を超えて。" }
        }
    },
    "attend_3650": {
        title: "10년 기념 (MAX)", icon: _bAttend3650, category: BADGE_CATEGORIES.ATTENDANCE, threshold: 3650, points: 10000, desc: "10년! 이제 당신이 공작소입니다.",
        i18n: {
            en: { title: "10 Year Anniversary (MAX)", desc: "10 years! You ARE the workshop now." },
            ja: { title: "10周年記念 (MAX)", desc: "10年!あなたが工房そのものです。" }
        }
    },

    // ── 도안수집가 (도안 콜렉터) ─ 10개 ────────────────
    "freeDL_1": {
        title: "첫 도안 획득", icon: _bFree1, category: BADGE_CATEGORIES.FREE_DL, threshold: 1, points: 50, desc: "첫 번째 무료 도안을 받았어요!",
        i18n: {
            en: { title: "First Pattern", desc: "Got your first free pattern!" },
            ja: { title: "初の図案獲得", desc: "初めての無料図案を受け取りました!" }
        }
    },
    "freeDL_10": {
        title: "초보 콜렉터", icon: _bFree10, category: BADGE_CATEGORIES.FREE_DL, threshold: 10, points: 150, desc: "무료 도안 10개 수집!",
        i18n: {
            en: { title: "Novice Collector", desc: "Collected 10 free patterns!" },
            ja: { title: "初心者コレクター", desc: "無料図案10個収集!" }
        }
    },
    "freeDL_30": {
        title: "꼼꼼한 수집가", icon: _bFree30, category: BADGE_CATEGORIES.FREE_DL, threshold: 30, points: 250, desc: "무료 도안 30개 수집!",
        i18n: {
            en: { title: "Diligent Collector", desc: "Collected 30 free patterns!" },
            ja: { title: "几帳面な収集家", desc: "無料図案30個収集!" }
        }
    },
    "freeDL_50": {
        title: "도안 탐험가", icon: _bFree50, category: BADGE_CATEGORIES.FREE_DL, threshold: 50, points: 400, desc: "무료 도안 50개 수집!",
        i18n: {
            en: { title: "Pattern Explorer", desc: "Collected 50 free patterns!" },
            ja: { title: "図案探検家", desc: "無料図案50個収集!" }
        }
    },
    "freeDL_100": {
        title: "백 개의 영감", icon: _bFree100, category: BADGE_CATEGORIES.FREE_DL, threshold: 100, points: 700, desc: "무료 도안 100개 수집!",
        i18n: {
            en: { title: "Hundred Inspirations", desc: "Collected 100 free patterns!" },
            ja: { title: "百のインスピレーション", desc: "無料図案100個収集!" }
        }
    },
    "freeDL_200": {
        title: "이백 개의 상상", icon: _bFree200, category: BADGE_CATEGORIES.FREE_DL, threshold: 200, points: 1000, desc: "무료 도안 200개 수집!",
        i18n: {
            en: { title: "Two Hundred Imaginations", desc: "Collected 200 free patterns!" },
            ja: { title: "二百の想像", desc: "無料図案200個収集!" }
        }
    },
    "freeDL_300": {
        title: "열정의 컬렉션", icon: _bFree300, category: BADGE_CATEGORIES.FREE_DL, threshold: 300, points: 1300, desc: "무료 도안 300개 수집!",
        i18n: {
            en: { title: "Passionate Collection", desc: "Collected 300 free patterns!" },
            ja: { title: "情熱のコレクション", desc: "無料図案300個収集!" }
        }
    },
    "freeDL_400": {
        title: "아카이브 수집가", icon: _bFree400, category: BADGE_CATEGORIES.FREE_DL, threshold: 400, points: 1600, desc: "무료 도안 400개 수집!",
        i18n: {
            en: { title: "Archive Collector", desc: "Collected 400 free patterns!" },
            ja: { title: "アーカイブ収集家", desc: "無料図案400個収集!" }
        }
    },
    "freeDL_500": {
        title: "도안계의 도서관", icon: _bFree500, category: BADGE_CATEGORIES.FREE_DL, threshold: 500, points: 2000, desc: "무료 도안 500개 수집!",
        i18n: {
            en: { title: "Pattern Library", desc: "Collected 500 free patterns!" },
            ja: { title: "図案界の図書館", desc: "無料図案500個収集!" }
        }
    },
    "freeDL_600": {
        title: "도안 콜렉터 MAX", icon: _bFree600, category: BADGE_CATEGORIES.FREE_DL, threshold: 600, points: 3000, desc: "무료 도안 600개! 신의 컬렉션입니다.",
        i18n: {
            en: { title: "Pattern Collector MAX", desc: "600 free patterns! A divine collection." },
            ja: { title: "図案コレクター MAX", desc: "無料図案600個!神のコレクション。" }
        }
    },

    // ── 희귀 도안수집가 (보물 사냥꾼) ─ 13개 ───────────
    "pointDL_1": {
        title: "첫 보물 발굴", icon: _bPoint1, category: BADGE_CATEGORIES.POINT_DL, threshold: 1, points: 100, desc: "첫 포인트 도안을 획득했어요!",
        i18n: {
            en: { title: "First Treasure Found", desc: "Got your first point pattern!" },
            ja: { title: "初の宝物発掘", desc: "初めてのポイント図案を獲得!" }
        }
    },
    "pointDL_10": {
        title: "초보 사냥꾼", icon: _bPoint10, category: BADGE_CATEGORIES.POINT_DL, threshold: 10, points: 300, desc: "포인트 도안 10개 수집!",
        i18n: {
            en: { title: "Novice Hunter", desc: "Collected 10 point patterns!" },
            ja: { title: "初心者ハンター", desc: "ポイント図案10個収集!" }
        }
    },
    "pointDL_30": {
        title: "희귀 탐험가", icon: _bPoint30, category: BADGE_CATEGORIES.POINT_DL, threshold: 30, points: 500, desc: "포인트 도안 30개 수집!",
        i18n: {
            en: { title: "Rare Explorer", desc: "Collected 30 point patterns!" },
            ja: { title: "希少探検家", desc: "ポイント図案30個収集!" }
        }
    },
    "pointDL_50": {
        title: "보물 수집가", icon: _bPoint50, category: BADGE_CATEGORIES.POINT_DL, threshold: 50, points: 800, desc: "포인트 도안 50개 수집!",
        i18n: {
            en: { title: "Treasure Collector", desc: "Collected 50 point patterns!" },
            ja: { title: "宝物収集家", desc: "ポイント図案50個収集!" }
        }
    },
    "pointDL_100": {
        title: "백 개의 보물", icon: _bPoint100, category: BADGE_CATEGORIES.POINT_DL, threshold: 100, points: 1200, desc: "포인트 도안 100개 수집!",
        i18n: {
            en: { title: "Hundred Treasures", desc: "Collected 100 point patterns!" },
            ja: { title: "百の宝物", desc: "ポイント図案100個収集!" }
        }
    },
    "pointDL_150": {
        title: "골든 사냥꾼", icon: _bPoint150, category: BADGE_CATEGORIES.POINT_DL, threshold: 150, points: 1500, desc: "포인트 도안 150개 수집!",
        i18n: {
            en: { title: "Golden Hunter", desc: "Collected 150 point patterns!" },
            ja: { title: "ゴールデンハンター", desc: "ポイント図案150個収集!" }
        }
    },
    "pointDL_200": {
        title: "다이아 수집가", icon: _bPoint200, category: BADGE_CATEGORIES.POINT_DL, threshold: 200, points: 2000, desc: "포인트 도안 200개 수집!",
        i18n: {
            en: { title: "Diamond Collector", desc: "Collected 200 point patterns!" },
            ja: { title: "ダイヤ収集家", desc: "ポイント図案200個収集!" }
        }
    },
    "pointDL_250": {
        title: "희귀 도안 마스터", icon: _bPoint250, category: BADGE_CATEGORIES.POINT_DL, threshold: 250, points: 2500, desc: "포인트 도안 250개 수집!",
        i18n: {
            en: { title: "Rare Pattern Master", desc: "Collected 250 point patterns!" },
            ja: { title: "希少図案マスター", desc: "ポイント図案250個収集!" }
        }
    },
    "pointDL_300": {
        title: "전설의 발굴자", icon: _bPoint300, category: BADGE_CATEGORIES.POINT_DL, threshold: 300, points: 3000, desc: "포인트 도안 300개 수집!",
        i18n: {
            en: { title: "Legendary Excavator", desc: "Collected 300 point patterns!" },
            ja: { title: "伝説の発掘者", desc: "ポイント図案300個収集!" }
        }
    },
    "pointDL_350": {
        title: "보물 창고", icon: _bPoint350, category: BADGE_CATEGORIES.POINT_DL, threshold: 350, points: 3500, desc: "포인트 도안 350개 수집!",
        i18n: {
            en: { title: "Treasure Vault", desc: "Collected 350 point patterns!" },
            ja: { title: "宝物倉庫", desc: "ポイント図案350個収集!" }
        }
    },
    "pointDL_400": {
        title: "희귀 도안 아카이브", icon: _bPoint400, category: BADGE_CATEGORIES.POINT_DL, threshold: 400, points: 4000, desc: "포인트 도안 400개 수집!",
        i18n: {
            en: { title: "Rare Pattern Archive", desc: "Collected 400 point patterns!" },
            ja: { title: "希少図案アーカイブ", desc: "ポイント図案400個収集!" }
        }
    },
    "pointDL_450": {
        title: "신화의 사냥꾼", icon: _bPoint450, category: BADGE_CATEGORIES.POINT_DL, threshold: 450, points: 4500, desc: "포인트 도안 450개 수집!",
        i18n: {
            en: { title: "Mythic Hunter", desc: "Collected 450 point patterns!" },
            ja: { title: "神話のハンター", desc: "ポイント図案450個収集!" }
        }
    },
    "pointDL_500": {
        title: "보물 사냥꾼 MAX", icon: _bPoint500, category: BADGE_CATEGORIES.POINT_DL, threshold: 500, points: 5000, desc: "포인트 도안 500개! 당신의 보물창고!",
        i18n: {
            en: { title: "Treasure Hunter MAX", desc: "500 point patterns! Your own treasure vault!" },
            ja: { title: "トレジャーハンター MAX", desc: "ポイント図案500個!あなたの宝物庫!" }
        }
    },

    // ── 사색가 (다운로드 페이지 방문자) ─ 15개 ────────────
    // threshold = stats.downloadPageVisitCount 기준
    "visitDL_1": {
        title: "길을 잃은 방랑자", icon: _bVisit1, category: BADGE_CATEGORIES.VISIT_DL, threshold: 1, points: 50, desc: "다운로드 페이지에 처음 발을 들였어요.",
        i18n: {
            en: { title: "Lost Wanderer", desc: "You set foot on the download page for the first time." },
            ja: { title: "迷い込んだ旅人", desc: "ダウンロードページに初めて足を踏み入れました。" }
        }
    },
    "visitDL_5": {
        title: "창문 너머 사색가", icon: _bVisit5, category: BADGE_CATEGORIES.VISIT_DL, threshold: 5, points: 80, desc: "5번, 창문 너머로 들여다봤어요.",
        i18n: {
            en: { title: "Window Gazer", desc: "Peered through the window 5 times." },
            ja: { title: "窓越しの思索家", desc: "5回、窓の向こうをのぞき込みました。" }
        }
    },
    "visitDL_15": {
        title: "머뭇거리는 영혼", icon: _bVisit15, category: BADGE_CATEGORIES.VISIT_DL, threshold: 15, points: 120, desc: "15번을 망설였어요. 그 망설임도 아름다워요.",
        i18n: {
            en: { title: "Hesitant Soul", desc: "Hesitated 15 times. That hesitation is beautiful too." },
            ja: { title: "ためらう魂", desc: "15回迷いました。その迷いも美しい。" }
        }
    },
    "visitDL_30": {
        title: "입구에 선 몽상가", icon: _bVisit30, category: BADGE_CATEGORIES.VISIT_DL, threshold: 30, points: 180, desc: "30번, 문 앞에서 꿈을 꿨어요.",
        i18n: {
            en: { title: "Dreamer at the Door", desc: "Dreamed in front of the door 30 times." },
            ja: { title: "入口に立つ夢想家", desc: "30回、扉の前で夢を見ました。" }
        }
    },
    "visitDL_50": {
        title: "골목을 헤매는 시인", icon: _bVisit50, category: BADGE_CATEGORIES.VISIT_DL, threshold: 50, points: 250, desc: "50번의 발걸음, 골목마다 영감이 가득해요.",
        i18n: {
            en: { title: "Poet in the Alley", desc: "50 footsteps, every alley full of inspiration." },
            ja: { title: "路地をさまよう詩人", desc: "50歩、路地ごとにインスピレーションが溢れています。" }
        }
    },
    "visitDL_75": {
        title: "호기심 많은 나그네", icon: _bVisit75, category: BADGE_CATEGORIES.VISIT_DL, threshold: 75, points: 300, desc: "75번의 방문, 호기심은 끝이 없네요.",
        i18n: {
            en: { title: "Curious Wanderer", desc: "75 visits, your curiosity knows no end." },
            ja: { title: "好奇心旺盛な旅人", desc: "75回の訪問、好奇心に終わりはありません。" }
        }
    },
    "visitDL_100": {
        title: "창문 탐험가", icon: _bVisit100, category: BADGE_CATEGORIES.VISIT_DL, threshold: 100, points: 400, desc: "100번의 탐험, 이제 공작소 지형을 꿰뚫고 있어요.",
        i18n: {
            en: { title: "Window Explorer", desc: "100 explorations — you know this place inside out." },
            ja: { title: "窓の探検家", desc: "100回の探検、工房の地形を知り尽くしました。" }
        }
    },
    "visitDL_150": {
        title: "문 앞의 철학자", icon: _bVisit150, category: BADGE_CATEGORIES.VISIT_DL, threshold: 150, points: 500, desc: "150번, 당신의 발걸음은 이미 철학이에요.",
        i18n: {
            en: { title: "Philosopher at the Door", desc: "150 times — your footsteps have become philosophy." },
            ja: { title: "扉の前の哲学者", desc: "150回、あなたの歩みはすでに哲学です。" }
        }
    },
    "visitDL_200": {
        title: "우물쭈물 연구가", icon: _bVisit200, category: BADGE_CATEGORIES.VISIT_DL, threshold: 200, points: 600, desc: "200번의 고민, 신중함도 재능이에요.",
        i18n: {
            en: { title: "Deliberate Researcher", desc: "200 contemplations — thoughtfulness is a talent too." },
            ja: { title: "もじもじ研究家", desc: "200回の思案、慎重さも才能です。" }
        }
    },
    "visitDL_300": {
        title: "느린 걸음의 관찰자", icon: _bVisit300, category: BADGE_CATEGORIES.VISIT_DL, threshold: 300, points: 800, desc: "300번, 천천히 걷는 자가 가장 많이 봐요.",
        i18n: {
            en: { title: "Slow-Step Observer", desc: "300 visits — those who walk slowly see the most." },
            ja: { title: "ゆっくり歩む観察者", desc: "300回、ゆっくり歩む者が最も多くを見ます。" }
        }
    },
    "visitDL_400": {
        title: "꿈결 속 여행자", icon: _bVisit400, category: BADGE_CATEGORIES.VISIT_DL, threshold: 400, points: 1000, desc: "400번의 꿈결 같은 방문.",
        i18n: {
            en: { title: "Dreamy Traveler", desc: "400 dreamlike visits." },
            ja: { title: "夢の中の旅人", desc: "400回の夢のような訪問。" }
        }
    },
    "visitDL_500": {
        title: "사색의 순례자", icon: _bVisit500, category: BADGE_CATEGORIES.VISIT_DL, threshold: 500, points: 1200, desc: "500번의 순례, 이 길이 당신의 성지예요.",
        i18n: {
            en: { title: "Contemplative Pilgrim", desc: "500 pilgrimages — this path is your holy ground." },
            ja: { title: "思索の巡礼者", desc: "500回の巡礼、この道はあなたの聖地です。" }
        }
    },
    "visitDL_700": {
        title: "한없이 두리번거리는 자", icon: _bVisit700, category: BADGE_CATEGORIES.VISIT_DL, threshold: 700, points: 1500, desc: "700번, 두리번거림의 달인.",
        i18n: {
            en: { title: "Endless Lookaround", desc: "700 times — a master of looking around." },
            ja: { title: "果てしなくキョロキョロする者", desc: "700回、きょろきょろの達人。" }
        }
    },
    "visitDL_1000": {
        title: "영원한 몽상가", icon: _bVisit1000, category: BADGE_CATEGORIES.VISIT_DL, threshold: 1000, points: 2000, desc: "1000번의 꿈. 당신은 진정한 몽상가예요.",
        i18n: {
            en: { title: "Eternal Dreamer", desc: "1000 dreams. You are a true dreamer." },
            ja: { title: "永遠の夢想家", desc: "1000回の夢。あなたは真の夢想家です。" }
        }
    },
    "visitDL_2000": {
        title: "공작소의 수호 사색가 (MAX)", icon: _bVisit2000, category: BADGE_CATEGORIES.VISIT_DL, threshold: 2000, points: 3000, desc: "2000번! 당신의 발자국이 공작소를 지켜요.",
        i18n: {
            en: { title: "Guardian Thinker of the Workshop (MAX)", desc: "2000 visits! Your footsteps protect the workshop." },
            ja: { title: "工房の守護思索家 (MAX)", desc: "2000回!あなたの足跡が工房を守っています。" }
        }
    },

};

/**
 * getBadgeNames(def, lang) - 뱃지 정의의 현재 언어 title/desc 반환
 * @param {object} def - BADGE_DEFINITIONS 항목 또는 getBadgeMetadata 결과
 * @param {string} lang - 'ko' | 'en' | 'ja'
 * @returns {{ title: string, desc: string }}
 */
export const getBadgeNames = (def, lang = 'ko') => {
    if (!def) return { title: '', desc: '' };
    if (lang === 'ko' || !def.i18n || !def.i18n[lang]) {
        return { title: def.title, desc: def.desc };
    }
    return def.i18n[lang];
};

// ─────────────────────────────────────────────
//  등급 (Grade) 정의
// ─────────────────────────────────────────────
import _g01 from '../src/assets/img_usergrade_01.webp';
import _g02 from '../src/assets/img_usergrade_02.webp';
import _g03 from '../src/assets/img_usergrade_03.webp';
import _g04 from '../src/assets/img_usergrade_04.webp';
import _g05 from '../src/assets/img_usergrade_05.webp';
import _g06 from '../src/assets/img_usergrade_06.webp';
import _g07 from '../src/assets/img_usergrade_07.webp';

export const GRADE_DEFINITIONS = [
    {
        grade: "초보자", label: "새싹 조수", min: 0, points: 0, img: _g01,
        i18n: {
            en: { grade: "Beginner", label: "Sprout Helper" },
            ja: { grade: "初心者", label: "若葉アシスタント" },
        }
    },
    {
        grade: "기술자", label: "솜씨 아티스트", min: 10, points: 500, img: _g02,
        i18n: {
            en: { grade: "Crafter", label: "Skilled Artist" },
            ja: { grade: "職人", label: "手芸アーティスト" },
        }
    },
    {
        grade: "숙련자", label: "숙련된 크리에이터", min: 35, points: 1000, img: _g03,
        i18n: {
            en: { grade: "Adept", label: "Skilled Creator" },
            ja: { grade: "熟練者", label: "熟練クリエイター" },
        }
    },
    {
        grade: "전문가", label: "도안 마스터", min: 100, points: 2000, img: _g04,
        i18n: {
            en: { grade: "Expert", label: "Pattern Master" },
            ja: { grade: "専門家", label: "パターンマスター" },
        }
    },
    {
        grade: "장인", label: "VIP 스타 디자이너", min: 200, points: 3500, img: _g05,
        i18n: {
            en: { grade: "Artisan", label: "VIP Star Designer" },
            ja: { grade: "匠", label: "VIPスターデザイナー" },
        }
    },
    {
        grade: "명장", label: "VVIP 레전드 디자이너", min: 350, points: 5000, img: _g06,
        i18n: {
            en: { grade: "Master", label: "VVIP Legend Designer" },
            ja: { grade: "名匠", label: "VVIPレジェンドデザイナー" },
        }
    },
    {
        grade: "천공인", label: "VVVIP 신의 손", min: 600, points: 8000, img: _g07,
        i18n: {
            en: { grade: "Heavenly Crafter", label: "VVVIP Hand of God" },
            ja: { grade: "天工人", label: "VVVIP神の手" },
        }
    },
];

/**
 * getGrade(badgeCount) - badges.length 기반 등급 계산
 * @param {number} badgeCount - 유저가 보유한 뱃지 총 수
 * @returns {{ grade: string, label: string, min: number, img: string, i18n: object }}
 */
export const getGrade = (badgeCount) => {
    let result = GRADE_DEFINITIONS[0];
    for (const def of GRADE_DEFINITIONS) {
        if (badgeCount >= def.min) result = def;
    }
    return result;
};

/**
 * getGradeNames(def, lang) - 등급 정의의 현재 언어 표시명/라벨 반환
 * 한국어는 def.grade/label을 그대로 사용, 그 외는 def.i18n[lang] fallback
 * @param {object} def - GRADE_DEFINITIONS 항목
 * @param {string} lang - 'ko' | 'en' | 'ja'
 * @returns {{ grade: string, label: string }}
 */
export const getGradeNames = (def, lang = 'ko') => {
    if (!def) return { grade: '', label: '' };
    if (lang === 'ko' || !def.i18n || !def.i18n[lang]) {
        return { grade: def.grade, label: def.label };
    }
    return def.i18n[lang];
};

/**
 * getBadgeMetadata(badgeId) - 뱃지 ID에 대한 메타데이터 반환
 * 유료 도안 뱃지(paid_item_{id})는 동적으로 생성
 * @param {string} badgeId
 * @returns {{ title, icon, category, desc }}
 */
export const getBadgeMetadata = (badgeId, lang = 'ko') => {
    if (badgeId.startsWith("paid_item_")) {
        const itemId = badgeId.replace("paid_item_", "");
        const titles = {
            ko: `프리미엄 도안 #${itemId}`,
            en: `Premium Pattern #${itemId}`,
            ja: `プレミアム図案 #${itemId}`,
        };
        const descs = {
            ko: `유료 도안 #${itemId}을 획득했습니다! 특별한 작품이에요.`,
            en: `Obtained paid pattern #${itemId}! A special piece.`,
            ja: `有料図案 #${itemId}を獲得しました!特別な作品です。`,
        };
        return {
            title: titles[lang] || titles.ko,
            // 도안별 1:1 뱃지 — R2 컨벤션: assets.armiicraft.com/Badge/badge_paid_{contentId}.webp
            // 자산 누락 시 iconFallback 으로 대체 (뷰어 측 onerror 핸들러).
            icon: `https://assets.armiicraft.com/Badge/badge_paid_${itemId}.webp`,
            iconFallback: _bPaid1,
            category: BADGE_CATEGORIES.PAID,
            desc: descs[lang] || descs.ko,
            points: PAID_REWARD_POINTS,
        };
    }
    if (badgeId.startsWith("event_")) {
        const titles = { ko: "이벤트 뱃지", en: "Event Badge", ja: "イベントバッジ" };
        const descs = {
            ko: "특별 이벤트를 통해 획득한 희귀 뱃지입니다.",
            en: "A rare badge obtained from a special event.",
            ja: "特別イベントで獲得した希少バッジです。",
        };
        return {
            title: titles[lang] || titles.ko,
            icon: _bEmpty,
            category: BADGE_CATEGORIES.EVENT,
            desc: descs[lang] || descs.ko,
        };
    }
    const def = BADGE_DEFINITIONS[badgeId];
    if (def) {
        const localized = getBadgeNames(def, lang);
        return { ...def, title: localized.title, desc: localized.desc };
    }
    const unknownTitles = { ko: "알 수 없는 뱃지", en: "Unknown Badge", ja: "不明なバッジ" };
    return { title: unknownTitles[lang] || unknownTitles.ko, icon: _bEmpty, category: null, desc: "" };
};