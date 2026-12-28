using System;
using System.IO;
using System.Collections.Generic;
using UnityEditor;
using UnityEngine;
using UnityEngine.UI;
using View = UGF.EditorTools.PSD2UIForSM.PsdDelivery.View;
using Item = UGF.EditorTools.PSD2UIForSM.PsdDelivery.Item;

namespace UGF.EditorTools.PSD2UIForSM
{
    /// <summary>在獨立批次工程中生成並重讀實際預製體。與外掛同程序集，不修改外掛原始檔。</summary>
    public static partial class WorkflowProbe
    {
        [Serializable] public class Batch { public View[] views; public Slice[] slices; public bool libraryFonts, render; public string start, packageDir; }
        [Serializable] public class Slice { public string @base; public int[] border; }
        [Serializable] public class Evidence
        {
            public string unity, prefab, guid;
            public int buttons, disabled, meters, texts, images, slices, shared, written, rewritten, rects, ordered;
            public int styled, glyphs, hitTests;
            public List<string> warnings = new List<string>();
            public List<string> errors = new List<string>();
            public List<string> sprites = new List<string>();
        }

        /// <summary>只在帶有專用標記的測試目錄執行。</summary>
        public static void Run()
        {
            if (!Application.isBatchMode || !File.Exists(".workflow-probe"))
            {
                throw new InvalidOperationException("僅適用於隔離工程");
            }
            var config = UnityEngine.Object.Instantiate(UGUIParser.Default);
            const string fontPath = "Assets/Delivery/ProjectFont.ttf";
            if (File.Exists(fontPath))
            {
                config.textFont = AssetDatabase.LoadAssetAtPath<Font>(fontPath);
                if (config.textFont == null) { throw new InvalidDataException("字型無法載入"); }
            }
            config.sharedAssetsOutput = "Assets/Delivery/Shared";
            config.sharedPrefabOutput = "Assets/Delivery/SharedPrefabs";
            config.autoCropMinimalNineSlice = false;
            config.ValidateSettings();
            var batch = JsonUtility.FromJson<Batch>(File.ReadAllText("batch.json"));
            var shared = new Dictionary<string,string>();
            int failed = 0;
            Directory.CreateDirectory("Evidence");
            using var delivery = String.IsNullOrEmpty(batch.packageDir) ? null : new PsdDelivery(batch.packageDir,null,"Assets/Delivery");
            if (delivery != null) { batch.views = delivery.Data.views; }
            else { PrepareSlices(batch); }
            var outputs = new Dictionary<string,string>();
            foreach (var view in batch.views)
            {
                var record = new Evidence { unity = Application.unityVersion };
                try
                {
                    Generate(view, config, record, shared, batch.libraryFonts, delivery);
                    if (batch.render) { RenderPage(view, record); }
                    outputs.Add(view.id, record.prefab);
                }
                catch (Exception ex)
                {
                    record.errors.Add(ex.ToString());
                }
                File.WriteAllText("Evidence/" + view.id + ".json", JsonUtility.ToJson(record, true));
                if (record.errors.Count > 0 || record.warnings.Count > 0)
                {
                    failed++;
                }
                Debug.Log("WF_VIEW " + view.id + " errors=" + record.errors.Count + " warnings=" + record.warnings.Count);
            }
            UnityEngine.Object.DestroyImmediate(config);
            if (failed > 0 || batch.views.Length == 0)
            {
                throw new InvalidOperationException("WF_FAILED " + failed);
            }
            if (delivery != null) { File.WriteAllText("resolved.json", JsonUtility.ToJson(batch,true)); }
            if (!String.IsNullOrEmpty(batch.start)) { LinkAndCheck(batch, outputs); }
            Debug.Log("WF_PASS " + Application.unityVersion + " views=" + batch.views.Length);
        }

