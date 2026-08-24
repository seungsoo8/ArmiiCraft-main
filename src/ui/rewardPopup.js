import { getBadgeMetadata, GRADE_DEFINITIONS } from '../../data/badgeData.js';
import { getLang } from '../utils/lang.js';
import armiiCoinIcon from '../assets/img_armii_coin.webp';

// ── 상수 ──
const MAX_VISIBLE = 3;
const STACK_GAP = 10;        // 팝업 사이 여백 (px). 각 팝업의 실제 높이 위에 추가됨.
const AUTO_DISMISS = 2500;   // 자동 닫힘 (ms)
const STAGGER_DELAY = 1000;  // 팝업 간 등장 간격 (ms)

let activePopups = [];        // 현재 화면에 있는 팝업 DOM 배열
let styleInjected = false;

// ── CSS 주입 (1회) ──
function injectStyle() {
    if (styleInjected) return;
    styleInjected = true;

    const css = document.createElement('style');
    css.textContent = `
        .reward-popup {
            position: fixed;
            bottom: 32px;
            left: 50%;
            transform: translateX(-50%) translateY(120px);
            z-index: 9000;
            display: flex;
            align-items: center;
            gap: 14px;
            background: #fff;
            border: 1.5px solid var(--deep-pink, #FF8080);
            border-radius: 22px;
            padding: 18px 32px;
            box-shadow: 0 8px 28px rgba(0,0,0,0.15);
            font-family: 'NanumSquareRoundB', 'M PLUS Rounded 1c', sans-serif;
            font-size: 1.4rem;
            color: var(--body-text-primary, #2c2a53);
            cursor: pointer;
            white-space: nowrap;
            max-width: calc(100vw - 40px);
            opacity: 0;
            transition: transform 0.4s cubic-bezier(.34,1.56,.64,1),
                        opacity 0.3s ease;
            pointer-events: auto;
        }
        @media (max-width: 768px) {
            .reward-popup {
                white-space: normal;
                padding: 10px 16px;
                font-size: 0.85rem;
                border-radius: 12px;
                gap: 10px;
                max-width: min(480px, calc(100vw - 40px));
            }
            .reward-popup-icon {
                font-size: 1.5rem;
            }
            .reward-popup-icon img {
                width: 36px;
                height: 36px;
            }
        }
        .reward-popup.show {
            opacity: 1;
            transform: translateX(-50%) translateY(0px);
        }
        .reward-popup.hide {
            opacity: 0;
            transform: translateX(-50%) translateY(20px);
            pointer-events: none;
        }
        .reward-popup-icon {
            font-size: 2.25rem;
            line-height: 1;
            flex-shrink: 0;
            display: inline-flex;
            align-items: center;
            justify-content: center;
        }
        .reward-popup-icon img {
            width: 54px;
            height: 54px;
            display: block;
        }
        .reward-popup-text {
            line-height: 1.3;
        }
        .reward-popup-points {
            color: var(--deep-pink, #FF8080);
            font-weight: 700;
            margin-left: 4px;
        }
    `;
    document.head.appendChild(css);
}

// ── 팝업 위치 재계산 ──
// activePopups[0]=가장 오래된 → 가장 위, 마지막=새 것 → 가장 아래(bottom 근처).
// 각 팝업의 실제 높이(offsetHeight)를 측정해서 쌓아올림 — 메시지가 여러 줄로
// wrap 되는 팝업(등급 상승 등)도 위 팝업과 안 겹침.
function repositionPopups() {
    let offset = 0;
    for (let i = activePopups.length - 1; i >= 0; i--) {
        const el = activePopups[i];
        el.style.transform = `translateX(-50%) translateY(-${offset}px)`;
        offset += (el.offsetHeight || 50) + STACK_GAP;
    }
}

// ── 단일 팝업 생성 ──
function createPopup(iconHtml, message) {
    injectStyle();

    // 최대 개수 초과 시 가장 오래된 것 제거
    while (activePopups.length >= MAX_VISIBLE) {
        dismissPopup(activePopups[0]);
    }

    const el = document.createElement('div');
    el.className = 'reward-popup';
    el.innerHTML = `
        <span class="reward-popup-icon">${iconHtml}</span>
        <span class="reward-popup-text">${message}</span>
    `;

    // 클릭 시 즉시 닫힘
    el.addEventListener('click', () => dismissPopup(el));

    document.body.appendChild(el);
    activePopups.push(el);

    // 등장 애니메이션
    requestAnimationFrame(() => {
        repositionPopups();
        el.classList.add('show');
    });

    // 자동 닫힘
    el._timer = setTimeout(() => dismissPopup(el), AUTO_DISMISS);
}

