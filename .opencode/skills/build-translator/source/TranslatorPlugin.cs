using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using TMPro;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TextCore;
using UnityEngine.UI;

namespace NeonTranslatorDX
{
    public static class TranslatorPlugin
    {
        private static Dictionary<string, string> _translations;
        private static bool _initialized;
        private static string _logPath;
        private static string _currentLang = "en";
        private static TMP_FontAsset _cyrillicFont;
        private static int _fontInitDelay = -1;

        private static List<Component> _cachedComponents;
        private static bool _cacheValid = false;
        private static Dictionary<Component, string> _componentOriginalText;
        private static Dictionary<Component, string> _originalTexts;
        private static HashSet<string> _injectedGuids;
        private static Dictionary<string, string> _guidEnglish;
        private static Transform _switcherRoot;
        private static Type _lmType;
        private static Type _lineType;
        private static Type _uiLocType;
        private static Type _tmpType;
        private static Type _legacyType;

        private static FieldInfo _dictField;
        private static FieldInfo _onLangChangedField;
        private static FieldInfo _guidField;
        private static FieldInfo _origTextField;
        private static FieldInfo _lineIdField;
        private static FieldInfo _origTextJsonField;
        private static FieldInfo _textJsonField;

        private static FieldInfo _textMTextField;
        private static FieldInfo _tmpMTextField;
        private static FieldInfo _tmpHavePropChangedField;

        private static MethodInfo _setTextMethod;
        private static IDictionary _guidDict;
        private static bool _reflectionReady = false;


        // All runtime assets live next to the DLL (one mod folder), fonts in
        // its `fonts/` subfolder. Nothing is looked up in Managed/ any more.
        private static string FontsDir(string dllDir)
        {
            return Path.Combine(dllDir, "fonts");
        }

        private static uint RegisterFontFile(string dllDir, string fileName)
        {
            // GDI registration only (no Unity objects): safe to call early.
            try
            {
                string path = Path.Combine(FontsDir(dllDir), fileName);
                if (!File.Exists(path)) return 0;
                byte[] data = File.ReadAllBytes(path);
                uint added;
                IntPtr h = NativeMethods.AddFontMemResourceEx(data, (uint)data.Length, IntPtr.Zero, out added);
                if (h != IntPtr.Zero) Log("Font: registered " + fileName + " (" + added + ")");
                return added;
            }
            catch (Exception ex) { Log("Font: register error (" + fileName + ") - " + ex.Message); return 0; }
        }

        private static void RegisterShippedFonts(string dllDir)
        {
            RegisterFontFile(dllDir, "RobotoCondensed-Regular.ttf");
            RegisterFontFile(dllDir, "NotoSansSC.ttf");
            RegisterFontFile(dllDir, "NotoSansJP.ttf");
            RegisterFontFile(dllDir, "NotoSansKR.ttf");
            RegisterFontFile(dllDir, "NotoSansMarks.ttf");
            RegisterFontFile(dllDir, "Rubik-Medium.ttf");
        }

        private static void PreloadTranslationCharset(TMP_FontAsset target)
        {
            // Dictionary charset warm-up for the active language. The glyphs go
            // into our own dynamic face (NeonFonts), not into the game's static
            // atlas: TMP cannot grow it (FontEngine cannot re-read an OS font).
            if (_translations == null) return;
            TMP_FontAsset primary = target;
            if (primary == null)
            {
                try
                {
                    var all = Resources.FindObjectsOfTypeAll<TMP_FontAsset>();
                    foreach (var f in all) if (f.name == "Roboto-Condensed_DialogueUI") { primary = f; break; }
                    if (primary == null && all.Length > 0) primary = all[0];
                }
                catch { }
            }
            NeonFonts.PreloadChain(_currentLang, primary, _translations);
        }

        private static void TryInstallFonts()
        {
            if (_cyrillicFont != null) return;
            try
            {
                TMP_FontAsset primary = null;
                var all = Resources.FindObjectsOfTypeAll<TMP_FontAsset>();
                foreach (var f in all) if (f.name == "Roboto-Condensed_DialogueUI") { primary = f; break; }
                if (primary == null && all.Length > 0) primary = all[0];

                TMP_FontAsset face = NeonFonts.AssetForLang(_currentLang, primary);
                if (face == null) { _fontInitDelay = 10; return; }

                if (primary != null) NeonFonts.AttachFallbacks(primary, _currentLang);
                PreloadTranslationCharset(primary);

                _cyrillicFont = face;
                NeonTypography.LogPolicy(_currentLang);
                int baked = primary != null && primary.characterTable != null ? primary.characterTable.Count : 0;
                int dynamicChars = face.characterTable != null ? face.characterTable.Count : 0;
                Log("Font: chain '" + (primary != null ? primary.name : "?") + "' baked " + baked
                    + " -> dynamic " + face.name + " " + dynamicChars
                    + " (total " + (baked + dynamicChars) + " glyphs)");
                Log("Font: initialization complete (" + face.name + " chars " + dynamicChars + ")");
            }
            catch (Exception ex)
            {
                Log("Font: error - " + ex);
                _fontInitDelay = 10;
            }
        }

        private static string GetLogPath()
        {
            string dllPath = Assembly.GetExecutingAssembly().Location;
            string dllDir = Path.GetDirectoryName(dllPath);
            return Path.Combine(dllDir, "NeonTranslatorDX.log");
        }

        // Log master switch (no rebuild needed): create `nolog.txt` next to
        // the DLL to silence NeonTranslatorDX.log, delete it to resume.
        // The flag is re-checked at most once per 2 seconds.
        private static bool _logEnabled = true;
        private static int _logFlagNextCheck = 0;

        internal static void Log(string message)
        {
            try
            {
                int now = Environment.TickCount;
                if (now - _logFlagNextCheck >= 0)
                {
                    _logFlagNextCheck = now + 2000;
                    try
                    {
                        string dllDir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
                        bool off = File.Exists(Path.Combine(dllDir, "nolog.txt"));
                        if (off == _logEnabled)
                        {
                            _logEnabled = !off;
                            if (_logEnabled)
                                File.AppendAllText(GetLogPath(), "Log: enabled\n");
                        }
                    }
                    catch { }
                }
                if (!_logEnabled) return;
                File.AppendAllText(GetLogPath(), message + "\n");
            }
            catch { }
        }

        public static string Translate(string original)
        {
            string translated;
            return TryTranslate(original, out translated) ? translated : null;
        }

        /// <summary>
        /// Словарь → нормализованные кавычки → рантайм-строки (Manual/Log и пр.,
        /// которых нет в дампе). Единственная точка поиска перевода.
        /// </summary>
        internal static bool TryTranslate(string key, out string value)
        {
            value = null;
            if (string.IsNullOrEmpty(key)) return false;
            if (_translations != null && _translations.TryGetValue(key, out value)) return true;
            string norm = NormalizeQuotes(key);
            if (norm != key && _translations != null && _translations.TryGetValue(norm, out value)) return true;
            // Составная подпись выбора: игра склеивает «[Perversion 0/200] Accept»
            // из условия и текста; целиком такой строки в словаре нет (2026-11-28).
            if (TryCompositeChoice(norm, out value)) return true;
            // Панель квеста склеивает заголовок и описание в один текст с
            // переводами строк («From: The Cartel» + описание): целиком такой
            // строки в словаре нет — переводим построчно (2026-11-28).
            if (TryCompositeLines(norm, out value)) return true;
            // Игра режет реплику на куски: «(…» + «That dream must be messing
            // with my head. )». Целой строки в словаре нет, но обе половины
            // (или хотя бы хвост) — есть. Склеиваем перевод из частей.
            if (TrySplitComposite(norm, out value)) return true;
            // Игра обрезает реплику на rich-text теге: в словаре
            // «(I can hear someone in there», в рантайме — «…there...)».
            // Отрезаем ТОЛЬКО пунктуацию (буквы не трогаем — иначе можно
            // «перевести» начало другой фразы) (2026-11-29).
            if (TryPrefixPunctuation(norm, out value)) return true;
            // Кнопки паузы приходят КАПСОМ («RESUME»), а в словаре «Resume».
            if (TryTranslateIgnoreCase(norm, out value)) return true;
            // Строки, которые игра собирает в рантайме из слова + номера/имени:
            // «Autosave-1344…», «Save-1344…», «CH.1», «by RatedEhcs».
            if (TryRuntimeTemplate(norm, out value)) return true;
            return NeonPageData.RuntimeLookup(_currentLang, norm, out value);
        }

        /// <summary>
        /// Резолвер 0Harmony: сборка лежит рядом с нашей DLL (папка мода), а CLR
        /// ищет её в папке игры. Регистрируем ДО первого обращения к Harmony.
        /// </summary>
        static TranslatorPlugin()
        {
            try { AppDomain.CurrentDomain.AssemblyResolve += ResolveAssembly; }
            catch { }
        }

        private static Assembly ResolveAssembly(object sender, ResolveEventArgs args)
        {
            try
            {
                if (args != null && args.Name != null
                    && args.Name.StartsWith("0Harmony", StringComparison.Ordinal))
                {
                    string dir = _dllDir;
                    if (string.IsNullOrEmpty(dir))
                        dir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
                    string path = Path.Combine(dir, "0Harmony.dll");
                    if (File.Exists(path)) return Assembly.LoadFrom(path);
                }
            }
            catch { }
            return null;
        }

        /// <summary>
        /// Текст присвоен игрой: переводим ЗДЕСЬ (до отрисовки) и сразу применяем
        /// оформление. Рекурсия отсекается флагом `_inSet`.
        /// </summary>
        private static int _styleWatchLines;

        /// <summary>
        /// Точечный лог стиля диалога/журнала: БЕЗ стека и без полного пути —
        /// стоит копейки и работает всегда (ресёрч «жирный шрифт переезжает
        /// в чат», 2026-11-30).
        /// </summary>
        private static int _enableLogLines;
        private static int _regLogLines;


        /// <summary>
        /// Дешёвый детектор «канвас стал видимым»: игра включает панели через
        /// Canvas.enabled, а не SetActive, поэтому OnEnable текстов НЕ
        /// срабатывает и кнопки паузы/настроек жили по-английски до скана
        /// (2026-11-30). Здесь регистрируем тексты канваса сразу.
        /// </summary>

        /// <summary>
        /// Каждый кадр (дёшево): если у активного канваса изменилось число
        /// объектов в иерархии — там что-то создали (панель паузы собирается
        /// на секунду позже Esc). Сканируем ТОЛЬКО этот канвас (2026-11-30).
        /// </summary>
        private static readonly HashSet<int> _marked = new HashSet<int>();
        private static RectTransform _markerCanvas;

        /// <summary>Красная метка на ЭКРАНЕ в мировой позиции текста (отладка).</summary>
        internal static void MarkScreen(Vector3 worldPos, float size)
        {
            try
            {
                if (_markerCanvas == null)
                {
                    var go = new GameObject("DXMarkerCanvas");
                    UnityEngine.Object.DontDestroyOnLoad(go);
                    go.hideFlags = HideFlags.HideAndDontSave;
                    var cv = go.AddComponent<Canvas>();
                    cv.renderMode = RenderMode.ScreenSpaceOverlay;
                    cv.sortingOrder = 32000;
                    go.AddComponent<UnityEngine.UI.CanvasScaler>();
                    _markerCanvas = go.GetComponent<RectTransform>();
                }
                var mgo = new GameObject("mark");
                var img = mgo.AddComponent<UnityEngine.UI.Image>();
                img.color = new Color(1f, 0f, 0f, 0.85f);
                img.raycastTarget = false;
                var mrt = img.rectTransform;
                mrt.SetParent(_markerCanvas, false);
                mrt.anchorMin = Vector2.zero;
                mrt.anchorMax = Vector2.zero;
                mrt.pivot = Vector2.zero;
                Vector2 screen = RectTransformUtility.WorldToScreenPoint(null, worldPos);
                mrt.anchoredPosition = screen;
                mrt.sizeDelta = new Vector2(size, size);
            }
            catch { }
        }

        /// <summary>
        /// Отладка: рисуем цветной квадрат поверх текста, который переводим —
        /// видно, тот ли это объект, что на экране (2026-11-30).
        /// </summary>
        internal static void MarkText(TMP_Text t, Color color)
        {
            if (t == null) return;
            try
            {
                if (!_marked.Add(t.GetInstanceID())) return;
                var rt = t.transform as RectTransform;
                if (rt == null) return;
                var go = new GameObject("DXMarker");
                var img = go.AddComponent<UnityEngine.UI.Image>();
                img.color = color;
                img.raycastTarget = false;
                var mrt = img.rectTransform;
                mrt.SetParent(rt, false);
                mrt.sizeDelta = new Vector2(24f, 24f);
                mrt.anchoredPosition = Vector2.zero;
                mrt.SetAsLastSibling();
            }
            catch { }
        }



        /// <summary>Ищем английские подписи паузы и печатаем, где они живут.</summary>
        /// <summary>Дамп legacy-текстов с латиницей: ищем второй набор подписей.</summary>
        /// <summary>Полный дамп канвасов и их текстов при открытии паузы.</summary>

        /// <summary>
        /// Разовый дамп всех текстов паузы: путь, текст, экранная позиция,
        /// активен ли канвас. Нужен, чтобы отличить видимую копию от
        /// переводимой (два канваса с одним именем), 2026-11-30.
        /// </summary>
        /// <summary>Точечно: сработал ли OnEnable у текстов паузы (neon-watch.txt).</summary>
        internal static void LogEnable(TMP_Text text)
        {
            if (!_styleWatch || text == null || _enableLogLines > 200) return;
            try
            {
                string path = PathOf(text);
                if (path.IndexOf("Pause", StringComparison.OrdinalIgnoreCase) < 0) return;
                _enableLogLines++;
                Log("Enable[f" + Time.frameCount + "]: '" + Truncate(GetText(text), 28) + "' on " + path);
            }
            catch { }
        }

        internal static void WatchStyle(TMP_Text text, string what)
        {
            if (!_styleWatch || text == null || _styleWatchLines > 200) return;
            try
            {
                string path = PathOf(text);
                bool dialogue = path.IndexOf("/TextBox/Text", StringComparison.OrdinalIgnoreCase) >= 0;
                bool journal = path.IndexOf("DialogueHistory", StringComparison.OrdinalIgnoreCase) >= 0;
                if (!dialogue && !journal) return;
                _styleWatchLines++;
                string matInfo = "-";
                try
                {
                    var m = text.fontSharedMaterial;
                    if (m != null)
                    {
                        float dilate = m.HasProperty(ShaderUtilities.ID_FaceDilate)
                            ? m.GetFloat(ShaderUtilities.ID_FaceDilate) : -1f;
                        float ow = m.HasProperty(ShaderUtilities.ID_OutlineWidth)
                            ? m.GetFloat(ShaderUtilities.ID_OutlineWidth) : -1f;
                        float wN = m.HasProperty(ShaderUtilities.ID_WeightNormal)
                            ? m.GetFloat(ShaderUtilities.ID_WeightNormal) : -1f;
                        float wB = m.HasProperty(ShaderUtilities.ID_WeightBold)
                            ? m.GetFloat(ShaderUtilities.ID_WeightBold) : -1f;
                        matInfo = m.name + " dilate=" + dilate.ToString("0.00")
                            + " outline=" + ow.ToString("0.00")
                            + " wN=" + wN.ToString("0.00") + " wB=" + wB.ToString("0.00");
                    }
                }
                catch { }
                string weight = "?";
                try
                {
                    var prop = typeof(TMP_Text).GetProperty("fontWeight");
                    if (prop != null && prop.PropertyType == typeof(int))
                        weight = ((int)prop.GetValue(text, null)).ToString();
                }
                catch { }
                Log("Watch[f" + Time.frameCount + "]: " + what + " | font="
                    + (text.font != null ? text.font.name : "-") + " style=" + text.fontStyle
                    + " weight=" + weight + " size=" + Mathf.RoundToInt(text.fontSize)
                    + " mat=" + matInfo
                    + " | " + (journal ? "journal" : "chat"));
            }
            catch { }
        }

        private static int _textWriteLines;
        private static int _locCallLines;

        /// <summary>Трасса вызовов UILocalization (какой метод и какой текст).</summary>
        internal static void LogLocCall(string method, TMP_Text text)
        {
            if (!_debugTrace) return;
            if (_locCallLines > 150 || text == null) return;
            try
            {
                string path = GetTransformPath(text.transform);
                if (path.IndexOf("LoadCanvas", StringComparison.OrdinalIgnoreCase) < 0) return;
                _locCallLines++;
                Log("LocCall[f" + Time.frameCount + "]: " + method + " '" + Truncate(GetText(text), 40)
                    + "' " + NeonFonts.StyleState(text) + " on " + path);
            }
            catch { }
        }

        /// <summary>Трасса записей текста в списке сохранений (кто и что пишет).</summary>
        private static int _pauseWriteLines;

