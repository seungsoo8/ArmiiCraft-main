import { getDoc, setDoc, updateDoc, arrayUnion, arrayRemove } from "firebase/firestore";
import { auth, getUserRef } from '../firebase/config.js';
import { getText } from '../utils/lang.js';
import favOffImg from '../assets/img-favorit-off.webp';
import favOnImg from '../assets/img-favorit-on.webp';

export let globalBookmarks = [];

// DOM 캐시 (initBookmark 후 설정)
let _btnBookmark = null;
let _toastEl = null;

export async function syncBookmarksWithDB(user) {
    const userRef = getUserRef(user.uid);
    const localData = JSON.parse(localStorage.getItem('myBookmarks')) || [];

    try {
        const docSnap = await getDoc(userRef);
        let dbData = [];
        if (docSnap.exists()) {
            dbData = docSnap.data().bookmarks || [];
        }

        if (localData.length > 0) {
            const mergedData = [...new Set([...dbData, ...localData])];
            await setDoc(userRef, { bookmarks: mergedData }, { merge: true });
            localStorage.removeItem('myBookmarks');
            globalBookmarks = mergedData;
        } else {
            globalBookmarks = dbData;
        }

        refreshUI();
    } catch (e) {
        console.error("Error syncing bookmarks", e);
    }
}

export function loadLocalBookmarks() {
    globalBookmarks = JSON.parse(localStorage.getItem('myBookmarks')) || [];
    refreshUI();
}

export function refreshUI() {
    if (typeof window.renderCards === 'function') {
        window.renderCards(window.currentLang || 'ko');
    }

    if (_btnBookmark) {
        const params = new URLSearchParams(window.location.search);
        const currentId = params.get('id');
        checkBookmarkStatus(currentId);
    }
}

export function initBookmark() {
    const params = new URLSearchParams(window.location.search);
    const currentId = params.get('id');
    if (!currentId) return;

    if (_btnBookmark) return;

    const html = `
        <div id="btnBookmark" class="bookmark-float-btn" onclick="window.toggleBookmark('${currentId}')">
            <img src="${favOffImg}" alt="Bookmark">
        </div>
        <div id="toast" class="toast-msg"></div>
    `;
    document.body.insertAdjacentHTML('beforeend', html);

    // 생성 직후 캐싱
    _btnBookmark = document.getElementById('btnBookmark');
    _toastEl = document.getElementById('toast');

    checkBookmarkStatus(currentId);
}

export function checkBookmarkStatus(id) {
    if (!_btnBookmark) return;
    const img = _btnBookmark.querySelector('img');
    if (globalBookmarks.includes(id)) {
        _btnBookmark.classList.add('active');
        if (img) img.src = favOnImg;
    } else {
        _btnBookmark.classList.remove('active');
        if (img) img.src = favOffImg;
    }
}

export async function toggleBookmark(id, user) {
    if (globalBookmarks.includes(id)) {
        globalBookmarks = globalBookmarks.filter(item => item !== id);
        showToast(getText('msgBookmarkRemoved') || "삭제되었습니다.");
        checkBookmarkStatus(id);

        if (user) {
            const userRef = getUserRef(user.uid);
            await updateDoc(userRef, { bookmarks: arrayRemove(id) });
        } else {
            localStorage.setItem('myBookmarks', JSON.stringify(globalBookmarks));
        }
    } else {
        globalBookmarks.push(id);
        showToast(getText('msgBookmarkSaved') || "저장되었습니다.");
        checkBookmarkStatus(id);

        if (user) {
            const userRef = getUserRef(user.uid);
            await setDoc(userRef, { bookmarks: arrayUnion(id) }, { merge: true });
        } else {
            localStorage.setItem('myBookmarks', JSON.stringify(globalBookmarks));
        }
    }
}

let _toastHideTimer = null;
export function showToast(msg) {
    if (!_toastEl) {
        // initBookmark 미호출 페이지(download 등)에서도 동작하도록 동적 생성
        const div = document.createElement('div');
        div.id = 'toast';
        div.className = 'toast-msg';
        document.body.appendChild(div);
        _toastEl = div;
    }
    _toastEl.innerText = msg;
    _toastEl.classList.add('show');
    clearTimeout(_toastHideTimer);
    _toastHideTimer = setTimeout(() => _toastEl.classList.remove('show'), 2000);
}

window.toggleBookmark = (id) => {
    let user = auth ? auth.currentUser : null;
    toggleBookmark(id, user);
};
