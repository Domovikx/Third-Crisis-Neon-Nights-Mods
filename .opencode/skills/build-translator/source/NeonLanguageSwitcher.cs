using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

namespace NeonTranslatorDX
{
    // In-game language switcher (F9 / the mini-button in the corner).
    //
    // Layout (2026-11-25 redesign): a rounded neon card docked to the BOTTOM
    // RIGHT corner, two columns of language rows, native names only, current
    // language highlighted in the game's pink accent. It is sized and anchored
    // so it never covers the main-menu buttons, at 1920x1080 and 1600x900.
    // Language order comes from config/language-priority.mts (JSON artifact, guarded by
    // .opencode/skills/build-translator/tests/menu.test.mts).
    // Own texts are excluded from scan-and-replace via SetSwitcherRoot.
    public class NeonLanguageSwitcher : MonoBehaviour
    {
        // code, native name, English name — in language-priority order.
        private static readonly string[][] Langs = new string[][]
        {
            new string[] { "en", "English", "English" },
            new string[] { "zh", "\u4e2d\u6587", "Chinese" },
            new string[] { "ru", "\u0420\u0443\u0441\u0441\u043a\u0438\u0439", "Russian" },
            new string[] { "es", "Espa\u00f1ol", "Spanish" },
            new string[] { "pt", "Portugu\u00eas", "Portuguese" },
            new string[] { "de", "Deutsch", "German" },
            new string[] { "ja", "\u65e5\u672c\u8a9e", "Japanese" },
            new string[] { "fr", "Fran\u00e7ais", "French" },
            new string[] { "pl", "Polski", "Polish" },
            new string[] { "ko", "\ud55c\uad6d\uc5b4", "Korean" },
            new string[] { "it", "Italiano", "Italian" },
        };

        // The corner chip (bottom-right) opens the language page.
        private const float Margin = 24f;
        private const float MiniW = 80f;
        private const float MiniH = 32f;

        private readonly KeyCode _toggleKey = KeyCode.F9;
        private readonly List<string> _available = new List<string>();
        private Canvas _canvas;
        private NeonLanguagePage _page;
        private Text _miniLabel;
        private Image _miniDot;
        private Font _font;
        private Font _fontBold;

        private static string[] FindLang(string code)
        {
            foreach (string[] row in Langs)
                if (string.Equals(row[0], code, StringComparison.OrdinalIgnoreCase))
                    return row;
            return null;
        }

        private void Start()
        {
            try
            {
                DiscoverLanguages();
                BuildUi();
                TranslatorPlugin.SetSwitcherRoot(_canvas.transform);
                EnsureEventSystem();
                SceneManager.sceneLoaded += OnSceneLoaded;
                RefreshHighlight();
                TranslatorPlugin.Log("Switcher: ready (" + string.Join(",", _available.ToArray()) + ")");
                // Debug/screenshot flag: `langpanel.txt` next to the DLL opens
                // the panel at start (normal play keeps it closed until F9).
                try
                {
                    string dllDir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
                    if (File.Exists(Path.Combine(dllDir, "langpanel.txt"))) TogglePanel();
                }
                catch { }
            }
            catch (Exception ex)
            {
                TranslatorPlugin.Log("Switcher error: " + ex.Message);
            }
        }

        private void Update()
        {
            try
            {
                if (Input.GetKeyDown(KeyCode.Escape) && _page != null && _page.IsOpen)
                {
                    _page.Close();
                    return;
                }
                if (Input.GetKeyDown(_toggleKey)) TogglePanel();
            }
            catch { }
        }

        private void OnSceneLoaded(Scene scene, LoadSceneMode mode)
        {
            try
            {
                EnsureEventSystem();
                RefreshHighlight();
            }
            catch { }
        }

        public static string DisplayName(string code)
        {
            string[] row = FindLang(code);
            return row != null ? row[1] : code.ToUpperInvariant();
        }

        /// Languages that actually have a dictionary next to the DLL (+ English).
        private void DiscoverLanguages()
        {
            _available.Clear();
            var have = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            have.Add("en");
            try
            {
                string dllDir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
                foreach (string f in Directory.GetFiles(dllDir, "patch_*.dat"))
                {
                    string name = Path.GetFileNameWithoutExtension(f);
                    if (name != null && name.Length > 6)
                    {
                        string code = name.Substring(6).Trim().ToLowerInvariant();
                        if (code.Length == 2) have.Add(code);
                    }
                }
            }
            catch (Exception ex)
            {
                TranslatorPlugin.Log("Switcher discover error: " + ex.Message);
            }
            foreach (string[] row in Langs)
                if (have.Contains(row[0])) _available.Add(row[0]);
            if (!_available.Contains("en")) _available.Insert(0, "en");
        }