        internal static void LogTextWrite(TMP_Text text, string value, string kind)
        {
            if (!_debugTrace && !_styleWatch) return;
            if (text == null || string.IsNullOrEmpty(value)) return;
            try
            {
                string path = GetTransformPath(text.transform);
                // Пути паузы пишем ВСЕГДА (свой лимит), иначе общий кап съедает их.
                if (path.IndexOf("Pause", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    if (_pauseWriteLines++ < 500)
                        Log("PauseWrite[f" + Time.frameCount + "]: " + kind + "'"
                            + Truncate(value, 40) + "' on " + path);
                    return;
                }
                if (_textWriteLines > 3000) return;
                if (!_styleWatch
                    && path.IndexOf("SaveList", StringComparison.OrdinalIgnoreCase) < 0
                    && path.IndexOf("LoadCanvas", StringComparison.OrdinalIgnoreCase) < 0) return;
                _textWriteLines++;
                Log("TextWrite[f" + Time.frameCount + "]: " + kind + "'" + Truncate(value, 40)
                    + "' on " + path);
            }
            catch { }
        }

        internal static void OnTextAssigned(Component c, ref string value)
        {
            if (_inTextSet || c == null || string.IsNullOrEmpty(value) || _translations == null) return;
            try
            {
                if (IsSwitcherOwned(c) || NeonFontDebug.Owns(c)) return;
                string lookup = StripRichTags(value).Trim();
                if (lookup.Length == 0) return;
                string translated;
                if (!TryTranslate(lookup, out translated) || translated == lookup)
                {
                    // Текст переводить не нужно (числа, даты, имена файлов), но
                    // ЛИЦО всё равно ставим сразу: иначе дата на карточке живёт
                    // в тонком игровом Play до скана сцены (0.5–2 с) и «толстеет»
                    // на глазах (2026-11-29).
                    var same = c as TMP_Text;
                    if (same != null)
                    {
                        string samePath = GetTransformPath(same.transform);
                        NeonFonts.EnsureText(same, _currentLang, lookup);
                        NeonFonts.AssignFace(same, _currentLang, lookup, samePath);
                        ApplyTypography(same, samePath, lookup);
                        if (_debugTrace && samePath.IndexOf("LoadCanvas", StringComparison.OrdinalIgnoreCase) >= 0)
                            Log("FaceAtWrite[f" + Time.frameCount + "]: '" + Truncate(lookup, 24)
                                + "' " + NeonFonts.StyleState(same) + " on " + samePath);
                    }
                    StyleNow(c, lookup);
                    return;
                }
                _inTextSet = true;
                try { value = translated; }
                finally { _inTextSet = false; }
                string popPath = GetTransformPath(c.transform);
                if (_styleWatch && popPath.IndexOf("Pause", StringComparison.OrdinalIgnoreCase) >= 0)
                    Log("Write[f" + Time.frameCount + "]: '" + Truncate(lookup, 30) + "' -> '"
                        + Truncate(translated, 30) + "' on " + popPath);
                // Лицо ставим ЗДЕСЬ ЖЕ: кадровый проход этот компонент уже не
                // увидит (текст совпадёт с записанным переводом), и метка
                // оставалась в игровом шрифте (Level/Chapter на сохранениях,
                // 2026-11-29).
                var tmpComp = c as TMP_Text;
                if (tmpComp != null)
                    NeonFonts.AssignFace(tmpComp, _currentLang, translated, popPath);
                ApplyTypography(c, popPath, lookup);
                if (_lastSeen != null) _lastSeen[c] = translated;
                if (popPath.IndexOf("SaveList", StringComparison.OrdinalIgnoreCase) >= 0)
                    Log("Assign[f" + Time.frameCount + "]: '" + Truncate(lookup, 30)
                        + "' -> '" + Truncate(translated, 30) + "' "
                        + NeonFonts.StyleState(c as TMP_Text) + " on " + popPath);
            }
            catch (Exception ex) { Log("Hook error: " + ex.Message); }
        }

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void Initialize()
        {
            try
            {
                Log("Init at " + DateTime.Now);

                if (!_initialized)
                {
                    _initialized = true;
                    string dllDir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
                    _dllDir = dllDir;
                    NeonUiConfig.Load(Path.Combine(dllDir, "user-config.json"));
                    // Диагностические трассы — ТОЛЬКО если рядом лежит файл
                    // neon-trace.txt: в обычной игре они стоят денег (строки и
                    // построение путей каждый кадр) (2026-11-29).
                    try { _debugTrace = File.Exists(Path.Combine(dllDir, "neon-trace.txt")); }
                    catch { _debugTrace = false; }
                    try { _styleWatch = File.Exists(Path.Combine(dllDir, "neon-watch.txt")); }
                    catch { _styleWatch = false; }
                    try { _testMark = File.Exists(Path.Combine(dllDir, "neon-test.txt")); }
                    catch { _testMark = false; }
                    try { _hudProbe = File.Exists(Path.Combine(dllDir, "neon-hud.txt")); }
                    catch { _hudProbe = false; }
                    // <game>/mods/NeonTranslatorDX -> <game>
                    string gameDir = Path.GetDirectoryName(Path.GetDirectoryName(dllDir));
                    string lang = "en";
                    try
                    {
                        string langFile = Path.Combine(dllDir, "active_lang.txt");
                        if (File.Exists(langFile))
                        {
                            string cfg = File.ReadAllText(langFile).Trim().ToLowerInvariant();
                            if (cfg.Length == 2)
                                lang = cfg;
                        }
                    }
                    catch { }
                    string manifestMessage = ModManifest.Ensure(dllDir, gameDir);
                    if (manifestMessage != null) Log(manifestMessage);
                    _translations = TranslationLoader.Load(dllDir, gameDir, lang);
                    BuildCaseIndex();
                    _currentLang = lang;
                    Log("Lang: " + lang + ", source: " + TranslationLoader.LoadedSource);
                    Log("Translations: " + (_translations != null ? _translations.Count.ToString() : "null"));
                    RegisterShippedFonts(dllDir);
                    NeonFonts.Configure(dllDir);
                    NeonTypography.Configure(dllDir);
                    InstallHooks(dllDir);
                }

                InitReflection();
                ForceGameLanguageEnglish();
                LoadQaMode(Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location));
                SceneManager.sceneLoaded += OnSceneLoaded;
                Canvas.willRenderCanvases += OnPreRender;

                var go = new GameObject("NeonTranslator_Scanner");
                go.hideFlags = HideFlags.HideAndDontSave;
                GameObject.DontDestroyOnLoad(go);
                go.AddComponent<NeonLateUpdate>();
                go.AddComponent<NeonLanguageSwitcher>();

                Log("Init done");
                DumpAllTextComponents();

                InvalidateCache();
                ScanAllUiLocs();
                PopulateAllText();

                DumpTranslationsToFile();

                // Schedule deferred font init (SDF gen is heavy, delay a few frames)
                _fontInitDelay = 5;
            }
            catch (Exception ex)
            {
                Log("ERROR: " + ex.ToString());
            }
        }

        private static void OnSceneLoaded(Scene scene, LoadSceneMode mode)
        {
            Log("Scene loaded: " + scene.name);
            if (_cyrillicFont == null && _fontInitDelay == -1)
                _fontInitDelay = 3;
            PurgeDeadOriginals();
            InvalidateCache();
            _nextScanAt = 0; // новая сцена — пересканировать сразу
            _styleBurstUntil = Time.frameCount + 60;
            ScanAllUiLocs();
            PopulateAllText();
            DumpTranslationsToFile();
        }

        private static void InitReflection()
        {
            if (_reflectionReady) return;
            _lmType = GetType("ANToolkit.Localization.LanguageManager");
            _lineType = GetType("ANToolkit.Localization.TranslationJsonLine");
            _uiLocType = GetType("ANToolkit.Localization.UILocalization");
            _tmpType = GetType("TMPro.TMP_Text");
            _legacyType = GetType("UnityEngine.UI.Text");

            if (_lmType == null || _lineType == null || _uiLocType == null)
            { Log("Refl: types not found"); return; }

            _dictField = _lmType.GetField("_guidToTranslationDictionary",
                BindingFlags.Static | BindingFlags.NonPublic);
            _onLangChangedField = _lmType.GetField("OnLanguageChanged",
                BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic);
            _guidField = _uiLocType.GetField("guid",
                BindingFlags.Public | BindingFlags.Instance) ??
                _uiLocType.GetField("guid", BindingFlags.NonPublic | BindingFlags.Instance);
            _origTextField = _uiLocType.GetField("_originalText",
                BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance);

            _lineIdField = _lineType.GetField("lineId");
            _origTextJsonField = _lineType.GetField("originalText");
            _textJsonField = _lineType.GetField("text");

            _setTextMethod = _uiLocType.GetMethod("SetTextToTranslation",
                BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance);

            if (_dictField == null || _guidField == null)
            { Log("Refl: fields not found"); return; }

            if (_legacyType != null)
                _textMTextField = _legacyType.GetField("m_Text",
                    BindingFlags.Instance | BindingFlags.NonPublic);
            if (_tmpType != null)
                _tmpMTextField = _tmpType.GetField("m_text",
                    BindingFlags.Instance | BindingFlags.NonPublic) ??
                    _tmpType.GetField("m_Text",
                    BindingFlags.Instance | BindingFlags.NonPublic);
            if (_tmpType != null)
                _tmpHavePropChangedField = _tmpType.GetField("m_havePropertiesChanged",
                    BindingFlags.Instance | BindingFlags.NonPublic);

            _reflectionReady = true;
            Log("Refl: ready");
            DumpLanguageManagerApi();
            DumpLanguageValues();
        }

        /// <summary>Значения языковых полей: какие языки игра знает и какой выбран.</summary>
        private static void DumpLanguageValues()
        {
            try
            {
                const BindingFlags sf = BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic;
                foreach (var name in new[] { "Languages", "avaliableLanguages", "languageKeys", "languageOption", "LANG_SETTING" })
                {
                    var f = _lmType.GetField(name, sf);
                    if (f == null) continue;
                    object v = null;
                    try { v = f.GetValue(null); } catch { }
                    var dict = v as IDictionary;
                    if (dict != null)
                    {
                        var parts = new List<string>();
                        foreach (DictionaryEntry e in dict) parts.Add(Convert.ToString(e.Key) + "=" + Convert.ToString(e.Value));
                        Log("LM " + name + ": " + string.Join(" | ", parts));
                    }
                    else
                    {
                        Log("LM " + name + " = " + Convert.ToString(v));
                    }
                }
                var prop = _lmType.GetProperty("SerializedSelectedLanguage", sf);
                if (prop != null) Log("LM selected = " + Convert.ToString(prop.GetValue(null, null)));
                var avail = _lmType.GetMethod("GetAvaliableLanguages", sf);
                if (avail != null)
                {
                    var list = avail.Invoke(null, null);
                    var en = list as IEnumerable;
                    if (en != null)
                    {
                        var parts = new List<string>();
                        foreach (object item in en) parts.Add(Convert.ToString(item));
                        Log("LM available: " + string.Join(",", parts));
                    }
                }
            }
            catch (Exception ex) { Log("LM values error: " + ex.Message); }
        }

        /// <summary>Диагностика: какие методы/свойства у LanguageManager и какие языки он знает.</summary>
        private static void DumpLanguageManagerApi()
        {
            try
            {
                const BindingFlags all = BindingFlags.Public | BindingFlags.NonPublic |
                    BindingFlags.Static | BindingFlags.Instance | BindingFlags.DeclaredOnly;
                foreach (var m in _lmType.GetMethods(all))
                {
                    string n = m.Name.ToLowerInvariant();
                    if (n.Contains("lang") || n.Contains("translat") || n.Contains("local"))
                        Log("LM method: " + m.Name + " static=" + m.IsStatic + " args=" + m.GetParameters().Length);
                }
                foreach (var p in _lmType.GetProperties(all))
                {
                    string n = p.Name.ToLowerInvariant();
                    if (n.Contains("lang") || n.Contains("translat") || n.Contains("local"))
                        Log("LM prop: " + p.Name + " set=" + (p.GetSetMethod(true) != null));
                }
                foreach (var f in _lmType.GetFields(all))
                {
                    string n = f.Name.ToLowerInvariant();
                    if (n.Contains("lang") || n.Contains("translat") || n.Contains("local"))
                        Log("LM field: " + f.Name + " static=" + f.IsStatic);
                }
            }
            catch (Exception ex) { Log("LM dump error: " + ex.Message); }
        }

        /// <summary>
        /// База перевода — всегда английская: наши ключи английские, и если игра
        /// стоит на своём (японский/польский), замены не совпадают. Панель
        /// переключает НАШ язык, а язык игры держим English.
        /// </summary>
        private static void ForceGameLanguageEnglish()
        {
            if (!_reflectionReady) return;
            try
            {
                const BindingFlags sf = BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic;
                var prop = _lmType.GetProperty("SerializedSelectedLanguage", sf);
                string current = prop != null ? Convert.ToString(prop.GetValue(null, null)) : null;
                // Даже если поле уже English, игра могла остаться с локалью
                // прошлой сессии (меню на польском при selected=English):
                // принудительно перезагружаем английскую базу один раз.

                var method = _lmType.GetMethod("SetLanguage", sf);
                if (method == null || method.GetParameters().Length != 1)
                {
                    Log("ForceEn: SetLanguage not found (current " + current + ")");
                    return;
                }
                Type param = method.GetParameters()[0].ParameterType;
                object arg;
                if (param == typeof(string)) arg = "English";
                else
                {
                    // SetLanguage(LanguageData): Languages — это
                    // Dictionary<enum Language, LanguageData>, а НЕ строковый
                    // словарь (проверено 2026-11-27: Contains("English") всегда
                    // false, поэтому база оставалась на языке прошлой сессии —
                    // меню на польском при нашем переводе).
                    var langsField = _lmType.GetField("Languages", sf);
                    var langs = langsField != null ? langsField.GetValue(null) as IDictionary : null;
                    arg = null;
                    if (langs != null)
                    {
                        foreach (DictionaryEntry e in langs)
                        {
                            if (string.Equals(Convert.ToString(e.Key), "English", StringComparison.OrdinalIgnoreCase))
                            {
                                arg = e.Value;
                                break;
                            }
                        }
                    }
                    if (arg == null)
                    {
                        DumpLanguageApi();
                        Log("ForceEn: Languages[English] not found (param " + param.Name + ")");
                        return;
                    }
                }
                method.Invoke(null, new object[] { arg });

                // Зафиксировать выбор в настройке игры, иначе при смене сцены
                // она вернёт язык прошлой сессии и наш перевод перестанет
                // совпадать с оригиналом.
                var selProp = _lmType.GetProperty("SerializedSelectedLanguage", sf);
                if (selProp != null && selProp.CanWrite)
                {
                    try
                    {
                        // Свойство — enum Language, а не строка.
                        object enumValue = Enum.Parse(selProp.PropertyType, "English", true);
                        selProp.SetValue(null, enumValue, null);
                    }
                    catch (Exception ex2) { Log("ForceEn: cannot persist selected language - " + ex2.Message); }
                }
                Log("ForceEn: game language '" + current + "' -> English");
            }
            catch (Exception ex) { Log("ForceEn error: " + ex.Message); }
        }

        /// <summary>
        /// Диагностика API игры: какие у LanguageManager поля/свойства и что такое
        /// `Languages`. Нужна, потому что игра отдаёт SetLanguage(LanguageData),
        /// а не строку, и словарь языков лежит не там, где ожидалось.
        /// </summary>
        private static void DumpLanguageApi()
        {
            try
            {
                const BindingFlags sf = BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic;
                foreach (FieldInfo fi in _lmType.GetFields(sf))
                    Log("LM field: " + fi.Name + " : " + fi.FieldType.FullName);
                foreach (PropertyInfo pi in _lmType.GetProperties(sf))
                    Log("LM prop: " + pi.Name + " : " + pi.PropertyType.FullName);
                foreach (MethodInfo mi in _lmType.GetMethods(sf))
                {
                    if (mi.Name.IndexOf("Language", StringComparison.OrdinalIgnoreCase) < 0) continue;
                    var ps = mi.GetParameters();
                    Log("LM method: " + mi.Name + "(" + (ps.Length > 0 ? ps[0].ParameterType.FullName : "") + ")");
                }

                var field = _lmType.GetField("Languages", sf);
                object value = field != null ? field.GetValue(null) : null;
                Log("LM Languages: field=" + (field != null ? field.FieldType.FullName : "null")
                    + " value=" + (value != null ? value.GetType().FullName : "null"));
                var en = value as System.Collections.IEnumerable;
                if (en != null && !(value is string))
                {
                    int n = 0;
                    foreach (object item in en)
                    {
                        if (item == null) continue;
                        if (n == 0)
                        {
                            Log("LM Languages[0] type=" + item.GetType().FullName + " str=" + item);
                            foreach (FieldInfo f in item.GetType().GetFields(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance))
                                Log("   item field: " + f.Name + " : " + f.FieldType.Name + " = " + f.GetValue(item));
                            foreach (PropertyInfo pp in item.GetType().GetProperties(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance))
                            {
                                try { Log("   item prop: " + pp.Name + " : " + pp.PropertyType.Name + " = " + pp.GetValue(item, null)); }
                                catch { Log("   item prop: " + pp.Name + " (read failed)"); }
                            }
                        }
                        n++;
                    }
                    Log("LM Languages count=" + n);
                }
            }
            catch (Exception ex) { Log("LM dump error: " + ex.Message); }
        }

        private static IDictionary GetOrCreateGuidDict()
        {
            if (_guidDict != null) return _guidDict;
            var val = _dictField.GetValue(null) as IDictionary;
            if (val == null)
            {
                val = (IDictionary)Activator.CreateInstance(typeof(Dictionary<string, IDictionary>));
                _dictField.SetValue(null, val);
            }
            _guidDict = val;
            return val;
        }

