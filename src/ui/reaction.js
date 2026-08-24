import { getBadgeMetadata, getGrade, getGradeNames, GRADE_DEFINITIONS as GRADE_DEFS } from '../../data/badgeData.js';
import { translations } from '../../data/locale.js';
import { getLang } from '../utils/lang.js';

const REACTION_KEY = 'global_reaction';

function getReactionState() {
    try { return JSON.parse(localStorage.getItem(REACTION_KEY) || '{}'); } catch { return {}; }
}

function showBadgeToasts(badgeIds) {
    const lang = getLang();
    let idx = 0;
    function showNext() {
        if (idx >= badgeIds.length || idx >= 3) return;
        const id = badgeIds[idx];
        const meta = getBadgeMetadata(id, lang);
        idx++;

        const toast = document.createElement('div');
        toast.className = 'badge-toast';
        toast.innerHTML = `
            <div class="badge-toast-icon"><img src="${meta.icon}" alt="${meta.title}"></div>
            <div class="badge-toast-body">
                <div class="badge-toast-title">NEW BADGE</div>
                <div class="badge-toast-name">${meta.title}</div>
                <div class="badge-toast-desc">${meta.desc}</div>
            </div>
        `;
        document.body.appendChild(toast);

        requestAnimationFrame(() => {
            requestAnimationFrame(() => toast.classList.add('show'));
        });

        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => { toast.remove(); showNext(); }, 500);
        }, 2500);
    }
    showNext();
}

function showGradeUpModal(prevGrade, newGrade, newLabel, onClose, newGradeImg) {
    const lang = getLang();
    const t = translations[lang] || {};
    const confirmTxt = t.btnConfirm || '확인';

    const overlay = document.createElement('div');
    overlay.className = 'gradeup-overlay';

    const colors = ['#7c3aed', '#a855f7', '#f59e0b', '#ec4899', '#10b981', '#3b82f6', '#ef4444'];
    let confettiHtml = '<div class="gradeup-confetti">';
    for (let i = 0; i < 30; i++) {
        const color = colors[i % colors.length];
        const left = Math.random() * 100;
        const delay = Math.random() * 1;
        const size = 6 + Math.random() * 6;
        confettiHtml += `<div class="confetti-piece" style="left:${left}%;background:${color};width:${size}px;height:${size}px;animation-delay:${delay}s;"></div>`;
    }
    confettiHtml += '</div>';

    overlay.innerHTML = `
        <div class="gradeup-box">
            ${confettiHtml}
            ${newGradeImg
                ? `<img class="gradeup-sparkle" src="${newGradeImg}" alt="${newGrade}">`
                : `<div class="gradeup-sparkle">👑</div>`}
            <div class="gradeup-label">GRADE UP!</div>
            <div class="gradeup-arrow">
                <span>${prevGrade}</span>
                <span class="gradeup-arrow-icon">→</span>
                <span style="font-weight:700; color:#4b3293;">${newGrade}</span>
            </div>
            <div class="gradeup-grade">${newGrade}</div>
            <div class="gradeup-sublabel">${newLabel}</div>
            <button class="gradeup-btn" id="gradeupCloseBtn">${confirmTxt}</button>
        </div>
    `;
    document.body.appendChild(overlay);

    requestAnimationFrame(() => {
        requestAnimationFrame(() => overlay.classList.add('show'));
    });

    document.getElementById('gradeupCloseBtn').addEventListener('click', () => {
        overlay.classList.remove('show');
        setTimeout(() => { overlay.remove(); if (onClose) onClose(); }, 300);
    });
}

export function checkAndShowReactions(userData) {
    if (!userData) return;
    const state = getReactionState();
    const earnedBadges = userData.badges || [];
    const curDef = getGrade(earnedBadges.length);
    const grade = curDef.grade; // 한국어 canonical (state 비교용)

    const prevBadges = state.badges || [];
    const newBadges = earnedBadges.filter(id => !prevBadges.includes(id));

    const prevGrade = state.grade || '';
    const gradeChanged = prevGrade && prevGrade !== grade;
    const prevDef = GRADE_DEFS.find(g => g.grade === prevGrade);
    const prevGradeIdx = GRADE_DEFS.findIndex(g => g.grade === prevGrade);
    const curGradeIdx = GRADE_DEFS.indexOf(curDef);
    const isGradeUp = gradeChanged && curGradeIdx > prevGradeIdx;

    localStorage.setItem(REACTION_KEY, JSON.stringify({
        badges: earnedBadges,
        grade: grade
    }));

    const curGradeImg = curDef.img || '';

    if (isGradeUp) {
        const lang = getLang();
        const curNames = getGradeNames(curDef, lang);
        const prevNames = prevDef ? getGradeNames(prevDef, lang) : { grade: prevGrade, label: '' };
        showGradeUpModal(prevNames.grade, curNames.grade, curNames.label, () => {
            if (newBadges.length > 0) showBadgeToasts(newBadges);
        }, curGradeImg);
    } else if (newBadges.length > 0) {
        showBadgeToasts(newBadges);
    }
}
