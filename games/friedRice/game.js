//friedGame
import { createLoadingScreen } from '../commandLoading.js';
import { showGameAd } from '../commonAd.js';
import { RECIPE_LANG, UI_LANG } from './locale.js';

import {
    INGREDIENT_DATA,
    VERSION,
    StatsManager,
    CollectionManager,
    COLLECTION_LIST
} from './data.js';

const spine = window.spine;
const config = {
    type: Phaser.AUTO,
    width: 540,
    height: 960,
    backgroundColor: '#fdfdfd',
    parent: 'game-container',
    plugins: {
        scene: [
            {
                key: 'SpinePlugin',
                plugin: window.SpinePlugin,
                mapping: 'spine'
            }
        ]
    },
    scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
        width: 540,
        height: 960
    },
    scene: { preload: preload, create: create }
};

const game = new Phaser.Game(config);
const userLang = localStorage.getItem('userLang') || 'ko';

function preload() {
    // [변경] 개발 중(localhost)에는 CORS 회피를 위해 프록시 주소를 사용하고, 실서버에서는 CDN 주소를 직접 사용합니다.
    const isDev = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

    // [중요] 개발 모드(프록시 사용)일 때는 동일 출처(same-origin)가 되므로 crossOrigin을 설정하지 않습니다.
    if (!isDev) {
        this.load.crossOrigin = 'anonymous';
    }

    const baseURL = isDev ? '/assets-proxy/games/fried/' : 'https://assets.armiicraft.com/games/fried/';

    // [해결] setBaseURL을 사용하지 않고 직접 모든 경로를 관리하여 중복 접두사 문제를 방지합니다.
    // [CORS 대응] 캐싱 문제를 방지하기 위해 중앙 관리되는 버전 파라미터를 추가합니다.
    const getPath = (relPath) => baseURL + relPath + '?v=' + (typeof VERSION !== 'undefined' ? VERSION : "1.1");
    window.__GET_PATH__ = getPath; // 전역에서도 사용 가능하게

    createLoadingScreen(this, 'friedRice');

    this.load.image('background', getPath('assets/background.webp'));
    this.load.image('gas_stove', getPath('assets/gas_stove.webp'));
    this.load.image('table', getPath('assets/table.webp'));
    this.load.image('trash_btn', getPath('assets/ui/delete_btn.webp'));
    this.load.image('wok_top', getPath('assets/wok_top.webp'));
    this.load.image('cook_btn', getPath('assets/ui/cook_btn.webp'));
    this.load.image('lock_plate', getPath('assets/ui/lock.webp'));
    this.load.image('badge_new', getPath('assets/ui/badge_new.webp'));
    this.load.image('recipe_btn', getPath('assets/ui/recipe_btn.webp'));
    this.load.image('skin_btn', getPath('assets/ui/skin_btn.webp'));
    this.load.image('UI_bottom', getPath('assets/ui/UI_bottom.webp'));
    this.load.image('UI_box', getPath('assets/ui/UI_box.webp'));
    this.load.image('icon_lock', getPath('assets/ui/icon_lock.webp'));
    this.load.image('UI_Lv_bar_01', getPath('assets/ui/UI_Lv_bar_01.webp'));
    this.load.image('UI_Lv_bar_02', getPath('assets/ui/UI_Lv_bar_02.webp'));

    //spine
    this.load.spine('chief', getPath('export/master.json'), getPath('export/master.atlas'), true);
    this.load.spine('frypan', getPath('export/frypan.json'), getPath('export/frypan.atlas'), true);

    //audio
    this.load.audio('bgm', getPath('assets/audio/fried30.mp3'));

    // 12종 재료 자동 로드
    Object.keys(INGREDIENT_DATA).forEach(key => {
        this.load.image(`plate_${key}`, getPath(`assets/plate/plate_${key}.webp`));
        this.load.image(`ing_${key}`, getPath(`assets/ing/${key}.webp`));
    });

    // 102종 결과 이미지 로드
    const _themes = ['meat', 'sea', 'veg', 'extra'];
    const _tiers = ['t1', 't2', 't3'];
    const _ingredients = Object.keys(INGREDIENT_DATA);

    // 1. 시그니처(Pure) 36종
    _ingredients.forEach(ing => {
        _tiers.forEach(tr => {
            this.load.image(`res_pure_${ing}_${tr}`, getPath(`assets/recipe/pure_${ing}_${tr}.webp`));
        });
    });

    // 2. 슈퍼(Super) 12종
    _ingredients.forEach(ing => {
        this.load.image(`res_super_${ing}`, getPath(`assets/recipe/super_${ing}.webp`));
    });

    // 3. 더블 믹스(Mix) 54종
    for (let i = 0; i < _themes.length; i++) {
        for (let j = i + 1; j < _themes.length; j++) {
            _tiers.forEach(tr => {
                [1, 2, 3].forEach(v => {
                    const mixKey = `mix_${_themes[i]}_${_themes[j]}_${tr}_v${v}`;
                    this.load.image(`res_${mixKey}`, getPath(`assets/recipe/${mixKey}.webp`));
                });
            });
        }
    }

    this.load.once('complete', () => {
        const font = new FontFace('CookieRun', `url(${getPath('assets/font/CookieRun%20Regular.ttf')})`);
        font.load().then(f => {
            document.fonts.add(f);
        }).catch(err => {
            console.warn("Font loading failed, falling back to system fonts:", err);
        });
    });
}

function create() {
    document.fonts.load('20px CookieRun').then(() => {
        _create.call(this);
    }).catch(err => {
        console.warn("document.fonts.load failed, starting game anyway:", err);
        _create.call(this);
    });
}