        /// <summary>另啟一個編輯器程序，從交付清單重新解析並核對正式保存的版本與引用。</summary>
        public static void Reopen()
        {
            if (!Application.isBatchMode || !File.Exists(".workflow-probe")) { throw new InvalidOperationException(); }
            var batch = JsonUtility.FromJson<Batch>(File.ReadAllText("batch.json"));
            using var delivery = new PsdDelivery(batch.packageDir,null,"Assets/Delivery");
            foreach (var v in delivery.Data.views)
            {
                var before = JsonUtility.FromJson<Evidence>(File.ReadAllText("Evidence/" + v.id + ".json"));
                using var form = delivery.Open(v);
                if (!form.MatchesPreviousBuild(before.prefab)) { throw new InvalidDataException("重開後指紋不符 " + v.file); }
                var after = form.GeneratePrefab();
                string path = AssetDatabase.GetAssetPath(after);
                if (path != before.prefab || AssetDatabase.AssetPathToGUID(path) != before.guid || form.WrittenImages != 0 ||
                    !form.MatchesPreviousBuild(path) || form.Warnings.Count != 0) { throw new InvalidDataException("重開匯入失敗 " + v.file); }
                var root = PrefabUtility.LoadPrefabContents(path);
                var verified = new Evidence();
                try { Validate(root,v,verified,new Dictionary<string,string>(),true); }
                finally { PrefabUtility.UnloadPrefabContents(root); }
                if (verified.errors.Count != 0 || verified.styled != before.styled) { throw new InvalidDataException(v.file + String.Join(",",verified.errors)); }
                Debug.Log("WF_REOPEN " + v.file + " " + before.guid);
            }
            Debug.Log("WF_REOPEN_PASS " + delivery.Data.views.Length);
        }

        /// <summary>規格的邊距順序為左上右下，Unity 的 Vector4 依左下右上寫入。</summary>
        private static Vector4 Border(Item e)
        {
            return new Vector4(e.border[0], e.border[3], e.border[2], e.border[1]);
        }

        /// <summary>從 PSD 穩定編號指定九宮格和可交互性，不從可見文案猜測按鈕狀態。</summary>
        private static void Configure(PsdConversion form, View view)
        {
            var byId = new Dictionary<int,Item>();
            foreach (var e in view.entries) { byId.Add(e.id, e); }
            foreach (var root in form.Roots)
            {
                var group = byId[root.Layer.Id];
                if (group.name != root.Layer.Name) { throw new InvalidDataException(group.name); }
                foreach (var c in view.controls)
                {
                    if (root.Name != c.node) { continue; }
                    root.Options.interactable = c.enabled ? PsdSwitch.On : PsdSwitch.Off;
                    if (c.type == "slider")
                    {
                        root.Options.customSlider = true;
                        root.Options.min = 0;
                        root.Options.max = 1;
                        root.Options.value = c.value;
                        root.Options.direction = Slider.Direction.LeftToRight;
                    }
                }
                foreach (var child in root.Children)
                {
                    var e = byId[child.Layer.Id];
                    if (e.name != child.Layer.Name) { throw new InvalidDataException(e.name); }
                    if (e.kind == "Text") { continue; }
                    child.Options.imageType = e.slice ? PsdImageMode.Sliced : PsdImageMode.Simple;
                    if (e.slice)
                    {
                        child.Options.manualBorder = true;
                        child.Options.border = Border(e);
                    }
                }
            }
        }

