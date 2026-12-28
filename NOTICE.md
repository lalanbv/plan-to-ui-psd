# 元件與授權

本倉庫的技能程式和文件依 [MIT 授權](LICENSE) 發布。隨附外掛、字型及依賴保留各自適用的條款與聲明。使用者提供的策劃、字型和美術另依原作者的授權處理。

- 《燈潮紀》範例的場景、角色、角鯨及道具由 AI 依兩份工單生成。範例另附 Loom Black 字型及其 SIL Open Font License 1.1 授權檔。
- Harbor Sans 為隨附繁中字型，保留 [SIL Open Font License 1.1](assets/fonts/NotoSansTC-OFL.txt) 及字型內部資訊。交付時保留字型與授權檔。
- [PSD2UIForSM 匯入外掛](assets/PSD2UIForSM-UGUI.zip) 為配套的 Unity 編輯器工具，內含編輯器程式、預製體及桌面原生元件。原生核心 psd2uiforsm 使用 MIT 授權。保留封包內的 `Plugins/Legacy2021_1/ThirdPartyNotices.txt` 和 `Plugins/macOS/PngNotices.txt`。本版對原生編譯診斷中的本機家目錄做等長去識別，macOS 雙架構函式庫已重新本機簽署並核對簽章。未執行 Apple 公證。
- [npm 鎖檔](scripts/package-lock.json) 固定安裝版本。直接依賴包括 [ag-psd](https://github.com/Agamnentzar/ag-psd)、[Canvas](https://github.com/Brooooooklyn/canvas)、[Ajv](https://github.com/ajv-validator/ajv)、[fontkit](https://github.com/foliojs/fontkit) 和 [pngjs](https://github.com/pngjs/pngjs)。技能壓縮包不包含 node_modules。
- [psd-tools](https://github.com/psd-tools/psd-tools) 為選用的獨立驗證工具。Adobe Photoshop、Unity 和各代理軟體需另行取得。