function _create() {
    this.stats = StatsManager.get() || { lvl: 1, exp: 0, maxExp: 100 };
    this.selectedIngredients = [];
    this.selectedIngredientsNames = [];
    this.isCooking = false;
    this.isResetting = false;

    this.collectionIcons = [];
    this.ingredientPlates = {};

    this.add.image(270, 480, 'background').setDepth(0);
    this.add.image(430, 440, 'gas_stove').setDepth(1);
    this.chief = this.add.spine(170, 590, 'chief', 'Idle', true);
    this.chief.setDepth(2);
    this.chief.setMix('Idle', 'fried', 0.2);
    this.chief.setMix('fried', 'Idle', 0.2);
    this.add.image(270, 740, 'table').setDepth(3);

    // ── UI_bottom (depth 4) ──────────────────────────────────────────
    this.add.image(270, 920, 'UI_bottom').setDepth(4);

    // ── UI_box 3개: trash / recipe / skin (depth 5) ──────────────────
    const BOX_Y = 920;
    const BOX_POSITIONS = [70, 190, 310];

    BOX_POSITIONS.forEach(x => {
        this.add.image(x, BOX_Y, 'UI_box').setDepth(5);
    });

    // ── 레벨 텍스트 ──────────────────────────────────────────────────
    this.lvlText = this.add.text(400, 10, `${UI_LANG[userLang].chef_lvl}${this.stats.lvl}`, {
        fontFamily: 'CookieRun', fontSize: '24px', fill: '#ffffff', stroke: '#000', strokeThickness: 4
    }).setDepth(10);

    // ── 경험치 바 ────────────────────────────────────────────────────
    const BAR_X = 300;
    const BAR_Y = 60;
    const BAR_PADDING = 6;
    const BAR_WIDTH = 200;

    this.expBarBg = this.add.image(BAR_X, BAR_Y, 'UI_Lv_bar_01')
        .setOrigin(0, 0.5)
        .setDepth(10);

    const initialWidth = Math.max(1, (this.stats.exp / this.stats.maxExp) * BAR_WIDTH);

    this.expBarFill = this.add.image(BAR_X + BAR_PADDING, BAR_Y, 'UI_Lv_bar_02')
        .setOrigin(0, 0.5)
        .setDepth(11)
        .setCrop(0, 0, initialWidth, 9999);

    this._barCropWidth = initialWidth;

    // ── 버튼 배치 ────────────────────────────────────────────────────
    const trashBtn = this.add.image(BOX_POSITIONS[0], BOX_Y, 'trash_btn')
        .setInteractive()
        .setDepth(6);
    trashBtn.on('pointerdown', () => resetWok.call(this));

    this.recipeBtn = this.add.image(BOX_POSITIONS[1], BOX_Y, 'recipe_btn')
        .setInteractive()
        .setDepth(6);

    this.add.image(BOX_POSITIONS[2], BOX_Y, 'skin_btn')
        .setInteractive()
        .setDepth(6);

    this.cookStartBtn = this.add.image(450, BOX_Y - 15, 'cook_btn')
        .setInteractive()
        .setVisible(false)
        .setDepth(6);
    this.cookStartBtn.on('pointerdown', () => openCookPopup.call(this));

    // ── recipe badge & 이벤트 ────────────────────────────────────────
    this.recipeBadge = this.add.image(
        BOX_POSITIONS[1] + 35, BOX_Y - 35,
        'badge_new'
    ).setScale(0.25).setDepth(7).setVisible(false);

    const savedCount = CollectionManager.getSavedRecipes().length;
    const seenCount = CollectionManager.getSeenRecipes().length;
    if (savedCount > seenCount) {
        this.recipeBadge.setVisible(true);
    }

    this.recipeBtn.on('pointerdown', () => {
        if (this.recipeBadge) this.recipeBadge.setVisible(false);
        updateCollectionUI.call(this);
        this.collectionPopup.setVisible(true);
        if (this.collectionTabButtons) this.collectionTabButtons.forEach(b => b.setVisible(true));
    });

    // ── 재료 배치 및 해금 ────────────────────────────────────────────
    Object.keys(INGREDIENT_DATA).forEach((key, index) => {
        const col = index % 4;
        const row = Math.floor(index / 4);
        const x = 75 + (col * 130);
        const y = 590 + (row * 110);
        const plateContainer = this.add.container(x, y).setDepth(5);
        const isLocked = INGREDIENT_DATA[key].lvl > this.stats.lvl;
        const plate = this.add.image(0, 0, `plate_${key}`).setScale(0.3).setDepth(4);
        plateContainer.add(plate);
        let lockIcon = null;
        let levelLabel = null;
        if (isLocked) {
            plate.setAlpha(0.5).setTint(0x444444);
            lockIcon = this.add.image(0, -5, 'lock_plate').setScale(0.26).setDepth(5);
            levelLabel = this.add.text(0, 0, `Lv.${INGREDIENT_DATA[key].lvl}`, {
                fontFamily: 'CookieRun', fontSize: '20px', fill: '#ff0000'
            }).setOrigin(0.5).setDepth(5);
            plateContainer.add([lockIcon, levelLabel]);
        } else {
            plate.setInteractive().on('pointerdown', () => flyToWok.call(this, key, x, y));
        }
        this.ingredientPlates[key] = {
            container: plateContainer,
            plate: plate,
            lock: lockIcon,
            text: levelLabel,
            data: INGREDIENT_DATA[key]
        };
    });

    // ── 재료 카운트 UI ───────────────────────────────────────────────
    this.ingCountBg = this.add.rectangle(0, 0, 120, 40, 0x000000, 0.6).setDepth(4);
    this.ingCountText = this.add.text(0, 0, "0 / 5", {
        fontFamily: 'CookieRun', fontSize: '24px', fill: '#ffffff'
    }).setOrigin(0.5).setDepth(4);

    this.ingCountContainer = this.add.container(420, 100, [this.ingCountBg, this.ingCountText])
        .setVisible(false)
        .setDepth(4);

    // ── 팝업 셋업 ────────────────────────────────────────────────────
    setupCollection.call(this);
    setupPopups.call(this);

    this.bgm = this.sound.add('bgm', { loop: true, volume: 0.5 });
    this.bgm.play();
}

function calculateFinalRecipe() {
    const ingredients = this.selectedIngredientsNames;
    if (ingredients.length === 0) return null;

    let themeScores = { meat: 0, sea: 0, veg: 0, extra: 0 };
    let counts = {};
    let maxPower = 0;
    let representativeIng = ingredients[0];

    ingredients.forEach(name => {
        counts[name] = (counts[name] || 0) + 1;
        const data = INGREDIENT_DATA[name];
        themeScores[data.theme] += data.score;

        if (data.score > maxPower) {
            maxPower = data.score;
            representativeIng = name;
        } else if (data.score === maxPower) {
            if (counts[name] > counts[representativeIng]) representativeIng = name;
        }
    });

    const sortedThemes = Object.keys(themeScores).filter(t => themeScores[t] > 0).sort((a, b) => themeScores[b] - themeScores[a]);
    const topTheme = sortedThemes[0];
    const baseScore = INGREDIENT_DATA[representativeIng].score;
    const currentThemeScore = themeScores[topTheme];
    const multiplier = currentThemeScore / baseScore;

    const recipeTier = baseScore >= 8 ? "t3" : (baseScore >= 3 ? "t2" : "t1");
    const recipeVersion = multiplier >= 3.5 ? 3 : (multiplier >= 2.3 ? 2 : 1);

    let recipeId = "";
    const mixThreshold = (recipeTier === "t3") ? 25 : 10;

    if (ingredients.length === 5 && counts[representativeIng] === 5) {
        recipeId = `super_${representativeIng}`;
    }
    else if (sortedThemes.length > 1 && (themeScores[topTheme] - themeScores[sortedThemes[1]] <= mixThreshold)) {
        const pair = [sortedThemes[0], sortedThemes[1]];
        // 믹스 레시피는 재료 품질(recipeTier)과 양(recipeVersion)을 모두 고려
        recipeId = `mix_${pair[0]}_${pair[1]}_${recipeTier}_v${recipeVersion}`;
    }
    else {
        // 1~2개: t1, 3개: t2, 4개: t3 (5개는 위에서 super로 처리됨)
        const pureTier = `t${recipeVersion}`;
        recipeId = `pure_${representativeIng}_${pureTier}`;
    }

    const recipeName = RECIPE_LANG[userLang][recipeId] || UI_LANG[userLang].unknown_recipe;
    return { id: recipeId, name: recipeName };
}

