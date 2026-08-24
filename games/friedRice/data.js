// ============================================
// 1. 데이터 정의
// ============================================
export const VERSION = "1.2";

export const INGREDIENT_DATA = {
    egg:        { theme: 'meat',  score: 1,  lvl: 1, name: '계란' },
    clam:       { theme: 'sea',   score: 1,  lvl: 1, name: '조개' },
    greenOnion: { theme: 'veg',   score: 1,  lvl: 1, name: '대파' },
    corn:       { theme: 'extra', score: 1,  lvl: 1, name: '옥수수' },
    pork:       { theme: 'meat',  score: 3,  lvl: 2, name: '돼지고기' },
    shrimp:     { theme: 'sea',   score: 3,  lvl: 3, name: '새우' },
    broccoli:   { theme: 'veg',   score: 3,  lvl: 4, name: '브로콜리' },
    pineapple:  { theme: 'extra', score: 3,  lvl: 5, name: '파인애플' },
    beef:       { theme: 'meat',  score: 8,  lvl: 6, name: '소고기' },
    lobster:    { theme: 'sea',   score: 8,  lvl: 7, name: '랍스터' },
    kimchi:     { theme: 'veg',   score: 8,  lvl: 8, name: '명품 김치' },
    truffle:    { theme: 'extra', score: 8,  lvl: 9, name: '블랙 트러플' }
};

const SAVE_KEY = 'friedGame';

const CoreData = {
    get: () => {
        const raw = localStorage.getItem(SAVE_KEY);
        if (raw) return JSON.parse(raw);
        // 저장된 데이터가 없으면 기본 뼈대 리턴
        return {
            stats: { lvl: 1, exp: 0 },
            collection: [],
            seen: [],
            seenBeforeOpen: []
        };
    },
    set: (data) => {
        localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    }
};
/* 
const STATS_KEY = 'user_stats';
const COLLECTION_KEY = 'friedRice_collection';
const SEEN_KEY = 'seen_recipes';
const SEEN_BEFORE_OPEN_KEY = 'seen_recipes_before_open'; */

// ============================================
// 스탯 관리 (Stats)
// ============================================

export const StatsManager = {
    get() {
        const data = CoreData.get();
        data.stats.maxExp = data.stats.lvl * 50;
        return data.stats;
    },

    addExp(successCount) {
        const data = CoreData.get(); // 전체 데이터 불러오기
        const earned = successCount * 10 + 5;
        data.stats.exp += earned;
        data.stats.maxExp = data.stats.lvl * 50;

        let leveledUp = false;
        if (data.stats.exp >= data.stats.maxExp) {
            data.stats.exp -= data.stats.maxExp;
            data.stats.lvl++;
            leveledUp = true;
        }

        CoreData.set(data); // 전체 데이터 다시 저장
        return { stats: this.get(), earned, leveledUp };
    }
};

// ============================================
// 수집(도감) 관리 (Collection)
// ============================================

export const CollectionManager = {
    getSavedRecipes() { return CoreData.get().collection; },
    getSeenRecipes() { return CoreData.get().seen; },
    getSeenBeforeOpen() { return CoreData.get().seenBeforeOpen; },

    addRecipe(recipeId) {
        const data = CoreData.get();
        if (!data.collection.includes(recipeId)) {
            data.collection.push(recipeId);
            CoreData.set(data); // 저장
            return true;
        }
        return false;
    },

    markAllAsSeen() {
        const data = CoreData.get();
        data.seen = [...data.collection];
        CoreData.set(data); // 저장
    },

    recordBeforeOpen() {
        const data = CoreData.get();
        data.seenBeforeOpen = [...data.collection];
        CoreData.set(data); // 저장
    },

    hasNewRecipes() {
        const data = CoreData.get();
        return data.collection.length > data.seen.length;
    }
};

// ============================================
// 컬렉션 ID 생성
// ============================================

/**
 * 전체 레시피 ID 생성 (Pure 36 + Super 12 + Mix 108 = 156종)
 * @returns {Array<string>} 레시피 ID 배열
 */
export const generateCollectionIds = () => {
    const allIds = [];
    const themes = ['meat', 'sea', 'veg', 'extra'];
    const ingredients = Object.keys(INGREDIENT_DATA);
    const tiers = ['t1', 't2', 't3'];

    // 1. 기존처럼 156종 ID를 모두 생성 (데이터 누락 방지)
    ingredients.forEach(ing => {
        tiers.forEach(t => allIds.push(`pure_${ing}_${t}`));
    });
    ingredients.forEach(ing => allIds.push(`super_${ing}`));
    themes.forEach(themeA => {
        themes.forEach(themeB => {
            if (themeA !== themeB) {
                tiers.forEach(t => {
                    [1, 2, 3].forEach(v => allIds.push(`mix_${themeA}_${themeB}_${t}_v${v}`));
                });
            }
        });
    });

    // 2. [핵심] 티어별로 분류하여 '성장 계단' 순서 만들기
    const t1List = allIds.filter(id => id.includes('_t1')); // 초반 레시피
    const t2List = allIds.filter(id => id.includes('_t2')); // 중반 레시피
    const t3List = allIds.filter(id => id.includes('_t3')); // 후반 럭셔리 레시피
    const superList = allIds.filter(id => id.includes('super_')); // 히든 이스터에그

    // 3. T1 -> T2 -> T3 -> Super 순서로 도감 배열 합치기
    return [...t1List, ...t2List, ...t3List, ...superList];
};

export const COLLECTION_LIST = generateCollectionIds();