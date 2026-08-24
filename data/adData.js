const AD_IMG_URL = "ads/";

export const defaultAdDB = [
    // 1. 메인 상단 배너 (기본값)
    {
        id: "local_def_top",
        title: "상단 기본 광고",
        position: "index_top",
        weight: 1,
        isActive: true,
        startDate: "2000-01-01",
        endDate: "9999-12-31",
        imageUrl: {
            "default": AD_IMG_URL + "mainbanner_head_mobile.webp"
        },
        pcImageUrl: {
            "default": AD_IMG_URL + "mainbanner_head_pc.webp"
        },
        linkUrl: {
            "default": "https://www.youtube.com/@Cheetahboo_KR"
        },
        targetCountry: ["ALL"],
        targetIds: ["ALL"]
    },

    // 2. 메인 중간 배너 (기본값)
    {
        id: "local_def_mid",
        title: "중단 기본 광고",
        position: "index_mid",
        weight: 1,
        isActive: true,
        startDate: "2000-01-01",
        endDate: "9999-12-31",
        imageUrl: { "default": AD_IMG_URL + "mainbanner_footer_mobile.webp" },
        pcImageUrl: { "default": AD_IMG_URL + "mainbanner_footer_pc.webp" },
        linkUrl: { "default": "https://www.youtube.com/@armiicraft" },
        targetCountry: ["ALL"],
        targetIds: ["ALL"]
    },

    // 3. 상세 하단 배너 (기본값)
    {
        id: "local_def_bot",
        title: "상세 하단 기본 광고",
        position: "view_bottom",
        weight: 1,
        isActive: true,
        startDate: "2000-01-01",
        endDate: "9999-12-31",
        imageUrl: { "default": AD_IMG_URL + "view_krMarket.webp" },
        pcImageUrl: { "default": AD_IMG_URL + "view_krMarket.webp" },
        linkUrl: { "default": "https://macovillshop.cafe24.com/skin-skin7/product/diy-%EC%8A%A4%ED%80%B4%EC%8B%9C%EB%B6%81-%EA%B0%95%EC%95%84%EC%A7%80-%EB%AF%B8%EC%9A%A9%EC%8B%A4/118/category/42/display/1/" },
    },

    // 4. 상세 하단 마켓 배너 (한국 한정)
    {
        id: "local_def_kr_market",
        title: "한국 마켓 배너",
        position: "view_krMarket",
        weight: 1,
        isActive: true,
        startDate: "2000-01-01",
        endDate: "9999-12-31",
        imageUrl: { "default": AD_IMG_URL + "view_bottom.webp" },
        pcImageUrl: { "default": AD_IMG_URL + "view_bottom.webp" },
        linkUrl: { "default": "https://armiicraft.shop/" },
        targetCountry: ["ALL"],
        targetIds: ["ALL"]
    },

    // 5. 인피드 광고 폴백 (기본값) -- 다국어 처리되는 광고 (텍스트가 나오는 경우)
    {
        id: "local_def_infeed",
        title: {
            ko: "벨리곰 매치랜드",
            en: "Bellygom Match Land",
            ja: "ベリーゴム マッチランド",
            default: "Bellygom Match Land"
        },
        position: "index_content",
        weight: 1,
        isActive: true,
        startDate: "2000-01-01",
        endDate: "9999-12-31",
        imageUrl: { "default": AD_IMG_URL + "testAD11.webp" },
        pcImageUrl: { "default": AD_IMG_URL + "testAD11.webp" },
        linkUrl: { "default": "https://play.google.com/store/apps/details?id=com.macovill.bellygom.aos&hl=ko" },
        targetCountry: ["ALL"],
        targetIds: ["ALL"]
    },

    {
        id: "local_def_infeed2",
        title: {
            ko: "벨리곰! 벨리곰 버블팝!!",
            en: "Bellygom Bubble Pop!",
            ja: "ベリーゴム バブルポップ！",
            default: "Bellygom Bubble Pop!"
        },
        position: "index_content",
        weight: 1,
        isActive: true,
        startDate: "2000-01-01",
        endDate: "9999-12-31",
        imageUrl: { "default": AD_IMG_URL + "testAD10.webp" },
        pcImageUrl: { "default": AD_IMG_URL + "testAD10.webp" },
        linkUrl: { "default": "https://play.google.com/store/apps/details?id=com.macovill.bubblegame.android&hl=ko" },
        targetCountry: ["ALL"],
        targetIds: ["ALL"]
    },

    // 6. PC 좌측 배너 (기본값)
    {
        id: "local_def_left",
        title: "기본 광고 - 좌측 배너",
        position: "side_left",
        weight: 1,
        isActive: true,
        startDate: "2000-01-01",
        endDate: "9999-12-31",
        imageUrl: { "default": AD_IMG_URL + "wingbanner_L.webp" },
        pcImageUrl: { "default": AD_IMG_URL + "wingbanner_L.webp" },
        linkUrl: { "default": "https://www.macovill.com/" },
        targetCountry: ["ALL"],
        targetIds: ["ALL"]
    },

    // 7. PC 우측 배너 (기본값)
    {
        id: "local_def_right",
        title: "기본 광고 - 우측 배너",
        position: "side_right",
        weight: 1,
        isActive: true,
        startDate: "2000-01-01",
        endDate: "9999-12-31",
        imageUrl: { "default": AD_IMG_URL + "wingbanner_R.webp" },
        pcImageUrl: { "default": AD_IMG_URL + "wingbanner_R.webp" },
        linkUrl: { "default": "https://www.macovill.com/" },
        targetCountry: ["ALL"],
        targetIds: ["ALL"]
    },

    // 8. 다운로드 페이지 상단 (폴백용)
    {
        id: "local_def_dl_top",
        title: "다운로드 상단 광고",
        position: "download_top",
        weight: 1,
        isActive: true,
        startDate: "2000-01-01",
        endDate: "9999-12-31",
        imageUrl: { "default": AD_IMG_URL + "download_top.webp" },
        pcImageUrl: { "default": AD_IMG_URL + "download_top.webp" },
        linkUrl: { "default": "https://armiicraft.shop/" },
        targetCountry: ["ALL"],
        targetIds: ["ALL"]
    },

    // 9. 다운로드 페이지 하단 (폴백용)
    {
        id: "local_def_dl_bot",
        title: "다운로드 하단 광고",
        position: "download_bot",
        weight: 1,
        isActive: true,
        startDate: "2000-01-01",
        endDate: "9999-12-31",
        imageUrl: { "default": AD_IMG_URL + "download_bot.webp" },
        pcImageUrl: { "default": AD_IMG_URL + "download_bot.webp" },
        linkUrl: { "default": "https://www.youtube.com/@Cheetahboo_KR" },
        targetCountry: ["ALL"],
        targetIds: ["ALL"]
    }
];