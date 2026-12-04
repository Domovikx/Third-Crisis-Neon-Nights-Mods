using System;
using System.Collections.Generic;
using System.Text;
using System.Text.RegularExpressions;

namespace NeonTranslatorDX
{
    /// <summary>
    /// Сопоставление рантайм-шаблонов (`<b>[{0}]</b> has been unlocked…`) с
    /// текстом из игры. UI-пути плагина срезают rich-text теги перед поиском
    /// перевода, поэтому шаблон с разметкой иначе не совпадает с ключом без
    /// неё (BUG-0032). Сравнение остаётся точным; если не совпало из-за тегов,
    /// второй проход сравнивает нормализованные строки. Сам перевод
    /// по-прежнему подставляется в шаблон с разметкой.
    /// </summary>
    public static class NeonTemplateCore
    {
        /// <summary>
        /// Известные TMP-теги — 1:1 со списком пайплайна
        /// (`.opencode/skills/pipeline-common/scripts/text_filters.mts`,
        /// `TMP_TAGS`). По нему же POT/словарь строит `msgid`, поэтому рантайм
        /// обязан чистить разметку ТЕМ ЖЕ правилом, иначе ключи расходятся.
        /// </summary>
        private static readonly string[] TmpTags =
        {
            "i", "b", "u", "s", "size", "color", "alpha", "material", "link",
            "sprite", "pos", "align", "cspace", "indent", "line-height",
            "mspace", "space", "voffset", "width", "font", "mark", "nobr",
            "noparse", "page", "br",
        };

        private static readonly Regex RichTagRx = BuildTagRegex();

        /// <summary>
        /// `<`, необязательный `/`, имя из <see cref="TmpTags"/>, граница имени
        /// (пробел/`=`/`/`/`>`) и параметры до `>`; `<` внутри параметров
        /// запрещён. Регистр — как в данных (`<B>` встречается).
        /// </summary>
        private static Regex BuildTagRegex()
        {
            var tags = (string[])TmpTags.Clone();
            Array.Sort(tags, (a, b) => b.Length.CompareTo(a.Length));
            var sb = new StringBuilder("<\\/?(?:");
            for (int i = 0; i < tags.Length; i++)
            {
                if (i > 0) sb.Append('|');
                sb.Append(Regex.Escape(tags[i]));
            }
            sb.Append(")(?=[\\s=/>])[^<>]*>");
            return new Regex(sb.ToString(), RegexOptions.Compiled | RegexOptions.IgnoreCase);
        }

        /// <summary>
        /// Снять ТОЛЬКО известные TMP-теги (`<b>`, `</b>`, `<color=…>`, `<i>` и
        /// пр.); прочие `<…>` — авторский текст и остаются (BUG-0043).
        ///
        /// Почему не «любой `&lt;[^&gt;]+&gt;`»: игра собирает часть строк
        /// шаблоном `… &lt;{0}&gt;`, куда подставляет цветной код. Неон-Траст
        /// PIN приходит как `… &lt;&lt;color=yellow&gt;7192&lt;/color&gt;&gt;`:
        /// жадный регекс съедал и литеральный `&lt;`, оставляя `7192&gt;`, и
        /// ключ не совпадал с `msgid` `… &lt;7192&gt;`. Чистка по списку даёт
        /// `… &lt;7192&gt;` — ровно то, что лежит в словаре и видит игрок.
        /// </summary>
        public static string StripRichTags(string s)
        {
            if (string.IsNullOrEmpty(s)) return s;
            return RichTagRx.Replace(s, "");
        }

        /// <summary>
        /// Разобрать ключ по шаблону; false, если не совпало. Первый проход —
        /// точный (теги в шаблоне и ключе совпадают), второй — без rich-text
        /// разметки с ОБЕИХ сторон; захваты второго прохода всегда без тегов,
        /// чтобы `{0}` не «съел» разметку шаблона.
        /// </summary>
        /// <summary>
        /// Отделить «декорацию» от переводимого ядра: игра приклеивает к тексту
        /// счётчики и метки — `Tidy your apartment up (0 / 5)`, `[Perversion 0/200]
        /// Accept`, `Foo x3`. В словаре есть только ядро, поэтому цельная строка
        /// не находится (BUG-0037, 2026-12-03).
        /// </summary>
        public static bool TrySplitDecoration(string s, out string core, out string prefix, out string suffix)
        {
            core = s;
            prefix = "";
            suffix = "";
            if (string.IsNullOrEmpty(s)) return false;

            // Хвост в скобках: "(0 / 5)", "(3/3)", "(75%)", "(200)".
            int end = s.Length;
            while (end > 0 && char.IsWhiteSpace(s[end - 1])) end--;
            if (end > 2 && s[end - 1] == ')')
            {
                int open = s.LastIndexOf('(', end - 1);
                if (open > 0)
                {
                    string inner = s.Substring(open + 1, end - open - 2);
                    if (IsDecorationBody(inner))
                    {
                        string head = s.Substring(0, open).TrimEnd();
                        if (head.Length > 0)
                        {
                            core = head;
                            suffix = s.Substring(head.Length);   // с пробелом перед «(»
                            return true;
                        }
                    }
                }
            }

            // Префикс в квадратных скобках: "[Perversion 0/200] Accept".
            int start = 0;
            while (start < s.Length && char.IsWhiteSpace(s[start])) start++;
            if (start < s.Length && s[start] == '[')
            {
                int close = s.IndexOf(']', start + 1);
                if (close > start + 1)
                {
                    string inner = s.Substring(start + 1, close - start - 1);
                    string tail = s.Substring(close + 1).TrimStart();
                    // В скобках может быть подпись с буквами: «[Perversion 0/200]».
                    if (HasDigit(inner) && tail.Length > 0)
                    {
                        core = tail;
                        prefix = s.Substring(0, s.Length - tail.Length);
                        return true;
                    }
                }
            }

            // Хвост «x3» / «× 3» без скобок.
            int cut = s.Length;
            while (cut > 0 && char.IsWhiteSpace(s[cut - 1])) cut--;
            int digitsEnd = cut;
            while (cut > 0 && char.IsDigit(s[cut - 1])) cut--;
            if (cut < digitsEnd && cut > 1)
            {
                char marker = s[cut - 1];
                if (marker == 'x' || marker == 'X' || marker == '×')
                {
                    int head = cut - 1;
                    while (head > 0 && char.IsWhiteSpace(s[head - 1])) head--;
                    string coreText = s.Substring(0, head).TrimEnd();
                    if (coreText.Length > 0)
                    {
                        core = coreText;
                        suffix = s.Substring(head);
                        return true;
                    }
                }
            }
            return false;
        }