        private static IDictionary GetLangDict(string lang)
        {
            var outer = GetOrCreateGuidDict();
            if (outer.Contains(lang))
            {
                var inner = outer[lang] as IDictionary;
                if (inner != null) return inner;
            }
            var innerDictType = typeof(Dictionary<,>).MakeGenericType(typeof(string), _lineType);
            var innerDict = (IDictionary)Activator.CreateInstance(innerDictType);
            outer[lang] = innerDict;
            return innerDict;
        }

        private static void SetJsonField(FieldInfo field, object obj, object val)
        {
            if (field != null) field.SetValue(obj, val);
        }

        private static void AddTranslation(string guid, string english, string russian)
        {
            if (_injectedGuids == null) _injectedGuids = new HashSet<string>();
            if (_guidEnglish == null) _guidEnglish = new Dictionary<string, string>();
            _injectedGuids.Add(guid);
            _guidEnglish[guid] = english;

            var ruDict = GetLangDict("Russian");
            var enDict = GetLangDict("English");

            if (!ruDict.Contains(guid))
            {
                var ruLine = Activator.CreateInstance(_lineType);
                SetJsonField(_lineIdField, ruLine, guid);
                SetJsonField(_origTextJsonField, ruLine, english);
                SetJsonField(_textJsonField, ruLine, russian);
                ruDict[guid] = ruLine;
            }

            if (!enDict.Contains(guid))
            {
                var enLine = Activator.CreateInstance(_lineType);
                SetJsonField(_lineIdField, enLine, guid);
                SetJsonField(_origTextJsonField, enLine, english);
                SetJsonField(_textJsonField, enLine, russian);
                enDict[guid] = enLine;
            }
        }

        private static void TriggerLanguageChanged()
        {
            if (_onLangChangedField == null) return;
            var unityEvent = _onLangChangedField.GetValue(null);
            if (unityEvent == null) return;
            var invokeMethod = unityEvent.GetType().GetMethod("Invoke", Type.EmptyTypes);
            if (invokeMethod != null) invokeMethod.Invoke(unityEvent, null);
        }

        /// <summary>
        /// Поставить хуки Harmony на сеттеры текста. `noharmony.txt` рядом с DLL
        /// отключает их (аварийный выключатель), при ошибке — просто лог.
        /// </summary>
        private static void InstallHooks(string dllDir)
        {
            try
            {
                if (File.Exists(Path.Combine(dllDir, "noharmony.txt")))
                {
                    Log("Harmony: отключён файлом noharmony.txt");
                    return;
                }
                string path = Path.Combine(dllDir, "0Harmony.dll");
                if (!File.Exists(path))
                {
                    Log("Harmony: нет 0Harmony.dll — работаю покадровым путём");
                    return;
                }
                var harmony = new HarmonyLib.Harmony("neon.translator.dx");
                // Патчим ПО ОДНОМУ классу: один несовместимый перегруженный
                // метод не должен отменять все остальные хуки (2026-11-29).
                // Патчим ВСЕ вложенные классы хуков (в них и логгеры WhoSets).
                var patches = new List<Type>();
                foreach (Type nested in typeof(NeonHooks).GetNestedTypes(
                    System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.NonPublic))
                    patches.Add(nested);
                int ok = 0;
                foreach (Type t in patches)
                {
                    try { harmony.CreateClassProcessor(t).Patch(); ok++; }
                    catch (Exception ex) { Log("Harmony: " + t.Name + " — " + ex.Message); }
                }
                Log("Harmony: перехват сеттеров текста включён (" + ok + "/" + patches.Count + ")");
                PatchNameTagComponent(harmony);
            }
            catch (Exception ex) { Log("Harmony: " + ex.Message + " (работаю покадровым путём)"); }
        }

        private static readonly HashSet<string> EnglishSeen = new HashSet<string>();