function openCookPopup() {
    if (this.isCooking) return;
    // chief: Idle → fried (한 번만, 완료 후 Idle 복귀)
    if (this.chief) this.chief.play('fried', true);
    this.cookStartBtn.setVisible(false);
    this.cookOverlay.off('pointerdown'); // 이전 게임에서 남은 리스너 초기화
    this.cookPopup.setVisible(true);
    // frypan spine 리셋 — 이전 fried 상태에서 멈춰있을 수 있으므로 ready로 초기화
    if (this.topWok) {
        this.topWok.off('animationcomplete');
        this.topWok.play('ready', true);
    }
    this.isCooking = true;
    this.cookCount = 0;
    this.successCount = 0;
    this.perfectCount = 0;
    if (this.starGroup) {
        this.starGroup.forEach(star => {
            star.setAlpha(0.3).setScale(1).clearTint();
        });
    }
    this.time.delayedCall(500, () => startTimingLoop.call(this));
}

function startTimingLoop() {
    if (this.cookCount >= 3) {
        this.isCooking = false;
        // chief: fried 종료 후 Idle 복귀
        if (this.chief) this.chief.play('Idle', true);
        const recipe = calculateFinalRecipe.call(this);
        const { stats, earned, leveledUp } = StatsManager.addExp(this.successCount);
        recipe.isNew = CollectionManager.addRecipe(recipe.id);

        this.time.delayedCall(1000, () => {
            this.cookPopup.setVisible(false);
            resetWok.call(this);
            showFinalResult.call(this, recipe, earned, leveledUp, this.successCount, this.perfectCount);
        });
        return;
    }

    this.timingRing.setVisible(true).setScale(2).setAlpha(1).setStrokeStyle(6, 0xff0000);
    this.isHit = false;

    const currentStar = this.starGroup[this.cookCount];
    let currentTimingState = 'MISS';

    this.activeTween = this.tweens.add({
        targets: this.timingRing, scale: 0.5, alpha: 0, duration: 1500,
        onUpdate: (t, target) => {
            const s = target.scale;
            if (s >= 0.93 && s <= 1.07) {
                target.setStrokeStyle(10, 0x00ffff);
                currentTimingState = 'PERFECT';
            } else if (s >= 0.8 && s <= 1.3) {
                target.setStrokeStyle(8, 0x00ff00);
                currentTimingState = 'NICE';
            } else {
                target.setStrokeStyle(6, 0xff0000);
                currentTimingState = 'MISS';
            }
        },
        onComplete: () => {
            if (!this.isHit) {
                this.isHit = true; // 잔여 overlay 리스너 차단
                this.cookOverlay.off('pointerdown'); // 누적 리스너 제거
                if (currentStar) {
                    currentStar.setTint(0xff0000).setAlpha(1);
                    this.tweens.add({ targets: currentStar, scale: 0.6, duration: 150, yoyo: true });
                }
                this.cameras.main.shake(150, 0.01);
                nextTurn.call(this);
            }
        }
    });

    // once 대신 on + 내부에서 즉시 off — 이전 턴 잔여 리스너 중복 발화 방지
    const onTap = () => {
        if (this.isHit || !this.isCooking) return;
        this.isHit = true;
        this.cookOverlay.off('pointerdown', onTap); // 즉시 제거

        const isPerfect = (currentTimingState === 'PERFECT');
        const isNice = (currentTimingState === 'NICE' || currentTimingState === 'PERFECT');

        // 터치 시 frypan: fried 한 번 재생 → complete 후 ready 루프 복귀
        if (this.topWok) {
            this.topWok.off('animationcomplete'); // 혹시 남은 리스너 정리
            this.topWok.play('fried', false);
            this.topWok.once('animationcomplete', () => {
                this.topWok.play('ready', true);
            });
        }

        if (isNice) {
            this.successCount++;
            if (isPerfect) this.perfectCount++;

            this.cameras.main.flash(isPerfect ? 250 : 150, 255, 255, 255);
            this.cameras.main.shake(100, isPerfect ? 0.008 : 0.005);

            const hitTextStr = isPerfect ? "EXCELLENT!" : "NICE!";
            const hitColor = isPerfect ? "#00ffff" : "#00ff00";

            const hitText = this.add.text(0, -100, hitTextStr, {
                fontFamily: 'CookieRun',
                fontSize: isPerfect ? '65px' : '45px',
                fill: hitColor, stroke: '#ffffff', strokeThickness: 6
            }).setOrigin(0.5).setDepth(110);

            this.cookPopup.add(hitText);

            this.tweens.add({
                targets: hitText,
                y: -150, alpha: 0, scale: 1.5, duration: 500, ease: 'Power2',
                onComplete: () => hitText.destroy()
            });

            if (currentStar) {
                if (isPerfect) currentStar.setTint(0x00ffff);
                else if (isNice) currentStar.setTint(0x00ff00);
                currentStar.setAlpha(1);
                this.tweens.add({
                    targets: currentStar,
                    scale: 1.6, duration: 200, yoyo: true, ease: 'Back.easeOut'
                });
            }
        } else {
            this.cameras.main.shake(150, 0.01);
            const missText = this.add.text(0, -100, "MISS", {
                fontFamily: 'CookieRun', fontSize: '50px',
                fill: '#ff0000', stroke: '#ffffff', strokeThickness: 6
            }).setOrigin(0.5).setDepth(110);

            this.cookPopup.add(missText);

            this.tweens.add({
                targets: missText,
                y: -130, alpha: 0, scale: 1.2, duration: 400, ease: 'Power2',
                onComplete: () => missText.destroy()
            });

            if (currentStar) {
                currentStar.setTint(0xff0000);
                currentStar.setAlpha(1);
                this.tweens.add({
                    targets: currentStar,
                    scale: 0.6,
                    duration: 150,
                    yoyo: true,
                    ease: 'Power2'
                });
            }
        }

        this.timingRing.setVisible(false);
        this.activeTween.stop();
        nextTurn.call(this);
    };
    this.cookOverlay.on('pointerdown', onTap);
}

