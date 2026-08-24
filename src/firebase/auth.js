import { GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from "firebase/auth";
import { getDoc, setDoc } from "firebase/firestore";
import { auth, getUserRef } from './config.js';
import { getText, getTodayString } from '../utils/lang.js';
import { syncBookmarksWithDB, loadLocalBookmarks } from '../ui/bookmark.js';
import { BadgeManager } from '../../managers/badgeManager.js';
import { checkAndShowReactions } from '../ui/reaction.js';
import { DEBUG } from '../core.js';
import { showRewardPopup } from '../ui/rewardPopup.js';

function notify(msg) {
    if (typeof window.showToast === 'function') {
        window.showToast(msg);
    } else {
        alert(msg);
    }
}

export function googleLogin() {
    const provider = new GoogleAuthProvider();
    signInWithPopup(auth, provider)
        .then(() => { if (DEBUG) console.log("Login Success"); })
        .catch((error) => notify(getText('msgLoginFail') + " " + error.message));
}

export function logout() {
    signOut(auth).then(() => {
        notify(getText('msgLogout') || '로그아웃 되었습니다.');
        setTimeout(() => location.reload(), 1500);
    });
}

export let isAuthReady = false;

// ── 내부 헬퍼 ──

function updateAuthUI(user) {
    const btnLogin = document.getElementById('btnLogin');
    const userProfile = document.getElementById('userProfile');
    if (!btnLogin || !userProfile) return false;

    if (user) {
        btnLogin.style.display = 'none';
        userProfile.style.display = 'flex';
        const userName = document.getElementById('userName');
        const userImg = document.getElementById('userImg');
        if (userName) userName.innerText = user.displayName;
        if (userImg) userImg.src = user.photoURL;
    } else {
        btnLogin.style.display = 'flex';
        userProfile.style.display = 'none';
    }
    return true;
}

async function handleNewUser(user, userRef) {
    if (DEBUG) console.log("🎉 신규 회원입니다! DB를 생성합니다.");
    const today = getTodayString();
    await setDoc(userRef, {
        email: user.email,
        displayName: user.displayName,
        photoURL: user.photoURL,
        point: 1500,
        bookmarks: [],
        createdAt: new Date().toISOString(),
        totalLoginDays: 1,
        lastLoginDate: today,
        streak: 1,
        stats: {
            adClicks: 0,
            freeDownloadIds: [],
            pointDownloadIds: [],
            paidDownloadIds: [],
        },
        badges: ['attend_1'],
        grade: '초보자 (새싹 조수)',
        gem: 0,
        banned: false,
    });

    showRewardPopup({ isWelcome: true, pointsEarned: 1500 });

    if (typeof window.logNewMember === 'function') {
        window.logNewMember();
    }
    syncBookmarksWithDB(user);
}

async function handleExistingUser(user, userRef) {
    if (DEBUG) console.log("기존 회원입니다.");
    const result = await BadgeManager.logLogin(user.uid);
    if (!result.alreadyLoggedIn && (result.newBadges.length > 0 || result.pointsEarned > 0 || result.streakBonus || result.streak > 0)) {
        showRewardPopup(result);
    }
    syncBookmarksWithDB(user);
    const freshSnap = await getDoc(userRef);
    checkAndShowReactions(freshSnap.data());
}

// ── 메인 ──

export function initAuth() {
    onAuthStateChanged(auth, async (user) => {
        isAuthReady = true;

        if (DEBUG) {
            console.log(user ? "✅ 인증 완료:" + user.displayName : "👤 비로그인 사용자");
        }

        if (typeof window.initPage === 'function') {
            window.initPage(user);
        }

        if (!updateAuthUI(user)) return;

        if (user) {
            try {
                const userRef = getUserRef(user.uid);
                const docSnap = await getDoc(userRef);

                if (docSnap.exists() && docSnap.data().banned === true) {
                    await signOut(auth);
                    notify(getText('msgBanned') || '이용이 제한된 계정입니다. 고객센터로 문의해주세요.');
                    return;
                }

                syncBookmarksWithDB(user);
                if (!docSnap.exists()) {
                    await handleNewUser(user, userRef);
                } else {
                    await handleExistingUser(user, userRef);
                }
            } catch (error) {
                console.error("DB 확인 중 오류 발생:", error);
            }
        } else {
            loadLocalBookmarks();
        }
    });
}