// ── 팝업 제거 ──
// fade out 되는 300ms 동안 DOM에 남아 이전 slot을 차지하면, 뒤에 있던 팝업이
// 그 slot으로 shift 되면서 시각적으로 겹쳐 보이는 이슈 있음. 해당 팝업을 위로
// 더 밀어올려 slot을 즉시 비워서 겹침 제거.
function dismissPopup(el) {
    if (!el || !el.parentNode) return;
    clearTimeout(el._timer);

    const match = (el.style.transform || '').match(/translateY\((-?[\d.]+)px\)/);
    const curY = match ? parseFloat(match[1]) : 0;
    el.style.transform = `translateX(-50%) translateY(${curY - 30}px)`;
    el.style.opacity = '0';
    el.classList.remove('show');
    el.classList.add('hide');

    const idx = activePopups.indexOf(el);
    if (idx > -1) activePopups.splice(idx, 1);

    repositionPopups();

    setTimeout(() => {
        if (el.parentNode) el.parentNode.removeChild(el);
    }, 300);
}

// ── 메인 API ──
/**
 * @param {Object} result
 * @param {string[]}  result.newBadges
 * @param {number}    result.pointsEarned
 * @param {boolean}   result.streakBonus
 * @param {number}    result.streak
 * @param {boolean}   [result.isWelcome]
 */
// ── 팝업 텍스트 다국어 ──
const fmt = (n) => Number(n).toLocaleString();
const POPUP_I18N = {
    ko: {
        welcome: `환영해요! 웰컴 보너스 <span class="reward-popup-points">+${fmt(1500)}P</span> 지급!`,
        streak: (pts) => `7일 완주! <span class="reward-popup-points">+${fmt(pts)}P</span> 보너스!`,
        streakProgress: (n, pts) => `Day ${n} 출석! <span class="reward-popup-points">+${fmt(pts)}P</span>`,
        badge: (title, pts) => `${title} 뱃지 획득!${pts > 0 ? ` <span class="reward-popup-points">+${fmt(pts)}P</span>` : ''}`,
        gradeUp: (grade, label, pts) => `<b>${grade}</b> 등급으로 승급! (${label})${pts > 0 ? ` <span class="reward-popup-points">+${fmt(pts)}P</span>` : ''}`,
        pointOnly: (pts) => `<span class="reward-popup-points">+${fmt(pts)}P</span> 획득!`,
    },
    en: {
        welcome: `Welcome! Bonus <span class="reward-popup-points">+${fmt(1500)}P</span> granted!`,
        streak: (pts) => `7-day complete! <span class="reward-popup-points">+${fmt(pts)}P</span> bonus!`,
        streakProgress: (n, pts) => `Day ${n} check-in! <span class="reward-popup-points">+${fmt(pts)}P</span>`,
        badge: (title, pts) => `${title} earned!${pts > 0 ? ` <span class="reward-popup-points">+${fmt(pts)}P</span>` : ''}`,
        gradeUp: (grade, label, pts) => `Ranked up to <b>${grade}</b>! (${label})${pts > 0 ? ` <span class="reward-popup-points">+${fmt(pts)}P</span>` : ''}`,
        pointOnly: (pts) => `<span class="reward-popup-points">+${fmt(pts)}P</span> earned!`,
    },
    ja: {
        welcome: `ようこそ！ウェルカムボーナス <span class="reward-popup-points">+${fmt(1500)}P</span> 支給！`,
        streak: (pts) => `7日完走！ <span class="reward-popup-points">+${fmt(pts)}P</span> ボーナス！`,
        streakProgress: (n, pts) => `Day ${n} 出席！ <span class="reward-popup-points">+${fmt(pts)}P</span>`,
        badge: (title, pts) => `${title} バッジ獲得！${pts > 0 ? ` <span class="reward-popup-points">+${fmt(pts)}P</span>` : ''}`,
        gradeUp: (grade, label, pts) => `<b>${grade}</b> にランクアップ！ (${label})${pts > 0 ? ` <span class="reward-popup-points">+${fmt(pts)}P</span>` : ''}`,
        pointOnly: (pts) => `<span class="reward-popup-points">+${fmt(pts)}P</span> 獲得！`,
    },
};