function nextTurn() {
    this.cookCount++;
    this.time.delayedCall(500, () => startTimingLoop.call(this));
}

function showFinalResult(recipe, earned, leveledUp, successCount, perfectCount) {
    const stats = StatsManager.get();
    console.log('=== showFinalResult ===');
    console.log('leveledUp:', leveledUp);
    console.log('earned:', earned);
    console.log('successCount:', successCount);
    console.log('stats.lvl:', stats.lvl);
    console.log('stats.exp:', stats.exp);
    console.log('stats.maxExp:', stats.maxExp);
    console.log('_barCropWidth before:', this._barCropWidth);
    const key = this.textures.exists(`res_${recipe.id}`) ? `res_${recipe.id}` : `res_pure_${recipe.id.split('_')[1]}_t1`;
    this.resultImage.setTexture(key);
    this.resultNameText.setText(recipe.name);
    this.newBadge.setVisible(recipe.isNew);

    this.resultPopup.setVisible(true).setAlpha(0);
    this.tweens.add({ targets: this.resultPopup, alpha: 1, duration: 500 });

    const perfectText = this.add.text(0, -375, `EXCELLENT: 0`, {
        fontFamily: 'CookieRun', fontSize: '38px', fill: '#00ffff', stroke: '#000', strokeThickness: 4
    }).setOrigin(0.5).setDepth(101);

    const niceText = this.add.text(0, -325, `NICE: 0`, {
        fontFamily: 'CookieRun', fontSize: '38px', fill: '#00ff00', stroke: '#000', strokeThickness: 4
    }).setOrigin(0.5).setDepth(101);

    this.resultPopup.add([perfectText, niceText]);

    let curPerfect = 0;
    let curNice = 0;
    let totalCount = 0;

    const scoreEvent = this.time.addEvent({
        delay: 150,
        repeat: successCount,
        callback: () => {
            if (totalCount < successCount) {
                totalCount++;
                if (curPerfect < perfectCount) {
                    curPerfect++;
                    if (perfectText && perfectText.active) {
                        perfectText.setText(`EXCELLENT: ${curPerfect}`);
                        this.tweens.add({ targets: perfectText, scale: 1.3, duration: 50, yoyo: true });
                    }
                } else {
                    curNice++;
                    if (niceText && niceText.active) {
                        niceText.setText(`NICE: ${curNice}`);
                        this.tweens.add({ targets: niceText, scale: 1.3, duration: 50, yoyo: true });
                    }
                }
            }
        }
    });

    this.expBarBg.setDepth(110);
    this.expBarFill.setDepth(111);
    this.lvlText.setDepth(111);

    const BAR_WIDTH = 200;

    // 레벨업이면: addExp 전 exp를 역산해서 시작폭 계산
    // 레벨업 아니면: 현재 exp 기준 시작폭
    const prevMaxExp = leveledUp ? (stats.lvl - 1) * 50 : stats.maxExp;
    const prevExp = leveledUp ? prevMaxExp : stats.exp - (stats.exp); // 레벨업 전 exp는 알 수 없으므로 0에서 시작
    const startWidth = leveledUp ? 0 : Math.max(1, ((stats.exp - (successCount * 10 + 5)) / stats.maxExp) * BAR_WIDTH);
    const targetWidth = leveledUp ? BAR_WIDTH : Math.max(1, (stats.exp / stats.maxExp) * BAR_WIDTH);

    // tween 시작 전 현재값 명시적 고정
    this.tweens.killTweensOf(this);
    this._barCropWidth = Math.max(1, startWidth);
    this.expBarFill.setCrop(0, 0, this._barCropWidth, 9999);

    const barObj = { width: this._barCropWidth };
    this.tweens.add({
        targets: barObj,
        width: targetWidth,
        duration: 1000,
        ease: 'Cubic.easeOut',
        delay: 500,
        onUpdate: () => {
            this._barCropWidth = barObj.width;
            this.expBarFill.setCrop(0, 0, barObj.width, 9999);
        },
        onComplete: () => {
            if (leveledUp) {
                this.tweens.killTweensOf(this);
                this._barCropWidth = BAR_WIDTH;
                this.expBarFill.setCrop(0, 0, BAR_WIDTH, 9999);

                const numberOfFireworks = Phaser.Math.Between(15, 25);
                for (let i = 0; i < numberOfFireworks; i++) {
                    this.time.delayedCall(Phaser.Math.Between(0, 1200), () => {
                        const fx = Phaser.Math.Between(50, 490);
                        const fy = 960;
                        const targetY = Phaser.Math.Between(100, 600);

                        const rocket = this.add.circle(fx, fy, 4, 0xffffff).setDepth(121);

                        this.tweens.add({
                            targets: rocket,
                            y: targetY,
                            duration: Phaser.Math.Between(600, 900),
                            ease: 'Sine.easeOut',
                            onComplete: () => {
                                const color = Phaser.Display.Color.RandomRGB().color;
                                for (let j = 0; j < 20; j++) {
                                    const particle = this.add.circle(rocket.x, rocket.y, 3, color).setDepth(121);
                                    const angle = (Math.PI * 2 / 15) * j;
                                    const dist = Phaser.Math.Between(60, 120);

                                    this.tweens.add({
                                        targets: particle,
                                        x: rocket.x + Math.cos(angle) * dist,
                                        y: rocket.y + Math.sin(angle) * dist,
                                        alpha: 0,
                                        scale: 0.2,
                                        duration: 800,
                                        ease: 'Power2',
                                        onComplete: () => particle.destroy()
                                    });
                                }
                                rocket.destroy();
                            }
                        });
                    });
                }

                const lvUpText = this.add.text(270, 480, UI_LANG[userLang].level_up, {
                    fontFamily: 'CookieRun', fontSize: '70px', fill: '#f1c40f', stroke: '#000', strokeThickness: 12
                }).setOrigin(0.5).setDepth(130).setScale(0);

                this.tweens.add({
                    targets: lvUpText,
                    scale: 1.1,
                    duration: 400,
                    ease: 'Back.easeOut',
                    onComplete: () => {
                        this.cameras.main.shake(150, 0.015);
                        this.time.delayedCall(1200, () => {
                            this.tweens.add({ targets: lvUpText, alpha: 0, scale: 2, duration: 400, onComplete: () => lvUpText.destroy() });
                        });
                    }
                });

                // 레벨 텍스트 갱신 후 바를 0에서 새 exp까지 채우기
                this.time.delayedCall(500, () => {
                    this.lvlText.setText(`${UI_LANG[userLang].chef_lvl}${stats.lvl}`);
                    this._barCropWidth = 0;
                    this.expBarFill.setCrop(0, 0, 0, 9999);
                    const finalWidth = Math.max(1, (stats.exp / stats.maxExp) * BAR_WIDTH);
                    const barObj2 = { width: 0 };
                    this.tweens.add({
                        targets: barObj2,
                        width: finalWidth,
                        duration: 500,
                        ease: 'Cubic.easeOut',
                        onUpdate: () => {
                            this._barCropWidth = barObj2.width;
                            this.expBarFill.setCrop(0, 0, barObj2.width, 9999);
                        }
                    });
                });
            }
        }
    });

    this.resultOverlay.once('pointerdown', () => {
        scoreEvent.remove(false);
        perfectText.destroy();
        niceText.destroy();
        this.resultPopup.setVisible(false);
        this.expBarBg.setDepth(10);
        this.expBarFill.setDepth(11);
        this.lvlText.setDepth(10);

        if (leveledUp) {
            showUnlockPopup.call(this);
        }
    });
}

