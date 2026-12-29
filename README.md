# plan-to-ui-psd

將遊戲策劃案設計成可編輯的分層 Photoshop 文件，連同共用圖片、字型及匯入清單交付 Unity UGUI（使用者介面系統）。**每個核定畫面狀態只產生一份正式 PSD**。審稿、差異比對和試走使用 PNG 或 HTML。

[最新 Release（正式發行）](https://github.com/lalanbv/plan-to-ui-psd/releases/latest) · [v0.10.0 技能包](https://github.com/lalanbv/plan-to-ui-psd/releases/download/v0.10.0/plan-to-ui-psd-0.10.0.zip) · [六款範例 PSD 和離線展示](https://github.com/lalanbv/plan-to-ui-psd/releases/download/v0.8.0/style-study-ugui-0.8.0.zip) · [版本紀錄](CHANGELOG.md)

## v0.10.0 多稿比較與選擇

在正式製作 PSD 前，可先將同一需求的多套預覽放在一起，比較畫面層級、文字和按鍵位置。可以先隱藏評語看圖，逐頁決定採用哪一稿，或以整套設計填入尚未決定的頁面。試走組合時，未選頁會暫用推薦，匯出選擇時仍保留空白。

[實稿診斷](references/實稿診斷.md) · [多稿選擇與判斷](references/多稿選擇.md) · [版本與核對值](https://github.com/lalanbv/plan-to-ui-psd/releases/tag/v0.10.0)

## 《燈潮紀》同一份遊戲策劃，兩套實際介面

從港口出航，試一次「守燈」再免費重試「斷潮」，或到工坊看淬鍊後的材料不足狀態。每套有九份分層 PSD、道具圖集和 17 條可走的路徑。兩版均已在 Unity 2022 和 Unity 6 匯入、重啟與截圖。

![左側 Claude Code 方案，右側 Codex 方案。上至下為港口、海圖和決勝輪的實際 Unity 畫面。](docs/tide-gallery.jpg)

| 想做什麼 | 下載或閱讀 |
|---|---|
| 比較兩套九頁成品 | [雙稿對照包](https://github.com/lalanbv/plan-to-ui-psd/releases/download/v0.9.0/tide-review-0.9.0.zip)，解壓開啟 `Compare.html`，可同步切頁、放大和切換 PSD 預覽與 Unity 截圖 |
| 編輯、重建或匯入 | [A · Claude Code 版](https://github.com/lalanbv/plan-to-ui-psd/releases/download/v0.9.0/tide-claude-0.9.0.zip) · [B · Codex 版](https://github.com/lalanbv/plan-to-ui-psd/releases/download/v0.9.0/tide-codex-0.9.0.zip)，每份含 `work/`、`build/UGUI/`、`Demo.html` 和匯入器 |
| 查明效果、介入與差異 | [完整策劃](docs/tide-brief.md) · [兩案比較與重建](docs/tide-study.md) · [逐頁驗收](docs/tide-results.json) · [設計指引](references/商業遊戲介面.md) |

Claude Code 和 Codex 各自依原案設計。兩邊的生圖工單都由 Codex 使用同一內建工具執行，Codex 也介入 A 版修稿。Claude Code 的實際後端模型未能確認。以下案例評估交付方案，未進行模型盲測。範例使用固定存檔回演，正式玩法需另接程式。

## 六個小型離線樣本

![六個原創樣本在 Unity 的渲染畫面](docs/unity-gallery.png)

左側四張為 960 × 540 橫屏，右側兩張為 480 × 854 直屏。可下載樣本包，直接開啟 `StyleStudy.html`，切換「PSD 預覽」和「Unity 截圖」查看原尺寸效果。六個樣本各自獨立，按鈕會顯示預期遊戲行為。

## 使用前先了解

- **代理負責設計**。Codex、Claude Code 或其他支援 Agent Skills（代理技能）的執行環境讀取原案、拆解狀態、規劃視覺和寫入工作檔。使用者可以直接提交中文策劃、表格、附圖或遊戲需求。專有格式需要宿主能讀取。
- **腳本負責可重現的產檔**。用已核對的規格、素材與字型編排圖層、命名、寫入 PSD、讀回驗證及打包。單獨執行 `init` 只會登記來源和建立空白工作檔。
- **繪圖能力由宿主提供**。可沿用已有 PNG，或請代理使用可用的生圖服務按工單製作獨立美術。工具沒有綁定模型、付費 API 或帳戶。缺件時可先審線框。六個內建樣本只使用原創幾何和文字，可離線重建。
- **執行期由遊戲接入**。產物可匯入按鈕、文字、圖片、水平進度等元件。即時數值、實際效果、輸入、捲動、存檔、動畫和跨裝置適配需依專案接線。已有 PSD 只需改名時可使用 [psd-ui-rename](https://github.com/lalanbv/psd-ui-rename)。

## 安裝

### 1. 取得發行附件

從 [v0.10.0 發行頁](https://github.com/lalanbv/plan-to-ui-psd/releases/tag/v0.10.0) 下載 `plan-to-ui-psd-0.10.0.zip`。發行說明提供 SHA-256 核對值。GitHub 自動產生的原始碼壓縮檔是開發倉庫快照。先前版本的可選範例請解壓到技能目錄之外。

在下載目錄核對檔案。

```sh
# macOS
shasum -a 256 plan-to-ui-psd-0.10.0.zip
# Linux
sha256sum plan-to-ui-psd-0.10.0.zip
```

PowerShell 可使用 `Get-FileHash .\plan-to-ui-psd-0.10.0.zip -Algorithm SHA256` 與發行頁的核對值比對。解壓後確認只有一層 `plan-to-ui-psd/SKILL.md`。已安裝舊版時先移出舊目錄，保留自己的工作專案，再放入新版本。

### 2. 讓代理找到技能

| 宿主 | 專案內的位置 | 個人安裝位置 | 呼叫方式 |
|---|---|---|---|
| [Codex](https://developers.openai.com/codex/skills/) | `.agents/skills/plan-to-ui-psd/` | `~/.agents/skills/plan-to-ui-psd/` | `$plan-to-ui-psd` |
| [Claude Code](https://code.claude.com/docs/en/skills) | `.claude/skills/plan-to-ui-psd/` | `~/.claude/skills/plan-to-ui-psd/` | `/plan-to-ui-psd` |
| [其他符合 Agent Skills 規格的宿主](https://agentskills.io/specification) | 依宿主指定位置 | 依宿主指定位置 | 指定技能名，或請代理先讀取完整路徑下的 SKILL.md |

例如在 macOS 或 Linux 給目前專案安裝 Codex 技能，從專案根目錄執行以下命令。Claude Code 改用 `.claude/skills`。

```sh
mkdir -p .agents/skills
unzip -n "$HOME/Downloads/plan-to-ui-psd-0.10.0.zip" -d .agents/skills
cd .agents/skills/plan-to-ui-psd
node scripts/ui.mjs setup
```

Windows 也可以使用檔案總管解壓，進入技能目錄執行相同的 Node.js 命令。開啟新的代理工作階段，查看技能清單。若有多個同名版本，先查實際載入位置。

### 3. 環境需求

| 能力 | 條件 |
|---|---|
| 產生線框、PSD 和離線展示 | Node.js 22 以上、npm、可讀寫的工作區、終端執行權限。首次安裝需能取得鎖檔依賴 |
| 離線工作 | 同平台已備妥 npm 快取後使用 `node scripts/ui.mjs setup --offline`。預設安裝至 `~/.cache/plan-to-ui-psd`，另可設定 `PLAN_UI_CACHE` |
| 圖像生成 | 宿主的繪圖能力或已提供素材。需要的美術尺寸與透明條件見 `orders.json` |
| 獨立檔案檢查 | 選用 Python 3.10 以上及 psd-tools。另可指定 PSD2UI 原生命令列工具 |
| 引擎驗收 | 另有可用的 Unity 編輯器、Unity UI、套件解析環境和解壓縮工具。截圖需要圖形環境 |

## 將自己的策劃交給代理

直接在對話中附檔或提供可讀路徑。例如以下兩種需求。

> $plan-to-ui-psd 請讀取「蒸汽鐵道策劃.md」與附圖。設計橫屏路線圖、維修庫、故障確認與結算。保留中央行車視野，價格和里程用可編輯文字，先給我線框和缺圖清單。

> /plan-to-ui-psd 請把策劃與參考截圖做成直式收藏介面，保留原案的卡片尺寸、成本與禁用條件。先檢查最長卡名，再生成每個狀態一份 UGUI PSD、清單、字型和共用圖片。若本機具備 Unity，請匯入、重開並提供可點展示與差異圖。

如有指定像素尺寸、目標平台、語言、字型、參考風格、禁止遮擋區或既有專案命名，連同原案交給代理。工作目錄請放在技能以外，讓技能升級與專案返工各自獨立。

## 五分鐘跑通樣本

以下從技能根目錄使用 macOS 或 Linux 終端。每次以新的獨立目錄執行。PowerShell 使用者可依下一節逐條呼叫，將回傳的 `dir` 填入下一步。

```sh
set -e
node scripts/ui.mjs setup
WORK="$(mktemp -d)"
node scripts/ui.mjs sample "$WORK/demo"
JOB="$WORK/demo/project"
node scripts/ui.mjs plan "$JOB"
node scripts/ui.mjs preview "$JOB" > "$WORK/preview.json"
PREVIEW="$(node -p 'require(process.argv[1]).dir' "$WORK/preview.json")"
node scripts/ui.mjs audit "$PREVIEW" 40 20 3
node scripts/ui.mjs build "$PREVIEW" > "$WORK/build.json"
BUILD="$(node -p 'require(process.argv[1]).dir' "$WORK/build.json")"
node scripts/ui.mjs verify "$BUILD"
node scripts/ui.mjs showcase "$BUILD" "$WORK/StyleStudy.html"
printf '%s\n' "$WORK/StyleStudy.html" "$BUILD/UGUI"
```

樣本會建立 `brief.md`、`project/design.json`、`coverage.md`、`locks.json` 和兩份主題。可在工作檔把 `"theme":"original"` 改為 `"theme":"dusk"`，重新預覽深海雷達配色。其他五頁的樣式保持原樣。正式建置會拒絕使用更改前的預覽。

## 自訂專案與命令

下表的參數都接在 `node scripts/ui.mjs` 之後。帶空格的路徑請加雙引號。可從其他目錄用腳本絕對路徑呼叫。

| 命令 | 作用及下一步 |
|---|---|
| `setup [--offline]` | 驗證 Node 版本並依照鎖檔安裝必要依賴 |
| `init <新工作目錄> <原案> [附件…] [--full]` | 保留來源指紋與相對路徑。一般使用 design.json，舊圖層規格用 --full 生成 ui.json |
| `status <工作目錄>` | 列出來源檔案變更，改版時先核對原文 |
| `plan <工作目錄>` | 生成需求對照、線框與美術工單。先審視畫面，再補齊 art 下的圖片 |
| `split <透明 PNG> <新目錄> <每行格數> <素材編號…>` | 按從左到右、從上到下的順序拆分等格道具，檢查是否跨格並輸出座標與指紋 |
| `preview <工作目錄>` | 渲染美術預覽和命名表，列出字型、對比與鎖定檢查結果 |
| `audit <預覽或建置目錄> [最短邊 安全邊 對比]` | 查可用按鈕重疊、遮字、視圖與事件。最後三項同時提供，使用設計像素與對比率 |
| `build <美術預覽目錄> [--atlas]` | 檢查來源、素材、主題和工具指紋。正式建置按內容重用。只有需要額外 PNG 圖集時才加 --atlas |
| `verify <輸出目錄>` | 依交付報告核對檔案是否增加、遺失或改動 |
| `compare <預覽或建置目錄> --reference <參考資料夾> <新差異目錄> [容許值]` | 逐頁比對同尺寸的畫面編號.png，輸出透明差異圖和 comparison.json |
| `compare <建置目錄> --unity <驗收目錄> <新差異目錄> [容許值]` | 比對同一批已匯入並重啟驗證的引擎截圖 |
| `unity <建置目錄> <完整版本號> <新驗收目錄>` | 用內附外掛建立隔離工程，讀取預製體及重開紀錄 |
| `pair <左建置> <右建置> <新檔.html> [左驗收 右驗收]` | 同一組畫面鍵並排顯示，允許不同按鍵位置。兩側驗收資料一起提供或一起略過 |
| `showcase <建置目錄> <新檔.html> [驗收目錄]` | 輸出單一可離線展示檔，選填同批 Unity 驗收資料 |
| `sample <新目錄>` | 建立六份範例的共用工作區和原案，不會寫入現有專案 |

### 從自己的預覽製作選稿頁

從技能根目錄執行以下兩個獨立工具。前後稿對照使用 `preview` 回傳的目錄，選稿室則以評析檔配對同案的不同設計。請為輸出指定新的位置。

```sh
node scripts/composition.mjs "改稿預覽目錄" "前後對照.html" "原稿預覽目錄"
node scripts/selections.mjs "評析.json" "離線選稿室"
```

[評析檔格式與範例](references/多稿選擇.md) · [如何檢查樣板感](references/實稿診斷.md) · [跨類型遊戲構圖](references/跨類型介面構圖.md)

### 設計與精度

1. [遊戲介面](references/遊戲介面.md) 依玩家任務選擇資訊層級、留白、網格、錨點、共用元件、路徑和外部事件。
2. [編排與素材](references/編排與素材.md) 提供可直接使用的設計範例、圖示、九宮格、圖片工單、字體和狀態覆寫。需要逐層控制或舊專案共用庫時，使用 [完整圖層規格](references/完整圖層規格.md)。
3. [精度與風格](references/精度與風格.md) 說明主題覆寫、鎖定座標和內容、缺字及遮擋分析。核定資訊要有獨立來源。一張平面參考圖無法證明被遮住的原圖像素。
4. [交付與驗收](references/交付與驗收.md) 說明跨頁試走、引擎驗證、返工與證據。逐項審閱警告，像素差異與需求語意分開判讀。

工作區以 `out/plan-…`、`out/preview-…`、`out/build-…` 分別保存線框、預覽與交付。每階段查看 `review.html`。相同版本重試時檢查並重用交付。若手工修稿造成核對失敗，先保留該目錄，在新工作區重做預覽和建置。

## Unity 匯入與驗收

```text
build-…/
├── UGUI/
│   ├── Signal.psd             每個核定畫面一份
│   ├── …
│   ├── manifest.json          尺寸、命名、元件與資產對應
│   ├── manifest.sha256
│   ├── shared/                原尺寸 PNG 及共用切片
│   └── fonts/                 TTF 字型及授權
├── review.html
├── views/
└── report.json
```

1. 把完整的 `UGUI/` 保留在 Unity 專案外。新工程將 [隨包外掛](assets/PSD2UIForSM-UGUI.zip) 解壓到 `Assets/Plugins/`，確認有 `PSD2UIForSM/Editor/PsdDelivery.cs`。已有客製版本時先核對差異，避免重複安裝。
2. 等 Unity 完成編譯，選 **Tools → PSD2UIForSM → 匯入 UGUI 交付包**，指向 `UGUI/`。只取單頁可選「匯入交付包中的一份 PSD」。完整清單仍須保留。直接拖入單一 PSD 會略過清單處理。
3. 在 `Assets/UGUIDelivery/<專案代號>/<畫面代號>/<畫面名>/` 檢查預製體。確認圖片引用、九宮格、字型、按鍵狀態、零值及部分進度。正式遊戲由專案程式綁定實際行為。

自動驗收時，將下方變數改成 Unity Hub 已安裝的完整版本號。macOS 預設使用 Unity Hub 路徑，其他情況設 `UNITY_EDITOR` 為編輯器執行檔絕對路徑。以新的驗收目錄執行。

```sh
PSD2UI_RENDER=1 node scripts/ui.mjs unity "$BUILD" "$UNITY_VERSION" "$WORK/Unity"
node scripts/ui.mjs compare "$BUILD" --unity "$WORK/Unity" "$WORK/diff" 16
node scripts/ui.mjs showcase "$BUILD" "$WORK/Compare.html" "$WORK/Unity"
```

只在所有操作都由單一按鍵連到其他內部頁面時，額外設定 `PSD2UI_DEMO` 為入口編號，驗證切換與禁用並另存 `Assets/Delivery/PreviewFlow.prefab`。內建樣本使用外部事件，省略此參數。

| 設定 | 意義 |
|---|---|
| `PSD2UI_NATIVE=off` | 只執行隨附的生成及檔案讀回檢查 |
| `PSD2UI_BIN` | 指定相容的 psd2uiforsm 原生命令列可執行檔。編輯器動態庫不等同這個檔案 |
| `PSD2UI_NATIVE=required` | 原生檢查必須成功才可建置。預設 auto，未指定原生工具時可使用隨包模式 |
| `PSD2UI_HOME` | 選用自有 PSD2UIForSM 原始碼根目錄。配置、原生版本與驗收外掛須相符 |
| `PSD2UI_RENDER=1` | 在具圖形能力的引擎環境產生截圖與按鈕命中記錄 |

## 排錯

| 觀察到的現象 | 處理方式 |
|---|---|
| 技能未出現 | 檢查技能名稱、目錄層級、工作區和代理實際掃描路徑，重開工作階段 |
| 無法載入原生畫布 | 檢查 Node 與處理器架構，重新執行 setup。不要沿用別台電腦的 node_modules |
| 引文、來源或預覽指紋不符 | 用 status 查異動。重新核對需求、主題、字型、鎖定值及素材後重新預覽 |
| 圖層越界、文字溢出、九宮格過小 | 放大容器、重排或縮短已同意的文案。九宮格需留有效中心，避免壓縮固定角 |
| 字型缺字或名稱不符 | 查 glyphs.json，替換成涵蓋所需文字且有分發授權的靜態字型，核對內部 PostScript 名稱 |
| Unity 沒有取得共用圖片或按鈕狀態 | 檢查是否使用清單匯入選單、完整 UGUI 目錄、同版本外掛及配置 |
| 比對頁無法接受 Unity 證據 | 核對同批 PSD、verified.json、重開紀錄和 Evidence 截圖，勿混用舊版輸出 |

## 開發與驗證

從儲存庫根目錄執行。Python 獨立讀回需要安裝 psd-tools。發布腳本使用 Python 3.10 以上標準函式庫，會解壓到臨時路徑，從乾淨快取重跑樣本與核對。網路受限時可以在 npm 已具備依賴的情況下加 `--offline`。

```sh
node scripts/ui.mjs setup
npm --prefix scripts test
python3 scripts/sm/check_single.py "$BUILD/UGUI"
python3 tools/package.py
```

v0.10.0 在 macOS 上以 Node.js 26 通過 53 項測試，並用解壓後的技能包在獨立快取核對預覽、建置、差異與展示。驗收範圍不含本版的引擎匯入、Photoshop 開啟或真機測試。

v0.9.0 在 macOS Apple Silicon 上以 Node.js 26 驗證，隨包與指定原生工具模式各通過 47 項測試。另從發行壓縮包解壓，停用原生工具，以獨立快取重建兩案。18 份 PSD、18 張預覽、兩張圖集、座標表和命名表均與交付成品逐檔一致。正式匯入與差異見 [九頁雙稿報告](docs/tide-study.md)。

v0.8.0 在 macOS Apple Silicon 上以 Node.js 26 驗證，兩種模式各 39 項測試通過。六個新樣本完成 Unity 2022 與 Unity 6 匯入、重啟和截圖。Codex 與 Claude Code 完成技能列舉，未對模型風格偏好打分。未在 Windows、Linux、手機和 Photoshop 桌面版實測。Photoshop 可能要求更新文字快取，開啟後請核對可用字型、行距與基線。大尺寸、多層作品的記憶體需求會隨像素量和圖層數增加。

[驗收數據](docs/results.json) · [開源工具比較](docs/comparison.md) · [授權](LICENSE) · [第三方說明](NOTICE.md)
