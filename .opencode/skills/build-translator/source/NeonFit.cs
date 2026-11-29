using System;
using System.Collections.Generic;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace NeonTranslatorDX
{
    // Label typography + fitting (2026-11-25).
    //
    // Two rules, applied in this order:
    //   1. typography: CJK text gets a slightly larger size and wider line
    //      (fonts/typography.json; ideographs look smaller than Latin at the
    //      same point size);
    //   2. fitting: translated labels are longer than English ones ("Загрузить
    //      файл сохранения" vs "Load Save File", Chinese is ~1.0 em per glyph),
    //      so if the scaled text still overflows the fixed-width plate we shrink
    //      it step by step — never below 60% of the AUTHORED size, never by
    //      cutting the text.
    internal static class NeonFit
    {
        internal const float MinRatio = NeonFontCore.MinRatio;
        internal const float SafeWidth = NeonFontCore.SafeWidth;

        private sealed class Original
        {
            public int Size;
            public float LineSpacing;
            public float CharacterSpacing;
        }

        private static readonly Dictionary<int, Original> Originals = new Dictionary<int, Original>();

        private static Original Remember(int id, int size, float lineSpacing, float characterSpacing)
        {
            Original o;
            if (Originals.TryGetValue(id, out o) && o.Size > 0) return o;
            o = new Original
            {
                Size = size > 0 ? size : 1,
                LineSpacing = lineSpacing,
                CharacterSpacing = characterSpacing,
            };
            Originals[id] = o;
            return o;
        }

        /// Typography for a TMP label: CJK size/line always, the fit rule only
        /// for fixed-width plates (`allowFit`) — dialogue and centred labels
        /// wrap freely and must keep their authored size.
        /// <summary>
        /// Вкладки настроек (OptionsCanvas/.../CategoryButton(Clone)): игра
        /// держит фиксированную ширину и включает auto-size, поэтому длинные
        /// переводы сжимаются. Отключаем auto-size и растягиваем кнопку под
        /// текст; раскладка (LayoutGroup) сама сдвинет соседей.
        /// </summary>
        internal static void StretchCategory(TMP_Text text, string path)
        {
            if (text == null || string.IsNullOrEmpty(path)) return;
            if (path.IndexOf("CategoryButton", StringComparison.OrdinalIgnoreCase) < 0) return;
            try
            {
                Transform parent = text.transform.parent;
                if (parent == null) return;
                bool auto = text.enableAutoSizing;
                text.enableAutoSizing = false;
                if (auto && text.fontSizeMax > 0) text.fontSize = text.fontSizeMax;
                float w = text.GetPreferredValues(text.text, 0f, 0f).x + 30f;
                var le = parent.GetComponent<LayoutElement>();
                if (le == null) le = parent.gameObject.AddComponent<LayoutElement>();
                le.preferredWidth = w;
                le.minWidth = w;
                le.flexibleWidth = 0f;
                // Панель вкладок часто растягивает детей поровну (childForceExpandWidth):
                // тогда preferredWidth игнорируется и «Управление»/«Игрушки» висят
                // широченными — выключаем равномерное растяжение (2026-11-28).
                var group = parent.parent != null
                    ? parent.parent.GetComponent<HorizontalOrVerticalLayoutGroup>() : null;
                if (group != null)
                {
                    group.childControlWidth = true;
                    group.childForceExpandWidth = false;
                }
                var rt = parent.GetComponent<RectTransform>();
                if (rt != null) rt.sizeDelta = new Vector2(w, rt.sizeDelta.y);
                if (parent.parent != null)
                {
                    var layout = parent.parent.GetComponent<LayoutGroup>();
                    if (layout != null) LayoutRebuilder.MarkLayoutForRebuild(parent.parent as RectTransform);
                }
                TranslatorPlugin.Log("Tabs: '" + text.text + "' -> " + Mathf.RoundToInt(w) + " (auto " + auto + ")");
            }
            catch (Exception ex) { TranslatorPlugin.Log("Tabs: error - " + ex.Message); }
        }

        internal static void ApplyTmp(TMP_Text text, string lang, bool allowFit, string englishOriginal, bool freeWrap)
        {
            if (text == null) return;
            try
            {
                int id = text.GetInstanceID();
                Original o = Remember(id, Mathf.RoundToInt(text.fontSize), text.lineSpacing, text.characterSpacing);
                RectTransform rt = text.rectTransform;
                if (rt == null) return;

                float scale = NeonTypography.ScaleFor(lang);
                float lineHeight = NeonTypography.LineHeightFor(lang);
                // Main-menu plates carry the game's height rhythm: scale × 1.068
                // and a global spacing that keeps the width at the English level.
                // CJK uses the configured scale ONLY (no extra menu factor), so
                // "final = EN size × scale" stays verifiable in the log.
                bool cjk = lang == "zh" || lang == "ja" || lang == "ko";
                float sizeScale = allowFit ? (cjk ? scale : scale * NeonFontCore.MenuSizeScale) : scale;
                int baseSize = NeonFontCore.ScaledSize(o.Size, sizeScale);
                text.fontSize = baseSize;
                text.lineSpacing = lineHeight > 1f ? (lineHeight - 1f) * 100f : o.LineSpacing;
                text.characterSpacing = allowFit ? NeonFontCore.MenuCharacterSpacing : o.CharacterSpacing;
                if (baseSize != o.Size) NeonTypography.LogSize(lang, o.Size, baseSize);

                // Подгонка не только для плашек главного меню: любая ОДНОСТРОЧНАЯ
                // подпись в фиксированной области (заголовок паузы, таблички,
                // кнопки) не должна вылезать за rect (2026-11-28).
                // Короткие переносимые подписи (уведомления, заголовки) тоже фитим:
                // иначе перевод длиннее оригинала вылезает за rect (2026-11-28).
                // Строки журнала диалогов — СВОБОДНЫЙ переносимый текст, а не
                // плашка: кегль у всех записей один (иначе короткая фраза
                // сжимается, а длинная нет и список выглядит рваным), ширину
                // им задаёт кламп строки под вьюпорт (BUG-0001).
                bool shortLabel = !freeWrap && !string.IsNullOrEmpty(text.text) && text.text.Length <= 40;
                bool fit = !freeWrap && (allowFit || !text.enableWordWrapping || shortLabel);
                // Диагностика переполнения (однократно на компонент): видно,
                // какие строки шире своего rect и как они переносятся.
                if (OverflowReported.Add(id))
                {
                    Vector2 natural = text.GetPreferredValues(text.text, 0f, 0f);
                    if (natural.x > rt.rect.width + 1f)
                        TranslatorPlugin.Log("Overflow: '" + Trim(text.text) + "' pref="
                            + Mathf.RoundToInt(natural.x) + " rect=" + Mathf.RoundToInt(rt.rect.width)
                            + " wrap=" + text.enableWordWrapping + " overflow=" + text.overflowMode
                            + " anchors=" + rt.anchorMin + "/" + rt.anchorMax
                            + " on " + text.name);
                }
                if (!fit) return;
                float available = rt.rect.width;
                if (available <= 0f) return;
                Vector2 preferred = text.GetPreferredValues(text.text, 0f, 0f);

                // Reference = the GAME's own English label at the authored size
                // (measured with the component's original font before we touch
                // it). Never grow: a shorter translation simply fills less.
                // Fit rule: the PLATE is the limit (like the game's own
                // autofit). The English label is a reference for width parity,
                // not a target to squeeze towards: short RU words are wider
                // than short EN ones, and forcing equal width would shrink the
                // label below the game's size and break the rhythm.
                int target = NeonFontCore.FitSize(preferred.x, available, baseSize, NeonFontCore.MinSize(o.Size));
                if (target > baseSize) target = baseSize;

                string fitState = target < baseSize ? "shrunk" : "ok";
                string enRef = "";
                if (!string.IsNullOrEmpty(englishOriginal) && englishOriginal != text.text)
                {
                    Vector2 en = text.GetPreferredValues(englishOriginal, 0f, 0f);
                    if (en.x > 0f)
                        enRef = " enW=" + Mathf.RoundToInt(en.x) + " ruW=" + Mathf.RoundToInt(preferred.x)
                            + " d=" + Mathf.RoundToInt((preferred.x / en.x - 1f) * 100f) + "%";
                }
                TranslatorPlugin.Log("size en=" + o.Size + " " + lang + "=" + baseSize
                    + " (x" + NeonTypography.ScaleFor(lang).ToString("0.00") + ") fit=" + fitState
                    + (target < o.Size ? " fit shrunk below baseline" : "")
                    + enRef + " [" + Trim(text.text) + "]");
                if (target != baseSize)
                {
                    text.fontSize = target;
                    TranslatorPlugin.Log("Fit: ['" + Trim(text.text) + "'] " + baseSize + "->" + target
                        + " (" + Mathf.RoundToInt(preferred.x) + ">" + Mathf.RoundToInt(available) + ")");
                }
            }
            catch (Exception ex) { TranslatorPlugin.Log("Fit: tmp error - " + ex.Message); }
        }

        /// <summary>
        /// Вертикальный фит для блока текста в диалоге/выборе: если перевод
        /// переносится на больше строк, чем влезает в rect (CJK длиннее), текст
        /// уезжает под кнопки. Уменьшаем кегль шагом на 1 px, пока высота не
        /// влезет, но не ниже 60 % авторского; если и на полу не влезает —
        /// сдвигаем блок вверх на остаток (в пределах доступного места).
        /// Горизонталь не трогаем: перенос уже сделан шириной rect (2026-11-29).
        /// </summary>
        internal static void FitHeight(TMP_Text text, string path)
        {
            if (text == null) return;
            try
            {
                RectTransform rt = text.rectTransform;
                if (rt == null) return;
                float width = rt.rect.width;
                float height = rt.rect.height;
                if (width <= 1f || height <= 1f) return;
                Vector2 pref = text.GetPreferredValues(text.text, width, 0f);
                if (pref.y <= height + 1f) return;
                // Сначала пробуем ВЫРАСТИ в высоту: у диалогового текста rect
                // часто уже плашки (83 против 140), и места внутри хватает —
                // это лучше ужимания кегля (2026-11-29).
                RectTransform boxParent = rt.parent as RectTransform;
                float parentH = boxParent != null ? boxParent.rect.height : 0f;
                if (parentH > height + 8f)
                {
                    float grow = Mathf.Min(pref.y, parentH - 8f);
                    if (grow > height)
                    {
                        Vector2 sd = rt.sizeDelta;
                        rt.sizeDelta = new Vector2(sd.x, sd.y + (grow - height));
                        height = grow;
                        pref = text.GetPreferredValues(text.text, width, 0f);
                        TranslatorPlugin.Log("FitHeight grow: " + Mathf.RoundToInt(grow)
                            + " (parent " + Mathf.RoundToInt(parentH) + ") on " + path);
                        if (pref.y <= height + 1f) return;
                    }
                }
                int start = Mathf.RoundToInt(text.fontSize);
                // Пол 85 %: rect у игровых текстов часто равен ВЫСОТЕ ОДНОЙ строки
                // (авто-высота), поэтому честного «сколько влезает» не узнать, и
                // прежний пол 60 % превращал реплику в нечитаемую мелочь
                // (2026-11-29). Лучше чуть ужать и поднять, чем испортить кегль.
                int floor = Mathf.Max(10, Mathf.RoundToInt(start * NeonUiConfig.FitFloor));
                int size = start;
                while (size > floor && pref.y > height + 1f)
                {
                    size -= 1;
                    text.fontSize = size;
                    pref = text.GetPreferredValues(text.text, width, 0f);
                }
                if (pref.y > height + 1f)
                {
                    // Даже на полу не влезает — поднимаем блок вверх на остаток.
                    float shift = Mathf.Min(pref.y - height, height * 0.35f);
                    Vector2 pos = rt.anchoredPosition;
                    rt.anchoredPosition = new Vector2(pos.x, pos.y + shift);
                }
                RectTransform parent = rt.parent as RectTransform;
                TranslatorPlugin.Log("FitHeight: '" + Trim(text.text) + "' " + start + "->" + size
                    + " pref=" + Mathf.RoundToInt(pref.y) + " rect=" + Mathf.RoundToInt(height)
                    + " parent=" + (parent != null ? Mathf.RoundToInt(parent.rect.height) : -1)
                    + " w=" + Mathf.RoundToInt(width) + " on " + path);
            }
            catch (Exception ex) { TranslatorPlugin.Log("FitHeight error: " + ex.Message); }
        }

        /// Same rules for legacy UGUI Text (language panel rows).
        internal static void ApplyLegacy(Text text, string lang)
        {
            if (text == null) return;
            try
            {
                int id = text.GetInstanceID();
                Original o = Remember(id, text.fontSize, 1f, 0f);
                RectTransform rt = text.rectTransform;
                if (rt == null) return;

                int baseSize = NeonFontCore.ScaledSize(o.Size, NeonTypography.ScaleFor(lang));
                text.fontSize = baseSize;
                if (baseSize != o.Size) NeonTypography.LogSize(lang, o.Size, baseSize);

                float available = rt.rect.width;
                if (available <= 0f) return;
                int target = NeonFontCore.FitSize(text.preferredWidth, available, baseSize, NeonFontCore.MinSize(o.Size));
                if (target != baseSize) text.fontSize = target;
            }
            catch { }
        }

        private static readonly HashSet<int> OverflowReported = new HashSet<int>();
        private static readonly HashSet<int> JournalDumped = new HashSet<int>();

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

        private static string Trim(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            s = s.Replace("\n", " ");
            return s.Length <= 40 ? s : s.Substring(0, 40) + "...";
        }
    }
}