function flyToWok(name, x, y) {
    if (this.isResetting) return;
    const BASE_X = 420;
    const BASE_Y = 100;

    this.tweens.killTweensOf(this.ingCountContainer);
    this.ingCountContainer.setPosition(BASE_X, BASE_Y).setScale(1);

    if (this.selectedIngredientsNames.length >= 5) {
        this.tweens.add({
            targets: this.ingCountContainer,
            x: BASE_X + 10,
            yoyo: true,
            repeat: 2,
            duration: 50,
            onComplete: () => { this.ingCountContainer.x = BASE_X; }
        });
        return;
    }
    this.selectedIngredientsNames.push(name);
    const currentCount = this.selectedIngredientsNames.length;

    if (this.chief && this.chief.getCurrentAnimation()?.name !== 'fried') {
        this.chief.play('fried', true);
    }

    this.ingCountContainer.setVisible(true);
    this.ingCountText.setText(`${currentCount} / 5`);

    if (currentCount === 5) {
        this.ingCountText.setColor('#ff4444');
        this.ingCountBg.setFillStyle(0x330000, 0.8);
    } else {
        this.ingCountText.setColor('#ffffff');
        this.ingCountBg.setFillStyle(0x000000, 0.6);
    }

    this.tweens.add({
        targets: this.ingCountContainer,
        y: BASE_Y - 35,
        scale: 1.15,
        yoyo: true,
        duration: 120,
        ease: 'Sine.easeOut',
        onComplete: () => {
            this.ingCountContainer.setPosition(BASE_X, BASE_Y).setScale(1);
        }
    });

    const ing = this.add.image(x, y, `ing_${name}`).setDepth(5);
    this.selectedIngredients.push(ing);

    const targetX = 280 + (Math.random() * 60 + 70);
    const targetY = 300 + (Math.random() * 40 + 30);
    const peakY = targetY - 150;

    // X축 + 회전 + 축소
    this.tweens.add({
        targets: ing,
        x: targetX,
        scale: 0.2,
        angle: Phaser.Math.Between(-360, 360),
        duration: 600,
        ease: 'Linear'
    });

    // Y축 포물선
    this.tweens.add({
        targets: ing,
        y: peakY,
        duration: 300,
        ease: 'Sine.easeOut',
        onComplete: () => {
            this.tweens.add({
                targets: ing,
                y: targetY,
                duration: 300,
                ease: 'Sine.easeIn',
                onComplete: () => {
                    // targetY 도착 후 페이드아웃하며 사라짐
                    this.tweens.add({
                        targets: ing,
                        alpha: 0,
                        scale: 0,
                        duration: 200,
                        ease: 'Power2',
                        onComplete: () => {
                            ing.destroy();

                            // ingCountContainer 아래에 작은 아이콘 추가
                            if (!this.ingSlotIcons) this.ingSlotIcons = [];
                            const slotIndex = this.ingSlotIcons.length;
                            const ICON_SIZE = 28, ICON_GAP = 6;
                            const startX = -(5 * ICON_SIZE + 4 * ICON_GAP) / 2 + ICON_SIZE / 2;
                            const icon = this.add.image(
                                startX + slotIndex * (ICON_SIZE + ICON_GAP), 36, `ing_${name}`
                            ).setScale(0).setDepth(5);
                            this.ingCountContainer.add(icon);
                            this.ingSlotIcons.push(icon);
                            this.tweens.add({ targets: icon, scale: 0.18, duration: 200, ease: 'Back.easeOut' });

                            if (this.selectedIngredientsNames.length > 0) {
                                this.cookStartBtn.setVisible(true);
                            }
                        }
                    });
                }
            });
        }
    });
}

function resetWok() {
    this.isResetting = true;
    if (this.chief) this.chief.play('Idle', true);
    const toDestroy = [...this.selectedIngredients];
    this.selectedIngredients = [];
    this.selectedIngredientsNames = [];
    this.cookStartBtn.setVisible(false);

    this.ingCountText.setText("0 / 5").setColor('#ffffff');
    this.ingCountBg.setFillStyle(0x000000, 0.6);
    this.ingCountContainer.setVisible(false).setScale(1);

    // 작은 아이콘 슬롯 정리
    if (this.ingSlotIcons) {
        this.ingSlotIcons.forEach(icon => icon.destroy());
        this.ingSlotIcons = [];
    }

    // ing는 날아가면서 자동 destroy되지만, 트윈 도중 리셋되면 남아있을 수 있으므로 강제 정리
    let remaining = toDestroy.length;
    if (remaining === 0) {
        this.isResetting = false;
        return;
    }
    toDestroy.forEach(ing => {
        this.tweens.killTweensOf(ing);
        if (ing.active) {
            this.tweens.add({
                targets: ing, alpha: 0, duration: 200,
                onComplete: () => {
                    ing.destroy();
                    remaining--;
                    if (remaining === 0) this.isResetting = false;
                }
            });
        } else {
            remaining--;
            if (remaining === 0) this.isResetting = false;
        }
    });
}

