export async function showGameAd(position, onCompleteCallback) {
    // [변경] 직접 import 대신 전역 객체(또는 부모창)에서 AdManager를 찾습니다.
    const AdMgr = window.AdManager || (window.parent && window.parent.AdManager);

    let overlay = document.getElementById('game-ad-overlay');

    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'game-ad-overlay';
        overlay.style.cssText = 'display: none; position: absolute; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.8); z-index: 9999; flex-direction: column; justify-content: center; align-items: center;';

        overlay.innerHTML = `
            <div id="game-ad-content" style="width: 300px; height: 250px; background: #fff; border-radius: 10px; overflow: hidden; display: none;"></div>
            <button id="game-ad-close" style="margin-top: 20px; padding: 10px 30px; font-size: 20px; font-family: 'Jua', sans-serif; border-radius: 20px; border: none; background: #f1c40f; color: #000; font-weight: bold; cursor: pointer;">닫기 X</button>
        `;
        document.body.appendChild(overlay);
    }

    const contentBox = document.getElementById('game-ad-content');
    const closeBtn = document.getElementById('game-ad-close');

    // 1. 광고를 먼저 비동기로 불러와 봅니다.
    try {
        if (AdMgr && AdMgr.loadSelfAd) {
            await AdMgr.loadSelfAd(position, 'game-ad-content');
        }
    } catch (e) {
        console.error(e);
    }

    // 2. 광고가 없어서 알맹이가 none으로 숨겨졌다면, 오버레이 자체를 띄우지 않고 게임 속행
    if (contentBox.style.display === 'none') {
        if (onCompleteCallback) onCompleteCallback();
        return;
    }

    // 3. 광고가 정상적으로 들어왔다면 화면에 노출
    overlay.style.display = 'flex';

    closeBtn.onclick = () => {
        overlay.remove(); // DOM에서 완전 제거하여 메모리 해제
        if (onCompleteCallback) {
            onCompleteCallback();
        }
    };
}