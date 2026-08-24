import { initPageLayout, getLang } from '../main.js';
import { translations } from '../../data/locale.js';
import { boardDB } from '../../data/boardData.js';
import { rtdb } from '../firebase/config.js';
import { ref, onValue, runTransaction } from 'firebase/database';

let currentLang = getLang();
let _boardUnsubs = [];

window.addEventListener('DOMContentLoaded', () => {
    initPageLayout({ header: { showBack: true } });
    renderBoard();
});

window.addEventListener('pagehide', () => {
    _boardUnsubs.forEach(unsub => unsub());
    _boardUnsubs = [];
});

window.onLanguageChange = function (lang) {
    currentLang = lang;
    renderBoard();
};

function renderBoard() {
    // 이전 리스너 해제
    _boardUnsubs.forEach(unsub => unsub());
    _boardUnsubs = [];

    const boardReactions = JSON.parse(localStorage.getItem('board_reactions') || "{}");
    const list = document.getElementById('boardList');
    list.innerHTML = "";

    if (typeof boardDB === 'undefined' || boardDB.length === 0) {
        list.innerHTML = `<p style='text-align:center; color:#999;'>${(typeof translations !== 'undefined' && translations[currentLang] && translations[currentLang].emptyNoBoardItems) || '등록된 공지사항이 없습니다.'}</p>`;
        return;
    }

    const t = (typeof translations !== 'undefined' && translations[currentLang])
        ? translations[currentLang]
        : { reactLike: "좋아요", reactHappy: "기뻐요", reactSad: "슬퍼요" };

    boardDB.forEach(item => {
        const title = item.title[currentLang] || item.title['ko'];
        const content = item.content[currentLang] || item.content['ko'];

        const isEvent = item.type === 'event';
        let typeStr = isEvent ? 'EVENT' : 'NOTICE';
        if (currentLang === 'ko') typeStr = isEvent ? '이벤트' : '공지';

        const myReact = boardReactions[item.id];

        const li = document.createElement('li');
        // notice / event 타입 클래스 추가
        li.className = `board-item board-item--${isEvent ? 'event' : 'notice'}`;
        li.setAttribute('data-id', item.id);

        li.innerHTML = `
                    <div class="b-header">
                        <div class="b-info">
                            <span class="b-type">${typeStr}</span>
                            <span class="b-title">${title}</span>
                            <span class="b-date">${item.date}</span>
                        </div>
                        <button class="b-toggle-btn" aria-label="펼치기">
                            <span class="b-toggle-icon" aria-hidden="true"></span>
                        </button>
                    </div>
                    <div class="b-content">
                        ${content}
                        <div class="reaction-area">
                            <button class="btn-react ${myReact === 'like' ? 'active' : ''}" data-reaction="like">
                                😍 ${t.reactLike} <span id="cnt-${item.id}-like" class="cnt">...</span>
                            </button>
                            <button class="btn-react ${myReact === 'happy' ? 'active' : ''}" data-reaction="happy">
                                🤣 ${t.reactHappy} <span id="cnt-${item.id}-happy" class="cnt">...</span>
                            </button>
                            <button class="btn-react ${myReact === 'sad' ? 'active' : ''}" data-reaction="sad">
                                😭 ${t.reactSad} <span id="cnt-${item.id}-sad" class="cnt">...</span>
                            </button>
                        </div>
                    </div>
                `;
        list.appendChild(li);
        syncCounts(item.id);
    });

    // Event Delegation
    list.addEventListener('click', (e) => {
        const header = e.target.closest('.b-header');
        if (header) {
            toggleItem(header);
            return;
        }

        const btnReact = e.target.closest('.btn-react');
        if (btnReact) {
            const li = btnReact.closest('.board-item');
            if (li && li.dataset.id && btnReact.dataset.reaction) {
                updateReaction(parseInt(li.dataset.id), btnReact.dataset.reaction, btnReact);
            }
        }
    });
}

function toggleItem(header) {
    const item = header.parentElement;
    const content = item.querySelector('.b-content');

    content.classList.toggle('show');
    item.classList.toggle('active');
}

function syncCounts(boardId) {
    if (!rtdb) return;
    const countsRef = ref(rtdb, 'board_counts/' + boardId);
    const unsub = onValue(countsRef, (snapshot) => {
        const data = snapshot.val() || { like: 0, happy: 0, sad: 0 };
        const elLike = document.getElementById(`cnt-${boardId}-like`);
        const elHappy = document.getElementById(`cnt-${boardId}-happy`);
        const elSad = document.getElementById(`cnt-${boardId}-sad`);
        if (elLike) elLike.innerText = data.like || 0;
        if (elHappy) elHappy.innerText = data.happy || 0;
        if (elSad) elSad.innerText = data.sad || 0;
    });
    _boardUnsubs.push(unsub);
}

function updateReaction(boardId, type, btn) {
    let boardReactions = JSON.parse(localStorage.getItem('board_reactions') || "{}");
    const oldVal = boardReactions[boardId];
    if (!rtdb) return;

    if (oldVal === type) {
        delete boardReactions[boardId];
        btn.classList.remove('active');
        runTransaction(ref(rtdb, `board_counts/${boardId}/${type}`), (current) => {
            const next = (current || 0) - 1;
            return next < 0 ? 0 : next;
        });
    } else {
        if (oldVal && oldVal !== type) {
            runTransaction(ref(rtdb, `board_counts/${boardId}/${oldVal}`), (current) => {
                const next = (current || 0) - 1;
                return next < 0 ? 0 : next;
            });
            const parent = btn.parentElement;
            parent.querySelectorAll('.btn-react').forEach(b => b.classList.remove('active'));
        }
        boardReactions[boardId] = type;
        btn.classList.add('active');
        runTransaction(ref(rtdb, `board_counts/${boardId}/${type}`), (current) => (current || 0) + 1);
    }
    localStorage.setItem('board_reactions', JSON.stringify(boardReactions));
}

window.addEventListener('load', () => {
    setTimeout(() => {
        const params = new URLSearchParams(window.location.search);
        const targetId = params.get('id');
        if (targetId) {
            const targetRow = document.querySelector(`.board-item[data-id="${targetId}"]`);
            if (targetRow) {
                const clickArea = targetRow.querySelector('.b-header');
                if (clickArea) clickArea.click();
                targetRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
                targetRow.style.transition = "background 0.5s";
                targetRow.style.backgroundColor = "#FFF0F0";
                setTimeout(() => targetRow.style.backgroundColor = "", 1500);
            }
        }
    }, 300);
});