function setupPopups() {
    this.cookPopup = this.add.container(270, 480).setDepth(99).setVisible(false);
    this.cookOverlay = this.add.rectangle(0, 0, 540, 960, 0x000000, 0.7).setInteractive();

    // frypan spine (topWok 이미지 대체) — ready 루프 대기
    this.topWok = this.add.spine(0, 270, 'frypan', 'ready', true);
    this.topWok.setMix('ready', 'fried', 0.15);
    this.topWok.setMix('fried', 'ready', 0.15);

    this.timingRing = this.add.circle(0, -50, 150).setStrokeStyle(5, 0xffffff).setVisible(false);
    this.cookPopup.add([this.cookOverlay, this.topWok, this.timingRing]);

    this.starGroup = [];
    for (let i = 0; i < 3; i++) {
        const star = this.add.text(-70 + (i * 70), -350, '🤍', {
            fontSize: '50px',
            padding: { top: 10, bottom: 10 },
        }).setOrigin(0.5).setAlpha(0.3);

        this.starGroup.push(star);
        this.cookPopup.add(star);
    }
    this.resultPopup = this.add.container(270, 480).setDepth(100).setVisible(false);
    this.resultOverlay = this.add.rectangle(0, 0, 540, 960, 0x000000, 0.85).setInteractive();
    this.newBadge = this.add.image(120, -225, 'badge_new').setVisible(false).setScale(0.3);
    this.resultPopup.add([this.resultOverlay, this.resultImage = this.add.image(0, -25, ''), this.resultNameText = this.add.text(0, 325, '', { fontFamily: 'CookieRun', fontSize: '40px' }).setOrigin(0.5), this.newBadge]);
}

// 재료 이름 표시용 (언어별)
const ING_LABEL = {
    ko: { egg: '계란', pork: '돼지고기', beef: '소고기', clam: '조개', shrimp: '새우', lobster: '랍스터', greenOnion: '대파', broccoli: '브로콜리', kimchi: '김치', corn: '옥수수', pineapple: '파인애플', truffle: '트러플' },
    en: { egg: 'egg', pork: 'pork', beef: 'beef', clam: 'clam', shrimp: 'shrimp', lobster: 'lobster', greenOnion: 'green onion', broccoli: 'broccoli', kimchi: 'kimchi', corn: 'corn', pineapple: 'pineapple', truffle: 'truffle' },
    ja: { egg: '玉子', pork: '豚肉', beef: '牛肉', clam: 'あさり', shrimp: '海老', lobster: 'ロブスター', greenOnion: '青ねぎ', broccoli: 'ブロッコリー', kimchi: 'キムチ', corn: 'コーン', pineapple: 'パイン', truffle: 'トリュフ' },
};

const THEME_TIER_ING = {
    meat: { t1: 'egg', t2: 'pork', t3: 'beef' },
    sea: { t1: 'clam', t2: 'shrimp', t3: 'lobster' },
    veg: { t1: 'greenOnion', t2: 'broccoli', t3: 'kimchi' },
    extra: { t1: 'corn', t2: 'pineapple', t3: 'truffle' },
};

const AMT_LABEL = {
    ko: ['조금', '적당히', '꽤 많이', '아주 많이'],
    en: ['a little', 'some', 'quite a bit of', 'a lot of'],
    ja: ['少し', 'ほどほど', 'かなり', 'たっぷり'],
};

function getIngAmt(amtIndex) {
    const lang = AMT_LABEL[userLang] || AMT_LABEL['ko'];
    return lang[amtIndex];
}

function getIngName(key) {
    const labels = ING_LABEL[userLang] || ING_LABEL['ko'];
    return labels[key] || key;
}

function parseRecipeIngHints(id) {
    const hints = [];
    if (id.startsWith('super_')) {
        const ing = id.replace('super_', '');
        hints.push({ name: getIngName(ing), amt: getIngAmt(3) });

    } else if (id.startsWith('pure_')) {
        const parts = id.split('_');
        const ing = parts[1];
        const tier = parts[2];
        const mainAmt = tier === 't3' ? 3 : tier === 't2' ? 2 : 1;
        hints.push({ name: getIngName(ing), amt: getIngAmt(mainAmt) });
        hints.push({ name: UI_LANG[userLang].something_add, amt: getIngAmt(0) });

    } else if (id.startsWith('mix_')) {
        const parts = id.split('_');
        const theme1 = parts[1];
        const theme2 = parts[2];
        const tier = parts[3];
        const version = parseInt(parts[4].replace('v', ''));

        const ing1 = (THEME_TIER_ING[theme1] || {})[tier] || theme1;
        const ing2 = (THEME_TIER_ING[theme2] || {})[tier] || theme2;

        const mainAmt = version === 3 ? 2 : version === 2 ? 1 : 0;
        const subAmt = version === 3 ? 0 : version === 2 ? 0 : 1;

        hints.push({ name: getIngName(ing1), amt: getIngAmt(mainAmt) });
        hints.push({ name: getIngName(ing2), amt: getIngAmt(subAmt) });
    }
    return hints;
}

function getTierStars(id) {
    if (id.startsWith('super_')) return '★★★★';
    if (id.includes('_t3')) return '★★★';
    if (id.includes('_t2')) return '★★';
    return '★';
}

