# OpenAcademy

**[繁體中文](README.md) | [English](README.en.md)**

**每個 Dawn Space，都是一所真正的學校。**

Dawn Studio 項目 — 網站：https://openacademy.dawnstudio.app

`/learn` 是首個課程 UNIX Basics：十二個指令，輸入至記住為止。學習引擎、帳戶同步及登入面板與 [OpenLanguage](https://github.com/hectorchanht/openlanguage) 共用同一份檔案（`learn/engine/`，由 `node scripts/engine.mjs sync` 按 pin 逐 byte 複製，勿手改）；紀錄存於瀏覽器，登入後與 OpenLanguage 同一份。新增卡片：改 `learn/deck.js` 及 `learn.html` 列表，再跑 `node --test test/*.test.mjs`。

此 repo 是 live-initialized landing page 的 source；頁面本身載有項目的 END GOAL、ROADMAP 及現時 STATUS。

由一個人 + AI 公開建造 — Dawn Studio。