        private void EnsureEventSystem()
        {
            try
            {
                UnityEngine.Object found = FindObjectOfType(typeof(EventSystem));
                if (found != null) return;
                var go = new GameObject("NeonTranslator_EventSystem",
                    typeof(EventSystem), typeof(StandaloneInputModule));
                DontDestroyOnLoad(go);
            }
            catch (Exception ex)
            {
                TranslatorPlugin.Log("Switcher eventsystem error: " + ex.Message);
            }
        }

        // ---------------------------------------------------------------- fonts

        private static Font FindLegacyFont(string name)
        {
            try
            {
                foreach (Font f in Resources.FindObjectsOfTypeAll<Font>())
                    if (f != null && f.name == name) return f;
            }
            catch { }
            return null;
        }

        private static Font RowFont(string code, Font fallback)
        {
            // Each row renders in its own script: the row itself proves the
            // font is available (tofu would be visible immediately).
            try
            {
                if (code == "zh")
                {
                    Font f = Font.CreateDynamicFontFromOSFont("Noto Sans SC", 18);
                    if (f != null) return f;
                }
                else if (code == "ja")
                {
                    Font f = Font.CreateDynamicFontFromOSFont("Noto Sans JP", 18);
                    if (f != null) return f;
                }
                else if (code == "ko")
                {
                    Font f = Font.CreateDynamicFontFromOSFont("Noto Sans KR", 18);
                    if (f != null) return f;
                    f = Font.CreateDynamicFontFromOSFont("Malgun Gothic", 18);
                    if (f != null) return f;
                }
            }
            catch { }
            return fallback;
        }

        // ------------------------------------------------------------------- ui

        private void BuildUi()
        {
            // Roboto Condensed is the game's dialogue face (bundled with the mod
            // and GDI-registered at init): latin + cyrillic here, Noto per row
            // for CJK.
            _fontBold = Font.CreateDynamicFontFromOSFont("Rubik", 20);
            _font = _fontBold;
            if (_font == null) _font = FindLegacyFont("Rubik");
            if (_font == null) _font = Font.CreateDynamicFontFromOSFont("Roboto Condensed", 20);
            if (_font == null) _font = FindLegacyFont("Roboto-Condensed");
            if (_font == null) _font = Font.CreateDynamicFontFromOSFont("Arial", 18);
            if (_font == null) _font = Resources.GetBuiltinResource<Font>("Arial.ttf");
            if (_font != null) TranslatorPlugin.Log("Switcher: UI font = " + _font.name);

            var canvasGo = new GameObject("NeonTranslator_LangUI");
            canvasGo.transform.SetParent(transform, false);
            _canvas = canvasGo.AddComponent<Canvas>();
            _canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            // Above the game's overlay canvases (their orders are ~1000). Unity
            // stores the order as int16: 100000 wraps to -31072 and the canvas
            // lands UNDER the menu (incident 2026-11-27).
            _canvas.sortingOrder = 32000;
            // 1 unit = 1 px: страница повторяет HTML-превью 1:1, а свои кегли
            // клампит сама (как CSS clamp) — масштаб не «плывёт» с размером окна.
            var scaler = canvasGo.AddComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ConstantPixelSize;
            scaler.scaleFactor = 1f;
            canvasGo.AddComponent<GraphicRaycaster>();

            DumpCanvases();
            TranslatorPlugin.Log("Switcher: screen " + Screen.width + "x" + Screen.height
                + " scale " + scaler.scaleFactor + " canvas " + canvasGo.GetComponent<RectTransform>().rect.width
                + "x" + canvasGo.GetComponent<RectTransform>().rect.height);
            BuildMiniButton(canvasGo);
            _page = new NeonLanguagePage(canvasGo.transform, _font, _fontBold,
                delegate { return TranslatorPlugin.CurrentLanguage; },
                delegate(string code) { SetLanguageFromPage(code); },
                new HashSet<string>(_available, StringComparer.OrdinalIgnoreCase));
        }

        private static string LayerName(int id)
        {
            try
            {
                foreach (SortingLayer sl in SortingLayer.layers)
                    if (sl.id == id) return sl.name;
            }
            catch { }
            return "?";
        }

