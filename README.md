# 二下生字預習

依《二下生字表》製作的國語預習工具，收錄 12 課、216 個習寫字與 14 個認讀字。每張卡片附直式注音、造詞和標示目標詞的例句。

## 在本機開啟

使用 Node.js 24，從專案目錄執行：

```sh
npm ci
npm run build
npm run admin:server
```

開啟 [本機預習頁](http://127.0.0.1:4174/)。開發時可另外執行 `npm run dev`，變更會即時更新。

學生可以切換課次、選擇字類、使用單字大卡，或遮住國字及注音自測。「例句與造詞注音」只替卡片上的目標字加註音。朗讀使用裝置的瀏覽器語音，優先選擇台灣華語並以造詞帶出目標讀音。

「列印學習單」可選單課或全冊。列印時使用 A4 直式，如需 PDF，在瀏覽器的列印視窗選擇「另存為 PDF」。如瀏覽器開啟網址或時間等頁首頁尾，可取消該選項。

## 匯入與校對

1. 在教材管理上傳含「課次」、「習寫字」、「認讀字」欄位的 DOC、DOCX、CSV 或 XLSX。CSV 支援 UTF-8 與 Big5。確認預覽後才會取代此瀏覽器的教材。
2. DOCX、CSV 與 XLSX 可在瀏覽器內解析。舊版 DOC 需要本機教材服務及 LibreOffice，Windows 有桌面版 Word 時也可以轉檔。LibreOffice 不在 PATH 時可設定 `SOFFICE_PATH`。
3. 在校對清單選擇候選讀音，即時確認直式注音。修改造詞或例句後，可以儲存草稿或確認已校對。確認時會檢查每字 2 至 3 個造詞、12 至 25 個國字的例句及【目標詞】。
4. 本機服務可批次生成缺漏。啟動服務前，在伺服器環境設定 `OPENAI_API_KEY` 與支援 Responses API 結構化輸出的 `OPENAI_MODEL`。生成請求只送出讀音候選、生字、既有例詞及選填的課文語境。生成結果仍列為待校對。
5. 「下載課程 JSON」可用來保存校對成果。若要更新二下全冊，在資料分支替換 `data/lessons.json` 並執行資料驗證。

內建造詞、例句與讀音是教材草稿。原始 Word 字表只有字目，破音字的課文語境需由教師用實際課文確認。資料驗證會列出未校對破音字數。網頁教材管理的草稿僅保存在目前的瀏覽器。

## 驗證與部署

```sh
npm run lint
npm run validate:data
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

有安裝 Chrome 與 Edge 的 Windows 環境，可將 `STUDY_LOCAL_BROWSERS` 設為 `1` 測試兩個瀏覽器。測試會把桌面、行動版擷圖及 A4 PDF 存在 `test-results/`。

以 `feature/*` 和 `data/*` 分支進行變更，經 PR 併入 `develop` 或 `main`。GitHub Actions 會驗證並建置專案，`main` 通過後部署 `dist/`。在儲存庫的 Settings → Pages 選擇 GitHub Actions，並為 `main` 設定 PR 保護。Pages 提供學生預習、列印及瀏覽器內的匯入與校對。本機教材服務提供舊版 DOC 轉檔和批次生成。

## 資料與授權

- 課次、順序與字類以原始 Word 字表為準，對照清單存於 `data/source-lessons.json`。
- 候選讀音取自中華民國教育部《重編國語辭典修訂本》，原著者為教育部國語推行委員會，使用萌典整理的 [moedict-data](https://github.com/g0v/moedict-data)。資料採 [CC BY-ND 3.0 TW](https://creativecommons.org/licenses/by-nd/3.0/tw/) 公眾授權。`python scripts/prepare-data.py <dict-revised.json.xz>` 可重新建立索引與初始草稿。重新建立草稿前應另外保留人工已校對的資料。
- 內附中華民國教育部標準楷書 5.1 原始 TTF。採創用 CC「姓名標示－禁止改作」授權。[教育部字型與授權資訊](https://language.moe.gov.tw/material/info?m=9fe3fe82-8bbf-44c0-961d-873ea079e284)
- 專案程式碼適用 [MIT 授權](LICENSE)。
