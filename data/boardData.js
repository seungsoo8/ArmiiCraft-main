// boardData.js
export const boardDB = [
    {
        id: 101,
        type: "notice", // notice(공지), event(이벤트)
        date: "2026-01-21",
        isTitle: true,
        isPopup: true,
        title: {
            ko: "아르미 공작소 웹사이트 오픈! 🎉 ",
            en: "Armii Craft Website Grand Open! 🎉 ",
            ja: "アルミィ工作所ウェブサイトオープン！ 🎉 "
        },
        content: {
            ko: `안녕하세요! 아르미 공작소입니다.<br>
                 드디어 웹사이트가 오픈되었습니다.<br>
                 앞으로 다양한 도안과 게임이 업데이트될 예정입니다.<br><br>
                 많은 사랑 부탁드려요! 💖`,
            en: `Hello! Welcome to Armii Craft.<br>
                 Our website is finally open!<br>
                 Stay tuned for more patterns and games.`,
            ja: `こんにちは！アルミィ工作所です。<br>
                 ついにウェブサイトがオープンしました。<br>
                 これから様々な図案やゲームが更新される予定です。`
        },
        // (가짜 데이터) DB 연결 전까지는 이 숫자가 기본값입니다.
        counts: { like: 10, happy: 5, sad: 0 }
    },
    {
        id: 100,
        type: "event",
        date: "2026-01-20",
        isTitle: true,
        isPopup: false,
        title: {
            ko: "[이벤트] 친구 초대하고 선물 받자",
            en: "[Event] Invite friends & Get gifts",
            ja: "[イベント] 友達招待してプレゼントをもらおう"
        },
        content: {
            ko: "준비 중인 이벤트입니다.",
            en: "Coming Soon.",
            ja: "準備中です。"
        },
        counts: { like: 0, happy: 0, sad: 0 }
    }
];