        /// <summary>Диагностика: какие холсты игры выше/ниже нашего.</summary>
        private static void DumpCanvases()
        {
            try
            {
                foreach (Canvas c in UnityEngine.Object.FindObjectsOfType<Canvas>())
                {
                    if (c == null || !c.isRootCanvas) continue;
                    TranslatorPlugin.Log("Canvas: '" + c.gameObject.name + "' mode=" + c.renderMode
                        + " layer='" + LayerName(c.sortingLayerID) + "'(" + c.sortingLayerID
                        + ") order=" + c.sortingOrder + " active=" + c.isActiveAndEnabled);
                }
            }
            catch { }
        }

        private void BuildMiniButton(GameObject canvasGo)
        {
            // Subtle by design: a dim translucent pill in the corner, not a
            // white plate. The owner's reference is the TSSR language switch.
            RectTransform rt = NeonUiKit.Node("MiniButton", canvasGo.transform);
            NeonUiKit.Place(rt, 1f, 0f, -Margin, Margin, MiniW, MiniH);
            var bg = rt.gameObject.AddComponent<Image>();
            bg.sprite = NeonUiKit.Rounded(2, 64);
            bg.type = Image.Type.Sliced;
            bg.color = new Color(0.03f, 0.04f, 0.07f, 0.55f);
            var btn = rt.gameObject.AddComponent<Button>();
            var cb = btn.colors;
            cb.normalColor = Color.white;
            cb.highlightedColor = new Color(1.5f, 1.5f, 1.6f, 1f);
            cb.pressedColor = new Color(0.8f, 0.8f, 0.85f, 1f);
            cb.selectedColor = Color.white;
            cb.fadeDuration = 0.08f;
            btn.colors = cb;
            btn.targetGraphic = bg;
            btn.onClick.AddListener(TogglePanel);

            // Dim hairline, same family as the panel but at low alpha.
            RectTransform borderRt = NeonUiKit.Node("MiniButton Border", canvasGo.transform);
            NeonUiKit.Place(borderRt, 1f, 0f, -Margin - 1f, Margin - 1f, MiniW + 2f, MiniH + 2f);
            var border = borderRt.gameObject.AddComponent<Image>();
            border.sprite = NeonUiKit.Rounded(3, 64);
            border.type = Image.Type.Sliced;
            border.color = new Color(0.35f, 0.85f, 1f, 0.28f);
            border.raycastTarget = false;
            borderRt.SetSiblingIndex(rt.GetSiblingIndex());

            RectTransform dotRt = NeonUiKit.Node("MiniDot", rt);
            NeonUiKit.Place(dotRt, 0f, 0.5f, 9f, -3f, 6f, 6f);
            _miniDot = dotRt.gameObject.AddComponent<Image>();
            _miniDot.sprite = NeonUiKit.Rounded(2, 32);
            _miniDot.type = Image.Type.Sliced;
            _miniDot.color = new Color(NeonUiKit.Pink.r, NeonUiKit.Pink.g, NeonUiKit.Pink.b, 0.65f);
            _miniDot.raycastTarget = false;

            _miniLabel = NeonUiKit.Label("MiniLabel", rt, "RU", 14,
                new Color(0.9f, 0.93f, 1f, 0.78f), TextAnchor.MiddleCenter, _fontBold, true);
            NeonUiKit.Fill(_miniLabel.rectTransform).offsetMin = new Vector2(18f, 0f);

        }

        private void TogglePanel()
        {
            if (_page != null) _page.Toggle();
        }

        /// <summary>Выбор языка на странице: применить и обновить чип/страницу.</summary>
        internal void SetLanguageFromPage(string code)
        {
            try
            {
                if (!string.Equals(code, TranslatorPlugin.CurrentLanguage, StringComparison.OrdinalIgnoreCase))
                    TranslatorPlugin.SetLanguage(code);
                RefreshHighlight();
            }
            catch (Exception ex) { TranslatorPlugin.Log("Switcher page select error: " + ex.Message); }
        }

        private void RefreshHighlight()
        {
            try
            {
                string cur = TranslatorPlugin.CurrentLanguage ?? "en";
                if (_miniLabel != null) _miniLabel.text = cur.ToUpperInvariant();
                if (_miniDot != null)
                    _miniDot.color = IsCjk(cur) ? NeonUiKit.Cyan : NeonUiKit.Pink;
                if (_page != null) _page.Refresh();
            }
            catch { }
        }

        private static bool IsCjk(string lang)
        {
            return lang == "zh" || lang == "ja" || lang == "ko";
        }
    }
}
