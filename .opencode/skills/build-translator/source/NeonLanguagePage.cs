/**
 * NeonLanguagePage.cs — ПОЛНОЭКРАННАЯ страница выбора языка.
 *
 * Источник данных — `config/ui-language-page.mts` (единый спек для HTML-превью и
 * игры): на этапе сборки `scripts/ui_preview.mts` генерирует из него
 * `source/NeonPageData.g.cs`, поэтому в рантайме нет ни JSON-файла, ни парсинга.
 *
 * Раскладка повторяет HTML-превью: колонка максимум 1180 px по центру,
 * кикер слева + ×/✓ справа, крупный заголовок, сетка 4×3, под ней действия
 * («Включить логирование · Сообщить об ошибке · Поддержать перевод») и подсказка
 * по клавишам. Кегли и высота плиток клампятся так же, как CSS clamp():
 * на маленьком окне берётся нижняя граница, на большом — верхняя.
 *
 * Важно: затемнение/фон живут на корне страницы. Пока страница не собрана
 * целиком, корень активным не остаётся — иначе он накрывает меню игры и
 * перехватывает клики (инцидент 2026-11-27).
 */
using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace NeonTranslatorDX
{
    internal sealed class NeonLanguagePage
    {
        private GameObject _root;
        private readonly Func<string> _current;
        private readonly Action<string> _select;
        private readonly HashSet<string> _available;
        private readonly Font _font;
        private readonly Font _fontBold;
        private readonly Dictionary<string, Image> _tileBg = new Dictionary<string, Image>(StringComparer.OrdinalIgnoreCase);
        private readonly Dictionary<string, Image> _tileBar = new Dictionary<string, Image>(StringComparer.OrdinalIgnoreCase);
        private readonly Dictionary<string, Text> _tileName = new Dictionary<string, Text>(StringComparer.OrdinalIgnoreCase);
        private readonly Dictionary<string, Text> _tileTag = new Dictionary<string, Text>(StringComparer.OrdinalIgnoreCase);
        private readonly List<Text> _chrome = new List<Text>();
        private readonly Dictionary<string, Font> _chromeFonts = new Dictionary<string, Font>(StringComparer.OrdinalIgnoreCase);

        private Text _eyebrow, _title, _subtitle, _thanks, _logLabel, _closeLabel, _hint, _bugLabel, _supportLabel;
        private Image _closeBg;
        private NeonPageData.Str _s;
        private string _openLang;
        private bool _changed;
        // Размер холста, под который собран макет: при смене разрешения окна
        // страница пересобирается (иначе всё остаётся в старых координатах и
        // прилипает влево — баг 2026-11-29).
        private float _builtW, _builtH;
        private bool _resizeHooked;

        public NeonLanguagePage(Transform parent, Font font, Font fontBold,
            Func<string> current, Action<string> select, HashSet<string> available)
        {
            _font = font;
            _fontBold = fontBold;
            _current = current;
            _select = select;
            _available = available;
            _s = Strings();

            _root = new GameObject("NeonLanguagePage");
            _root.transform.SetParent(parent, false);
            var rt = _root.AddComponent<RectTransform>();
            NeonUiKit.Fill(rt);

            var surface = _root.AddComponent<Image>();
            surface.color = NeonPageData.C.Surface;
            surface.raycastTarget = true;

            try
            {
                BuildGlow();
                BuildPage();
                var crt = _root.transform.parent as RectTransform;
                if (crt != null) { _builtW = crt.rect.width; _builtH = crt.rect.height; }
                _root.SetActive(false);
                TranslatorPlugin.Log("Page: ready (" + NeonPageData.Languages.Length + " langs)");
            }
            catch (Exception ex)
            {
                TranslatorPlugin.Log("Page build error: " + ex);
                UnityEngine.Object.Destroy(_root);
                _root = null;
            }
        }

        public bool IsOpen { get { return _root != null && _root.activeSelf; } }

        public void Toggle()
        {
            if (_root == null) return;
            bool open = !_root.activeSelf;
            if (open) RebuildIfResized();
            _root.SetActive(open);
            if (open)
            {
                _openLang = _current();
                _changed = false;
                Refresh();
            }
        }

        /// <summary>
        /// Пересобрать макет, если холст изменился (смена разрешения/окна).
        /// Сравниваем с размером, под который считались абсолютные координаты.
        /// </summary>
        private void RebuildIfResized()
        {
            try
            {
                var canvasRt = _root.transform.parent as RectTransform;
                if (canvasRt == null) return;
                float w = canvasRt.rect.width, h = canvasRt.rect.height;
                if (w <= 1f || h <= 1f) return;
                if (_builtW < 1f) { _builtW = w; _builtH = h; return; }
                if (Mathf.Abs(w - _builtW) < 1f && Mathf.Abs(h - _builtH) < 1f) return;
                TranslatorPlugin.Log("Page: canvas " + Mathf.RoundToInt(_builtW) + "x" + Mathf.RoundToInt(_builtH)
                    + " -> " + Mathf.RoundToInt(w) + "x" + Mathf.RoundToInt(h) + ", пересборка");
                for (int i = _root.transform.childCount - 1; i >= 0; i--)
                    UnityEngine.Object.Destroy(_root.transform.GetChild(i).gameObject);
                _tileBg.Clear();
                _tileBar.Clear();
                _tileName.Clear();
                _tileTag.Clear();
                _chrome.Clear();
                _chromeFonts.Clear();
                _eyebrow = null; _title = null; _subtitle = null; _thanks = null;
                _logLabel = null; _closeLabel = null; _hint = null; _bugLabel = null;
                _supportLabel = null; _closeBg = null;
                BuildGlow();
                BuildPage();
                _builtW = w;
                _builtH = h;
            }
            catch (Exception ex) { TranslatorPlugin.Log("Page rebuild error: " + ex.Message); }
        }

        public void Close()
        {
            if (_root != null) _root.SetActive(false);
        }

        public void Refresh()
        {
            if (_root == null) return;
            _s = Strings();
            ApplyChromeFont();
            if (_eyebrow != null) _eyebrow.text = _s.Eyebrow;
            if (_title != null) _title.text = _s.Title;
            if (_subtitle != null) _subtitle.text = _s.Subtitle;
            if (_thanks != null) _thanks.text = _s.Thanks;
            if (_hint != null) _hint.text = _s.Hotkey;

            ApplyChromeFont();
            // Подписи действий пересобираются вместе с языком страницы.
            if (_bugLabel != null) { _bugLabel.text = _s.Bug; FitAction(_bugLabel); }
            if (_supportLabel != null) { _supportLabel.text = _s.Support; FitAction(_supportLabel); }

            string cur = _current() ?? "en";
            foreach (var kv in _tileBg)
            {
                bool selected = string.Equals(kv.Key, cur, StringComparison.OrdinalIgnoreCase);
                bool avail = _available.Contains(kv.Key);
                if (kv.Value != null) kv.Value.color = avail ? NeonPageData.C.Plate : NeonPageData.C.DisabledPlate;
                Image bar;
                if (_tileBar.TryGetValue(kv.Key, out bar) && bar != null)
                    bar.color = selected ? NeonPageData.C.Pink : Clear();
                Text name;
                if (_tileName.TryGetValue(kv.Key, out name) && name != null)
                    name.color = selected ? NeonPageData.C.PinkStrong : avail ? NeonPageData.C.Ink : NeonPageData.C.DisabledInk;
                Text tag;
                if (_tileTag.TryGetValue(kv.Key, out tag) && tag != null)
                    tag.color = selected ? NeonPageData.C.PinkStrong : NeonPageData.C.Code;
            }
            UpdateClose();
            UpdateLogLabel();
        }

        /// <summary>Кнопка в углу показывает × (без изменений) или ✓ (язык сменён).</summary>
        private void UpdateClose()
        {
            // Крестик всегда крестик: «применить» — отдельная галочка слева
            // (2026-11-30). Иначе получались две одинаковые розовые ✓.
            if (_closeLabel == null) return;
            _closeLabel.text = "×";
            _closeLabel.color = NeonPageData.C.Text;
            if (_closeBg != null) _closeBg.color = Clear();
        }

        /// <summary>Два мягких свечения фона (пинк/циан), как в HTML-превью.</summary>
        private void BuildGlow()
        {
            var pink = NeonUiKit.Node("Glow Pink", _root.transform);
            var prt = pink;
            prt.anchorMin = new Vector2(0f, 1f);
            prt.anchorMax = new Vector2(0f, 1f);
            prt.pivot = new Vector2(0.5f, 0.5f);
            prt.sizeDelta = new Vector2(1400f, 900f);
            prt.anchoredPosition = new Vector2(120f, -40f);
            var pi = pink.gameObject.AddComponent<Image>();
            pi.sprite = NeonUiKit.Shadow(24, 256, 60);
            pi.type = Image.Type.Simple;
            pi.color = NeonPageData.C.GlowPink;
            pi.raycastTarget = false;

            var cyan = NeonUiKit.Node("Glow Cyan", _root.transform);
            cyan.anchorMin = new Vector2(1f, 0f);
            cyan.anchorMax = new Vector2(1f, 0f);
            cyan.pivot = new Vector2(0.5f, 0.5f);
            cyan.sizeDelta = new Vector2(1200f, 800f);
            cyan.anchoredPosition = new Vector2(-80f, -20f);
            var ci = cyan.gameObject.AddComponent<Image>();
            ci.sprite = NeonUiKit.Shadow(24, 256, 60);
            ci.type = Image.Type.Simple;
            ci.color = NeonPageData.C.GlowCyan;
            ci.raycastTarget = false;
        }

        private void BuildPage()
        {
            var canvasRt = _root.transform.parent as RectTransform;
            float w = canvasRt != null && canvasRt.rect.width > 0f ? canvasRt.rect.width : 1600f;
            float h = canvasRt != null && canvasRt.rect.height > 0f ? canvasRt.rect.height : 900f;

            // Кегли и отступы — те же формулы, что CSS clamp() в HTML-превью.
            float padX = Mathf.Clamp(w * 0.03f, 20f, 48f);
            float padTop = Mathf.Clamp(h * 0.02f, 16f, 28f);
            float padBottom = Mathf.Clamp(h * 0.024f, 16f, 26f);
            float contentW = Mathf.Min(NeonPageData.S.SheetWidth, w - 2f * padX);
            float contentX = (w - contentW) * 0.5f;

            float titleSize = Mathf.Clamp(w * 0.025f, 32f, NeonPageData.S.TitleSize);
            float subSize = Mathf.Clamp(w * 0.0105f, 15f, NeonPageData.S.SubtitleSize);
            float nameSize = Mathf.Clamp(w * 0.0175f, 21f, NeonPageData.S.TileNameSize);
            float tagSize = Mathf.Clamp(w * 0.0095f, 12f, NeonPageData.S.TileTagSize);
            float actionSize = Mathf.Clamp(w * 0.011f, 15f, NeonPageData.S.ActionSize);
            float thanksSize = Mathf.Clamp(w * 0.009f, 12f, NeonPageData.S.ThanksSize);
            float tileH = Mathf.Clamp(h * 0.082f, NeonPageData.S.TileHeight * 0.86f, NeonPageData.S.TileHeight);
            float gap = NeonPageData.S.TileGap;
            float cols = NeonPageData.S.Columns;
            float tileW = (contentW - (cols - 1f) * gap) / cols;
            int count = NeonPageData.Languages.Length;
            int rows = Mathf.CeilToInt(count / cols);
            float gridH = rows * tileH + (rows - 1) * gap;

            float titleH = Mathf.Ceil(titleSize * 1.12f);
            float subH = Mathf.Ceil(subSize * 1.4f);
            float subMargin = Mathf.Clamp(h * 0.024f, 18f, 28f);
            float footerMargin = Mathf.Clamp(h * 0.026f, 18f, 28f);
            float footerPadTop = 16f;
            float actionsH = 44f;
            float thanksMargin = 14f;
            float thanksH = Mathf.Ceil(thanksSize * 1.4f);
            float blockH = titleH + 10f + subH + subMargin + gridH
                + footerMargin + 1f + footerPadTop + actionsH + thanksMargin + thanksH;

            // Верхний ряд страницы (кикер + ×/✓) — всегда у верхнего края.
            _eyebrow = Chrome(Label(_root.transform, _s.Eyebrow, 14, NeonPageData.C.Muted, TextAnchor.MiddleLeft, _fontBold));
            _eyebrow.fontStyle = FontStyle.Bold;
            NeonUiKit.Place(_eyebrow.rectTransform, 0f, 1f, contentX, -padTop, contentW - NeonPageData.S.CloseSize - 12f, NeonPageData.S.CloseSize);

            // ✓ «применить и закрыть»: язык применяется кликом по плитке, эта
            // кнопка фиксирует выбор и закрывает страницу. Ребута НЕТ.
            float applySize = NeonPageData.S.CloseSize;
            float applyX = contentX + contentW - NeonPageData.S.CloseSize - 12f - applySize;
            var applyRt = NeonUiKit.Node("ApplyLang", _root.transform);
            NeonUiKit.Place(applyRt, 0f, 1f, applyX, -padTop, applySize, applySize);
            var applyBg = applyRt.gameObject.AddComponent<Image>();
            applyBg.sprite = NeonUiKit.Rounded(6, 64);
            applyBg.type = Image.Type.Sliced;
            applyBg.color = NeonPageData.C.Pink;
            NeonUiKit.Ring(applyRt, NeonPageData.C.Line, 6, 1f);
            var applyBtn = applyRt.gameObject.AddComponent<Button>();
            applyBtn.targetGraphic = applyBg;
            applyBtn.onClick.AddListener(delegate
            {
                try { if (_select != null) _select(_current() ?? "en"); } catch { }
                Close();
            });
            var applyLabel = Label(applyRt.transform, "✓", 24,
                new Color(1f, 1f, 1f, 1f), TextAnchor.MiddleCenter, _fontBold);
            applyLabel.fontStyle = FontStyle.Bold;
            NeonUiKit.Fill(applyLabel.rectTransform);
            applyLabel.raycastTarget = true;

            var closeRt = NeonUiKit.Node("Close", _root.transform);
            NeonUiKit.Place(closeRt, 0f, 1f, contentX + contentW - NeonPageData.S.CloseSize, -padTop,
                NeonPageData.S.CloseSize, NeonPageData.S.CloseSize);
            _closeBg = closeRt.gameObject.AddComponent<Image>();
            _closeBg.sprite = NeonUiKit.Rounded(6, 64);
            _closeBg.type = Image.Type.Sliced;
            _closeBg.color = Clear();
            NeonUiKit.Ring(closeRt, NeonPageData.C.Line, 6, 1f);
            var closeBtn = closeRt.gameObject.AddComponent<Button>();
            closeBtn.targetGraphic = _closeBg;
            closeBtn.onClick.AddListener(delegate { Close(); });
            _closeLabel = Label(closeRt.transform, "\u00d7", 22, NeonPageData.C.Text, TextAnchor.MiddleCenter, _font);
            NeonUiKit.Fill(_closeLabel.rectTransform);

            // Главный блок центрируется по вертикали между шапкой и низом.
            float areaTop = padTop + NeonPageData.S.CloseSize;
            float areaH = h - areaTop - padBottom;
            float y = areaTop + Mathf.Max(0f, (areaH - blockH) * 0.5f);

            _title = Chrome(Label(_root.transform, _s.Title, Mathf.RoundToInt(titleSize), NeonPageData.C.Text, TextAnchor.MiddleLeft, _fontBold));
            NeonUiKit.Place(_title.rectTransform, 0f, 1f, contentX, -y, contentW, titleH);
            _title.fontStyle = FontStyle.Bold;
            y += titleH + 10f;

            _subtitle = Chrome(Label(_root.transform, _s.Subtitle, Mathf.RoundToInt(subSize), NeonPageData.C.Muted, TextAnchor.MiddleLeft, _font));
            NeonUiKit.Place(_subtitle.rectTransform, 0f, 1f, contentX, -y, contentW, subH);
            y += subH + subMargin;

            int col = 0;
            int row = 0;
            for (int i = 0; i < count; i++)
            {
                NeonPageData.Lang lang = NeonPageData.Languages[i];
                float x = contentX + col * (tileW + gap);
                float ty = y + row * (tileH + gap);
                BuildTile(lang, x, ty, tileW, tileH, nameSize, tagSize);
                col++;
                if (col >= (int)cols) { col = 0; row++; }
            }
            y += gridH + footerMargin;

            var lineRt = NeonUiKit.Node("Footer Line", _root.transform);
            NeonUiKit.Place(lineRt, 0f, 1f, contentX, -y, contentW, 1f);
            var line = lineRt.gameObject.AddComponent<Image>();
            line.color = NeonPageData.C.Line;
            line.raycastTarget = false;
            y += 1f + footerPadTop;

            BuildActions(contentX, y, contentW, actionSize);
            _hint = Chrome(Label(_root.transform, _s.Hotkey, Mathf.RoundToInt(NeonPageData.S.HintSize), NeonPageData.C.Muted, TextAnchor.MiddleRight, _font));
            NeonUiKit.Place(_hint.rectTransform, 0f, 1f, contentX, -y, contentW, actionsH);
            y += actionsH + thanksMargin;

            _thanks = Chrome(Label(_root.transform, _s.Thanks, Mathf.RoundToInt(thanksSize), NeonPageData.C.Muted, TextAnchor.MiddleLeft, _font));
            NeonUiKit.Place(_thanks.rectTransform, 0f, 1f, contentX, -y, contentW, thanksH);

            TranslatorPlugin.Log("Page layout: " + Mathf.RoundToInt(w) + "x" + Mathf.RoundToInt(h)
                + " content=" + Mathf.RoundToInt(contentW) + " tile=" + Mathf.RoundToInt(tileW) + "x" + Mathf.RoundToInt(tileH)
                + " name=" + Mathf.RoundToInt(nameSize) + " title=" + Mathf.RoundToInt(titleSize));
        }

        private void BuildTile(NeonPageData.Lang lang, float x, float y, float w, float h, float nameSize, float tagSize)
        {
            float size = nameSize;
            if (lang.Code == "zh") size *= NeonPageData.S.CjkZH;
            else if (lang.Code == "ja") size *= NeonPageData.S.CjkJA;
            else if (lang.Code == "ko") size *= NeonPageData.S.CjkKO;

            var rt = NeonUiKit.Node("Tile " + lang.Code, _root.transform);
            NeonUiKit.Place(rt, 0f, 1f, x, -y, w, h);
            var bg = rt.gameObject.AddComponent<Image>();
            bg.sprite = NeonUiKit.Rounded(Mathf.RoundToInt(NeonPageData.S.TileRadius), 64);
            bg.type = Image.Type.Sliced;
            bg.color = NeonPageData.C.Plate;
            var hair = rt.gameObject.AddComponent<Outline>();
            hair.effectColor = new Color(NeonPageData.C.Ink.r, NeonPageData.C.Ink.g, NeonPageData.C.Ink.b, 0.45f);
            hair.effectDistance = new Vector2(1f, -1f);

            // Полоса выбора: единственная форма отметки выбранного языка.
            var barRt = NeonUiKit.Node("Bar", rt.transform);
            barRt.anchorMin = new Vector2(0f, 0f);
            barRt.anchorMax = new Vector2(0f, 1f);
            barRt.pivot = new Vector2(0f, 0.5f);
            barRt.offsetMin = new Vector2(0f, 0f);
            barRt.offsetMax = new Vector2(NeonPageData.S.SelectedBar, 0f);
            var barImg = barRt.gameObject.AddComponent<Image>();
            barImg.color = Clear();
            barImg.raycastTarget = false;

            // Ховер: у НЕвыбранной плитки слева проступает циановая полоса той
            // же ширины, что и розовая у выбранной (нижней линии нет, ревью
            // 2026-11-27). Выбранная плитка под курсором остаётся розовой.
            var hover = rt.gameObject.AddComponent<TileHover>();
            hover.Page = this;
            hover.Code = lang.Code;

            var nameLabel = Label(rt.transform, lang.Name, Mathf.RoundToInt(size),
                NeonPageData.C.Ink, TextAnchor.MiddleLeft, FontForLang(lang.Code));
            NeonUiKit.Fill(nameLabel.rectTransform).offsetMin = new Vector2(20f, 0f);
            nameLabel.rectTransform.offsetMax = new Vector2(-48f, 0f);

            var tagLabel = Label(rt.transform, lang.Tag, Mathf.RoundToInt(tagSize),
                NeonPageData.C.Code, TextAnchor.MiddleRight, _font);
            NeonUiKit.Fill(tagLabel.rectTransform).offsetMax = new Vector2(-18f, 0f);
            tagLabel.rectTransform.offsetMin = new Vector2(0f, 0f);

            if (_available.Contains(lang.Code))
            {
                var btn = rt.gameObject.AddComponent<Button>();
                btn.targetGraphic = bg;
                var cb = btn.colors;
                cb.normalColor = Color.white;
                cb.highlightedColor = new Color(0.96f, 0.97f, 1f, 1f);
                cb.pressedColor = new Color(0.9f, 0.92f, 0.96f, 1f);
                cb.selectedColor = Color.white;
                cb.fadeDuration = 0.08f;
                btn.colors = cb;
                string captured = lang.Code;
                btn.onClick.AddListener(delegate { OnPick(captured); });
            }

            _tileBg[lang.Code] = bg;
            _tileBar[lang.Code] = barImg;
            _tileName[lang.Code] = nameLabel;
            _tileTag[lang.Code] = tagLabel;
        }

        private void BuildActions(float x, float y, float w, float actionSize)
        {
            const float h = 44f;
            var rt = NeonUiKit.Node("Actions", _root.transform);
            NeonUiKit.Place(rt, 0f, 1f, x, -y, w, h);
            var layout = rt.gameObject.AddComponent<HorizontalLayoutGroup>();
            layout.spacing = NeonPageData.S.ActionGap;
            layout.childAlignment = TextAnchor.MiddleLeft;
            layout.childControlWidth = true;
            layout.childControlHeight = true;
            layout.childForceExpandWidth = false;
            layout.childForceExpandHeight = false;

            foreach (var a in NeonPageData.Actions)
            {
                if (a == null) continue;
                bool bug = a.LabelKey == "bug";
                string label = bug ? _s.Bug : _s.Support;
                string url = a.Url;
                Sprite icon = bug ? NeonUiKit.WarningIcon() : NeonUiKit.HeartIcon();
                Text t = Chrome(TextButton(rt.transform, label, Mathf.RoundToInt(actionSize),
                    delegate { Application.OpenURL(url); }, icon));
                if (bug) _bugLabel = t; else _supportLabel = t;
            }

        }

        private Text TextButton(Transform parent, string label, int size, UnityEngine.Events.UnityAction onClick,
            Sprite icon = null)
        {
            var go = NeonUiKit.Node("Action", parent);
            var text = Label(go.transform, label, size, new Color(0.65f, 0.68f, 0.76f), TextAnchor.MiddleLeft, _font);
            NeonUiKit.Fill(text.rectTransform);
            // Без этого текстовые кнопки не получают ни клик, ни hover:
            // Label() по умолчанию raycastTarget = false.
            text.raycastTarget = true;

            // Ховер ссылки: подчёркивание + циановый текст.
            var lineRt = NeonUiKit.Node("Underline", go.transform);
            lineRt.anchorMin = new Vector2(0f, 0f);
            lineRt.anchorMax = new Vector2(1f, 0f);
            lineRt.pivot = new Vector2(0.5f, 0f);
            lineRt.offsetMin = new Vector2(0f, 10f);
            lineRt.offsetMax = new Vector2(0f, 11f);
            var lineImg = lineRt.gameObject.AddComponent<Image>();
            lineImg.color = Clear();
            lineImg.raycastTarget = false;
            var hover = go.gameObject.AddComponent<NeonHover>();
            hover.Underline = lineImg;
            hover.Label = text;
            hover.LabelHover = NeonPageData.C.Cyan;
            var btn = go.gameObject.AddComponent<Button>();
            btn.targetGraphic = text;
            btn.onClick.AddListener(onClick);
            float iconW = 0f;
            if (icon != null)
            {
                const float s = 20f;
                var iconRt = NeonUiKit.Node("Icon", go.transform);
                iconRt.anchorMin = new Vector2(0f, 0.5f);
                iconRt.anchorMax = new Vector2(0f, 0.5f);
                iconRt.pivot = new Vector2(0f, 0.5f);
                iconRt.anchoredPosition = new Vector2(0f, 0f);
                iconRt.sizeDelta = new Vector2(s, s);
                var img = iconRt.gameObject.AddComponent<Image>();
                img.sprite = icon;
                img.raycastTarget = false;
                img.color = NeonPageData.C.Muted;
                iconW = s + 8f;
                var off = text.rectTransform.offsetMin;
                text.rectTransform.offsetMin = new Vector2(off.x + iconW, off.y);
            }
            var le = go.gameObject.AddComponent<LayoutElement>();
            le.preferredWidth = Mathf.Max(80f, text.preferredWidth + 8f + iconW);
            le.preferredHeight = 44f;
            return text;
        }

        /// <summary>Ширина действия по фактическому тексту (после смены языка).</summary>
        private static void FitAction(Text text)
        {
            if (text == null) return;
            var le = text.transform.parent.GetComponent<LayoutElement>();
            if (le != null) le.preferredWidth = Mathf.Max(80f, text.preferredWidth + 8f);
        }

        /// <summary>
        /// Ховер плитки (ревью 2026-11-27): у НЕвыбранной доступной плитки слева
        /// проступает циановая полоса; выбранная всегда остаётся розовой;
        /// недоступная не подсвечивается вовсе.
        /// </summary>
        private void SetTileHover(string code, bool on)
        {
            Image bar;
            if (!_tileBar.TryGetValue(code, out bar) || bar == null) return;
            if (string.Equals(code, _current() ?? "en", StringComparison.OrdinalIgnoreCase))
            {
                bar.color = NeonPageData.C.Pink;
                return;
            }
            bar.color = on && _available.Contains(code) ? NeonPageData.C.Cyan : Clear();
        }

        private void OnPick(string code)
        {
            try
            {
                _select(code);
                _changed = !string.Equals(code, _openLang, StringComparison.OrdinalIgnoreCase);
                Refresh();
            }
            catch (Exception ex) { TranslatorPlugin.Log("Page pick error: " + ex.Message); }
        }

        private void ToggleLog()
        {
            TranslatorPlugin.ToggleQaMode();
            UpdateLogLabel();
        }

        private void UpdateLogLabel()
        {
            if (_logLabel == null) return;
            _logLabel.text = TranslatorPlugin.QaMode ? _s.QaOn : _s.Qa;
            FitAction(_logLabel);
            _logLabel.color = TranslatorPlugin.QaMode ? NeonPageData.C.Pink : new Color(0.65f, 0.68f, 0.76f);
        }

        /// <summary>Тексты страницы: все 11 языков из спека, неизвестный — английский.</summary>
        private NeonPageData.Str Strings()
        {
            return NeonPageData.For(_current());
        }

        private Text Chrome(Text text)
        {
            if (text != null) _chrome.Add(text);
            return text;
        }

        /// <summary>
        /// Шрифт служебного текста страницы: для zh/ja/ko — Noto (Rubik без
        /// иероглифов дал бы «тофу»), иначе Rubik. Переключается вместе с языком.
        /// </summary>
        private void ApplyChromeFont()
        {
            Font font = PageFont();
            foreach (Text t in _chrome)
                if (t != null) t.font = font;
        }

        private Font PageFont()
        {
            string code = _current() ?? "en";
            if (code != "zh" && code != "ja" && code != "ko") return _font;
            Font cached;
            if (_chromeFonts.TryGetValue(code, out cached) && cached != null) return cached;
            Font made = FontForLang(code);
            if (made == null) made = _font;
            _chromeFonts[code] = made;
            return made;
        }

        private static Text Label(Transform parent, string value, int size, Color color, TextAnchor align, Font font)
        {
            return NeonUiKit.Label("Text", parent, value, size, color, align, font, false);
        }

        /// <summary>Ховер плитки: сообщает странице вход/выход курсора, цвет решает она.</summary>
        private sealed class TileHover : MonoBehaviour, IPointerEnterHandler, IPointerExitHandler
        {
            internal NeonLanguagePage Page;
            internal string Code;

            public void OnPointerEnter(PointerEventData eventData) { if (Page != null) Page.SetTileHover(Code, true); }

            public void OnPointerExit(PointerEventData eventData) { if (Page != null) Page.SetTileHover(Code, false); }

            private void OnDisable() { if (Page != null) Page.SetTileHover(Code, false); }
        }

        private static Color Clear() { return new Color(0f, 0f, 0f, 0f); }

        private Font FontForLang(string code)
        {
            try
            {
                if (code == "zh") { Font f = Font.CreateDynamicFontFromOSFont("Noto Sans SC", 21); if (f != null) return f; }
                if (code == "ja") { Font f = Font.CreateDynamicFontFromOSFont("Noto Sans JP", 21); if (f != null) return f; }
                if (code == "ko") { Font f = Font.CreateDynamicFontFromOSFont("Noto Sans KR", 21); if (f != null) return f; }
            }
            catch { }
            return _font;
        }
    }
}
