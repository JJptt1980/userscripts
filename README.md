# userscripts

[![作者首頁](https://img.shields.io/badge/%E4%BD%9C%E8%80%85%E9%A6%96%E9%A0%81-jjptt1980.github.io-0A84FF)](https://jjptt1980.github.io/)

JJptt1980 自己用的使用者腳本，所有裝置（Mac 篡改猴、Android Firefox／Edge 篡改猴、iPhone Userscripts）都從這裡自動更新。

| 腳本 | 用途 | 安裝 |
|---|---|---|
| **YouTube 精簡版（舊平板用）** | 給效能很差的平板看 YouTube：點影片直接全螢幕、左右點兩下快轉、廣告快轉、切走自動暫停，盡量不拖慢平板。**還不算穩定，請看下面說明** | [安裝](https://raw.githubusercontent.com/JJptt1980/userscripts/main/youtube-lite.user.js) |
| YouTube 全螢幕精簡版 | 全螢幕右邊窄推薦欄、上方常駐控制列、倍速、廣告快轉 | [安裝](https://raw.githubusercontent.com/JJptt1980/userscripts/main/youtube-fullscreen.user.js) |
| 露天小工具 | 自動處理露天特定確認視窗 | [安裝](https://raw.githubusercontent.com/JJptt1980/userscripts/main/ruten-tweaks.user.js) |
| 強制顯示 YouTube 嵌入縮圖 | 失效的 YouTube 嵌入框換成預覽封面 | [安裝](https://raw.githubusercontent.com/JJptt1980/userscripts/main/youtube-embed-thumb.user.js) |
| missav 點左右快轉 | 全螢幕點右半邊快轉 10 秒、左半邊倒轉 10 秒 | [安裝](https://raw.githubusercontent.com/JJptt1980/userscripts/main/missav-tap-seek.user.js) |
| missav 防彈出新分頁 | 點播放鍵時不跳新分頁／彈窗廣告 | [安裝](https://raw.githubusercontent.com/JJptt1980/userscripts/main/missav-no-popup.user.js) |
| 酷澎只留三折以下 | 酷澎只顯示打到幾折以下、自動翻頁、自動接著搜、多台分工 | [安裝](https://raw.githubusercontent.com/JJptt1980/userscripts/main/coupang-30pct.user.js)（iPhone 用 [自動更新版](https://raw.githubusercontent.com/JJptt1980/userscripts/main/coupang-auto.user.js)） |

其他（各自的 repo）：[Meta 動態跳過看過的](https://github.com/JJptt1980/meta-feed-skip-seen)、[NBA Box Score](https://github.com/JJptt1980/nba-boxscore-sort)、[露天自動翻頁](https://github.com/JJptt1980/ruten-autopager)。

## YouTube 精簡版：請拿去給 AI 改成適合你的裝置

這支是照我自己的小新平板（Lenovo TB331FC、Firefox／Via 瀏覽器）調的，換一台平板、換一個瀏覽器，畫面位置和全螢幕的行為都可能不一樣。
建議做法：把 `youtube-lite.user.js` 整支貼給 ChatGPT、Claude 或 Gemini，告訴它「我的裝置是＿＿、瀏覽器是＿＿、哪裡不對＿＿」，請它幫你改。
概念很簡單：把 YouTube 不需要的東西全部藏起來、少抓資料，讓老平板也能順順看。

授權：MIT。

酷澎腳本不含同步設定：每台第一次在「設定」面板最下面「輸入同步碼」（或點一次設定連結），同步碼存在那台自己的瀏覽器裡。
