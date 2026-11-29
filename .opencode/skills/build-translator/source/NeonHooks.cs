using System;
using HarmonyLib;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace NeonTranslatorDX
{
    /// <summary>
    /// Хуки на ПРИСВОЕНИЕ текста: перевод применяется в момент `text = ...`,
    /// ещё до отрисовки. Это снимает и вспышку английского (первый кадр), и
    /// необходимость искать новые объекты перебором (2026-11-29).
    ///
    /// Игра на Mono (`Managed/Assembly-CSharp.dll`), поэтому Harmony доступен;
    /// 0Harmony.dll едет рядом с модом. Если файла нет или патч не встал —
    /// рантайм молча откатывается на прежний покадровый путь.
    /// </summary>
    internal static class NeonHooks
    {
        [HarmonyPatch(typeof(TMP_Text), "set_text")]
        internal static class TmpTextSetter
        {
            private static void Prefix(TMP_Text __instance, ref string value)
            {
                TranslatorPlugin.OnTextAssigned(__instance, ref value);
            }
        }

        // Новый билд игры ставит текст через SetText(...), а не через свойство
        // text: без этих патчей наши переводы перезаписывались английским
        // (2026-11-29).
        [HarmonyPatch(typeof(TMP_Text), "SetText", new Type[] { typeof(string) })]
        internal static class TmpSetTextString
        {
            private static void Prefix(TMP_Text __instance, ref string __0)
            {
                TranslatorPlugin.OnTextAssigned(__instance, ref __0);
            }
        }

        [HarmonyPatch(typeof(TMP_Text), "SetText", new Type[] { typeof(string), typeof(bool) })]
        internal static class TmpSetTextStringBool
        {
            private static void Prefix(TMP_Text __instance, ref string __0)
            {
                TranslatorPlugin.OnTextAssigned(__instance, ref __0);
            }
        }

        [HarmonyPatch(typeof(TMP_Text), "SetText", new Type[] { typeof(System.Text.StringBuilder) })]
        internal static class TmpSetTextBuilder
        {
            private static void Prefix(TMP_Text __instance, System.Text.StringBuilder __0)
            {
                if (__0 == null || __0.Length == 0) return;
                string value = __0.ToString();
                TranslatorPlugin.OnTextAssigned(__instance, ref value);
            }
        }

        [HarmonyPatch(typeof(Text), "set_text")]
        internal static class LegacyTextSetter
        {
            private static void Prefix(Text __instance, ref string value)
            {
                TranslatorPlugin.OnTextAssigned(__instance, ref value);
            }
        }
    }
}