export function showRewardPopup({ newBadges = [], pointsEarned = 0, dailyPoints = 0, streakBonus = false, streak = 0, isWelcome = false, gradeUp = null } = {}) {
    const queue = [];
    const lang = getLang();
    const t = POPUP_I18N[lang] || POPUP_I18N.ko;

    // 1. 웰컴 보너스
    if (isWelcome) {
        queue.push({ icon: '🎉', msg: t.welcome });
    }

    // 2. 스트릭
    if (streakBonus) {
        queue.push({ icon: '🔥', msg: t.streak(dailyPoints) });
    } else if (streak > 0) {
        queue.push({ icon: '🔥', msg: t.streakProgress(streak, dailyPoints) });
    }

    // 3. 뱃지 획득
    // getBadgeMetadata 는 paid_item_* / event_* 같은 동적 뱃지에도 fallback 을 제공하므로
    // BADGE_DEFINITIONS 직접 접근과 달리 조용히 skip 되지 않음.
    if (newBadges.length > 0) {
        for (const badgeId of newBadges) {
            const meta = getBadgeMetadata(badgeId, lang);
            if (!meta) continue;
            // paid 뱃지(R2 호스팅) 자산 누락 시 iconFallback 으로 대체.
            const onerrAttr = meta.iconFallback
                ? ` onerror="this.onerror=null;this.src='${meta.iconFallback}'"`
                : '';
            const iconHtml = meta.icon
                ? `<img src="${meta.icon}" alt="${meta.title}"${onerrAttr}>`
                : '🏅';
            const pts = meta.points || 0;
            queue.push({ icon: iconHtml, msg: t.badge(meta.title, pts) });
        }
    }

    // 4. 등급 상승
    if (gradeUp) {
        const gradeIcon = gradeUp.img
            ? `<img src="${gradeUp.img}" alt="${gradeUp.grade}">`
            : '⬆️';
        const gi = (lang !== 'ko' && gradeUp.i18n && gradeUp.i18n[lang])
            ? gradeUp.i18n[lang]
            : { grade: gradeUp.grade, label: gradeUp.label };
        queue.push({ icon: gradeIcon, msg: t.gradeUp(gi.grade, gi.label, gradeUp.points || 0) });
    }

    // 5. 포인트만 (위 케이스에 해당 없을 때)
    if (queue.length === 0 && pointsEarned > 0) {
        queue.push({ icon: `<img src="${armiiCoinIcon}" alt="point">`, msg: t.pointOnly(pointsEarned) });
    }

    // mypage 포인트 표시 즉시 갱신 (출석+뱃지+등급 포인트 합산)
    const gradePoints = (gradeUp && gradeUp.points) ? gradeUp.points : 0;
    const totalDisplay = pointsEarned + gradePoints;
    if (totalDisplay > 0) {
        const pointEl = document.getElementById('myPoint');
        if (pointEl) {
            const current = parseInt(pointEl.textContent.replace(/[^0-9]/g, ''), 10) || 0;
            pointEl.textContent = (current + totalDisplay).toLocaleString() + ' P';
        }
    }

    // 큐를 1초 간격으로 순차 표시
    queue.forEach((item, i) => {
        setTimeout(() => {
            createPopup(item.icon, item.msg);
        }, i * STAGGER_DELAY);
    });
}

// 🧪 콘솔 테스트용 (배포 전 제거)
window.__showRewardPopup = showRewardPopup;

// 🧪 시나리오 프리셋 (콘솔에서 testRewardPopup.xxx() 호출)
window.testRewardPopup = {
    welcome: () => showRewardPopup({ isWelcome: true, pointsEarned: 1500 }),
    streak7: () => showRewardPopup({ streakBonus: true, dailyPoints: 1000, pointsEarned: 1000 }),
    streakDay: (n = 3) => showRewardPopup({ streak: n, dailyPoints: [0, 150, 180, 210, 240, 270, 300][n] || 150 }),
    badge: (id = 'visitDL_1000') => showRewardPopup({ newBadges: [id], pointsEarned: 2000 }),
    badges: (...ids) => showRewardPopup({
        newBadges: ids.length ? ids : ['attend_1', 'freeDL_1', 'visitDL_1'],
        pointsEarned: 500,
    }),
    gradeUp: (idx = 3) => {
        const g = GRADE_DEFINITIONS[idx] || GRADE_DEFINITIONS[GRADE_DEFINITIONS.length - 1];
        showRewardPopup({ gradeUp: { ...g } });
    },
    point: (pts = 500) => showRewardPopup({ pointsEarned: pts }),
    all: () => {
        const g = GRADE_DEFINITIONS[3] || GRADE_DEFINITIONS[GRADE_DEFINITIONS.length - 1];
        showRewardPopup({
            isWelcome: true,
            streakBonus: true,
            dailyPoints: 1000,
            newBadges: ['visitDL_1000', 'attend_365', 'freeDL_100'],
            pointsEarned: 3000,
            gradeUp: { ...g },
        });
    },
};