        /// <summary>使用真實插件連續生成兩次，比對同一預製體識別碼和重寫數量。</summary>
        private static void Generate(View view, UGUIParser config, Evidence r, Dictionary<string,string> shared, bool libraryFonts, PsdDelivery delivery)
        {
            using var form = delivery == null ? new PsdConversion("Assets/Input/" + view.file, config) : delivery.Open(view);
            if (delivery == null)
            {
                form.OutputDirectory = "Assets/Delivery/" + view.id;
                Configure(form,view);
            }
            var first = form.GeneratePrefab();
            r.warnings.AddRange(form.Warnings);
            r.prefab = AssetDatabase.GetAssetPath(first);
            r.guid = AssetDatabase.AssetPathToGUID(r.prefab);
            r.written = form.WrittenImages;
            if (first == null || !form.MatchesPreviousBuild(r.prefab))
            {
                throw new InvalidDataException("首輪生成紀錄不符");
            }
            var second = form.GeneratePrefab();
            r.warnings.AddRange(form.Warnings);
            r.rewritten = form.WrittenImages;
            if (second == null || r.guid != AssetDatabase.AssetPathToGUID(AssetDatabase.GetAssetPath(second)) ||
                r.rewritten != 0 || !form.MatchesPreviousBuild(r.prefab))
            {
                r.errors.Add("重建改寫圖片或識別碼不同");
            }
            File.Copy(PsdConversion.ReportPath(r.prefab), "Evidence/" + view.id + ".plugin.json", true);
            if (libraryFonts && delivery == null) { ApplyFonts(view, r.prefab); }
            var root = PrefabUtility.LoadPrefabContents(r.prefab);
            try
            {
                Validate(root, view, r, shared, libraryFonts);
            }
            finally { PrefabUtility.UnloadPrefabContents(root); }
        }

        /// <summary>按設計尺寸換算回左上原點，檢查預製體序列化後的實際顯示範圍。</summary>
        private static void Bounds(RectTransform root, RectTransform target, Item e, Evidence r)
        {
            var corners = new Vector3[4];
            target.GetWorldCorners(corners);
            var a = root.InverseTransformPoint(corners[1]);
            var b = root.InverseTransformPoint(corners[3]);
            var actual = new Vector4(a.x-root.rect.xMin, root.rect.yMax-a.y, b.x-a.x, a.y-b.y);
            var expected = new Vector4(e.rect[0], e.rect[1], e.rect[2], e.rect[3]);
            // 零值 PSD 保留整幅貼圖，Unity 的水平 Slider 依實際數值把填充矩形縮到零寬。
            if (e.tag == "fill")
            {
                var slider = target.GetComponentInParent<Slider>();
                if (slider != null && slider.normalizedValue == 0f) { expected.z = 0f; }
            }
            if ((actual-expected).sqrMagnitude > 0.251f) { r.errors.Add(e.source+" rect "+actual+" expected "+expected); }
            r.rects++;
        }

        /// <summary>從控制槽位或子節點找唯一對應元件。相同圖片在同組也保留獨立實例。</summary>
        private static Graphic Locate(Transform group, Item e, HashSet<Graphic> used)
        {
            if (e.tag == "fill") { return group.GetComponent<Slider>().fillRect.GetComponent<Image>(); }
            if (e.tag == "bg")
            {
                var button = group.GetComponent<Button>();
                if (button != null) { return button.targetGraphic; }
                var bg = group.Find("Background");
                return bg == null ? null : bg.GetComponent<Image>();
            }
            if (!String.IsNullOrEmpty(e.path))
            {
                var target = group.parent.Find(e.path);
                return target == null ? null : target.GetComponent<Graphic>();
            }
            string name = e.name.Split('.')[0];
            if (name.StartsWith("ref ", StringComparison.Ordinal)) { name = name.Substring(4); }
            foreach (Transform child in group)
            {
                if (child.name != name) { continue; }
                var graphic = child.GetComponent<Graphic>();
                if (!used.Contains(graphic)) { return graphic; }
            }
            return null;
        }

