using System;
using System.IO;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.Events;
using UnityEngine;
using UnityEngine.UI;
using View = UGF.EditorTools.PSD2UIForSM.PsdDelivery.View;
using Item = UGF.EditorTools.PSD2UIForSM.PsdDelivery.Item;
using UnityEngine.Events;
using UnityEngine.EventSystems;

namespace UGF.EditorTools.PSD2UIForSM
{
    /// <summary>只在隔離專案生成共用切片、字型引用及選用的互動預覽。成品只依賴引擎原有元件。</summary>
    public static partial class WorkflowProbe
    {
        [Serializable] public class FlowEvidence
        {
            public string start;
            public List<string> passed = new List<string>();
            public List<string> disabled = new List<string>();
        }

        /// <summary>在外掛解析 ref 前匯入原始九宮格及多尺寸普通圖示，避免每個實例都寫出一張圖。</summary>
        private static void PrepareSlices(Batch batch)
        {
            if (batch.slices == null) { return; }
            foreach (var a in batch.slices)
            {
                var path = "Assets/Delivery/Shared/" + a.@base + ".png";
                var importer = AssetImporter.GetAtPath(path) as TextureImporter;
                if (importer == null) { throw new InvalidDataException("九宮格缺檔 " + path); }
                importer.textureType = TextureImporterType.Sprite;
                importer.spriteImportMode = SpriteImportMode.Single;
                importer.spriteBorder = new Vector4(a.border[0],a.border[3],a.border[2],a.border[1]);
                importer.spritePixelsPerUnit = 100;
                importer.mipmapEnabled = false;
                importer.npotScale = TextureImporterNPOTScale.None;
                importer.textureCompression = TextureImporterCompression.Uncompressed;
                importer.SaveAndReimport();
                if (AssetDatabase.LoadAssetAtPath<Sprite>(path) == null) { throw new InvalidDataException(path); }
            }
        }

        /// <summary>不同的字型角色按原始文字層對應，保留可編輯的文字元件。</summary>
        private static void ApplyFonts(View v, string file)
        {
            var root = PrefabUtility.LoadPrefabContents(file);
            try
            {
                // 豎屏圖在橫向編輯器檢視中仍需能操作上下導覽。擴展空白區並保留設計畫幅。
                if (v.height > v.width)
                {
                    var scaler = root.GetComponent<CanvasScaler>();
                    if (scaler != null) { scaler.screenMatchMode = CanvasScaler.ScreenMatchMode.Expand; }
                }
                var used = new HashSet<Graphic>();
                foreach (var e in v.entries)
                {
                    if (e.kind != "Text") { continue; }
                    var t = (Text)Locate(root.transform.Find(e.parent),e,used);
                    var face = AssetDatabase.LoadAssetAtPath<Font>("Assets/Delivery/Fonts/"+e.face+".ttf");
                    if (face == null || t == null || !used.Add(t)) { throw new InvalidDataException(e.source+" 字型綁定失敗"); }
                    t.font = face;
                    t.fontStyle = FontStyle.Normal;
                    t.resizeTextForBestFit = false;
                    // 單行在設計稿已完成測寬，避免文字框行高差造成中文字整行消失。
                    t.horizontalOverflow = HorizontalWrapMode.Overflow;
                    t.verticalOverflow = VerticalWrapMode.Overflow;
                }
                PrefabUtility.SaveAsPrefabAsset(root,file,out bool saved);
                if (!saved) { throw new InvalidDataException(file); }
            }
            finally { PrefabUtility.UnloadPrefabContents(root); }
        }

        /// <summary>重讀後按實際字型檔逐字核對，並檢查單行首選寬度，拒絕超寬或缺字。</summary>
        private static void CheckTypeface(Text label, Item e, Evidence r)
        {
            if (AssetDatabase.GetAssetPath(label.font) != "Assets/Delivery/Fonts/"+e.face+".ttf")
            {
                r.errors.Add(e.source+" 字型錯誤");
                return;
            }
            foreach (char ch in e.text)
            {
                if (Char.IsWhiteSpace(ch)) { continue; }
                if (!label.font.HasCharacter(ch)) { r.errors.Add(e.source+" 缺字 "+ch); }
                r.glyphs++;
            }
            if (label.preferredWidth > e.rect[2]+1) { r.errors.Add(e.source+" 文字寬度 "+label.preferredWidth+" > "+e.rect[2]); }
            r.styled++;
        }

