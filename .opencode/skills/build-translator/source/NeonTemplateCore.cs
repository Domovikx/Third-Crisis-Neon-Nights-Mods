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
        private static readonly Regex RichTagRx = new Regex("<[^>]+>", RegexOptions.Compiled);

        /// <summary>`<b>`, `</b>`, `<color=…>` и прочая rich-text разметка.</summary>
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