        /// <summary>核對所有獨立文字、圖片引用、邊距及控件狀態，不能單憑預製體存在就通過。</summary>
        private static void Validate(GameObject root, View v, Evidence r, Dictionary<string,string> shared, bool libraryFonts)
        {
            var container = (RectTransform)root.transform;
            var dims = new Vector2(v.width,v.height);
            var scaler = root.GetComponent<CanvasScaler>();
            if (scaler != null && scaler.referenceResolution != dims) { r.errors.Add("畫布尺寸不符"); }
            // 載入的預製體沒有遊戲視窗，僅在未存回的驗收實例指定設計尺寸。
            container.sizeDelta = dims;
            var used = new HashSet<Graphic>();
            foreach (var control in v.controls)
            {
                var t = container.Find(control.node);
                if (control.type == "button")
                {
                    var b = t.GetComponent<Button>();
                    if (b == null || b.interactable != control.enabled || !b.targetGraphic.raycastTarget) { r.errors.Add(control.node+" 按鈕錯誤"); }
                    r.buttons++;
                    if (!control.enabled) { r.disabled++; }
                }
                else
                {
                    var s = t.GetComponent<Slider>();
                    if (s == null || s.interactable || s.direction != Slider.Direction.LeftToRight ||
                        Mathf.Abs(s.normalizedValue-control.value)>0.0001f) { r.errors.Add(control.node+" 進度錯誤"); }
                    r.meters++;
                }
            }
            if (root.GetComponentsInChildren<Button>(true).Length!=r.buttons ||
                root.GetComponentsInChildren<Slider>(true).Length!=r.meters) { r.errors.Add("控件數量不符"); }
            // 預製體按階層順序繪製。只比較啟用中的圖形，避免把模板裡已停用的滑塊誤當作視覺圖層。
            var graphics = new List<Graphic>();
            foreach (var item in root.GetComponentsInChildren<Graphic>(false))
            {
                if (item.enabled) { graphics.Add(item); }
            }
            var font = AssetDatabase.LoadAssetAtPath<Font>("Assets/Delivery/ProjectFont.ttf");
            foreach (var e in v.entries)
            {
                if (e.kind == "Group") { continue; }
                var parent = container.Find(e.parent);
                var graphic = Locate(parent,e,used);
                if (graphic == null || !used.Add(graphic)) { r.errors.Add(e.source+" missing "+e.name); continue; }
                if (r.ordered >= graphics.Count || graphics[r.ordered] != graphic)
                {
                    r.errors.Add(e.source+" 可見圖形順序不符");
                }
                r.ordered++;
                Bounds(container,graphic.rectTransform,e,r);
                if (e.kind == "Text")
                {
                    var label = (Text)graphic;
                    if (label.font == null || (font != null && label.font != font)) { r.errors.Add(e.source+" 字型引用有誤"); }
                    if (libraryFonts) { CheckTypeface(label,e,r); }
                    var align = e.align=="left" ? TextAnchor.MiddleLeft : e.align=="right" ? TextAnchor.MiddleRight : TextAnchor.MiddleCenter;
                    if (label.text.Replace("\r\n","\n").Replace("\r","\n") != e.text || label.fontSize!=e.size ||
                        label.alignment!=align || !String.Equals(ColorUtility.ToHtmlStringRGB(label.color),e.color.Substring(1),StringComparison.OrdinalIgnoreCase))
                    {
                        r.errors.Add(e.source+" text/size/align/color: "+label.text+" "+label.fontSize+" "+label.alignment+" "+ColorUtility.ToHtmlStringRGB(label.color));
                    }
                    r.texts++;
                }
                else
                {
                    var image = (Image)graphic;
                    if (image.sprite == null) { r.errors.Add(e.source+" 無圖片"); continue; }
                    string path = AssetDatabase.GetAssetPath(image.sprite);
                    if (string.IsNullOrEmpty(path) || !path.StartsWith("Assets/Delivery/",StringComparison.Ordinal)) { r.errors.Add(e.source+" 圖片路徑不符 "+path); }
                    if (e.slice)
                    {
                        if (image.type != Image.Type.Sliced || image.sprite.border != Border(e)) { r.errors.Add(e.source+" 邊距錯誤 "+image.sprite.border); }
                        r.slices++;
                    }
                    if (e.shared)
                    {
                        string key = e.name.Split('.')[0];
                        if (shared.TryGetValue(key,out string old) && path != old) { r.errors.Add(e.source+" 重複匯出"); }
                        shared[key] = path;
                        r.shared++;
                    }
                    r.sprites.Add(e.source+"|"+path);
                    r.images++;
                }
            }
            if (graphics.Count != r.ordered) { r.errors.Add("可見圖形數量不符"); }
        }
    }
}
