export var BASE_URL = "https://assets.armiicraft.com/dollpaper/";
export const VERSION = "20260316";

// 서버 내 카테고리별 폴더 매핑 (사용자 요청 반영: eye, moth, shose 등)
export var categoryPaths = {
    body: "",
    hair_f: "hair_f/",
    hair_b: "hair_b/",
    dress: "dress/",
    acc: "acc/",
    eyes: "eye/",
    mouth: "mouth/",
    shoes: "shoes/",
    hat: "hat/",
    outfit: "" // suit_01 등
};

export const dollParts = {
    canvas: { width: 1280, height: 1811 },
    body: {
        id: "LD_Body",
        src: BASE_URL + "LD_Body.webp?v=1",
        x: 335, y: 317, width: 610, height: 1177, zIndex: 1,
        // [수정] 수트는 바디와 좌표/크기가 다르므로 별도 정의 (정확한 좌표 적용)
        suit: {
            src: BASE_URL + "LD_Body_Suit.webp",
            x: 528, y: 833, width: 228, height: 263, zIndex: 2
        }
    },
    // 의상 (Dress)
    dress: {
        "LD_Dress_01": { x: 329, y: 808, width: 626, height: 545, zIndex: 5 },
        "LD_Dress_02": { x: 423, y: 811, width: 433, height: 315, zIndex: 5 },
        "LD_Dress_03": { x: 423, y: 812, width: 433, height: 315, zIndex: 5 },
        "LD_Dress_04": { x: 412, y: 793, width: 460, height: 333, zIndex: 5 },
        "LD_Dress_05": { x: 456, y: 792, width: 368, height: 383, zIndex: 5 },
        "LD_Dress_06": { x: 488, y: 798, width: 304, height: 358, zIndex: 5 },
        "LD_Dress_07": { x: 362, y: 792, width: 555, height: 558, zIndex: 5 },
        "LD_Dress_08": { x: 500, y: 793, width: 287, height: 340, zIndex: 5 },
        "LD_Dress_09": { x: 490, y: 789, width: 311, height: 377, zIndex: 5 }
    },
    // 헤어 (Hair) - 앞부분
    hair_f: {
        "LD_Hair_01_F": { x: 338, y: 175, width: 608, height: 478, zIndex: 10 },
        "LD_Hair_02_F": { x: 395, y: 305, width: 490, height: 446, zIndex: 10 },
        "LD_Hair_03_F": { x: 406, y: 316, width: 468, height: 459, zIndex: 10 },
        "LD_Hair_04_F": { x: 397, y: 316, width: 489, height: 458, zIndex: 10 }
    },
    // 헤어 (Hair) - 뒷부분
    hair_b: {
        //"name":"LD_Hair_01_B","x":276,"y":287,"width":739,"height":835
        "LD_Hair_01_B": { x: 276, y: 287, width: 739, height: 835, zIndex: -2 },
        "LD_Hair_02_B": { x: 322, y: 335, width: 635, height: 746, zIndex: -2 },
        "LD_Hair_03_B": { x: 327, y: 282, width: 626, height: 508, zIndex: -2 },
        "LD_Hair_04_B": { x: 367, y: 287, width: 549, height: 590, zIndex: -2 }
    },
    // 눈 (Eyes)
    eyes: {
        "LD_Eyes_01": { x: 487, y: 561, width: 313, height: 140, zIndex: 2 },
        "LD_Eyes_02": { x: 480, y: 537, width: 327, height: 162, zIndex: 2 },
        "LD_Eyes_03": { x: 496, y: 571, width: 296, height: 131, zIndex: 2 },
        "LD_Eyes_04": { x: 511, y: 558, width: 266, height: 145, zIndex: 2 }
    },
    // 입 (Mouth)
    mouth: {
        "LD_Mouth_01": { x: 610, y: 728, width: 65, height: 16, zIndex: 2 },
        "LD_Mouth_02": { x: 621, y: 727, width: 44, height: 15, zIndex: 2 },
        "LD_Mouth_03": { x: 608, y: 728, width: 70, height: 15, zIndex: 2 },
        "LD_Mouth_04": { x: 621, y: 729, width: 42, height: 18, zIndex: 2 },
        "LD_Mouth_05": { x: 613, y: 721, width: 62, height: 39, zIndex: 2 }
    },
    // 신발 (Shoes)
    shoes: {
        "LD_Shoes_01": { x: 541, y: 1372, width: 201, height: 126, zIndex: 4 },
        "LD_Shoes_02": { x: 516, y: 1302, width: 252, height: 194, zIndex: 4 },
        "LD_Shoes_03": { x: 541, y: 1389, width: 201, height: 120, zIndex: 4 },
        "LD_Shoes_04": { x: 552, y: 1407, width: 183, height: 112, zIndex: 4 },
        "LD_Shoes_05": { x: 543, y: 1405, width: 193, height: 108, zIndex: 4 }
    },
    // 모자 (Hat)
    hat: {
        "LD_Hat_01": { x: 472, y: 293, width: 336, height: 122, zIndex: 11 },
        "LD_Hat_02": { x: 512, y: 233, width: 255, height: 156, zIndex: 11 },
        "LD_Hat_03": { x: 467, y: 253, width: 345, height: 200, zIndex: 11 },
        "LD_Hat_04": { x: 628, y: 224, width: 327, height: 291, zIndex: 11 },
        "LD_Hat_05": { x: 412, y: 250, width: 456, height: 239, zIndex: 11 },
        "LD_Hat_06": { x: 406, y: 218, width: 452, height: 194, zIndex: 11 },
        "LD_Hat_07": { x: 399, y: 248, width: 470, height: 190, zIndex: 11 },
        "LD_Hat_08": { x: 358, y: 347, width: 568, height: 157, zIndex: 11 }
    },
    // 액세서리 (Acc)
    acc: {
        "LD_Acc_01": { x: 843, y: 1117, width: 203, height: 351, zIndex: 6 },
        "LD_Acc_02": { x: 836, y: 1155, width: 216, height: 312, zIndex: 6 },
        "LD_Acc_03": { x: 854, y: 1200, width: 181, height: 227, zIndex: 6 },
        "LD_Acc_04": { x: 850, y: 1166, width: 188, height: 295, zIndex: 6 },
        "LD_Acc_05": { x: 852, y: 1186, width: 184, height: 255, zIndex: 6 }
    },
    // 기타 (수트 등)
    outfit: {
    }
};