        /// <summary>每個按鈕用原生序列化事件切換獨立狀態，無需自製執行期腳本。</summary>
        private static void LinkAndCheck(Batch batch, Dictionary<string,string> outputs)
        {
            const string path = "Assets/Delivery/PreviewFlow.prefab";
            var root = new GameObject("PreviewFlow");
            var pages = new Dictionary<string,GameObject>();
            try
            {
                foreach (var v in batch.views)
                {
                    var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(outputs[v.id]);
                    var instance = (GameObject)PrefabUtility.InstantiatePrefab(prefab, root.transform);
                    instance.name = v.id;
                    instance.SetActive(v.id == batch.start);
                    PrefabUtility.RecordPrefabInstancePropertyModifications(instance);
                    pages.Add(v.id,instance);
                }
                foreach (var v in batch.views)
                {
                    foreach (var a in v.actions)
                    {
                        var c = Array.Find(v.controls, item => { return item.background == a.from && item.enabled; });
                        var b = pages[v.id].transform.Find(c.node).GetComponent<Button>();
                        if (!b.interactable || b.onClick.GetPersistentEventCount() != 0) { throw new InvalidDataException(v.id+" "+c.node); }
                        UnityEventTools.AddBoolPersistentListener(b.onClick,pages[a.to].SetActive,true);
                        UnityEventTools.AddBoolPersistentListener(b.onClick,pages[v.id].SetActive,false);
                        b.onClick.SetPersistentListenerState(0,UnityEventCallState.EditorAndRuntime);
                        b.onClick.SetPersistentListenerState(1,UnityEventCallState.EditorAndRuntime);
                        PrefabUtility.RecordPrefabInstancePropertyModifications(b);
                    }
                }
                PrefabUtility.SaveAsPrefabAsset(root,path,out bool ok);
                if (!ok) { throw new InvalidDataException("無法保存演示"); }
            }
            finally { UnityEngine.Object.DestroyImmediate(root); }
            var loaded = (GameObject)PrefabUtility.InstantiatePrefab(AssetDatabase.LoadAssetAtPath<GameObject>(path));
            var events = new GameObject("TestInput",typeof(EventSystem));
            try
            {
                var input = new PointerEventData(events.GetComponent<EventSystem>()) { button = PointerEventData.InputButton.Left };
                var result = new FlowEvidence {start=batch.start};
                CheckActive(loaded.transform,batch.start);
                foreach (var v in batch.views)
                {
                    var current = loaded.transform.Find(v.id);
                    foreach (var c in v.controls)
                    {
                        if (c.type != "button") { continue; }
                        foreach (Transform t in loaded.transform) { t.gameObject.SetActive(t == current); }
                        var button = current.Find(c.node).GetComponent<Button>();
                        var target = Array.Find(v.actions,a=>{return a.from==c.background;});
                        if (button.interactable != (target != null)) { throw new InvalidDataException("事件狀態不符 "+v.id); }
                        ExecuteEvents.Execute<IPointerClickHandler>(button.gameObject,input,ExecuteEvents.pointerClickHandler);
                        var end = target == null ? v.id : target.to;
                        CheckActive(loaded.transform,end);
                        var mark = v.id + "/" + c.background + "/" + end;
                        if (c.enabled) { result.passed.Add(mark); }
                        else { result.disabled.Add(mark); }
                    }
                }
                File.WriteAllText("Evidence/flow.json",JsonUtility.ToJson(result,true));
                Debug.Log("WF_LINKED edges="+result.passed.Count+" disabled="+result.disabled.Count);
            }
            finally
            {
                UnityEngine.Object.DestroyImmediate(events);
                UnityEngine.Object.DestroyImmediate(loaded);
            }
        }

        /// <summary>驗證只顯示預期畫面，檢查重載後的嵌套頁面啟用狀態與跳轉結果。</summary>
        private static void CheckActive(Transform parent, string name)
        {
            bool found=false;
            foreach (Transform child in parent)
            {
                if (child.gameObject.activeSelf != (child.name==name)) { throw new InvalidDataException("跳轉不符 "+name+" "+child.name); }
                if (child.name==name) { found=true; }
            }
            if (!found) { throw new InvalidDataException("找不到頁面 "+name); }
        }
    }
}
