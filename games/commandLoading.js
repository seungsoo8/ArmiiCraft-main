const LOADING_MESSAGES = {
    ko: {
        friedRice: '맛있는 요리 재료를 준비 중이에요... 🍳',
        mysticranch: '신비한 목장을 준비 중이에요... 🐑',
        default: '아르미의 보물상자를 여는 중... 🎁'
    },
    en: {
        friedRice: 'Preparing delicious ingredients... 🍳',
        mysticranch: 'Preparing the mystic ranch... 🐑',
        default: 'Opening Armii\'s Treasure Box... 🎁'
    },
    ja: {
        friedRice: '美味しい食材を準備しています... 🍳',
        mysticranch: '神秘の牧場を準備中です... 🐑',
        default: 'アーミーの宝箱を開いています... 🎁'
    }
};


export function createLoadingScreen(scene, gameType = 'default', lang = 'ko') {
    const width = scene.cameras.main.width;
    const height = scene.cameras.main.height;

    const progressBox = scene.add.graphics();
    progressBox.fillStyle(0x222222, 0.8);
    progressBox.fillRect(width / 2 - 160, height / 2 - 25, 320, 50);

    const progressBar = scene.add.graphics();

    const savedLang = localStorage.getItem('userLang') || 'ko';
    const currentLangDict = LOADING_MESSAGES[savedLang] || LOADING_MESSAGES['ko'];
    const displayText = currentLangDict[gameType] || currentLangDict['default'];

    const loadingText = scene.make.text({
        x: width / 2,
        y: height / 2 - 50,
        text: displayText, // <--- 뽑아온 텍스트 적용!
        style: { fontFamily: 'Jua', fontSize: '24px', fill: '#f1c40f' }
    }).setOrigin(0.5, 0.5);

    const percentText = scene.make.text({
        x: width / 2,
        y: height / 2,
        text: '0%',
        style: { fontFamily: 'Jua', fontSize: '20px', fill: '#ffffff' }
    }).setOrigin(0.5, 0.5);

    scene.load.on('progress', function (value) {
        percentText.setText(parseInt(value * 100) + '%');
        progressBar.clear();
        progressBar.fillStyle(0xf1c40f, 1);
        progressBar.fillRect(width / 2 - 150, height / 2 - 15, 300 * value, 30);
    });

    scene.load.on('complete', function () {
        progressBar.destroy();
        progressBox.destroy();
        loadingText.destroy();
        percentText.destroy();
    });
}