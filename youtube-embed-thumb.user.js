// ==UserScript==
// @name         強制顯示 YouTube 嵌入縮圖
// @namespace    http://tampermonkey.net/
// @author       JJptt1980
// @version      1.1
// @description  將報錯或失效的 YouTube 嵌入框自動替換為高畫質預覽封面圖
// @match        *://*/*
// @grant        none
// @run-at       document-end
// @updateURL    https://raw.githubusercontent.com/JJptt1980/userscripts/main/youtube-embed-thumb.user.js
// @downloadURL  https://raw.githubusercontent.com/JJptt1980/userscripts/main/youtube-embed-thumb.user.js
// ==/UserScript==

(function() {
    'use strict';

    function replaceEmbeds() {
        // 尋找頁面中所有的 YouTube 嵌入 iframe
        const iframes = document.querySelectorAll('iframe[src*="youtube.com/embed/"], iframe[src*="youtube-nocookie.com/embed/"]');

        iframes.forEach(iframe => {
            if (iframe.dataset.thumbReplaced) return;

            // 解析影片 ID
            const match = iframe.src.match(/\/embed\/([a-zA-Z0-9_-]{11})/);
            if (!match || !match[1]) return;
            const videoId = match[1];

            // 建立封面圖容器
            const container = document.createElement('div');
            container.style.cssText = `
                position: relative;
                width: ${iframe.offsetWidth || 640}px;
                max-width: 100%;
                aspect-ratio: 16 / 9;
                background-color: #000;
                background-image: url('https://img.youtube.com/vi/${videoId}/maxresdefault.jpg');
                background-size: cover;
                background-position: center;
                cursor: pointer;
                border-radius: 8px;
                overflow: hidden;
                display: flex;
                align-items: center;
                justify-content: center;
            `;

            // 加入 YouTube 風格的紅色播放圖示
            container.innerHTML = `
                <div style="background: rgba(255, 0, 0, 0.85); width: 68px; height: 48px; border-radius: 14px; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 10px rgba(0,0,0,0.4);">
                    <svg height="24" viewBox="0 0 24 24" width="24" fill="#fff"><path d="M8 5v14l11-7z"/></svg>
                </div>
            `;

            // 點擊直接開新分頁觀看
            container.onclick = () => window.open(`https://www.youtube.com/watch?v=${videoId}`, '_blank');

            // 替換原本報錯的 iframe
            iframe.parentNode.replaceChild(container, iframe);
            iframe.dataset.thumbReplaced = "true";
        });
    }

    // 頁面載入及動態載入時觸發
    replaceEmbeds();
    setTimeout(replaceEmbeds, 1500);
    const observer = new MutationObserver(replaceEmbeds);
    observer.observe(document.body, { childList: true, subtree: true });
})();