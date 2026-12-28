using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEngine;
using UnityEngine.UI;
using View = UGF.EditorTools.PSD2UIForSM.PsdDelivery.View;
using Item = UGF.EditorTools.PSD2UIForSM.PsdDelivery.Item;
using UnityEngine.EventSystems;

namespace UGF.EditorTools.PSD2UIForSM
{
    public static partial class WorkflowProbe
    {
        /// <summary>在臨時實例上以一個設計像素對一個離屏像素渲染。只改相機和測試實例，不把設計尺寸存回預製體。</summary>
        private static void RenderPage(View v, Evidence record)
        {
            var root = (GameObject)PrefabUtility.InstantiatePrefab(AssetDatabase.LoadAssetAtPath<GameObject>(record.prefab));
            var cameraObject = new GameObject("VerificationCamera",typeof(Camera));
            var eventObject = new GameObject("Pointer",typeof(EventSystem));
            var target = RenderTexture.GetTemporary(v.width,v.height,24,RenderTextureFormat.ARGB32);
            var pixels = new Texture2D(v.width,v.height,TextureFormat.RGB24,false);
            var previous = RenderTexture.active;
            try
            {
                var camera = cameraObject.GetComponent<Camera>();
                camera.enabled = false;
                camera.orthographic = true;
                camera.orthographicSize = v.height*0.5f;
                camera.transform.position = new Vector3(0,0,-100);
                camera.clearFlags = CameraClearFlags.SolidColor;
                camera.backgroundColor = Color.black;
                camera.targetTexture = target;
                var scaler = root.GetComponent<CanvasScaler>();
                if (scaler != null) { scaler.enabled = false; }
                var canvas = root.GetComponent<Canvas>();
                canvas.renderMode = RenderMode.WorldSpace;
                canvas.worldCamera = camera;
                var frame = (RectTransform)root.transform;
                frame.sizeDelta = new Vector2(v.width,v.height);
                frame.pivot = new Vector2(.5f,.5f);
                frame.localScale = Vector3.one;
                frame.position = Vector3.zero;
                Canvas.ForceUpdateCanvases();
                camera.Render();
                RenderTexture.active = target;
                pixels.ReadPixels(new Rect(0,0,v.width,v.height),0,0);
                pixels.Apply();
                File.WriteAllBytes("Evidence/"+v.id+".png",pixels.EncodeToPNG());
                var raycaster = root.GetComponent<GraphicRaycaster>();
                foreach (var c in v.controls)
                {
                    if (!c.enabled) { continue; }
                    var e = Array.Find(v.entries,a=>{return a.source==c.background;});
                    var input = new PointerEventData(eventObject.GetComponent<EventSystem>());
                    input.position = new Vector2(e.rect[0]+e.rect[2]*0.5f,v.height-e.rect[1]-e.rect[3]*0.5f);
                    var hits = new List<RaycastResult>();
                    raycaster.Raycast(input,hits);
                    var b = root.transform.Find(c.node).GetComponent<Button>();
                    if (hits.Count==0 || hits[0].gameObject.GetComponentInParent<Button>()!=b)
                    {
                        record.errors.Add(c.background+" 按鈕中心未命中 "+hits.Count);
                    }
                    record.hitTests++;
                }
            }
            finally
            {
                RenderTexture.active = previous;
                UnityEngine.Object.DestroyImmediate(cameraObject);
                UnityEngine.Object.DestroyImmediate(eventObject);
                UnityEngine.Object.DestroyImmediate(root);
                UnityEngine.Object.DestroyImmediate(pixels);
                RenderTexture.ReleaseTemporary(target);
            }
        }
    }
}
