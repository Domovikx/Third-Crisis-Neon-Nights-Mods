using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;

namespace NeonTranslatorDX
{
    /// <summary>
    /// Пользовательские настройки читаемости: файл `user-config.json` рядом с
    /// DLL (`mods/NeonTranslatorDX/`). Читается при старте и по F8, поэтому
    /// крутить числа можно без перезапуска игры.
    ///
    /// Формат — плоский JSON с числами, парсер намеренно крошечный (без
    /// зависимостей и регулярных выражений): нам нужны единицы ключей.
    ///
    ///   { "nameScale": 1.4, "fitFloor": 0.85 }
    ///
    /// `nameScale` — во сколько раз крупнее имя спикера поверх арта;
    /// `fitFloor`  — минимальная доля кегля при подгонке текста по высоте.
    /// </summary>
    internal static class NeonUiConfig
    {
        internal const float DefaultNameScale = 1.4f;
        internal const float DefaultFitFloor = 0.85f;

        internal static float NameScale = DefaultNameScale;
        internal static float FitFloor = DefaultFitFloor;
        internal static string LoadedFrom = "";

        /// <summary>Толщина обводки по умолчанию (как было до точечных правок).</summary>
        internal const float DefaultOutlineWidth = 0.25f;
        internal const float DefaultOutlineSoftness = 0.08f;
        /// <summary>Переопределения толщины по фрагменту пути (см. user-config.json).</summary>
        internal static readonly Dictionary<string, float> OutlineByPath =
            new Dictionary<string, float>(StringComparer.OrdinalIgnoreCase);

        /// <summary>
        /// Толщина обводки для конкретного места: самый длинный совпавший
        /// фрагмент пути из `"outlineWidths": { "Main Menu": 0.4 }`.
        /// </summary>
        internal static float OutlineWidthFor(string path, float fallback = -1f)
        {
            float def = fallback >= 0f ? fallback : DefaultOutlineWidth;
            if (string.IsNullOrEmpty(path) || OutlineByPath.Count == 0) return def;
            float best = def;
            int bestLen = -1;
            foreach (var kv in OutlineByPath)
            {
                if (kv.Key.Length <= bestLen) continue;
                if (path.IndexOf(kv.Key, StringComparison.OrdinalIgnoreCase) < 0) continue;
                best = kv.Value; bestLen = kv.Key.Length;
            }
            return best;
        }

        internal static void Load(string path)
        {
            NameScale = DefaultNameScale;
            FitFloor = DefaultFitFloor;
            LoadedFrom = "";
            try
            {
                if (string.IsNullOrEmpty(path) || !File.Exists(path)) return;
                string text = File.ReadAllText(path);
                NameScale = ReadNumber(text, "nameScale", DefaultNameScale);
                FitFloor = ReadNumber(text, "fitFloor", DefaultFitFloor);
                OutlineByPath.Clear();
                ReadNumberMap(text, "outlineWidths", OutlineByPath);
                // Разумные границы: конфиг не должен ломать интерфейс.
                if (NameScale < 1f) NameScale = 1f;
                if (NameScale > 3f) NameScale = 3f;
                if (FitFloor < 0.5f) FitFloor = 0.5f;
                if (FitFloor > 1f) FitFloor = 1f;
                LoadedFrom = path;
                TranslatorPlugin.Log("UiConfig: nameScale=" + NameScale.ToString("0.##", CultureInfo.InvariantCulture)
                    + " fitFloor=" + FitFloor.ToString("0.##", CultureInfo.InvariantCulture)
                    + " outlines=" + OutlineByPath.Count
                    + " (" + path + ")");
            }
            catch (Exception ex) { TranslatorPlugin.Log("UiConfig error: " + ex.Message); }
        }

        /// <summary>`"section": { "pattern": 0.4, ... }` → пары строка→число.</summary>
        private static void ReadNumberMap(string json, string section, Dictionary<string, float> into)
        {
            try
            {
                int at = json.IndexOf("\"" + section + "\"", StringComparison.Ordinal);
                if (at < 0) return;
                int open = json.IndexOf('{', at);
                if (open < 0) return;
                int close = json.IndexOf('}', open);
                if (close < 0) return;
                string body = json.Substring(open + 1, close - open - 1);
                foreach (string raw in body.Split(','))
                {
                    int colon = raw.IndexOf(':');
                    if (colon <= 0) continue;
                    string key = raw.Substring(0, colon).Trim().Trim('"');
                    string val = raw.Substring(colon + 1).Trim();
                    float num;
                    if (key.Length == 0) continue;
                    if (!float.TryParse(val, NumberStyles.Float, CultureInfo.InvariantCulture, out num)) continue;
                    if (num < 0f) num = 0f;
                    if (num > 1f) num = 1f;
                    into[key] = num;
                }
            }
            catch (Exception ex) { TranslatorPlugin.Log("UiConfig map error: " + ex.Message); }
        }

        /// <summary>`"key": 1.5` из плоского JSON. Нет ключа/числа — фолбэк.</summary>
        private static float ReadNumber(string json, string key, float fallback)
        {
            int at = json.IndexOf("\"" + key + "\"", StringComparison.Ordinal);
            if (at < 0) return fallback;
            int colon = json.IndexOf(':', at);
            if (colon < 0) return fallback;
            int i = colon + 1;
            while (i < json.Length && (json[i] == ' ' || json[i] == '\t' || json[i] == '\n' || json[i] == '\r'))
                i++;
            int start = i;
            while (i < json.Length && IsNumberChar(json[i])) i++;
            if (i == start) return fallback;
            float value;
            return float.TryParse(json.Substring(start, i - start), NumberStyles.Float,
                CultureInfo.InvariantCulture, out value) ? value : fallback;
        }

        private static bool IsNumberChar(char c)
        {
            return (c >= '0' && c <= '9') || c == '.' || c == '-' || c == '+';
        }
    }
}
