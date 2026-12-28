# 版本紀錄

## v0.8.0

首個公開發行版本，沿用本機 0.7.0 版號序列。

- 新增原案欄位鎖定、隨包字型逐字核對、字型內部名稱檢查及文字遮擋分析。增加 PSD 讀回的字色、基線、行距和對齊檢查。
- 新增可替換主題、六個離線生成樣本及 `compare` 像素差異圖。一般參考圖和同批 Unity 驗收分開處理。
- 公開包不自動查找開發者家目錄的外掛。原生 CLI 檢查改用明確的 `PSD2UI_BIN` 或 `PSD2UI_HOME`，完整匯入器仍在附件中。升級後先重跑預覽，舊交付請保留。
- [技能包](https://github.com/lalanbv/plan-to-ui-psd/releases/download/v0.8.0/plan-to-ui-psd-0.8.0.zip) 與 [可選樣本交付包](https://github.com/lalanbv/plan-to-ui-psd/releases/download/v0.8.0/style-study-ugui-0.8.0.zip) 分開發布。

### 驗證證據

- macOS Apple Silicon，Node.js 26。隨包與指定原生工具兩種模式各 39 項測試通過。獨立讀回六個示例 PSD，120 個群組、128 個內容圖層，其中 49 層為文字。
- 六個樣本在 Unity 2022、Unity 6 分別完成匯入、重啟、七個按鈕命中和截圖。六對引擎截圖檔案指紋一致。與預覽比較的數據見 [驗收摘要](docs/results.json)。
- 使用者本機舊案共 42 份 PSD 重建後逐檔一致。未發布舊案原件。Codex 與 Claude Code 在獨立專案能辨識技能，未對兩種模型的自然語言生成品質進行統計評比。
- 未實測 Windows/Linux 編輯器、Photoshop 開啟、手機或正式遊戲業務綁定。