        /// <summary>Есть ли в строке хоть одна цифра.</summary>
        private static bool HasDigit(string text)
        {
            for (int i = 0; i < text.Length; i++)
                if (text[i] >= '0' && text[i] <= '9') return true;
            return false;
        }

        /// <summary>Тело декорации: только цифры и разделители счётчиков.</summary>
        private static bool IsDecorationBody(string inner)
        {
            bool digit = false;
            for (int i = 0; i < inner.Length; i++)
            {
                char c = inner[i];
                if (c >= '0' && c <= '9') { digit = true; continue; }
                if (c == ' ' || c == '/' || c == '%' || c == 'x' || c == 'X'
                    || c == '×' || c == '+' || c == '-' || c == '.' || c == ',')
                    continue;
                return false;
            }
            return digit;
        }

        public static bool Match(string pattern, string key, out string[] caps)
        {
            if (MatchExact(pattern, key, out caps))
            {
                CleanCaps(caps);
                return true;
            }
            if (string.IsNullOrEmpty(pattern) || string.IsNullOrEmpty(key))
            {
                caps = null;
                return false;
            }
            string plainPattern = StripRichTags(pattern);
            string plainKey = StripRichTags(key);
            if (plainPattern == pattern && plainKey == key)
            {
                caps = null;
                return false;
            }
            if (!MatchExact(plainPattern, plainKey, out caps))
            {
                caps = null;
                return false;
            }
            CleanCaps(caps);
            return true;
        }

        /// <summary>
        /// Захват — это имя/число, а не разметка. Если теги оказались внутри
        /// динамической части (`Unlocked <b>{0}</b>` против ключа без тегов),
        /// срезаем их: иначе `{0}` «съест» `<b>…</b>` и разметка задвоится.
        /// </summary>
        private static void CleanCaps(string[] caps)
        {
            if (caps == null) return;
            for (int i = 0; i < caps.Length; i++)
                caps[i] = StripRichTags(caps[i]);
        }

        /// <summary>
        /// Подставить захваты в ПЕРЕВОД шаблона (`translatedTemplate`), а не в
        /// исходный ключ: разметка и порядок слов берутся из перевода, имя —
        /// из `translateName` (не нашлось — остаётся как есть).
        /// </summary>
        public static string Fill(string translatedTemplate, string[] caps, Func<string, string> translateName)
        {
            if (string.IsNullOrEmpty(translatedTemplate) || caps == null || caps.Length == 0)
                return translatedTemplate;
            var sb = new StringBuilder(translatedTemplate.Length + 32);
            for (int i = 0; i < translatedTemplate.Length; i++)
            {
                if (translatedTemplate[i] == '{' && i + 2 < translatedTemplate.Length
                    && translatedTemplate[i + 1] >= '0' && translatedTemplate[i + 1] <= '9'
                    && translatedTemplate[i + 2] == '}')
                {
                    int n = translatedTemplate[i + 1] - '0';
                    if (n < caps.Length)
                    {
                        string cap = caps[n];
                        sb.Append(translateName != null ? translateName(cap) : cap);
                        i += 2;
                        continue;
                    }
                }
                sb.Append(translatedTemplate[i]);
            }
            return sb.ToString();
        }

        /// <summary>Литералы — точно, `{0}`,`{1}` — динамические части.</summary>
        private static bool MatchExact(string pattern, string key, out string[] caps)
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
                if (!key.StartsWith(first, System.StringComparison.Ordinal)) return false;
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
                    if (!key.EndsWith(next, System.StringComparison.Ordinal)) return false;
                    at = key.Length - next.Length;
                }
                else
                {
                    at = key.IndexOf(next, pos, System.StringComparison.Ordinal);
                    if (at < 0) return false;
                }
                if (at <= pos) return false; // пустой захват — это не наш случай
                found[i] = key.Substring(pos, at - pos);
                pos = at + next.Length;
            }
            caps = found;
            return true;
        }
    }
}
