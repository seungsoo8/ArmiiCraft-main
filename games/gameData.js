export const GAME_IMG_URL = "games/";

export const gameDB = {
    "g1": {
        tagTop: "Game",
        title: { ko: "루미의 레시피", en: "Lumi's Recipe", ja: "ルミのレシピ" },
        tag: { ko: "#머지 #육성", en: "#Merge #Farm", ja: "#マージ #育成" },
        img: GAME_IMG_URL + "lumi's_Recipe.webp", // 썸네일
        files: [],
        youtube: { ko: "", en: "", ja: "" },
        details: [
            {
                img: { ko: GAME_IMG_URL + "mysticranch/assets/images/animals/dragon.webp" },
                desc: {
                    ko: "🐣 신비한 알을 합쳐서 전설의 동물을 키워보세요!\n\n'미스틱 랜치'는 같은 알이나 동물을 머지(합치기)하여 더 희귀한 종을 만들어가는 머지 육성 게임입니다. 작은 알에서 시작해 유니콘, 드래곤, 피닉스까지 — 신비로운 목장을 나만의 손으로 완성해보세요.\n\n매일 자라나는 동물들과 함께 따뜻한 일상을 보내며, 이벤트와 도감을 채워가는 재미를 느껴보세요!",
                    en: "🐣 Merge mystical eggs and raise legendary creatures!\n\n'Mystic Ranch' is a merge & farm game where you combine eggs and animals to create rarer species. Start from a tiny egg and build your own ranch full of unicorns, dragons, and phoenixes.\n\nEnjoy a warm everyday life with growing creatures, fill the bestiary, and join seasonal events!",
                    ja: "🐣 神秘の卵をマージして、伝説の動物を育てよう！\n\n「ミスティックランチ」は、同じ卵や動物を合体させて、より希少な種を作っていくマージ育成ゲームです。小さな卵からはじめて、ユニコーン、ドラゴン、フェニックスまで — あなただけの神秘の牧場を完成させましょう。\n\n毎日成長する動物たちと一緒に温かい日常を過ごし、図鑑とイベントを楽しんでください！"
                }
            },
            {
                img: { ko: GAME_IMG_URL + "mysticranch/assets/images/animals/phoenix.webp" },
                desc: {
                    ko: "📜 게임 방법 및 특징:\n1. 같은 등급의 알/동물을 드래그해서 합치면 더 희귀한 종이 탄생합니다.\n2. 동물에게 먹이를 주고 돌보면서 농장을 확장해보세요.\n3. NPC와 교류하며 퀘스트를 받고, 도감을 모두 채우는 것이 목표!\n\n시간을 잊고 빠져드는 힐링 머지 게임 — 지금 바로 나만의 미스틱 랜치를 시작해보세요!",
                    en: "📜 How to Play & Features:\n1. Drag same-tier eggs/animals together to merge them into rarer species.\n2. Feed and care for your creatures while expanding the ranch.\n3. Talk to NPCs, accept quests, and complete the entire bestiary!\n\nA cozy merge game you'll lose track of time in — start your own Mystic Ranch today!",
                    ja: "📜 遊び方と特徴:\n1. 同じランクの卵/動物をドラッグして合体させると、より希少な種が誕生します。\n2. 動物にエサをあげて世話をしながら、牧場を拡張しましょう。\n3. NPCと交流してクエストを受け、図鑑をすべて埋めるのが目標！\n\n時間を忘れて夢中になる癒やしのマージゲーム — 今すぐあなただけのミスティックランチを始めましょう！"
                }
            }],
        gameUrl: "./games/mysticranch/index.html",
        orientation: 'landscape',
        likes: 0
    },
    "g2": {
        tagTop: "Game",
        title: { ko: "볶음킹", en: "FriedKing", ja: "フライドキング" },
        tag: { ko: "#액션 #요리", en: "#Action #Cooking", ja: "#アクション" },
        img: GAME_IMG_URL + "friedMaster_thumbNail.webp",
        files: [],
        details: [
            {
                img: { ko: GAME_IMG_URL + "friedMaster.webp" },
                desc: {
                    ko: "🍳 볶음의 진정한 달인이 되어보세요! \n\n'볶음킹'은 아이들부터 어른까지 누구나 즐길 수 있는 창의적인 요리 시뮬레이션 게임입니다. 신선한 재료들을 팬에 넣고 불 조절을 잘 해서 맛있는 볶음밥을 완성해보세요. \n\n단순히 재료를 볶는 것을 넘어, 재료의 조합에 따라 100가지가 넘는 다양한 결과물이 나온답니다! 오늘 여러분은 어떤 기발하고 맛있는 요리를 완성하게 될까요? 지금 바로 도전해보세요!",
                    en: "🍳 Become the True King of Fried!\n\n'FriedKing' is a creative cooking simulation game enjoyable for both kids and adults. Put fresh ingredients into the pan and control the heat to create the perfect fried rice.\n\nMore than just frying ingredients, this game offers over 100 different outcomes based on your ingredient combinations! What kind of amazing and delicious dish will you create today? Try it now!",
                    ja: "🍳 真のフライドキングになろう！\n\n「フライドキング」は、子供から大人まで誰でも楽しめるクリエイティブな料理シミュレーションゲームです。新鮮な材料をフライパンに入れ、火加減を調節しておいしいチャーハンを完成させてください。\n\n単に材料を炒めるだけでなく、材料の組み合わせによって100種類以上の多様な結果が生まれます！今日はどんな奇抜でおいしい料理が完成するでしょうか？今すぐ挑戦してみてください！"
                }
            },
            {
                img: { ko: GAME_IMG_URL + "friedMaster_thumbNail.webp" },
                desc: {
                    ko: "📜 게임 방법 및 특징:\n1. 햄, 야채, 새우 등 원하는 재료 5개를 선택해 팬에 넣습니다.\n2. 타이밍에 맞춰 화면을 터치하며 맛있게 볶아줍니다. 불의 세기에 따라 맛이 달라져요!\n3. 완성된 요리의 등급을 확인하고 나만의 도감을 채워보세요!\n\n레벨이 올라갈수록 더 희귀하고 고급스러운 재료를 사용할 수 있게 됩니다. 전 세계의 모든 볶음밥 레시피를 정복하고 '볶음킹'이 되는 그날까지, 화이팅!",
                    en: "📜 How to Play & Features:\n1. Choose 5 ingredients like ham, vegetables, or shrimp and add them to the pan.\n2. Tap the screen with perfect timing to fry them up. The taste changes based on the heat intensity!\n3. Check your final dish's grade and fill up your own recipe collection!\n\nAs you level up, you'll unlock rare and premium ingredients. Good luck mastering every fried rice recipe in the world!",
                    ja: "📜 遊び方と特徴:\n1. ハム、野菜、エビなど、好きな材料を5つ選んでフライパンに入れます。\n2. タイミングを合わせて画面をタッチし、おいしく炒めます。火の強さによって味が変わります！\n3. 完成した料理のランクを確認し、自分だけの図鑑を埋めましょう！\n\nレベルが上がるにつれて、より希少で豪華な材料を使用できるようになります。世界中のすべてのチャーハンレシピをマスターする日まで、頑張ってください！"
                }
            }
        ],
        gameUrl: "./games/friedRice/index.html",
        orientation: 'portrait',
        likes: 0
    },
    /*     "g3": {
            tagTop: "Game",
            title: { ko: "아르미 짝맞추기 게임", en: "Memory Game", ja: "絵合わせゲーム" },
            tag: { ko: "#퍼즐 #기억력", en: "#Puzzle #Memory", ja: "#パズル" },
            img: "https://via.placeholder.com/300/B5EAD7/555?text=Memory+Game", // 썸네일
            files: [],
            youtube: { ko: "", en: "", ja: "" },
            details: [
                {
                    img: "https://via.placeholder.com/600x400/B5EAD7/555?text=Game+Intro",
                    desc: { ko: "카드 뒤집기 게임입니다! 같은 그림을 찾아보세요.", en: "Find matching pairs!", ja: "同じ絵を見つけてください。" }
                }
            ],
            //gameUrl: "./games/memory_game/index.html",
            likes: 0
        }, */
};