function showDetailPopup(id, isUnlocked) {
    if (this.detailPopup) this.detailPopup.setVisible(false);

    const overlay = this.add.rectangle(270, 480, 540, 960, 0x000000, 0.6)
        .setDepth(300)
        .setInteractive();

    const card = this.add.rectangle(270, 480, 360, 500, 0x1a1a2e, 1)
        .setStrokeStyle(3, isUnlocked ? 0xf1c40f : 0x666666)
        .setDepth(301);

    const cardItems = [];
    const BASE_Y = 480;

    if (isUnlocked) {
        const textureKey = this.textures.exists(`res_${id}`) ? `res_${id}` : 'res_pure_egg_t1';
        const bigImg = this.add.image(270, BASE_Y - 120, textureKey).setScale(0.7).setDepth(302);

        const recipeName = RECIPE_LANG[userLang][id] || id;
        const nameText = this.add.text(270, BASE_Y + 50, recipeName, {
            fontFamily: 'CookieRun', fontSize: '28px', fill: '#f1c40f',
            stroke: '#000', strokeThickness: 4, align: 'center', wordWrap: { width: 320 }
        }).setOrigin(0.5).setDepth(302);

        const stars = getTierStars(id);
        const starText = this.add.text(270, BASE_Y + 100, stars, {
            fontFamily: 'CookieRun', fontSize: '26px', fill: '#f1c40f'
        }).setOrigin(0.5).setDepth(302);

        const ingHints = parseRecipeIngHints(id);
        const hintLines = ingHints.map(h => `${h.name} ${h.amt}`).join('  ·  ');
        const hintText = this.add.text(270, BASE_Y + 150, hintLines, {
            fontFamily: 'CookieRun', fontSize: '20px', fill: '#cccccc',
            align: 'center', wordWrap: { width: 310 }
        }).setOrigin(0.5).setDepth(302);

        cardItems.push(bigImg, nameText, starText, hintText);
    } else {
        const qMark = this.add.text(270, BASE_Y - 70, '?', {
            fontFamily: 'CookieRun', fontSize: '120px', fill: '#888888',
            stroke: '#555', strokeThickness: 5
        }).setOrigin(0.5).setDepth(302);

        const lockedText = this.add.text(270, BASE_Y + 70, UI_LANG[userLang].locked_recipe || UI_LANG[userLang].not_find, {
            fontFamily: 'CookieRun', fontSize: '22px', fill: '#cccccc',
            align: 'center', wordWrap: { width: 300 }
        }).setOrigin(0.5).setDepth(302);

        const stars = getTierStars(id);
        const starText = this.add.text(270, BASE_Y + 115, stars, {
            fontFamily: 'CookieRun', fontSize: '26px', fill: '#888888'
        }).setOrigin(0.5).setDepth(302);

        const ingHints = parseRecipeIngHints(id);
        const hintLines = ingHints.map(h => `${h.name} ${h.amt}`).join('  ·  ');
        const hintText = this.add.text(270, BASE_Y + 165, hintLines, {
            fontFamily: 'CookieRun', fontSize: '19px', fill: '#aaaaaa',
            align: 'center', wordWrap: { width: 300 }
        }).setOrigin(0.5).setDepth(302);

        cardItems.push(qMark, lockedText, starText, hintText);
    }

    const closeAll = () => {
        overlay.destroy();
        card.destroy();
        cardItems.forEach(item => item.destroy());
    };

    overlay.once('pointerdown', closeAll);
    card.setInteractive();
}

function setupCollection() {
    this.collectionPopup = this.add.container(0, 0).setDepth(200).setVisible(false);

    const bg = this.add.rectangle(270, 480, 540, 960, 0x111111, 0.98).setInteractive();

    const header = this.add.container(0, 0).setDepth(201);
    const title = this.add.text(270, 40, UI_LANG[userLang].collection_title, {
        fontFamily: 'CookieRun', fontSize: '36px', fill: '#f1c40f'
    }).setOrigin(0.5);

    const closeBtn = this.add.text(490, 40, "X", {
        fontFamily: 'Arial', fontSize: '40px', fill: '#ffffff', fontWeight: 'bold'
    }).setOrigin(0.5).setInteractive();

    closeBtn.on('pointerdown', () => closeCollection.call(this));

    const saved = CollectionManager.getSavedRecipes();
    const seen = CollectionManager.getSeenRecipes();
    this.progressText = this.add.text(270, 85, `${UI_LANG[userLang].collection_progress}: ${saved.length} / ${COLLECTION_LIST.length}`, {
        fontFamily: 'CookieRun', fontSize: '22px', fill: '#cccccc'
    }).setOrigin(0.5);

    header.add([title, closeBtn, this.progressText]);

    const viewY = 170;
    const viewHeight = 730;
    const scrollContainer = this.add.container(20, viewY);

    const maskShape = this.make.graphics();
    maskShape.fillStyle(0xffffff);
    maskShape.fillRect(20, viewY, 500, viewHeight);
    scrollContainer.setMask(maskShape.createGeometryMask());

    const categoryPositions = {};

    let currentY = 0;
    let colIndex = 0;
    let currentCategory = "";

    const getCategoryName = (id) => {
        if (id.includes('_t1')) return UI_LANG[userLang].tier_1_title;
        if (id.includes('_t2')) return UI_LANG[userLang].tier_2_title;
        if (id.includes('_t3')) return UI_LANG[userLang].tier_3_title;
        if (id.includes('super_')) return UI_LANG[userLang].tier_super_title;
        return UI_LANG[userLang].tier_etc_title;
    };

    COLLECTION_LIST.forEach((id) => {
        const itemCategory = getCategoryName(id);

        if (itemCategory !== currentCategory) {
            if (colIndex > 0) currentY += 120;
            currentCategory = itemCategory;
            colIndex = 0;

            categoryPositions[currentCategory] = currentY;

            const headerText = this.add.text(10, currentY, currentCategory, {
                fontFamily: 'CookieRun', fontSize: '28px', fill: '#f1c40f', stroke: '#000', strokeThickness: 4
            });
            scrollContainer.add(headerText);
            currentY += 60;
        }

        const col = colIndex % 5;
        if (colIndex > 0 && col === 0) currentY += 110;

        const x = 50 + (col * 100);
        const y = currentY + 50;

        const isUnlocked = saved.includes(id);
        const isNew = isUnlocked && !seen.includes(id);

        const slot = this.add.circle(x, y, 45, 0x333333).setStrokeStyle(2, 0x555555);
        const textureKey = this.textures.exists(`res_${id}`) ? `res_${id}` : 'res_pure_egg_t1';
        const icon = this.add.image(x, y, textureKey);
        const badge = this.add.image(x + 30, y - 30, 'badge_new').setScale(0.15).setDepth(202).setVisible(isNew);

        icon.setScale(0.18);
        if (!isUnlocked) icon.setTint(0x000000).setAlpha(0.4);

        slot.setInteractive();
        let pointerDownY = 0;
        slot.on('pointerdown', (p) => { pointerDownY = p.y; });
        slot.on('pointerup', (p) => {
            if (Math.abs(p.y - pointerDownY) < 10) {
                const currentSaved = CollectionManager.getSavedRecipes();
                const unlockedNow = currentSaved.includes(id);
                showDetailPopup.call(this, id, unlockedNow);
            }
        });

        this.collectionIcons.push({ id: id, icon: icon, badge: badge });
        scrollContainer.add([slot, icon, badge]);

        colIndex++;
    });

    if (colIndex > 0) currentY += 120;
    const contentHeight = currentY;
    const maxScroll = Math.max(0, contentHeight - viewHeight);
    const minY = viewY - maxScroll;

    const trackX = 525;
    const trackBg = this.add.rectangle(trackX, viewY + viewHeight / 2, 6, viewHeight, 0x333333).setDepth(201);

    const thumbHeight = Math.max(40, (viewHeight / contentHeight) * viewHeight);
    const scrollThumb = this.add.rectangle(trackX, viewY + thumbHeight / 2, 6, thumbHeight, 0xf1c40f).setDepth(202);

    const updateScrollbar = () => {
        if (maxScroll <= 0) return;
        const scrollRatio = (viewY - scrollContainer.y) / maxScroll;
        const movableRange = viewHeight - thumbHeight;
        scrollThumb.y = viewY + (thumbHeight / 2) + (scrollRatio * movableRange);
    };

    const tabs = [
        { key: UI_LANG[userLang].tier_1_title, label: UI_LANG[userLang].tab_t1 },
        { key: UI_LANG[userLang].tier_2_title, label: UI_LANG[userLang].tab_t2 },
        { key: UI_LANG[userLang].tier_3_title, label: UI_LANG[userLang].tab_t3 },
        { key: UI_LANG[userLang].tier_super_title, label: UI_LANG[userLang].tab_super }
    ];

    tabs.forEach((tab, index) => {
        const btnX = 85 + (index * 123);
        const btnY = 135;

        const btnBg = this.add.rectangle(btnX, btnY, 110, 40, 0x444444)
            .setInteractive()
            .setDepth(210)
            .setVisible(false);

        const btnText = this.add.text(btnX, btnY, tab.label, {
            fontFamily: 'CookieRun', fontSize: '20px', fill: '#ffffff'
        }).setOrigin(0.5).setDepth(211).setVisible(false);

        this.collectionTabButtons = this.collectionTabButtons || [];
        this.collectionTabButtons.push(btnBg, btnText);

        btnBg.on('pointerdown', () => {
            const targetCategoryY = categoryPositions[tab.key];
            if (targetCategoryY !== undefined) {
                const targetScrollY = Phaser.Math.Clamp(viewY - targetCategoryY, minY, viewY);

                btnBg.setFillStyle(0xf1c40f);
                this.time.delayedCall(100, () => btnBg.setFillStyle(0x444444));

                this.tweens.add({
                    targets: scrollContainer,
                    y: targetScrollY,
                    duration: 400,
                    ease: 'Cubic.easeOut',
                    onUpdate: updateScrollbar
                });
            }
        });
    });

    this.input.on('pointermove', (pointer) => {
        if (this.collectionPopup.visible && pointer.isDown) {
            const diffY = pointer.y - pointer.prevPosition.y;
            scrollContainer.y += diffY;
            scrollContainer.y = Phaser.Math.Clamp(scrollContainer.y, minY, viewY);
            updateScrollbar();
        }
    });

    this.collectionPopup.add([bg, header, trackBg, scrollThumb, scrollContainer]);
}