        /// <summary>
        /// Детектор «английский дожил до рендера»: текст ещё латиница, но у нас
        /// для него есть перевод. Пишем путь и кадр — по нему видно, какая
        /// ветка записи обходит хуки (2026-11-29).
        /// </summary>
        private static void DetectEnglishOnScreen()
        {
            if (!_debugTrace) return;
            if (Time.frameCount % 15 != 0) return;
            if (_cachedComponents == null || _translations == null) return;
            if (EnglishSeen.Count > 200) return;
            foreach (var c in _cachedComponents)
            {
                var t = c as TMP_Text;
                if (t == null) continue;
                string cur = GetText(c);
                if (string.IsNullOrEmpty(cur)) continue;
                string lookup = StripRichTags(cur).Trim();
                if (lookup.Length < 3) continue;
                bool hasLatin = false, hasCyr = false;
                for (int i = 0; i < lookup.Length; i++)
                {
                    char ch = lookup[i];
                    if ((ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z')) hasLatin = true;
                    else if ((ch >= 'А' && ch <= 'я') || ch == 'Ё' || ch == 'ё') hasCyr = true;
                    if (hasLatin && hasCyr) break;
                }
                if (!hasLatin || hasCyr) continue;
                string translated;
                if (!TryTranslate(lookup, out translated) || translated == lookup) continue;
                string path = PathOf(c);
                if (!EnglishSeen.Add(path)) continue;
                Log("EnglishOnScreen[f" + Time.frameCount + "]: '" + Truncate(lookup, 50)
                    + "' on " + path);
            }
        }

        /// <summary>Держим белый текст + обводку у меню/заголовков.</summary>
        private static void EnforceTitleStyles()
        {
            try
            {
                DetectEnglishOnScreen();
                if (_cachedComponents == null) return;
                // Лицо правим только «вспышкой» после смены языка/сцены: в
                // установившемся режиме подмена лица каждый кадр дралась с игрой
                // и шрифт мигал.
                bool burst = Time.frameCount < _styleBurstUntil;
                foreach (var c in _cachedComponents)
                {
                    var t = c as TMP_Text;
                    if (t == null) continue;
                    string path;
                    if (!_paths.TryGetValue(c, out path))
                    {
                        path = GetTransformPath(t.transform);
                        _paths[c] = path;
                    }
                    if (_debugTrace && (path.IndexOf("SaveList", StringComparison.OrdinalIgnoreCase) >= 0
                        || path.IndexOf("LoadCanvas", StringComparison.OrdinalIgnoreCase) >= 0
                        || path.IndexOf("DialogueHistory", StringComparison.OrdinalIgnoreCase) >= 0
                        || path.IndexOf("/TextBox/Text", StringComparison.OrdinalIgnoreCase) >= 0))
                        NeonFonts.TraceName(t, path);
                    if (NeonFonts.IsSpeakerNamePath(path))
                    {
                        NeonFonts.TraceName(t, path);
                        // Имя: кегль/подгонка могли посчитаться до того, как
                        // игра выставила шрифт и размеры (баг «то вылезает, то
                        // нет»), поэтому держим их этим же проходом (2026-11-29).
                        // Лицо НЕ трогаем (его ставит AssignFace при переводе) —
                        // только кегль/подгонка/цвет/материал. Иначе каждый кадр
                        // RestoreFont+swap и шрифт мигает.
                        // Игровой DialogueNameTag уже выключен, поэтому лицо
                        // можно держать всегда: подменяем только если оно
                        // реально не наше (без драки каждый кадр).
                        NeonFonts.EnsureTitleFaceAndStyle(t, _currentLang, path);
                        NeonFonts.EnsureReadableName(t, path);
                        continue;
                    }
                    // Служебные подписи (версия): держим оформление каждым
                    // кадром, чтобы F8-правки обводки применялись сразу.
                    if (path.IndexOf("Version UI", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        NeonFonts.AssignFace(t, _currentLang, NeonFonts.StyleState(t), path);
                        continue;
                    }
                    if (!NeonFonts.IsMenuTitlePath(path)) continue;
                    if (burst) NeonFonts.EnsureTitleFaceAndStyle(t, _currentLang, path);
                    else NeonFonts.EnsureTitleStyle(t, path);
                }
            }
            catch (Exception ex) { Log("TitleStyle error: " + ex.Message); }
        }

        /// <summary>
        /// Игровой `DialogueNameTag` каждый кадр возвращает имени свой стиль
        /// (36/UpperCase/Orbitron) и перебивает наш. Глушим его Update/
        /// LateUpdate: сам компонент жив (цвет плашки не ломаем), но стиль
        /// больше не переписывается (2026-11-29).
        /// </summary>
        private static void PatchNameTagComponent(HarmonyLib.Harmony harmony)
        {
            try
            {
                Type t = HarmonyLib.AccessTools.TypeByName("DialogueNameTag");
                if (t == null) { Log("NameTag hook: тип DialogueNameTag не найден"); return; }
                var postfix = new HarmonyLib.HarmonyMethod(
                    typeof(NeonHooks).GetMethod("RestyleNameTag",
                        System.Reflection.BindingFlags.Static | System.Reflection.BindingFlags.NonPublic));
                var locPostfix = new HarmonyLib.HarmonyMethod(
                    typeof(NeonHooks).GetMethod("AfterLocalization",
                        System.Reflection.BindingFlags.Static | System.Reflection.BindingFlags.NonPublic));
                int n = 0;
                var names = new List<string>();
                foreach (string name in new[] { "OnEnable", "Start", "Awake", "Update", "LateUpdate" })
                {
                    var mi = HarmonyLib.AccessTools.Method(t, name);
                    if (mi == null) continue;
                    harmony.Patch(mi, postfix: postfix);
                    n++;
                    names.Add(name);
                }
                Log("NameTag hook: postfix на " + n + " методов (" + string.Join(",", names.ToArray()) + ")");

                // Главный источник мигания (логи WhoSets 2026-11-29):
                // DialogueUI.PopulateNameTag ставит имени игровой шрифт
                // (Orbitron UI Black Outline NotifEntry) уже ПОСЛЕ нашего
                // прохода — виден один «кривой» кадр. Ставим postfix и красим
                // имена сразу, в том же вызове.
                PatchDialogueNames(harmony);

                // Стиль может применяться внутри UILocalization (у текста имени
                // именно она). Вешаем postfix на её методы локализации/обновления.
                Type loc = HarmonyLib.AccessTools.TypeByName("UILocalization");
                if (loc != null)
                {
                    var sb = new System.Text.StringBuilder();
                    int hits = 0;
                    foreach (var mi in loc.GetMethods(System.Reflection.BindingFlags.Instance
                        | System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.NonPublic))
                    {
                        string nm = mi.Name.ToLowerInvariant();
                        if (!(nm.Contains("settext") || nm.Contains("localize") || nm.Contains("apply")
                              || nm == "update" || nm.Contains("refresh") || nm.Contains("onlanguage")
                              || nm == "onenable" || nm == "awake" || nm == "start" || nm.Contains("translate")))
                            continue;
                        try { harmony.Patch(mi, postfix: locPostfix); hits++; if (sb.Length > 0) sb.Append(","); sb.Append(mi.Name); }
                        catch { }
                    }
                    Log("UILoc hook: postfix на " + hits + " методов (" + sb + ")");
                }
                else Log("UILoc hook: тип UILocalization не найден");
            }
            catch (Exception ex) { Log("NameTag hook error: " + ex.Message); }
        }

        /// <summary>
        /// Postfix на DialogueUI.PopulateNameTag(s): игра выставляет имена после
        /// нас, поэтому сразу после её записи возвращаем наш стиль — в том же
        /// кадре, до рендера (2026-11-29).
        /// </summary>
        private static void PatchDialogueNames(HarmonyLib.Harmony harmony)
        {
            try
            {
                Type t = HarmonyLib.AccessTools.TypeByName("DialogueUI");
                if (t == null)
                {
                    foreach (var asm in AppDomain.CurrentDomain.GetAssemblies())
                    {
                        try
                        {
                            foreach (var candidate in asm.GetTypes())
                            {
                                if (candidate.Name != "DialogueUI") continue;
                                t = candidate;
                                break;
                            }
                        }
                        catch { }
                        if (t != null) break;
                    }
                }
                if (t == null) { Log("DialogueUI hook: тип не найден"); return; }
                var postfix = new HarmonyLib.HarmonyMethod(
                    typeof(NeonHooks).GetMethod("RestyleDialogueNames",
                        System.Reflection.BindingFlags.Static | System.Reflection.BindingFlags.NonPublic));
                int hits = 0;
                var list = new System.Text.StringBuilder();
                foreach (var mi in t.GetMethods(System.Reflection.BindingFlags.Instance
                    | System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.NonPublic
                    | System.Reflection.BindingFlags.DeclaredOnly))
                {
                    if (mi.Name != "PopulateNameTag" && mi.Name != "PopulateNameTags") continue;
                    try
                    {
                        harmony.Patch(mi, postfix: postfix);
                        hits++;
                        if (list.Length > 0) list.Append(",");
                        list.Append(mi.Name).Append('(');
                        var ps = mi.GetParameters();
                        for (int i = 0; i < ps.Length; i++)
                        {
                            if (i > 0) list.Append(',');
                            list.Append(ps[i].ParameterType.Name);
                        }
                        list.Append(')');
                    }
                    catch (Exception ex) { Log("DialogueUI patch " + mi.Name + ": " + ex.Message); }
                }
                Log("DialogueUI hook: postfix на " + hits + " (" + list + ")");
            }
            catch (Exception ex) { Log("DialogueUI hook error: " + ex.Message); }
        }

        private static void ScanAllUiLocs()
        {
            if (!_reflectionReady) return;

            try
            {
                var uiLocs = UnityEngine.Object.FindObjectsOfType(_uiLocType, true);
                int added = 0;

                if (_componentOriginalText == null)
                    _componentOriginalText = new Dictionary<Component, string>();

                foreach (var uiLoc in uiLocs)
                {
                    string g = _guidField.GetValue(uiLoc) as string;
                    if (string.IsNullOrEmpty(g)) continue;

                    var go = ((Component)uiLoc).gameObject;
                    Component textComp = null;
                    if (_tmpType != null) textComp = go.GetComponent(_tmpType);
                    if (textComp == null && _legacyType != null) textComp = go.GetComponent(_legacyType);
                    if (textComp == null && _tmpType != null) textComp = go.GetComponentInChildren(_tmpType, true);
                    if (textComp == null && _legacyType != null) textComp = go.GetComponentInChildren(_legacyType, true);
                    if (textComp == null) continue;

                    // Use _originalText from UILocalization (always stores the English original)
                    string orig = _origTextField != null
                        ? (_origTextField.GetValue(uiLoc) as string ?? "")
                        : GetText(textComp);
                    if (string.IsNullOrEmpty(orig)) continue;
                    orig = orig.Trim();

                    // Cache original text for PopulateAllText fallback
                    _componentOriginalText[textComp] = orig;

                    if (_translations.ContainsKey(orig))
                    {
                        var outer = GetOrCreateGuidDict();
                        bool alreadyInRussian = false;
                        if (outer.Contains("Russian"))
                        {
                            var ruDict = outer["Russian"] as IDictionary;
                            if (ruDict != null && ruDict.Contains(g)) alreadyInRussian = true;
                        }

                        if (!alreadyInRussian)
                        {
                            AddTranslation(g, orig, _translations[orig]);
                            added++;
                        }
                    }
                }

                if (added > 0)
                {
                    Log("ScanAll: added " + added + " new GUID translations");
                    TriggerLanguageChanged();
                }
            }
            catch (Exception ex)
            {
                Log("ScanAll error: " + ex.Message);
            }
        }

        internal static string GetText(Component c)
        {
            if (c == null) return null;
            // Типизированный доступ вместо рефлексии: `GetProperty("text")` на
            // каждый текст каждый кадр — это микросекунды и аллокации, из-за
            // которых игра подёргивалась (2026-11-29).
            var tmp = c as TMP_Text;
            if (tmp != null) return tmp.text;
            var legacy = c as UnityEngine.UI.Text;
            if (legacy != null) return legacy.text;
            return null;
        }

        internal static void SetTextFieldDirect(Component c, string value)
        {
            if (c == null) return;
            var tmp = c as TMP_Text;
            if (tmp != null)
            {
                tmp.text = value;
                return;
            }
            var legacy = c as UnityEngine.UI.Text;
            if (legacy != null) legacy.text = value;
        }

        private static List<Component> FindAllTextComponents()
        {
            var result = new List<Component>();
            // includeInactive: у игры куча панелей создана НО ВЫКЛЮЧЕНА на старте.
            // Без этого они попадали в список только после включения и до
            // следующего скана висели английскими (владелец: «многое на
            // английском, потом переключается», 2026-11-29).
            if (_tmpType != null)
            {
                var found = UnityEngine.Object.FindObjectsOfType(_tmpType, true);
                foreach (var obj in found)
                {
                    result.Add((Component)obj);
                }
            }
            if (_legacyType != null)
            {
                var found = UnityEngine.Object.FindObjectsOfType(_legacyType, true);
                foreach (var obj in found)
                {
                    result.Add((Component)obj);
                }
            }
            return result;
        }

        // ------------------------------------------------------------------
        // QA-лог: включается файлом qa_mode.txt рядом с DLL (или кнопкой в
        // панели языков). Пишет только промахи и замены — то, что нужно, чтобы
        // пройти игру и собрать непереведённые строки без скриншотов.
        // ------------------------------------------------------------------
        private static bool _qaMode;
        private static string _qaPath;
        private static readonly HashSet<string> _qaSeen = new HashSet<string>();
        private static int _qaLines;

        internal static bool QaMode { get { return _qaMode; } }

        internal static void LoadQaMode(string dllDir)
        {
            _qaPath = Path.Combine(dllDir, "qa_log.txt");
            try { _qaMode = File.Exists(Path.Combine(dllDir, "qa_mode.txt")); }
            catch { _qaMode = false; }
        }

        internal static void ToggleQaMode()
        {
            string dllDir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
            _qaMode = !_qaMode;
            try
            {
                string flag = Path.Combine(dllDir, "qa_mode.txt");
                if (_qaMode) File.WriteAllText(flag, "1");
                else if (File.Exists(flag)) File.Delete(flag);
                Log("QA mode: " + (_qaMode ? "on" : "off"));
            }
            catch (Exception ex) { Log("QA mode error: " + ex.Message); }
        }

        internal static void QaLog(string kind, string path, string text)
        {
            if (!_qaMode || string.IsNullOrEmpty(_qaPath)) return;
            string clean = (text ?? "").Replace("\n", " ").Replace("\r", " ").Replace("\t", " ");
            string key = kind + "\u001f" + clean + "\u001f" + (kind == "MISS" ? "" : path);
            lock (_qaSeen)
            {
                if (!_qaSeen.Add(key) || _qaLines >= 20000) return;
                _qaLines++;
                try { File.AppendAllText(_qaPath, kind + "\t" + path + "\t" + clean + "\n"); }
                catch { }
            }
        }

        /// <summary>Строка содержит ≥3 букв (для диагностики MISS-ANY).</summary>
        private static bool QaAlphabetic(string s)
        {
            if (string.IsNullOrEmpty(s)) return false;
            int letters = 0;
            for (int i = 0; i < s.Length; i++)
                if (char.IsLetter(s[i]) && ++letters >= 3) return true;
            return false;
        }

        /// <summary>
        /// «[Perversion 0/200] Accept» → локализуем метку в скобках (runtimeStrings)
        /// и сам текст выбора (словарь); числа/слэш не трогаем.
        /// </summary>
        private static bool TryCompositeChoice(string key, out string value)
        {
            value = null;
            if (string.IsNullOrEmpty(key) || key[0] != '[') return false;
            int close = key.IndexOf(']');
            if (close < 2 || close + 1 >= key.Length) return false;
            string head = key.Substring(1, close - 1).Trim();
            string tail = key.Substring(close + 1).Trim();
            if (head.Length == 0 || tail.Length == 0) return false;
            string tailTr;
            if (!TryTranslate(tail, out tailTr) || tailTr == tail) return false;
            string label = head, rest = "";
            int sp = head.IndexOf(' ');
            if (sp > 0) { label = head.Substring(0, sp); rest = head.Substring(sp); }
            string labelTr;
            if (!NeonPageData.RuntimeLookup(_currentLang, label, out labelTr) || labelTr == label)
                labelTr = label;
            value = "[" + labelTr + rest + "] " + tailTr;
            return true;
        }

        /// <summary>
        /// Рантайм-шаблоны, которых нет в дампе как цельная строка:
        /// `Autosave-134403137483059907`, `Save-…`, `CH.1` (номер главы в слоте
        /// сохранения) и `by &lt;автор&gt;` в галерее. Слово переводим из
        /// runtimeStrings, номер/имя оставляем как есть (2026-11-28).
        /// </summary>
        private static bool TryRuntimeTemplate(string key, out string value)
        {
            value = null;
            if (string.IsNullOrEmpty(key)) return false;
            // «CH.1» — номер главы: префикс с точкой + цифры.
            if (key.StartsWith("CH.", StringComparison.Ordinal) && key.Length > 3
                && IsDigits(key.Substring(3)))
            {
                string ch;
                if (NeonPageData.RuntimeLookup(_currentLang, "CH.", out ch) && ch != "CH.")
                {
                    value = ch + key.Substring(3);
                    return true;
                }
                return false;
            }
            // «<Слово>-<цифры>»: Autosave / Save с таймстампом.
            int dash = key.IndexOf('-');
            if (dash > 0 && key.Length > dash + 1 && IsDigits(key.Substring(dash + 1)))
            {
                string word = key.Substring(0, dash);
                if (word == "Autosave" || word == "Save")
                {
                    string wordTr;
                    if (NeonPageData.RuntimeLookup(_currentLang, word, out wordTr) && wordTr != word)
                    {
                        value = wordTr + key.Substring(dash);
                        return true;
                    }
                }
                return false;
            }
            // «Picture Saved to …!  Capacity: 2/50» — уведомление галереи:
            // игра склеивает фразу и счётчик в одну строку, в дампе её нет.
            const string capSep = "  Capacity: ";
            int capAt = key.IndexOf(capSep, StringComparison.Ordinal);
            if (capAt > 0 && key.StartsWith("Picture Saved to ", StringComparison.Ordinal))
            {
                string head = key.Substring(0, capAt);
                string headTr;
                if (!TryTranslate(head, out headTr)) headTr = head;
                string cap;
                if (!NeonPageData.RuntimeLookup(_currentLang, "Capacity", out cap)) cap = "Capacity";
                value = headTr + "  " + cap + ": " + key.Substring(capAt + capSep.Length);
                return true;
            }
            // «Capacity: 2/50» — счётчик в уведомлении галереи (идёт отдельной
            // строкой после фразы «Picture Saved to …!»).
            const string capWord = "Capacity";
            if (key.StartsWith(capWord + ":", StringComparison.Ordinal))
            {
                string capOnly;
                if (NeonPageData.RuntimeLookup(_currentLang, capWord, out capOnly) && capOnly != capWord)
                {
                    value = capOnly + key.Substring(capWord.Length);
                    return true;
                }
                return false;
            }
            // «by <имя>» — подпись автора в галерее.
            if (key.StartsWith("by ", StringComparison.Ordinal) && key.Length > 3)
            {
                string by;
                if (NeonPageData.RuntimeLookup(_currentLang, "by", out by) && by != "by")
                {
                    value = by + key.Substring(2);
                    return true;
                }
            }
            // «Pants, Shirt, Bra, Underwear, Head»: игра склеивает enum-имена
            // слотов через «, », цельной строки нет (2026-12-01).
            if (TryCommaList(key, out value)) return true;
            // «+Tipsy» / «-Tipsy» / «Tipsy x2»: уведомление эффекта — знак
            // приклеивается к имени, цельной строки в словаре нет (2026-12-01).
            if (TrySignedRuntime(key, out value)) return true;
            // Шаблоны из спека: уведомления галереи и прочие фразы, которые
            // игра собирает из литералов и имени/числа (2026-12-01).
            if (TryKnownTemplate(key, out value)) return true;
            return false;
        }

        /// <summary>
        /// Список слотов/тегов через запятую. Переводим только если КАЖДАЯ
        /// часть — короткое слово из словаря; иначе не трогаем (чтобы не
        /// «перевести» кусок обычного предложения).
        /// </summary>
        private static bool TryCommaList(string key, out string value)
        {
            value = null;
            if (string.IsNullOrEmpty(key) || key.Length < 3 || key.Length > 120) return false;
            if (key.IndexOf(", ", StringComparison.Ordinal) < 0) return false;
            string[] parts = key.Split(new string[] { ", " }, StringSplitOptions.None);
            if (parts.Length < 2) return false;
            var outParts = new string[parts.Length];
            for (int i = 0; i < parts.Length; i++)
            {
                string part = parts[i];
                if (part.Length < 2 || part.Length > 24) return false;
                for (int c = 0; c < part.Length; c++)
                {
                    char ch = part[c];
                    if (!char.IsLetter(ch) && ch != '-' && ch != ' ') return false;
                }
                string tr;
                if (!TryTranslateRuntimeName(part, out tr)) return false;
                outParts[i] = tr;
            }
            value = string.Join(ListSeparator(), outParts);
            return true;
        }

        /// <summary>Разделитель списка: CJK — «、», остальные — запятая.</summary>
        private static string ListSeparator()
        {
            return _currentLang == "zh" || _currentLang == "ja" ? "、" : ", ";
        }

        /// <summary>
        /// Уведомление эффекта: игра склеивает знак и имя (`+Tipsy`, `-Tipsy`),
        /// иногда добавляет ` x2`. Переводим имя из словаря, знак сохраняем.
        /// </summary>
        private static bool TrySignedRuntime(string key, out string value)
        {
            value = null;
            if (string.IsNullOrEmpty(key) || key.Length < 3) return false;
            char sign = key[0];
            if (sign != '+' && sign != '-' && sign != '−') return false;
            int at = key.Length > 1 && key[1] == ' ' ? 2 : 1;
            if (at >= key.Length) return false;
            string tr;
            if (!TryTranslateRuntimeName(key.Substring(at), out tr)) return false;
            value = key.Substring(0, at) + tr;
            return true;
        }

        /// <summary>Имя эффекта, возможно с суффиксом-множителем « x2».</summary>
        private static bool TryTranslateRuntimeName(string s, out string value)
        {
            value = null;
            if (string.IsNullOrEmpty(s)) return false;
            int x = s.LastIndexOf(" x", StringComparison.Ordinal);
            if (x > 0 && x + 2 < s.Length && IsDigits(s.Substring(x + 2)))
            {
                string headTr;
                if (TryTranslateNameOnly(s.Substring(0, x), out headTr))
                {
                    value = headTr + s.Substring(x);
                    return true;
                }
            }
            return TryTranslateNameOnly(s, out value);
        }

        /// <summary>Только словарь и runtimeStrings — без рекурсии в шаблоны.</summary>
        private static bool TryTranslateNameOnly(string s, out string value)
        {
            value = null;
            if (string.IsNullOrEmpty(s)) return false;
            string tr;
            if (_translations != null && _translations.TryGetValue(s, out tr) && tr != s)
            {
                value = tr;
                return true;
            }
            string norm = NormalizeQuotes(s);
            if (norm != s && _translations != null && _translations.TryGetValue(norm, out tr) && tr != s)
            {
                value = tr;
                return true;
            }
            if (NeonPageData.RuntimeLookup(_currentLang, norm, out tr) && tr != norm)
            {
                value = tr;
                return true;
            }
            return false;
        }

        /// <summary>
        /// Совпадение с шаблоном из `runtimeTemplates`: литералы — точные,
        /// `{0}`,`{1}` — динамические части. Цельной строки в словаре нет.
        /// </summary>
        private static bool TryKnownTemplate(string key, out string value)
        {
            value = null;
            if (string.IsNullOrEmpty(key) || NeonPageData.RuntimeTemplateRows == null) return false;
            int col = Array.IndexOf(NeonPageData.RuntimeCodes, _currentLang);
            if (col < 0) col = 0;
            for (int i = 0; i < NeonPageData.RuntimeTemplateRows.Length; i++)
            {
                string[] row = NeonPageData.RuntimeTemplateRows[i];
                if (row == null || row.Length == 0) continue;
                string[] caps;
                if (!MatchTemplate(row[0], key, out caps)) continue;
                string tpl = col < row.Length ? row[col] : row[0];
                value = FillTemplate(tpl, caps);
                return true;
            }
            return false;
        }

        /// <summary>Разобрать строку по шаблону; nullptr, если не совпало.</summary>
        private static bool MatchTemplate(string pattern, string key, out string[] caps)
        {
            caps = null;
            if (string.IsNullOrEmpty(pattern) || string.IsNullOrEmpty(key)) return false;
            var lits = new List<string>();
            int start = 0;
            int count = 0;
            for (int i = 0; i < pattern.Length; i++)
            {
                if (pattern[i] == '{' && i + 2 < pattern.Length
                    && pattern[i + 1] >= '0' && pattern[i + 1] <= '9' && pattern[i + 2] == '}')
                {
                    if (pattern[i + 1] - '0' != count) return false; // только {0},{1},… по порядку
                    lits.Add(pattern.Substring(start, i - start));
                    count++;
                    i += 2;
                    start = i + 1;
                }
            }
            lits.Add(pattern.Substring(start));
            if (count == 0) return false;
            int pos = 0;
            string first = lits[0];
            if (first.Length > 0)
            {
                if (!key.StartsWith(first, StringComparison.Ordinal)) return false;
                pos = first.Length;
            }
            var found = new string[count];
            for (int i = 0; i < count; i++)
            {
                string next = lits[i + 1];
                int at;
                if (next.Length == 0)
                {
                    if (i != count - 1) return false; // подряд два {n} не поддерживаем
                    at = key.Length;
                }
                else if (i == count - 1)
                {
                    if (!key.EndsWith(next, StringComparison.Ordinal)) return false;
                    at = key.Length - next.Length;
                }
                else
                {
                    at = key.IndexOf(next, pos, StringComparison.Ordinal);
                    if (at < 0) return false;
                }
                if (at <= pos) return false; // пустой захват — это не наш случай
                found[i] = key.Substring(pos, at - pos);
                pos = at + next.Length;
            }
            caps = found;
            return true;
        }

        /// <summary>Подставить захваченные части; имя переводим словарём.</summary>
        private static string FillTemplate(string tpl, string[] caps)
        {
            if (string.IsNullOrEmpty(tpl) || caps == null || caps.Length == 0) return tpl;
            var sb = new StringBuilder(tpl.Length + 32);
            for (int i = 0; i < tpl.Length; i++)
            {
                if (tpl[i] == '{' && i + 2 < tpl.Length
                    && tpl[i + 1] >= '0' && tpl[i + 1] <= '9' && tpl[i + 2] == '}')
                {
                    int n = tpl[i + 1] - '0';
                    if (n < caps.Length)
                    {
                        sb.Append(TranslateName(caps[n]));
                        i += 2;
                        continue;
                    }
                }
                sb.Append(tpl[i]);
            }
            return sb.ToString();
        }

        /// <summary>
        /// Динамическая часть (имя пикапа/сцены/персонажа): только словарь и
        /// runtimeStrings, без рекурсии в шаблоны; не нашлось — оставляем как есть.
        /// </summary>
        private static string TranslateName(string name)
        {
            string tr;
            return TryTranslateNameOnly(name, out tr) ? tr : name;
        }

        private static bool IsDigits(string s)
        {
            if (string.IsNullOrEmpty(s)) return false;
            for (int i = 0; i < s.Length; i++)
                if (s[i] < '0' || s[i] > '9') return false;
            return true;
        }

        private static int _splitDepth;

        /// <summary>
        /// Склейка из кусков: ищем разрез, где переводится ПРАВАЯ часть (хвост
        /// реплики), а левая либо тоже переводится, либо это чистая пунктуация
        /// («(…», «...»). Это закрывает класс «игра разрезала строку» без
        /// эвристик по тексту (2026-11-29).
        /// </summary>
        /// <summary>Индекс словаря по нижнему регистру (КАПС-надписи игры).</summary>
        private static void BuildCaseIndex()
        {
            try
            {
                _translationsCI = new Dictionary<string, string>(StringComparer.Ordinal);
                if (_translations == null) return;
                foreach (var kv in _translations)
                {
                    if (string.IsNullOrEmpty(kv.Key) || string.IsNullOrEmpty(kv.Value)) continue;
                    string lower = kv.Key.ToLowerInvariant();
                    if (!_translationsCI.ContainsKey(lower)) _translationsCI[lower] = kv.Value;
                }
                Log("Translations CI: " + _translationsCI.Count);
            }
            catch (Exception ex) { Log("CI index error: " + ex.Message); }
        }

        /// <summary>Поиск без учёта регистра (КАПС-надписи, заголовки).</summary>
        private static bool TryTranslateIgnoreCase(string key, out string value)
        {
            value = null;
            if (_translationsCI == null || key.Length < 3) return false;
            if (_translationsCI.TryGetValue(key, out value) && value != key) return true;
            string lower = key.ToLowerInvariant();
            if (lower != key && _translationsCI.TryGetValue(lower, out value) && value != lower) return true;
            return false;
        }

        private static bool TryPrefixPunctuation(string key, out string value)
        {
            value = null;
            if (_translations == null || key.Length < 14) return false;
            int cut = 0;
            while (cut < 10 && cut < key.Length - 12)
            {
                char ch = key[key.Length - 1 - cut];
                if (" .…!?,;:)]»\"'".IndexOf(ch) < 0) break;
                cut++;
                string head = key.Substring(0, key.Length - cut).TrimEnd();
                if (head.Length < 12) break;
                if (_translations.TryGetValue(head, out value))
                {
                    if (_prefixLogCount < 40)
                    {
                        _prefixLogCount++;
                        Log("Prefix: '" + Truncate(key, 50) + "' -> '" + Truncate(value, 50) + "'");
                    }
                    return true;
                }
            }
            return false;
        }

        private static bool TrySplitComposite(string key, out string value)
        {
            value = null;
            if (string.IsNullOrEmpty(key) || key.Length < 8 || _splitDepth > 1) return false;
            _splitDepth++;
            try
            {
                int tried = 0;
                for (int i = key.Length - 2; i >= 1 && tried < 80; i--, tried++)
                {
                    string left = key.Substring(0, i);
                    string right = key.Substring(i);
                    if (!HasLetters(right)) continue;
                    string trRight;
                    if (!TryTranslate(right, out trRight) || trRight == right) continue;
                    string trLeft;
                    if (TryTranslate(left, out trLeft) && trLeft != left)
                    {
                        value = trLeft + trRight;
                        return true;
                    }
                    if (IsPunctuationOnly(left))
                    {
                        value = left + trRight;
                        return true;
                    }
                }
                return false;
            }
            finally { _splitDepth--; }
        }

        private static bool HasLetters(string s)
        {
            for (int i = 0; i < s.Length; i++)
                if (char.IsLetter(s[i])) return true;
            return false;
        }

        private static bool IsPunctuationOnly(string s)
        {
            if (string.IsNullOrEmpty(s) || s.Length > 6) return false;
            for (int i = 0; i < s.Length; i++)
                if (char.IsLetterOrDigit(s[i])) return false;
            return true;
        }

        /// <summary>
        /// Многострочный текст (панель квеста, подсказки): если целиком его в
        /// словаре нет, переводим КАЖДУЮ строку отдельно и склеиваем обратно.
        /// Ничего не переводится — возвращаем false, чтобы сработали другие пути.
        /// </summary>
        private static bool TryCompositeLines(string key, out string value)
        {
            value = null;
            if (string.IsNullOrEmpty(key) || key.IndexOf('\n') < 0) return false;
            string[] parts = key.Split('\n');
            if (parts.Length < 2) return false;
            var sb = new System.Text.StringBuilder();
            bool changed = false;
            for (int i = 0; i < parts.Length; i++)
            {
                string part = parts[i];
                if (part.Trim().Length > 0)
                {
                    string tr;
                    if (TryTranslate(part, out tr) && tr != part)
                    {
                        part = tr;
                        changed = true;
                    }
                }
                if (i > 0) sb.Append('\n');
                sb.Append(part);
            }
            if (!changed) return false;
            value = sb.ToString();
            return true;
        }

        /// <summary>
        /// Оформить имя/заголовок в момент присвоения текста (без перевода).
        /// </summary>
        private static int _nameSetLines;

        internal static bool IsNameLikePath(string path)
        {
            if (string.IsNullOrEmpty(path)) return false;
            return path.IndexOf("NameTag", StringComparison.OrdinalIgnoreCase) >= 0
                || path.IndexOf("LoadCanvas", StringComparison.OrdinalIgnoreCase) >= 0
                // Ресёрч «жирный шрифт журнала переезжает в чат» (2026-11-30).
                || path.IndexOf("DialogueHistory", StringComparison.OrdinalIgnoreCase) >= 0
                || path.IndexOf("/TextBox/Text", StringComparison.OrdinalIgnoreCase) >= 0;
        }

        /// <summary>Разовый лог «кто поставил шрифт/кегль» (не более 120 строк).</summary>
        internal static void LogNameSet(string what)
        {
            if (!_debugTrace) return;
            if (_nameSetLines > 600) return;
            _nameSetLines++;
            Log("WhoSets[f" + Time.frameCount + "]: " + what);
        }

        /// <summary>
        /// Перевести и оформить ОДИН текст сразу при включении. Нужен для
        /// клонов префабов (карточки сохранений): они включаются с игровым
        /// шрифтом из префаба, set_font при этом не вызывается, и без этого
        /// кадр виден чужим шрифтом (даты в списке сохранений, 2026-11-29).
        /// </summary>
        internal static bool TranslateAndStyleNow(TMP_Text text)
        {
            if (text == null || StyleDepth > 0) return false;
            StyleDepth++;
            try
            {
                string current = GetText(text);
                string lookup = StripRichTags(current).Trim();
                if (lookup.Length == 0) return false;
                string translated;
                // Перевод может не найтись (КАПС-надписи, имена файлов) — лицо и
                // кегль всё равно применяем: иначе кнопки паузы остаются в
                // игровом шрифте (2026-11-29).
                bool hasTranslation = TryTranslate(lookup, out translated) && translated != lookup;
                string path = GetTransformPath(text.transform);
                // Трасса только для списков (сохранения): состояние ДО и ПОСЛЕ
                // сразу при включении — видно, остаётся ли чужой кадр (2026-11-29).
                bool trace = path.IndexOf("SaveList", StringComparison.OrdinalIgnoreCase) >= 0
                    || path.IndexOf("LoadCanvas", StringComparison.OrdinalIgnoreCase) >= 0;
                string before = trace ? NeonFonts.StyleState(text) : null;
                if (hasTranslation)
                {
                    _inTextSet = true;
                    try { SetTextFieldDirect(text, translated); }
                    finally { _inTextSet = false; }
                }
                string shaped = hasTranslation ? translated : lookup;
                NeonFonts.EnsureText(text, _currentLang, shaped);
                NeonFonts.AssignFace(text, _currentLang, shaped, path);
                // Кегль/фит — ЗДЕСЬ ЖЕ: иначе надпись сначала видна в игровом
                // крупном кегле и ужимается только на кадровом проходе
                // («стили дёргаются», 2026-11-29).
                ApplyTypography(text, path, lookup);
                if (trace)
                    Log("OnEnable[f" + Time.frameCount + "]: '" + Truncate(lookup, 40)
                        + "' -> '" + Truncate(translated, 40) + "' " + before
                        + " -> " + NeonFonts.StyleState(text) + " on " + path);
                return true;
            }
            catch (Exception ex) { Log("TranslateAndStyleNow error: " + ex.Message); return false; }
            finally { StyleDepth--; }
        }

        /// <summary>Оформить заголовок (меню/TitleLabel) сразу после присвоения.</summary>
        internal static void StyleTitleNow(TMP_Text text)
        {
            if (text == null || StyleDepth > 0) return;
            StyleDepth++;
            try
            {
                string path = GetTransformPath(text.transform);
                if (!NeonFonts.IsMenuTitlePath(path)) return;
                NeonFonts.EnsureTitleFaceAndStyle(text, _currentLang, path);
            }
            catch (Exception ex) { Log("StyleTitleNow error: " + ex.Message); }
            finally { StyleDepth--; }
        }

        /// <summary>
        /// Регистрация нового текста в момент включения: дешёвая замена
        /// периодическому FindObjectsOfType, который давал 13–48 мс фризы
        /// (2026-11-29).
        /// </summary>
        private static readonly HashSet<TMP_Text> _known = new HashSet<TMP_Text>();
        /// <summary>Канвасы, чьи тексты мы уже целиком зарегистрировали.</summary>
        private static readonly HashSet<int> _canvasScanned = new HashSet<int>();

        internal static void RegisterText(TMP_Text text)
        {
            if (text == null || _cachedComponents == null) return;
            try
            {
                // Первый текст канваса — регистрируем ВЕСЬ канвас: клоны панелей
                // приходят с текстами из префаба и сами «не грязнятся»
                // (PauseCanvas(Clone), 2026-11-30).
                try
                {
                    Canvas cv = text.canvas;
                    if (cv != null && _canvasScanned.Add(cv.GetInstanceID()))
                    {
                        TMP_Text[] all = cv.GetComponentsInChildren<TMP_Text>(true);
                        if (_styleWatch)
                        {
                            Log("CanvasNew[f" + Time.frameCount + "]: '" + cv.name + "' texts=" + all.Length);
                            for (int d = 0; d < all.Length && d < 40; d++)
                                if (all[d] != null)
                                    Log("  · '" + Truncate(GetText(all[d]), 20) + "' on " + PathOf(all[d]));
                        }
                        for (int i = 0; i < all.Length; i++)
                        {
                            TMP_Text t2 = all[i];
                            if (t2 == null) continue;
                            if (_known.Add(t2)) _cachedComponents.Add(t2);
                            if (_lastSeen != null) _lastSeen.Remove(t2);
                            _sweepSeen.Remove(t2);
                        }
                        _known.Add(text);
                        if (!_cachedComponents.Contains(text)) _cachedComponents.Add(text);
                        if (_lastSeen != null) _lastSeen.Remove(text);
                        return;
                    }
                }
                catch { }
                if (_styleWatch)
                {
                    string regPath = PathOf(text);
                    if (regPath.IndexOf("MenuButtons", StringComparison.OrdinalIgnoreCase) >= 0
                        && regPath.IndexOf("Pause", StringComparison.OrdinalIgnoreCase) >= 0
                        && _pauseWriteLines < 400)
                    {
                        _pauseWriteLines++;
                        Log("PauseBtnReg[f" + Time.frameCount + "]: '" + Truncate(GetText(text), 24)
                            + "' on " + regPath);
                    }
                }
                if (!_known.Add(text)) return;
                _cachedComponents.Add(text);
                if (_lastSeen != null) _lastSeen.Remove(text);
                if (_styleWatch && _regLogLines < 200)
                {
                    string p = PathOf(text);
                    if (p.IndexOf("Options", StringComparison.OrdinalIgnoreCase) >= 0
                        || p.IndexOf("Settings", StringComparison.OrdinalIgnoreCase) >= 0
                        || p.IndexOf("Pause", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        _regLogLines++;
                        Log("Reg[f" + Time.frameCount + "]: '" + Truncate(GetText(text), 24) + "' on " + p);
                    }
                }
            }
            catch { }
        }

        private static int _hudDumped;

        /// <summary>
        /// Дамп HUD-кнопок (огонь/сумка) — геометрия и компоненты, чтобы
        /// повторить форму своим UI. Включается файлом neon-hud.txt.
        /// </summary>
        /// <summary>Поля/события игровых компонентов кнопки — чтобы перенаправить клик.</summary>
        private static void DumpButtonApi(GameObject go)
        {
            foreach (var c in go.GetComponents<Component>())
            {
                if (c == null) continue;
                string tn = c.GetType().Name;
                if (tn != "ANButton" && tn != "NNGenericButtonUI") continue;
                Log("BtnApi: " + tn + " on " + go.name);
                var t = c.GetType();
                foreach (var f in t.GetFields(System.Reflection.BindingFlags.Instance
                    | System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.NonPublic))
                {
                    object v = null;
                    try { v = f.GetValue(c); } catch { }
                    Log("BtnApi:  field " + f.FieldType.Name + " " + f.Name + " = "
                        + (v == null ? "null" : Truncate(v.ToString(), 40)));
                }
                foreach (var pr in t.GetProperties(System.Reflection.BindingFlags.Instance
                    | System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.NonPublic))
                {
                    if (pr.GetIndexParameters().Length > 0) continue;
                    Log("BtnApi:  prop " + pr.PropertyType.Name + " " + pr.Name);
                }
            }
        }

        internal static void DumpHud()
        {
            if (_hudDumped > 0) return;
            try
            {
                var canvases = UnityEngine.Object.FindObjectsOfType<Canvas>(true);
                foreach (var cv in canvases)
                {
                    if (cv == null) continue;
                    string n = cv.gameObject.name;
                    if (n.IndexOf("Quick Menu", StringComparison.OrdinalIgnoreCase) < 0) continue;
                    var all = cv.GetComponentsInChildren<RectTransform>(true);
                    Log("HudDump: canvas '" + n + "' rects=" + all.Length);
                    foreach (var rt in all)
                    {
                        if (rt == null || _hudDumped > 120) continue;
                        string rn = rt.gameObject.name;
                        var img = rt.GetComponent<UnityEngine.UI.Image>();
                        string sp = img != null && img.sprite != null ? img.sprite.name : "-";
                        string col = img != null ? img.color.ToString() : "-";
                        var comps = new System.Text.StringBuilder();
                        foreach (var c in rt.GetComponents<Component>())
                        {
                            if (c == null) continue;
                            if (comps.Length > 0) comps.Append(",");
                            comps.Append(c.GetType().Name);
                        }
                        if (rn == "HornyHudToggleButton" || rn == "ItemQuickAccessToggleButton")
                            DumpButtonApi(rt.gameObject);
                        Log("HudDump: '" + rn + "' size=" + rt.rect.width.ToString("0")
                            + "x" + rt.rect.height.ToString("0") + " rot=" + rt.localEulerAngles.z.ToString("0")
                            + " sprite=" + sp + " color=" + Truncate(col, 24)
                            + " comps=" + Truncate(comps.ToString(), 70));
                        _hudDumped++;
                    }
                    if (_hudDumped > 120) return;
                }
            }
            catch (Exception ex) { Log("DumpHud error: " + ex.Message); }
        }

        /// <summary>Перечитать user-config.json на горячую (F8): правки обводок
        /// и кеглей применяются без перезапуска игры.</summary>
        /// <summary>
        /// Попросить немедленный перескан: панели (настройки, пауза) создаются
        /// заранее и показываются без SetActive, поэтому единственный надёжный
        /// момент — сразу после клика по кнопке (2026-11-30).
        /// </summary>
        private static bool _forceScan;
        private static int _forceScanUntil = -1;
        private static int _forceScanFrame = -1;
        /// <summary>До этого кадра — ПОЛНЫЙ скан (панели появляются на 1-2 кадра позже).</summary>
        private static int _forceFullUntil = -1;

        internal static void RequestRefresh()
        {
            _nextScanAt = 0;
            _forceScan = true;
            // Панели (пауза) собираются на несколько кадров позже клика/Esc —
            // догоняем их несколько кадров подряд (2026-11-30).
            _forceScanFrame = Time.frameCount;
            _forceScanUntil = Time.frameCount + 6;
            _forceFullUntil = Time.frameCount + 3;
        }

        /// <summary>Дешёвый до-скан: регистрируем тексты уже известных канвасов.</summary>
        /// <summary>Перевести legacy-текст сразу (если есть перевод).</summary>
        internal static void TranslateLegacyNow(UnityEngine.UI.Text t)
        {
            if (t == null || _translations == null) return;
            try
            {
                string cur = t.text;
                if (string.IsNullOrEmpty(cur)) return;
                string lookup = StripRichTags(cur).Trim();
                if (lookup.Length < 2 || !HasLatinLetter(lookup)) return;
                string translated;
                if (!TryTranslate(lookup, out translated) || translated == lookup) return;
                RememberOriginal(t, cur);
                bool pause = PathOf(t).IndexOf("Pause", StringComparison.OrdinalIgnoreCase) >= 0;
                t.text = (_testMark && pause) ? translated + "  -- TEST" : translated;
                NeonFit.ApplyLegacy(t, _currentLang);
                if (_styleWatch)
                    Log("LegacyTr[f" + Time.frameCount + "]: '" + Truncate(lookup, 22) + "' -> '"
                        + Truncate(translated, 22) + "' on " + PathOf(t));
            }
            catch { }
        }

        internal static void ReloadConfig()
        {
            try
            {
                string dir = !string.IsNullOrEmpty(_dllDir)
                    ? _dllDir : Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
                NeonUiConfig.Load(Path.Combine(dir, "user-config.json"));
                Log("UiConfig reloaded (F8)");
            }
            catch (Exception ex) { Log("ReloadConfig error: " + ex.Message); }
        }

        /// <summary>Публично: переоформить имя после игрового скрипта.</summary>
        internal static bool StyleNameNow(TMP_Text text)
        {
            if (text == null || StyleDepth > 0) return false;
            StyleDepth++;
            try
            {
                string path = GetTransformPath(text.transform);
                if (!NeonFonts.IsSpeakerNamePath(path)) return false;
                NeonFonts.EnsureTitleFaceAndStyle(text, _currentLang, path);
                NeonFonts.EnsureReadableName(text, path);
                return true;
            }
            finally { StyleDepth--; }
        }

        private static void StyleNow(Component c, string text)
        {
            try
            {
                var t = c as TMP_Text;
                if (t == null) return;
                string path = GetTransformPath(c.transform);
                if (NeonFonts.IsSpeakerNamePath(path))
                {
                    NeonFonts.EnsureReadableName(t, path);
                    return;
                }
                if (NeonFonts.IsMenuTitlePath(path))
                    NeonFonts.EnsureTitleFaceAndStyle(t, _currentLang, path);
            }
            catch (Exception ex) { Log("StyleNow error: " + ex.Message); }
        }

        /// <summary>
        /// Перечитать словарь на горячую (F8). Managed-сборку в IL2CPP не
        /// выгрузить, но переводы — это данные: `patch_<lang>.dat` читается
        /// заново, а покадровый Populate подхватит новые строки без перезапуска
        /// (2026-11-29). Собирать словарь: `npm run hot [lang]`.
        /// </summary>
        /// <summary>Типографские кавычки → прямые (ключи POT хранят прямые).</summary>
        internal static string NormalizeQuotes(string s)
        {
            if (string.IsNullOrEmpty(s)) return s;
            return s
                .Replace('\u2018', '\'')
                .Replace('\u2019', '\'')
                .Replace('\u201A', '\'')
                .Replace('\u201B', '\'')
                .Replace('\u201C', '"')
                .Replace('\u201D', '"')
                .Replace('\u00A0', ' ');
        }

        private static bool LooksHuman(string s)
        {
            if (string.IsNullOrEmpty(s) || s.Length < 4) return false;
            bool letter = false;
            for (int i = 0; i < s.Length; i++)
            {
                char ch = s[i];
                if (char.IsLetter(ch)) { letter = true; break; }
            }
            if (!letter) return false;
            // Идентификаторы/ассеты отсеиваем: пробел или пунктуация обязательны.
            return s.IndexOf(' ') >= 0 || s.IndexOf('.') >= 0 || s.IndexOf('!') >= 0
                || s.IndexOf('?') >= 0 || s.IndexOf(',') >= 0 || s.IndexOf('-') >= 0;
        }

        private static Regex _richTagRx = new Regex("<[^>]+>", RegexOptions.Compiled);

        private static string StripRichTags(string s)
        {
            if (string.IsNullOrEmpty(s)) return s;
            return _richTagRx.Replace(s, "");
        }

        private static int _logDetailCount = 0;

        private static int _renderPassFrame = -1;

        /// <summary>
        /// Проход в момент сборки мешей TMP: только по уже известным
        /// компонентам (без пересканирования сцены) — перевод и оформление
        /// успевают в тот же кадр, что и отрисовка (2026-11-29).
        /// </summary>
        internal static void RenderTimePass()
        {
            if (_renderPassFrame == Time.frameCount) return;
            _renderPassFrame = Time.frameCount;
            double t0 = Time.realtimeSinceStartupAsDouble;
            try
            {
                // Вход в паузу: панели приходят с английским из префаба, а
                // переводят их хуки OnEnable/Instantiate. Сбрасываем кэши
                // «уже видели»/«нет перевода», чтобы добивка не пропустила.
                if (Time.timeScale <= 0.0001f)
                {
                    if (_pauseSeq < 0)
                    {
                        _pauseSeq = 0;
                        _noTranslation.Clear();
                        _sweepSeen.Clear();
                    }
                }
                else _pauseSeq = -1;

                // Клик/Esc — один полный скан в этом кадре (страховка на случай
                // панели, которую не поймали хуки).
                if (_hudProbe && Time.frameCount % 240 == 0) DumpHud();
                bool discover = Time.frameCount <= _forceFullUntil;
                _forceScan = false;
                PopulateAllText(discover);
                double t1 = Time.realtimeSinceStartupAsDouble;
                SweepUntranslated();
                double t2 = Time.realtimeSinceStartupAsDouble;
                EnforceTitleStyles();
                double t3 = Time.realtimeSinceStartupAsDouble;
                _passPopMs += (t1 - t0) * 1000.0;
                _passSweepMs += (t2 - t1) * 1000.0;
                _passStyleMs += (t3 - t2) * 1000.0;
            }
            catch (Exception ex) { Log("RenderTimePass error: " + ex.Message); }
            _renderPassMs100 += (int)((Time.realtimeSinceStartupAsDouble - t0) * 100000.0);
            if (++_renderPassCount >= 120)
            {
                Log("Perf: render pass avg " + ((_renderPassMs100 / 100.0) / _renderPassCount).ToString("0.000")
                    + " ms | populate " + (_passPopMs / _renderPassCount).ToString("0.000")
                    + " | sweep " + (_passSweepMs / _renderPassCount).ToString("0.000")
                    + " | style " + (_passStyleMs / _renderPassCount).ToString("0.000"));
                _renderPassMs100 = 0; _renderPassCount = 0;
                _passPopMs = 0; _passSweepMs = 0; _passStyleMs = 0;
            }
        }

        /// <summary>
        /// Перевести всё, что ещё латиница и имеет перевод. Идёт в рендер-проходе;
        /// после первого перевода строка становится кириллицей и больше не
        /// трогается, поэтому в установившемся режиме это дешёвый перебор.
        /// </summary>
        private static readonly Dictionary<Component, string> _sweepSeen =
            new Dictionary<Component, string>();
        private static readonly HashSet<string> _noTranslation = new HashSet<string>();

        private static void SweepUntranslated()
        {
            if (_cachedComponents == null || _translations == null) return;
            for (int i = 0; i < _cachedComponents.Count; i++)
            {
                var c = _cachedComponents[i];
                if (c == null) continue;
                string cur = GetText(c);
                if (string.IsNullOrEmpty(cur) || !HasLatinLetter(cur)) continue;
                // Тот же текст, что в прошлом кадре — не трогаем (иначе полный
                // TryTranslate по всем строкам каждый кадр = 8-10 мс).
                string seenCur;
                if (_sweepSeen.TryGetValue(c, out seenCur) && seenCur == cur) continue;
                _sweepSeen[c] = cur;
                var t = c as TMP_Text;
                if (t == null)
                {
                    // Legacy UI.Text (кнопки паузы/настроек) — тоже добиваем
                    // перед рендером, иначе кадр английский (2026-11-30).
                    var lt = c as UnityEngine.UI.Text;
                    if (lt != null) TranslateLegacyNow(lt);
                    continue;
                }
                // Тот же текст, что в прошлом кадре, — ничего не делаем. Без этого
                // полный TryTranslate по всем строкам стоил 100+ мс в кадре.
                string seen;
                if (_sweepSeen.TryGetValue(c, out seen) && seen == cur) continue;
                string lookup = StripRichTags(cur).Trim();
                if (lookup.Length < 2) continue;
                // Короткие строки (кнопки) не кэшируем как «нет перевода»:
                // иначе один промах навсегда оставлял их английскими.
                if (lookup.Length > 24 && _noTranslation.Contains(lookup)) continue;
                string translated;
                if (!TryTranslate(lookup, out translated) || translated == lookup)
                {
                    if (lookup.Length > 24) _noTranslation.Add(lookup);
                    continue;
                }
                string path = PathOf(c);
                RememberOriginal(c, cur);
                if (_styleWatch && path.IndexOf("Pause", StringComparison.OrdinalIgnoreCase) >= 0)
                    Log("Sweep[f" + Time.frameCount + "]: '" + Truncate(lookup, 24) + "' -> '"
                        + Truncate(translated, 24) + "' on " + path);
                _inTextSet = true;
                try { SetTextFieldDirect(c, translated); }
                finally { _inTextSet = false; }
                NeonFonts.EnsureText(t, _currentLang, translated);
                NeonFonts.AssignFace(t, _currentLang, translated, path);
                ApplyTypography(t, path, lookup);
                if (_lastSeen != null) _lastSeen[c] = translated;

                _sweepSeen[c] = translated;
            }
        }

        /// <summary>Зарегистрировать все TMP-тексты нового объекта (после Instantiate).</summary>
        internal static void RegisterHierarchy(UnityEngine.Object obj)
        {
            if (obj == null || _cachedComponents == null) return;
            try
            {
                GameObject go = obj as GameObject;
                if (go == null)
                {
                    var comp = obj as Component;
                    if (comp != null) go = comp.gameObject;
                }
                if (go == null) return;
                TMP_Text[] texts = go.GetComponentsInChildren<TMP_Text>(true);
                for (int i = 0; i < texts.Length; i++)
                {
                    if (texts[i] == null) continue;
                    RegisterText(texts[i]);
                    if (_styleWatch && PathOf(texts[i]).IndexOf("Pause", StringComparison.OrdinalIgnoreCase) >= 0)
                        Log("CloneText[f" + Time.frameCount + "]: '" + Truncate(GetText(texts[i]), 22)
                            + "' on " + PathOf(texts[i]));
                }
            }
            catch { }
        }

        /// <summary>
        /// Игра записала текст путём мимо наших хуков: читаем итог, переводим,
        /// если есть перевод. Вызывается из postfix'ов `SetCharArray`.
        /// </summary>
        internal static void AfterUnhookedWrite(TMP_Text text)
        {
            if (text == null || _inTextSet || _translations == null) return;
            try
            {
                string cur = text.text;
                if (string.IsNullOrEmpty(cur)) return;
                string lookup = StripRichTags(cur).Trim();
                if (lookup.Length < 2) return;
                string translated;
                if (!TryTranslate(lookup, out translated) || translated == lookup) return;
                string path = PathOf(text);
                RememberOriginal(text, cur);
                _inTextSet = true;
                try { SetTextFieldDirect(text, translated); }
                finally { _inTextSet = false; }
                NeonFonts.EnsureText(text, _currentLang, translated);
                NeonFonts.AssignFace(text, _currentLang, translated, path);
                ApplyTypography(text, path, lookup);
                if (_lastSeen != null) _lastSeen[text] = translated;
                if (_styleWatch && path.IndexOf("Pause", StringComparison.OrdinalIgnoreCase) >= 0)
                    Log("CharsWrite[f" + Time.frameCount + "]: '" + Truncate(lookup, 26) + "' -> '"
                        + Truncate(translated, 26) + "' on " + path);
            }
            catch (Exception ex) { Log("AfterUnhookedWrite error: " + ex.Message); }
        }

        /// <summary>
        /// Запомнить оригинал текста ДО перевода: без этого смена языка не
        /// может вернуть английский, и строка остаётся на прошлом языке
        /// (в словаре нового языка её просто нет) — 2026-12-01.
        /// </summary>
        private static void RememberOriginal(Component c, string text)
        {
            if (c == null || string.IsNullOrEmpty(text)) return;
            if (_originalTexts == null) _originalTexts = new Dictionary<Component, string>();
            if (!_originalTexts.ContainsKey(c)) _originalTexts[c] = text;
        }

        /// <summary>Есть ли в строке латинская буква (быстрая проверка).</summary>
        private static bool HasLatinLetter(string s)
        {
            for (int i = 0; i < s.Length; i++)
            {
                char ch = s[i];
                if ((ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z')) return true;
            }
            return false;
        }

        private static void PopulateAllText(bool discover = true)
        {
            if (_translations == null) return;

            if (!_cacheValid && !discover) return;
            if (!_cacheValid)
            {
                double findT0 = Time.realtimeSinceStartupAsDouble;
                _cachedComponents = FindAllTextComponents();
                double findMs = (Time.realtimeSinceStartupAsDouble - findT0) * 1000.0;
                _findMs += findMs;
                _findCount++;
                if (findMs > _findMaxMs) _findMaxMs = findMs;
                if (_findCount >= 15)
                {
                    Log("PerfFind: avg " + (_findMs / _findCount).ToString("0.000") + " ms, max "
                        + _findMaxMs.ToString("0.000") + " ms (texts " + _cachedComponents.Count + ")");
                    _findMs = 0; _findMaxMs = 0; _findCount = 0;
                }
                _cacheValid = true;
                _known.Clear();
                if (_cachedComponents != null)
                    for (int i = 0; i < _cachedComponents.Count; i++)
                    {
                        var k = _cachedComponents[i] as TMP_Text;
                        if (k != null) _known.Add(k);
                    }
                PruneTextCaches();
            }

            int replaced = 0;
            if (_originalTexts == null) _originalTexts = new Dictionary<Component, string>();
            foreach (var c in _cachedComponents)
            {
                if (c == null) continue;
                if (IsSwitcherOwned(c)) continue;
                if (NeonFontDebug.Owns(c)) continue;
                string current = GetText(c);
                // Ничего не изменилось с прошлого кадра — не трогаем компонент.
                string seen;
                if (!string.IsNullOrEmpty(current) && _lastSeen.TryGetValue(c, out seen)
                    && string.Equals(seen, current, StringComparison.Ordinal))
                    continue;
                _lastSeen[c] = current;
                string lookup = StripRichTags(current).Trim();
                if (string.IsNullOrEmpty(lookup))
                {
                    string cachedOrig;
                    if (_componentOriginalText != null && _componentOriginalText.TryGetValue(c, out cachedOrig))
                    {
                        current = cachedOrig;
                        lookup = StripRichTags(current).Trim();
                        SetTextFieldDirect(c, current);
                    }
                    else
                    {
                        continue;
                    }
                }
                string translated;
                string popPath;
                if (!_paths.TryGetValue(c, out popPath))
                {
                    popPath = GetTransformPath(c.transform);
                    _paths[c] = popPath;
                }

                if (!_originalTexts.ContainsKey(c))
                    _originalTexts[c] = current;
                // Рантайм использует типографские кавычки (`You’re`), а ключи в
                // дампе — прямые (`You're`): без нормализации реплика не находится
                // (2026-11-28, BUG-0002).
                bool found = TryTranslate(lookup, out translated);
                if (found && translated != lookup)
                {
                    QaLog("REPLACED", popPath, lookup + " => " + translated);
                if (_styleWatch && popPath.IndexOf("Pause", StringComparison.OrdinalIgnoreCase) >= 0)
                    Log("PauseTrans[f" + Time.frameCount + "]: '" + Truncate(lookup, 22) + "' -> '"
                        + Truncate(translated, 22) + "' on " + popPath);
                    if (_logDetailCount < 200)
                    {
                        _logDetailCount++;
                        Log("Populate: '" + Truncate(lookup, 60) + "' -> '" + Truncate(translated, 80) + "' on " + GetTransformPath(c.transform));
                    }
                    // Missing glyphs (cyrillic, CJK, accents) come from our
                    // runtime faces through TMP's fallback chain.
                    var tmpComp = c as TMP_Text;
                    if (tmpComp != null)
                    {
                        NeonFonts.EnsureText(tmpComp, _currentLang, translated);
                        NeonFonts.AssignFace(tmpComp, _currentLang, translated, popPath);
                    }
                    if (_testMark && popPath.IndexOf("Pause", StringComparison.OrdinalIgnoreCase) >= 0)
                        translated = translated + "  -- TEST";
                    SetTextFieldDirect(c, translated);
                    ApplyTypography(c, popPath, lookup);
                    replaced++;
                }
                else
                {
                    // English/native text also uses our readable face: the
                    // whole patch is one typeface, not a mix with Orbitron.
                    var nativeText = c as TMP_Text;
                    if (nativeText != null && !string.IsNullOrEmpty(current))
                        NeonFonts.AssignFace(nativeText, _currentLang, current, popPath);
                    // Журнал игра может наполнить УЖЕ переведённым текстом
                    // (после смены языка LM отдаёт строки сам): кламп ширины
                    // нужен в любой ветке, иначе de/длинные языки снова
                    // вылезают за вьюпорт (BUG-0001).
                    if (IsJournalPath(popPath)) ApplyJournalLine(nativeText, current);
                    // Не считаем промахом уже подставленный перевод (иначе на
                    // каждом кадре русский текст попадал бы в MISS).
                    string original;
                    bool alreadyTranslated = _originalTexts.TryGetValue(c, out original)
                        && original != current;
                    bool ownUi = popPath.IndexOf("NeonTranslator", StringComparison.Ordinal) >= 0;
                    if (LooksHuman(lookup) && !ownUi)
                    {
                        if (!alreadyTranslated) QaLog("MISS", popPath, lookup);
                    }
                    else if (!alreadyTranslated && !ownUi && QaAlphabetic(lookup))
                    {
                        QaLog("MISS-ANY", popPath, lookup);
                    }
                    // Диагностика непереведённого: пишем и «нечеловеческие»
                    // по эвристике строки (короткие подписи, имена, ключи),
                    // иначе они не видны в qa_log. Только при включённом логе.
                    else if (!alreadyTranslated && QaAlphabetic(lookup))
                    {
                        QaLog("MISS-ANY", popPath, lookup);
                    }
                    // Имя спикера без перевода — отдельный след: нужен сырой
                    // текст с кодами (невидимые символы ломают поиск в словаре).
                    if (!alreadyTranslated && !found
                        && (popPath.IndexOf("NameTag", StringComparison.OrdinalIgnoreCase) >= 0
                            || popPath.IndexOf("/Speaker", StringComparison.OrdinalIgnoreCase) >= 0)
                        && lookup.Length <= 24 && NameMissReported.Add(lookup))
                    {
                        var sb = new System.Text.StringBuilder();
                        for (int i = 0; i < lookup.Length; i++) sb.Append("U+").Append(((int)lookup[i]).ToString("X4")).Append(' ');
                        Log("NameMiss: [" + lookup + "] codes=" + sb + " on " + popPath);
                    }
                }
                // Заголовки/меню: ПОСЛЕ перевода и всего оформления приводим
                // лицо и материал к нужному виду. Игра при перерисовке/смене
                // языка возвращает свой шрифт и материал — из-за этого обводка
                // «слетала» (2026-11-29).
                var styleText = c as TMP_Text;
                if (styleText != null && NeonFonts.IsMenuTitlePath(popPath))
                {
                    NeonFonts.AssignFace(styleText, _currentLang, styleText.text, popPath);
                    NeonFonts.EnsureTitleStyle(styleText);
                }
            }
            if (replaced > 0)
                Log("Populate: replaced " + replaced + " texts");
        }

        private static int _renderProofCount;

        /// Proof of WHICH font asset actually rasterises the translated glyphs:
        /// TMP resolves fallbacks during mesh generation, so `textInfo` is the
        /// only honest answer (the component's `font` stays the game's asset).
        private static void ProveRender(TMP_Text tmp, string path, string value)
        {
            if (tmp == null || value == null || _renderProofCount >= 12) return;
            bool nonAscii = false;
            for (int i = 0; i < value.Length; i++) if (value[i] > 127) { nonAscii = true; break; }
            if (!nonAscii) return;
            try
            {
                tmp.ForceMeshUpdate();
                var ti = tmp.textInfo;
                if (ti == null) return;
                for (int i = 0; i < ti.characterCount; i++)
                {
                    var ci = ti.characterInfo[i];
                    if (ci.character <= 127) continue;
                    _renderProofCount++;
                    Log("RenderProof: '" + ci.character + "' U+" + ((int)ci.character).ToString("X4")
                        + " asset='" + (ci.fontAsset != null ? ci.fontAsset.name : "?") + "'"
                        + " component.font='" + (tmp.font != null ? tmp.font.name : "?") + "'"
                        + " on " + path);
                    return;
                }
            }
            catch (Exception ex) { Log("RenderProof: error - " + ex.Message); }
        }

        private static readonly HashSet<int> JournalDumped = new HashSet<int>();
        private static readonly HashSet<string> NameMissReported = new HashSet<string>();
        private static readonly HashSet<string> NamePathReported = new HashSet<string>();
        // Производительность (2026-11-29): кэш последнего текста компонента и его
        // пути. Без него мы каждый кадр строили путь (конкатенация строк) и
        // гоняли словарь для КАЖДОГО текста в сцене — это и давало подёргивание.
        private static Dictionary<Component, string> _lastSeen = new Dictionary<Component, string>();
        private static Dictionary<Component, string> _paths = new Dictionary<Component, string>();
        private static int _frame;
        private static int _perfFrames;
        private static double _perfMs;
        private static double _perfMaxMs;
        private static float _scanInterval = 1f;
        private static int _styleBurstUntil;

        /// <summary>Пока >0 — подмена шрифта в set_font выключена (наш RestoreFont).</summary>
        internal static int SuppressFontRedirect;

        /// <summary>
        /// Глубина «мы сейчас оформляем». Нужна, чтобы postfix на `set_font`
        /// не запускал оформление заново: AssignFace ставит шрифт → хук →
        /// StyleTitleNow → AssignFace → ... (stack overflow, 2026-11-30).
        /// </summary>
        internal static int StyleDepth;

        /// <summary>
        /// Перехват присвоения шрифта: имя/заголовок игра не сможет «вернуть» в
        /// свой шрифт — в set_font приходит уже наш (2026-11-29).
        /// </summary>
        internal static void RedirectFont(TMP_Text text, ref TMP_FontAsset value)
        {
            try
            {
                if (text == null || value == null || SuppressFontRedirect > 0) return;
                string path = GetTransformPath(text.transform);
                TMP_FontAsset ours = NeonFonts.FaceForPath(_currentLang, path, value);
                if (ours != null && ours != value) value = ours;
            }
            catch (Exception ex) { Log("RedirectFont error: " + ex.Message); }
        }
        private static double _nextScanAt;
        private static double _findMs;
        private static double _findMaxMs;
        private static int _findCount;
        private static int _scanCount;
        private static double _scanMs;
        private static double _scanMaxMs;
        private static string _dllDir = "";
        /// <summary>Трассы шрифтов/записей — только при наличие neon-trace.txt.</summary>
        private static bool _debugTrace;
        /// <summary>Вотчер стиля диалога/журнала: включается файлом neon-watch.txt.</summary>
        private static bool _styleWatch;
        /// <summary>Отладка: дописывать "-- TEST" к переведённым надписям паузы.</summary>
        private static bool _testMark;
        private static bool _hudProbe;
        private static int _prefixLogCount;
        /// <summary>Словарь по нижнему регистру ключа (КАПС-надписи игры).</summary>
        private static Dictionary<string, string> _translationsCI;
        private static double _passPopMs, _passSweepMs, _passStyleMs;
        private static int _renderPassMs100;
        private static int _renderPassCount;
        private static int _pauseSeq = -1;
        [ThreadStatic] private static bool _inTextSet;
        private static readonly List<Component> JournalPending = new List<Component>();
        private static int JournalDelay = -1;
        private static int _journalPhase;
        private static bool _journalChainDumped;
        private static bool _journalSeen;

        private static RectTransform FindViewport(Transform t)
        {
            Transform cur = t;
            while (cur != null)
            {
                if (cur.name.IndexOf("Viewport", StringComparison.OrdinalIgnoreCase) >= 0)
                    return cur as RectTransform;
                cur = cur.parent;
            }
            return null;
        }

        private static string RectOf(RectTransform rt)
        {
            if (rt == null) return "-";
            return "(" + Mathf.RoundToInt(rt.rect.x) + "," + Mathf.RoundToInt(rt.rect.y)
                + " " + Mathf.RoundToInt(rt.rect.width) + "x" + Mathf.RoundToInt(rt.rect.height)
                + " pos=" + Mathf.RoundToInt(rt.anchoredPosition.x) + "," + Mathf.RoundToInt(rt.anchoredPosition.y) + ")";
        }

        // --- BUG-0001: геометрия журнала ------------------------------------
        // Одна строка «ЖУРНАЛА ДИАЛОГОВ» шире своего скролл-вьюпорта (950
        // локальных единиц против 704) и центрируется по нему, поэтому хвосты
        // уходят за маску. Чтобы понять, ОТКУДА берётся ширина, снимаем всю
        // цепочку предков с якорями/пивотами/раскладкой (один раз) и короткую
        // сводку по каждой строке (до и после правки).
        private static string Num(float v) { return v.ToString("0.##", CultureInfo.InvariantCulture); }
        private static string V2(Vector2 v) { return Num(v.x) + "," + Num(v.y); }
        private static string V3(Vector3 v) { return Num(v.x) + "," + Num(v.y) + "," + Num(v.z); }

        private static string DescribeNode(Transform t)
        {
            if (t == null) return "null";
            var sb = new System.Text.StringBuilder();
            var rt = t as RectTransform;
            sb.Append(t.name).Append(": rect=").Append(RectOf(rt));
            if (rt != null)
            {
                sb.Append(" anchors=").Append(V2(rt.anchorMin)).Append("/").Append(V2(rt.anchorMax));
                sb.Append(" pivot=").Append(V2(rt.pivot));
                sb.Append(" sizeDelta=").Append(V2(rt.sizeDelta));
                sb.Append(" scale=").Append(V3(rt.localScale)).Append(" lossy=").Append(V3(rt.lossyScale));
            }
            var g = t.GetComponent<HorizontalOrVerticalLayoutGroup>();
            if (g != null)
            {
                sb.Append(" | ").Append(g.GetType().Name)
                  .Append(" controlW=").Append(g.childControlWidth)
                  .Append(" controlH=").Append(g.childControlHeight)
                  .Append(" expandW=").Append(g.childForceExpandWidth)
                  .Append(" expandH=").Append(g.childForceExpandHeight)
                  .Append(" spacing=").Append(Num(g.spacing))
                  .Append(" padding=").Append(g.padding.left).Append("/").Append(g.padding.right)
                  .Append("/").Append(g.padding.top).Append("/").Append(g.padding.bottom)
                  .Append(" align=").Append(g.childAlignment);
            }
            var fitter = t.GetComponent<ContentSizeFitter>();
            if (fitter != null)
                sb.Append(" | ContentSizeFitter h=").Append(fitter.horizontalFit).Append(" v=").Append(fitter.verticalFit);
            var le = t.GetComponent<LayoutElement>();
            if (le != null)
                sb.Append(" | LayoutElement min=").Append(Num(le.minWidth)).Append("x").Append(Num(le.minHeight))
                  .Append(" pref=").Append(Num(le.preferredWidth)).Append("x").Append(Num(le.preferredHeight))
                  .Append(" flex=").Append(Num(le.flexibleWidth)).Append("x").Append(Num(le.flexibleHeight));
            var sr = t.GetComponent<ScrollRect>();
            if (sr != null)
                sb.Append(" | ScrollRect viewport=").Append(sr.viewport != null ? sr.viewport.name : "-")
                  .Append(" content=").Append(sr.content != null ? sr.content.name : "-")
                  .Append(" h=").Append(sr.horizontal).Append(" v=").Append(sr.vertical);
            var scaler = t.GetComponent<CanvasScaler>();
            if (scaler != null)
                sb.Append(" | CanvasScaler mode=").Append(scaler.uiScaleMode)
                  .Append(" ref=").Append(V2(scaler.referenceResolution))
                  .Append(" match=").Append(Num(scaler.matchWidthOrHeight))
                  .Append(" scaleFactor=").Append(Num(scaler.scaleFactor));
            var canvas = t.GetComponent<Canvas>();
            if (canvas != null)
                sb.Append(" | Canvas scaleFactor=").Append(Num(canvas.scaleFactor))
                  .Append(" pixelPerfect=").Append(canvas.pixelPerfect)
                  .Append(" renderMode=").Append(canvas.renderMode);
            var tmp = t.GetComponent<TMP_Text>();
            if (tmp != null)
            {
                float wrapW = rt != null ? rt.rect.width : 0f;
                sb.Append(" | TMP size=").Append(Num(tmp.fontSize))
                  .Append(" lineSpacing=").Append(Num(tmp.lineSpacing))
                  .Append(" charSpacing=").Append(Num(tmp.characterSpacing))
                  .Append(" wrap=").Append(tmp.enableWordWrapping)
                  .Append(" overflow=").Append(tmp.overflowMode)
                  .Append(" align=").Append(tmp.alignment)
                  .Append(" pref=").Append(V2(tmp.GetPreferredValues(tmp.text, wrapW, 0f)))
                  .Append(" prefUnwrapped=").Append(V2(tmp.GetPreferredValues(tmp.text, 0f, 0f)))
                  .Append(" ILayout pref=").Append(Num(tmp.preferredWidth)).Append("x").Append(Num(tmp.preferredHeight))
                  .Append(" min=").Append(Num(tmp.minWidth)).Append("x").Append(Num(tmp.minHeight));
            }
            return sb.ToString();
        }

        private static void DumpJournalChain(Transform start)
        {
            if (_journalChainDumped || start == null) return;
            _journalChainDumped = true;
            Log("JournalChain: --- от строки до Canvas ---");
            Transform cur = start;
            int depth = 0;
            while (cur != null && depth < 10)
            {
                Log("JournalChain[" + depth + "]: " + DescribeNode(cur));
                cur = cur.parent;
                depth++;
            }
        }

        private static bool IsJournalPath(string path)
        {
            return path != null
                && path.IndexOf("DialogueHistoryLine", StringComparison.OrdinalIgnoreCase) >= 0;
        }

        /// <summary>
        /// Одна запись журнала: свободный перенос (кегль как у всех записей,
        /// без подгонки), ширина под колонку вьюпорта и отложенный снимок
        /// геометрии для проверки.
        /// </summary>
        private static void ApplyJournalLine(TMP_Text tmp, string englishOriginal)
        {
            if (tmp == null) return;
            _journalSeen = true;
            // Типографика/снимок — один раз на ОТКРЫТИЕ журнала (набор
            // сбрасывается, когда строк журнала в кадре нет): иначе каждый
            // кадр трогаем mesh и льём одинаковые строки в лог.
            if (JournalDumped.Add(tmp.GetInstanceID()))
            {
                NeonFit.ApplyTmp(tmp, _currentLang, false, englishOriginal, true);
                JournalPending.Add(tmp);
                if (JournalDelay < 0) { JournalDelay = 2; _journalPhase = 1; }
            }
            ClampJournalLine(tmp);
        }

        private static void ApplyTypography(Component c, string path, string englishOriginal)
        {
            // Every replaced UI string goes through the typography policy (CJK
            // size/line) and then the fit rule. Dialogue wraps freely, so its
            // width is the box: the fit rule is a no-op there, the CJK size
            // bonus still applies.
            if (c == null) return;
            var tmp = c as TMP_Text;
            if (tmp != null)
            {
                // Строки журнала — отдельный случай: свободный перенос,
                // одинаковый кегль у всех записей и ширина под вьюпорт.
                if (IsJournalPath(path))
                {
                    ApplyJournalLine(tmp, englishOriginal);
                    return;
                }
                // Fixed-width plates are the main-menu buttons; everything else
                // gets the CJK size/line bonus but keeps its authored size.
                bool plate = path != null && path.IndexOf("Main Menu") >= 0;
                // Текст блока выбора не ужимаем: у кнопки на момент Populate
                // rect ещё префабный (128 px), и фит сжимал «Отказаться»
                // 35 → 21, хотя плашка широкая (2026-11-29). Перенос и раскладку
                // делает сама игра.
                bool choiceBox = path != null
                    && (path.IndexOf("ChoiceUI", StringComparison.OrdinalIgnoreCase) >= 0
                        || path.IndexOf("ChoiceTextBox", StringComparison.OrdinalIgnoreCase) >= 0);
                NeonFit.ApplyTmp(tmp, _currentLang, plate, englishOriginal, choiceBox);
                // Имя поверх арта (без плашки): чуть крупнее и жирнее — иначе
                // теряется на фоне (2026-11-28).
                if (NeonFonts.IsChoiceSpeakerPath(path))
                {
                    if (NamePathReported.Add(tmp.text + "|" + Mathf.RoundToInt(tmp.fontSize)))
                        Log("NamePath: '" + tmp.text + "' size=" + Mathf.RoundToInt(tmp.fontSize) + " on " + path);
                    // Имя поверх арта (плашки нет): крупнее на четверть и жирным.
                    // Auto-size у игровых текстов ПЕРЕБИВАЕТ fontSize при рендере
                    // (кегль «не менялся» — проверено 2026-11-29), поэтому его
                    // выключаем, иначе правка размера не видна.
                    tmp.enableAutoSizing = false;
                    tmp.fontStyle = FontStyles.Bold;
                    tmp.fontSize = Mathf.RoundToInt(tmp.fontSize * NeonUiConfig.NameScale);
                    // После увеличения имя обязано влезть в СВОЙ rect одной
                    // строкой (иначе «Голограмма» рвалась на две).
                    NeonFonts.FitNameWidth(tmp);
                }
                NeonFit.StretchCategory(tmp, path);
                // Реплика/текст выбора: если перевод переносится на больше
                // строк, чем влезает, он уезжает под кнопки (CJK). Подгоняем по
                // высоте, а не по ширине.
                if (path != null
                    && (path.IndexOf("ChoiceTextBox/Text", StringComparison.OrdinalIgnoreCase) >= 0
                        || path.EndsWith("/TextBox/Text", StringComparison.OrdinalIgnoreCase)))
                    NeonFit.FitHeight(tmp, path);
                ProveRender(tmp, path, tmp.text);
                return;
            }
            var legacy = c as UnityEngine.UI.Text;
            if (legacy != null) NeonFit.ApplyLegacy(legacy, _currentLang);
        }

        private static string Truncate(string s, int max)
        {
            if (s == null) return "null";
            if (s.Length <= max) return s;
            return s.Substring(0, max) + "...";
        }

        private static void InvalidateCache()
        {
            _cacheValid = false;
            _componentOriginalText = null;
        }

        /// <summary>
        /// Метрика: `Perf` — дешёвый проход по известным текстам (каждый кадр),
        /// `PerfScan` — дорогой поиск новых компонентов (раз в секунду).
        /// По этим цифрам и выбирается интервал (2026-11-29).
        /// </summary>
        private static void TrackPerf(double populateSec, bool scan, double scanSec)
        {
            _perfMs += populateSec * 1000.0;
            if (populateSec * 1000.0 > _perfMaxMs) _perfMaxMs = populateSec * 1000.0;
            _perfFrames++;
            if (_perfFrames >= 300)
            {
                Log("Perf: populate avg " + (_perfMs / _perfFrames).ToString("0.000") + " ms, max "
                    + _perfMaxMs.ToString("0.000") + " ms (texts " + (_cachedComponents != null ? _cachedComponents.Count : 0) + ")");
                _perfMs = 0; _perfMaxMs = 0; _perfFrames = 0;
            }
            if (!scan) return;
            _scanCount++;
            _scanMs += scanSec * 1000.0;
            if (scanSec * 1000.0 > _scanMaxMs) _scanMaxMs = scanSec * 1000.0;
            if (_scanCount >= 30)
            {
                Log("PerfScan: avg " + (_scanMs / _scanCount).ToString("0.000") + " ms, max "
                    + _scanMaxMs.ToString("0.000") + " ms (раз в " + (_scanCount > 0 ? "60 кадров" : "-") + ")");
                _scanMs = 0; _scanMaxMs = 0; _scanCount = 0;
            }
        }

        /// <summary>Убрать из кэшей уничтоженные компоненты (сцена сменилась).</summary>
        private static void PruneTextCaches()
        {
            try
            {
                if (_lastSeen != null)
                    foreach (var key in new List<Component>(_lastSeen.Keys))
                        if (key == null) _lastSeen.Remove(key);
                if (_paths != null)
                    foreach (var key in new List<Component>(_paths.Keys))
                        if (key == null) _paths.Remove(key);
            }
            catch { }
        }

        /// <summary>Внешний вызов позднего прохода стилей (из LateUpdate).</summary>
        public static void EnforceStylesPublic()
        {
            EnforceTitleStyles();
        }

        public static void PopulateAllTextPublic()
        {
            PopulateAllText(true);
        }

        public static string CurrentLanguage
        {
            get { return _currentLang; }
        }

        internal static void SetSwitcherRoot(Transform root)
        {
            _switcherRoot = root;
        }

        private static bool IsSwitcherOwned(Component c)
        {
            if (_switcherRoot == null || c == null) return false;
            try { return c.transform.IsChildOf(_switcherRoot); }
            catch { return false; }
        }

        /// <summary>
        /// Перезапуск игры по явной кнопке (язык применяется и без него).
        /// </summary>
        internal static void RestartGame()
        {
            try
            {
                string exe = null;
                try { exe = System.Diagnostics.Process.GetCurrentProcess().MainModule.FileName; }
                catch { }
                if (string.IsNullOrEmpty(exe))
                    exe = Path.Combine(Path.GetDirectoryName(Application.dataPath),
                        "Third Crisis Neon Nights.exe");
                Log("Restart: " + exe);
                if (File.Exists(exe))
                {
                    var psi = new System.Diagnostics.ProcessStartInfo
                    {
                        FileName = exe,
                        WorkingDirectory = Path.GetDirectoryName(exe),
                        UseShellExecute = true,
                    };
                    System.Diagnostics.Process.Start(psi);
                }
            }
            catch (Exception ex) { Log("Restart error: " + ex.Message); }
            Application.Quit();
        }

        public static void SetLanguage(string lang)
        {
            try
            {
                if (string.IsNullOrEmpty(lang)) return;
                lang = lang.Trim().ToLowerInvariant();
                if (lang.Length != 2) return;

                string dllDir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
                try { File.WriteAllText(Path.Combine(dllDir, "active_lang.txt"), lang); }
                catch (Exception ex) { Log("SetLanguage: cannot persist active_lang.txt - " + ex.Message); }

                _currentLang = lang;
                _logDetailCount = 0;
                // Смена языка: строки журнала нужно переоформить заново
                // (CJK-кегль и снимок), даже если игра переиспользует те же
                // компоненты клонов (BUG-0001).
                JournalDumped.Clear();
                _translations = TranslationLoader.Reload(lang);
                BuildCaseIndex();
                if (_lastSeen != null) _lastSeen.Clear();
                if (_paths != null) _paths.Clear();
                _sweepSeen.Clear();
                _noTranslation.Clear();
                _nextScanAt = 0;
                _styleBurstUntil = Time.frameCount + 90; // ~1.5 с после переключения
                ForceGameLanguageEnglish();
                NeonFonts.ResetEnsured();
                Log("Lang switched: " + lang + ", source: " + TranslationLoader.LoadedSource);
                Log("Translations: " + (_translations != null ? _translations.Count.ToString() : "null"));
                if (_cyrillicFont != null) PreloadTranslationCharset(_cyrillicFont);

                RestoreOriginalTexts();
                RefreshGuidTranslations();
                InvalidateCache();
                ScanAllUiLocs();
                PopulateAllText();
                }
            catch (Exception ex)
            {
                Log("SetLanguage error: " + ex.Message);
            }
        }

        private static void RestoreOriginalTexts()
        {
            if (_originalTexts == null) return;
            try
            {
                var dead = new List<Component>();
                foreach (var kv in _originalTexts)
                {
                    if (kv.Key == null) { dead.Add(kv.Key); continue; }
                    if (IsSwitcherOwned(kv.Key)) continue;
                    SetTextFieldDirect(kv.Key, kv.Value);
                    // Текст вернули — вернуть и родной шрифт (после кириллицы
                    // у кнопок оставался клон с битым атласом).
                    NeonFonts.RestoreFontFor(kv.Key);
                }
                foreach (var d in dead) _originalTexts.Remove(d);
            }
            catch (Exception ex)
            {
                Log("RestoreOriginalTexts error: " + ex.Message);
            }
        }

        private static void PurgeDeadOriginals()
        {
            if (_originalTexts == null) return;
            try
            {
                var dead = new List<Component>();
                foreach (var kv in _originalTexts)
                    if (kv.Key == null) dead.Add(kv.Key);
                foreach (var d in dead) _originalTexts.Remove(d);
            }
            catch { }
        }

        private static void RefreshGuidTranslations()
        {
            if (!_reflectionReady) return;
            try
            {
                var outer = GetOrCreateGuidDict();
                if (outer == null) return;
                var langs = new List<string>();
                foreach (object k in outer.Keys) langs.Add(Convert.ToString(k));
                Log("LM languages: " + string.Join(",", langs));
                IDictionary ruDict = outer.Contains("Russian") ? outer["Russian"] as IDictionary : null;
                IDictionary enDict = outer.Contains("English") ? outer["English"] as IDictionary : null;
                if (ruDict == null && enDict == null) return;
                if (_injectedGuids == null || _guidEnglish == null) return;

                foreach (string g in new List<string>(_injectedGuids))
                {
                    string eng;
                    if (!_guidEnglish.TryGetValue(g, out eng) || string.IsNullOrEmpty(eng))
                        continue;
                    string tr;
                    string best = (_translations != null && _translations.TryGetValue(eng, out tr))
                        ? tr : eng;
                    if (ruDict != null && ruDict.Contains(g))
                        SetJsonField(_textJsonField, ruDict[g], best);
                    if (enDict != null && enDict.Contains(g))
                        SetJsonField(_textJsonField, enDict[g], best);
                }
                TriggerLanguageChanged();
            }
            catch (Exception ex)
            {
                Log("RefreshGuidTranslations error: " + ex.Message);
            }
        }

        private static void OnPreRender()
        {
            if (_fontInitDelay > 0)
            {
                _fontInitDelay--;
                if (_fontInitDelay == 0)
                {
                    TryInstallFonts();
                    string modDir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
                    // UI-metric dump (uiprobe.txt) and hidden font page
                    // (fontdebug.txt) are debug-only; normal play logs neither.
                    if (File.Exists(Path.Combine(modDir, "uiprobe.txt"))) NeonUiProbe.Run();
                    NeonFontDebug.OpenIfConfigured(modDir);
                }
            }
            // Поиск всех текстов (FindObjectsOfType) и сканирование UILocalization
            // дорогие: делаем их не каждый кадр, а ~4 раза в секунду и при смене
            // сцены/языка. Новые тексты подхватываются максимум через 0.25 с.
            // Поиск новых компонентов — раз в секунду (смена сцены ловится
            // мгновенно через sceneLoaded). Дешёвый проход по известному списку
            // идёт каждый кадр, поэтому реплики переводятся без задержки.
            // Частота поиска новых компонентов АДАПТИВНАЯ: пока UI меняется
            // (появляются новые тексты) — раз в секунду, в покое интервал
            // удваивается до 5 с. Смена сцены/языка сбрасывает его на «сразу».
            double now = Time.realtimeSinceStartupAsDouble;
            int knownBefore = _cachedComponents != null ? _cachedComponents.Count : 0;
            bool refresh = now >= _nextScanAt;
            double scanT0 = 0;
            if (refresh)
            {
                scanT0 = now;
                InvalidateCache();
            }
            _journalSeen = false;
            double popT0 = Time.realtimeSinceStartupAsDouble;
            PopulateAllText();
            // Заголовки/меню: игра возвращает свой шрифт и материал при
            // перерисовке/смене языка, а скип неизменённых текстов не даёт
            // нам это заметить. Держим вид отдельным дешёвым проходом
            // (2026-11-29).
            // Держим ТОЛЬКО цвет/материал/кегль (без подмены лица): подмена
            // лица каждый кадр дралась с игрой и давала мигание шрифтов.
            EnforceTitleStyles();
            double popEnd = Time.realtimeSinceStartupAsDouble;
            if (refresh)
            {
                int knownAfter = _cachedComponents != null ? _cachedComponents.Count : 0;
                bool grew = knownAfter > knownBefore;
                // Новые тексты регистрируются из OnEnable, поэтому полный скан
                // нужен редко: он дорогой (13–48 мс) и давал фризы (2026-11-29).
                _scanInterval = grew ? 1f : Mathf.Min(_scanInterval * 2f, 10f);
                _nextScanAt = popEnd + _scanInterval;
            }
            TrackPerf(popEnd - popT0, refresh, refresh ? popEnd - scanT0 : 0);
            if (JournalDelay > 0)
            {
                JournalDelay--;
                if (JournalDelay == 0)
                {
                    var batch = new List<Component>(JournalPending);
                    JournalPending.Clear();
                    if (_journalPhase == 1)
                    {
                        // Снимок ДО правки: видно, откуда берётся ширина строки.
                        foreach (var c in batch) DumpJournalGeometry(c, "before");
                        // Правка + второй проход после пересчёта layout.
                        foreach (var c in batch) FixJournalGeometry(c);
                        JournalPending.AddRange(batch);
                        _journalPhase = 2;
                        JournalDelay = 2;
                    }
                    else
                    {
                        foreach (var c in batch)
                        {
                            FixJournalGeometry(c);
                            DumpJournalGeometry(c, "after");
                        }
                        _journalPhase = 0;
                    }
                }
            }
            // Журнал закрыт — следующий открытый набор строк считается новым:
            // снимаем геометрию и применяем типографику заново (id переживают
            // пересоздание клонов, иначе снимок терялся бы на втором открытии).
            if (!_journalSeen && JournalDelay < 0 && JournalDumped.Count > 0)
                JournalDumped.Clear();
        }

        private static void DumpJournalGeometry(Component c, string tag)
        {
            try
            {
                var tmp = c as TMP_Text;
                if (tmp == null) return;
                var trt = tmp.rectTransform;
                var line = tmp.transform.parent as RectTransform;
                var content = line != null ? line.parent as RectTransform : null;
                var viewport = FindViewport(tmp.transform);
                var scroll = viewport != null ? viewport.GetComponentInParent<ScrollRect>() : null;
                DumpJournalChain(tmp.transform);
                float wrapW = trt.rect.width;
                Vector2 pref = tmp.GetPreferredValues(tmp.text, wrapW, 0f);
                var lineLe = line != null ? line.GetComponent<LayoutElement>() : null;
                Log("Journal2[" + tag + "]: text=" + RectOf(trt) + " world=" + WorldOf(trt)
                    + " anchors=" + V2(trt.anchorMin) + "/" + V2(trt.anchorMax)
                    + " pivot=" + V2(trt.pivot) + " sizeDelta=" + V2(trt.sizeDelta)
                    + " scale=" + V3(trt.localScale) + " lossy=" + V3(trt.lossyScale)
                    + " align=" + tmp.alignment + " size=" + Num(tmp.fontSize)
                    + " pref=" + V2(pref)
                    + " line=" + RectOf(line) + " world=" + WorldOf(line)
                    + " lineAnchors=" + (line != null ? V2(line.anchorMin) + "/" + V2(line.anchorMax) : "-")
                    + " linePivot=" + (line != null ? V2(line.pivot) : "-")
                    + " lineSD=" + (line != null ? V2(line.sizeDelta) : "-")
                    + " lineLE=" + (lineLe != null ? Num(lineLe.preferredWidth) + "x" + Num(lineLe.preferredHeight) : "-")
                    + " content=" + RectOf(content) + " world=" + WorldOf(content)
                    + " contentSD=" + (content != null ? V2(content.sizeDelta) : "-")
                    + " viewport=" + RectOf(viewport) + " world=" + WorldOf(viewport)
                    + " scroll=" + (scroll != null ? "yes" : "no"));
            }
            catch (Exception ex) { Log("Journal dump error: " + ex.Message); }
        }

        /// <summary>Ширина колонки журнала: content минус его padding по бокам.</summary>
        private static float JournalTargetWidth(RectTransform line, out RectTransform content)
        {
            content = null;
            if (line == null) return 0f;
            content = line.parent as RectTransform;
            if (content == null) return 0f;
            float width = content.rect.width;
            var group = content.GetComponent<HorizontalOrVerticalLayoutGroup>();
            if (group != null) width -= group.padding.horizontal;
            return width;
        }

        /// <summary>
        /// Строка журнала — фиксированной ширины из префаба (950), а Content
        /// не управляет шириной детей (childControlWidth=false), поэтому на
        /// 4:3-окне строка шире вьюпорта (704) и центрируется по нему: край
        /// уходит за маску с ОБЕИХ сторон. Подрезаем строку под колонку —
        /// текст и спикер получают ту же ширину и переносятся внутри неё.
        /// </summary>
        private static bool ClampJournalLine(TMP_Text tmp)
        {
            var line = tmp != null ? tmp.rectTransform.parent as RectTransform : null;
            RectTransform content;
            float width = JournalTargetWidth(line, out content);
            if (line == null || content == null || width <= 0f) return false;
            if (Mathf.Abs(line.sizeDelta.x - width) <= 0.5f) return false;
            float before = line.sizeDelta.x;
            line.sizeDelta = new Vector2(width, line.sizeDelta.y);
            LayoutRebuilder.MarkLayoutForRebuild(line);
            LayoutRebuilder.MarkLayoutForRebuild(content);
            Log("JournalFix: line " + Num(before) + " -> " + Num(width)
                + " (content " + Num(content.rect.width) + "), '" + Truncate(tmp.text, 40) + "'");
            return true;
        }

        /// <summary>
        /// Пересчёт после клампа: ширина детей → ForceMeshUpdate (иначе TMP
        /// отдаёт preferredHeight по СТАРОЙ ширине) → layout строки → layout
        /// Content (высота строки и позиции). Высота записи = preferredHeight
        /// TMP, поэтому одна строка компактна, а перенос вытягивает запись.
        /// </summary>
        private static void FixJournalGeometry(Component c)
        {
            try
            {
                var tmp = c as TMP_Text;
                if (tmp == null) return;
                var line = tmp.rectTransform.parent as RectTransform;
                RectTransform content;
                float width = JournalTargetWidth(line, out content);
                if (line == null || content == null || width <= 0f) return;
                ClampJournalLine(tmp);
                var group = line.GetComponent<HorizontalOrVerticalLayoutGroup>();
                float inner = width - (group != null ? group.padding.horizontal : 0f);
                foreach (RectTransform child in line)
                {
                    if (child == line) continue;
                    var childText = child.GetComponent<TMP_Text>();
                    if (childText == null) continue;
                    if (Mathf.Approximately(child.anchorMin.x, child.anchorMax.x))
                        child.sizeDelta = new Vector2(inner, child.sizeDelta.y);
                    childText.ForceMeshUpdate();
                }
                LayoutRebuilder.ForceRebuildLayoutImmediate(line);
                LayoutRebuilder.ForceRebuildLayoutImmediate(content);
            }
            catch (Exception ex) { Log("Journal fix error: " + ex.Message); }
        }

        private static string WorldOf(RectTransform rt)
        {
            if (rt == null) return "-";
            var c = new Vector3[4];
            rt.GetWorldCorners(c);
            return "[" + Mathf.RoundToInt(c[0].x) + "," + Mathf.RoundToInt(c[0].y)
                + " .. " + Mathf.RoundToInt(c[2].x) + "," + Mathf.RoundToInt(c[2].y) + "]";
        }

        private static void DumpAllTextComponents()
        {
            try
            {
                var all = FindAllTextComponents();
                Log("Dump: found " + all.Count + " text components");
                int dumped = 0;
                foreach (var c in all)
                {
                    if (dumped >= 20) { Log("Dump: ... (" + (all.Count - dumped) + " more)"); break; }
                    string txt = GetText(c);
                    if (!string.IsNullOrEmpty(txt))
                    {
                        Log("Dump: [" + GetTransformPath(c.transform) + "] = '" + txt + "'");
                        dumped++;
                    }
                }
                // Dialogue box typography probe (font/material/richText decide styling).
                try
                {
                    foreach (var c in all)
                    {
                        string path = GetTransformPath(c.transform);
                        if (path == null || path.IndexOf("DialogueCanvas") < 0) continue;
                        string type = c.GetType().FullName;
                        string detail = "";
                        try
                        {
                            var tmp = c as TMP_Text;
                            if (tmp != null)
                                detail = "richText=" + tmp.richText + " font=" +
                                    (tmp.font != null ? tmp.font.name : "?") + " mat=" +
                                    (tmp.fontSharedMaterial != null ? tmp.fontSharedMaterial.name : "?");
                        }
                        catch { }
                        Log("DialogueProbe: [" + path + "] " + type + " " + detail);
                    }
                }
                catch (Exception ex) { Log("DialogueProbe error: " + ex.Message); }
            }
            catch (Exception ex) { Log("Dump error: " + ex.Message); }
        }

        internal static void DumpTranslationsToFile()
        {
            try
            {
                if (!_reflectionReady)
                {
                    Log("DumpTranslations: reflection not ready");
                    return;
                }

                string dllDir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
                string dumpPath = Path.Combine(dllDir, "dump_GUIDictionary.json");

                using (var sw = new StreamWriter(dumpPath, false))
                {
                    sw.WriteLine("{\"LanguageManager\": {");

                    var fields = _lmType.GetFields(BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic);
                    bool first = true;
                    foreach (var f in fields)
                    {
                        if (!first) sw.WriteLine(",");
                        first = false;
                        object val = null;
                        try { val = f.GetValue(null); } catch { val = "<cannot read>"; }
                        string valStr = val != null ? val.ToString() : "null";
                        if (valStr.Length > 500) valStr = valStr.Substring(0, 500) + "...";
                        sw.Write("  \"" + EscapeJson(f.Name) + "\": \"" + EscapeJson(valStr) + "\"");
                    }

                    sw.WriteLine("},\"UILocalizations\": [");

                    try {
                        var uiLocs = UnityEngine.Object.FindObjectsOfType(_uiLocType, true);
                        bool firstLoc = true;
                        int dumped = 0;
                        foreach (var uiLoc in uiLocs)
                        {
                            if (dumped >= 100) { sw.WriteLine(",..."); break; }
                            dumped++;
                            if (!firstLoc) sw.WriteLine(",");
                            firstLoc = false;
                            string g = _guidField.GetValue(uiLoc) as string ?? "";
                            string orig = _origTextField != null ? _origTextField.GetValue(uiLoc) as string ?? "" : "";
                            Component c = (Component)uiLoc;
                            string path = GetTransformPath(c.transform);
                            sw.Write("    {\"guid\":\"" + EscapeJson(g) + "\",\"originalText\":\"" + EscapeJson(orig)
                                + "\",\"path\":\"" + EscapeJson(path) + "\"}");
                        }
                    } catch (Exception ex) { sw.Write("    \"" + EscapeJson(ex.Message) + "\""); }

                    sw.WriteLine("\n  ]\n}");
                }

                Log("DumpTranslations: wrote " + dumpPath);
            }
            catch (Exception ex)
            {
                Log("DumpTranslations error: " + ex.ToString());
            }
        }

        private static string EscapeJson(string s)
        {
            if (s == null) return "";
            return s.Replace("\\", "\\\\").Replace("\"", "\\\"")
                    .Replace("\n", "\\n").Replace("\r", "\\r").Replace("\t", "\\t");
        }

        internal static string GetPath(Transform t) { return GetTransformPath(t); }

        /// <summary>Путь компонента с кэшем (строить строку каждый кадр дорого).</summary>
        private static string PathOf(Component c)
        {
            if (c == null) return "null";
            string p;
            if (_paths != null && _paths.TryGetValue(c, out p) && p != null) return p;
            p = GetTransformPath(c.transform);
            if (_paths != null) _paths[c] = p;
            return p;
        }

        private static string GetTransformPath(Transform t)
        {
            if (t == null) return "null";
            string path = t.name;
            Transform p = t.parent;
            while (p != null)
            {
                path = p.name + "/" + path;
                p = p.parent;
            }
            return path;
        }

        private static Type GetType(string typeName)
        {
            foreach (var asm in AppDomain.CurrentDomain.GetAssemblies())
            {
                var t = asm.GetType(typeName);
                if (t != null) return t;
            }
            return null;
        }
    }
}