function updateCollectionUI() {
    const saved = CollectionManager.getSavedRecipes();
    const seen = CollectionManager.getSeenRecipes();

    this.collectionIcons.forEach((item) => {
        const isUnlocked = saved.includes(item.id);
        const isActuallyNew = isUnlocked && !seen.includes(item.id);

        if (isUnlocked) {
            item.icon.clearTint().setAlpha(1);
            const textureKey = this.textures.exists(`res_${item.id}`) ? `res_${item.id}` : 'res_pure_egg_t1';
            item.icon.setTexture(textureKey);
            if (item.badge) item.badge.setVisible(isActuallyNew);
        }
    });

    if (this.progressText) {
        this.progressText.setText(`${UI_LANG[userLang].collection_progress}: ${saved.length} / ${COLLECTION_LIST.length}`);
    }
}

function showUnlockPopup(unlockedKeys) {
    const currentLvl = StatsManager.get().lvl;

    const newlyUnlocked = Object.keys(this.ingredientPlates).filter(key => {
        const item = this.ingredientPlates[key];
        return item.lock && currentLvl >= item.data.lvl;
    });

    if (newlyUnlocked.length === 0) return;

    newlyUnlocked.forEach(key => {
        const item = this.ingredientPlates[key];
        this.tweens.add({
            targets: [item.lock, item.text],
            y: '-=20', alpha: 0, scale: 1.5, duration: 500,
            onComplete: () => {
                item.lock.destroy();
                item.text.destroy();
                item.lock = null;
            }
        });
        item.plate.clearTint().setAlpha(1);
        this.tweens.add({
            targets: item.plate,
            scale: 0.55, duration: 200, yoyo: true,
            onComplete: () => {
                item.plate.setInteractive().on('pointerdown', () =>
                    flyToWok.call(this, key, item.container.x, item.container.y)
                );
            }
        });
    });

    let index = 0;
    const showNext = () => {
        if (index >= newlyUnlocked.length) return;
        const key = newlyUnlocked[index];
        const ingData = this.ingredientPlates[key].data;
        index++;

        const overlay = this.add.rectangle(270, 480, 540, 960, 0x000000, 0.7)
            .setDepth(400).setInteractive();

        const card = this.add.rectangle(270, 480, 340, 420, 0x1a1a2e, 1)
            .setStrokeStyle(3, 0xf1c40f).setDepth(401);

        const titleText = this.add.text(270, 330, UI_LANG[userLang].unlock_title, {
            fontFamily: 'CookieRun', fontSize: '30px', fill: '#f1c40f',
            stroke: '#000', strokeThickness: 4
        }).setOrigin(0.5).setDepth(402);

        const ingImg = this.add.image(270, 460, `plate_${key}`)
            .setScale(0).setDepth(402);

        const ingName = this.add.text(270, 570, ingData.name, {
            fontFamily: 'CookieRun', fontSize: '32px', fill: '#ffffff',
            stroke: '#000', strokeThickness: 4
        }).setOrigin(0.5).setDepth(402);

        const subText = this.add.text(270, 620, UI_LANG[userLang].unlock_sub, {
            fontFamily: 'CookieRun', fontSize: '18px', fill: '#888888'
        }).setOrigin(0.5).setDepth(402);

        this.tweens.add({
            targets: ingImg, scale: 0.6,
            duration: 400, ease: 'Back.easeOut'
        });

        const items = [overlay, card, titleText, ingImg, ingName, subText];

        overlay.once('pointerdown', () => {
            items.forEach(i => i.destroy());
            showNext();
        });
    };

    showNext();
}

function checkIngredientUnlock() {
    showUnlockPopup.call(this);
}

function closeCollection() {
    this.collectionPopup.setVisible(false);
    if (this.collectionTabButtons) this.collectionTabButtons.forEach(b => b.setVisible(false));
    CollectionManager.markAllAsSeen();
}