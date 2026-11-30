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
        /// <summary>
        /// Postfix на игровой DialogueNameTag (OnEnable/Start/Awake): сразу после
        /// того, как игра поставила свой стиль, возвращаем НАШ — в том же кадре,
        /// до рендера (2026-11-29).
        /// </summary>
        internal static void RestyleNameTag(MonoBehaviour __instance)
        {
            try
            {
                if (__instance == null) return;
                var text = __instance.GetComponentInChildren<TMP_Text>(true);
                if (text == null) return;
                TranslatorPlugin.StyleNameNow(text);
            }
            catch (Exception ex) { TranslatorPlugin.Log("RestyleNameTag error: " + ex.Message); }
        }

        /// <summary>
        /// Postfix на UILocalization (SetTextToTranslation/SetText/OnEnable):
        /// игра только что подставила английскую строку из префаба/таблицы —
        /// сразу переводим и оформляем. Без этого надписи вроде BACK/LOAD GAME
        /// жили в английском до следующего скана сцены (2026-11-29).
        /// </summary>
        internal static void AfterLocalization(object __instance, System.Reflection.MethodBase __originalMethod)
        {
            try
            {
                var comp = __instance as Component;
                if (comp == null) return;
                var text = comp.GetComponent<TMP_Text>();
                if (text == null) text = comp.GetComponentInChildren<TMP_Text>(true);
                if (text != null)
                {
                    TranslatorPlugin.LogLocCall(__originalMethod != null ? __originalMethod.Name : "?",
                        text);
                    TranslatorPlugin.TranslateAndStyleNow(text);
                }
            }
            catch (Exception ex) { TranslatorPlugin.Log("AfterLocalization error: " + ex.Message); }
        }

        /// <summary>
        /// Postfix на DialogueUI.PopulateNameTag(s): игра только что поставила
        /// имени свой шрифт — сразу возвращаем наш стиль (2026-11-29).
        /// </summary>
        internal static void RestyleDialogueNames(object __instance)
        {
            try
            {
                var mb = __instance as Component;
                if (mb == null) return;
                var texts = mb.GetComponentsInChildren<TMP_Text>(true);
                int n = 0;
                foreach (var t in texts)
                {
                    if (TranslatorPlugin.StyleNameNow(t)) n++;
                }
                if (n > 0) TranslatorPlugin.LogNameSet("DialogueUI.PopulateNameTag -> restyled " + n);
            }
            catch (Exception ex) { TranslatorPlugin.Log("RestyleDialogueNames error: " + ex.Message); }
        }

        // --- максимальный лог: КТО переписывает шрифт/кегль/материал имени ---
        private static void LogWho(string what, TMP_Text t)
        {
            try
            {
                string path = TranslatorPlugin.GetPath(t.transform);
                if (!TranslatorPlugin.IsNameLikePath(path)) return;
                var st = new System.Diagnostics.StackTrace(1, false);
                var sb = new System.Text.StringBuilder();
                for (int i = 0; i < Mathf.Min(4, st.FrameCount); i++)
                {
                    var m = st.GetFrame(i).GetMethod();
                    if (m == null) continue;
                    if (sb.Length > 0) sb.Append(" < ");
                    sb.Append(m.DeclaringType != null ? m.DeclaringType.Name : "?").Append('.').Append(m.Name);
                }
                string stack = sb.ToString();
                // Наши собственные записи не интересны — ищем чужого.
                if (stack.IndexOf("NeonFonts", StringComparison.Ordinal) >= 0
                    || stack.IndexOf("TranslatorPlugin", StringComparison.Ordinal) >= 0
                    || stack.IndexOf("NeonHooks", StringComparison.Ordinal) >= 0)
                    return;
                TranslatorPlugin.LogNameSet(what + " by " + stack);
            }
            catch { }
        }

        [HarmonyPatch(typeof(TMP_Text), "set_font")]
        internal static class FontSet
        {
            // value — ref: игра пишет свой шрифт, МЫ подменяем его на наш ДО
            // того, как TMP загрузит атлас и материал. Один вызов, один кадр,
            // без второго прохода (приём из XUnity.AutoTranslator, 2026-11-29).
            private static void Prefix(TMP_Text __instance, ref TMP_FontAsset value)
            {
                if (__instance == null) return;
                if (value != null) LogWho("font=" + value.name, __instance);
                TranslatorPlugin.RedirectFont(__instance, ref value);
            }

            // После того как TMP загрузил атлас и выставил СВОЙ материал,
            // возвращаем наш (имя/заголовок) в том же вызове — иначе материал
            // менялся на следующем кадре (лог NameTrace, 2026-11-29).
            private static void Postfix(TMP_Text __instance)
            {
                if (__instance == null) return;
                if (TranslatorPlugin.StyleDepth > 0) return;
                if (TranslatorPlugin.StyleNameNow(__instance)) return;
                TranslatorPlugin.StyleTitleNow(__instance);
            }
        }

        /// <summary>
        /// Тексты, которым шрифт приходит из сериализации (без set_font): сразу
        /// после OnEnable возвращаем имя в наш стиль — в том же кадре.
        /// </summary>
        [HarmonyPatch(typeof(TextMeshProUGUI), "OnEnable")]
        internal static class TmpOnEnable
        {
            private static void Postfix(TextMeshProUGUI __instance)
            {
                if (__instance == null) return;
                // Новый текст сразу в список обрабатываемых — без дорогого
                // FindObjectsOfType (фризы при движении, 2026-11-29).
                TranslatorPlugin.RegisterText(__instance);
                TranslatorPlugin.LogEnable(__instance);
                // Клон префаба включается с игровым шрифтом — оформляем сразу.
                TranslatorPlugin.TranslateAndStyleNow(__instance);
                TranslatorPlugin.StyleNameNow(__instance);
            }
        }

        [HarmonyPatch(typeof(TMP_Text), "set_fontSize")]
        internal static class SizeSet
        {
            private static void Prefix(TMP_Text __instance, float value)
            {
                if (__instance != null) LogWho("size=" + value.ToString("0.#"), __instance);
            }
        }

        [HarmonyPatch(typeof(TMP_Text), "set_fontStyle")]
        internal static class StyleSet
        {
            private static void Prefix(TMP_Text __instance, FontStyles value)
            {
                if (__instance != null)
                {
                    LogWho("style=" + value, __instance);
                    TranslatorPlugin.WatchStyle(__instance, "set style=" + value);
                }
            }
        }

        [HarmonyPatch(typeof(TMP_Text), "set_fontSharedMaterial")]
        internal static class MatSet
        {
            private static void Prefix(TMP_Text __instance, Material value)
            {
                if (__instance != null && value != null)
                {
                    LogWho("mat=" + value.name, __instance);
                    TranslatorPlugin.WatchStyle(__instance, "set mat=" + value.name);
                }
            }
        }

        /// <summary>
        /// Универсальный сигнал «текст сейчас перерисуют»: `SetVerticesDirty` /
        /// `SetLayoutDirty` вызываются у ЛЮБОГО TMP-текста (включая подклассы)
        /// при показе панели, смене текста и т.п. Регистрируем сразу — это
        /// закрывает панели, которые включаются без SetActive (2026-11-30).
        /// </summary>
        [HarmonyPatch(typeof(UnityEngine.UI.Graphic), "SetVerticesDirty")]
        internal static class GraphicVerticesDirty
        {
            private static void Postfix(UnityEngine.UI.Graphic __instance)
            {
                var t = __instance as TMP_Text;
                if (t != null) TranslatorPlugin.RegisterText(t);
            }
        }

        [HarmonyPatch(typeof(UnityEngine.UI.Graphic), "SetLayoutDirty")]
        internal static class GraphicLayoutDirty
        {
            private static void Postfix(UnityEngine.UI.Graphic __instance)
            {
                var t = __instance as TMP_Text;
                if (t != null) TranslatorPlugin.RegisterText(t);
            }
        }

        /// <summary>
        /// Запись мимо `text`/`SetText(string)`: игра может ставить текст через
        /// `char[]` (`SetCharArray`, `SetText(char[])`). После вызова сразу
        /// переводим — иначе кнопки паузы ждут скана (2026-11-30).
        /// </summary>
        [HarmonyPatch(typeof(TMP_Text), "SetCharArray", new Type[] { typeof(char[]), typeof(int), typeof(int) })]
        internal static class TmpSetCharArray
        {
            private static void Postfix(TMP_Text __instance)
            {
                TranslatorPlugin.AfterUnhookedWrite(__instance);
            }
        }

        [HarmonyPatch(typeof(TMP_Text), "SetText", new Type[] { typeof(char[]), typeof(int), typeof(int) })]
        internal static class TmpSetTextCharsRange
        {
            private static void Postfix(TMP_Text __instance)
            {
                TranslatorPlugin.AfterUnhookedWrite(__instance);
            }
        }

        [HarmonyPatch(typeof(TMP_Text), "SetCharArray", new Type[] { typeof(char[]) })]
        internal static class TmpSetCharArrayAll
        {
            private static void Postfix(TMP_Text __instance)
            {
                TranslatorPlugin.AfterUnhookedWrite(__instance);
            }
        }

        [HarmonyPatch(typeof(TMP_Text), "SetCharArray", new Type[] { typeof(int[]), typeof(int), typeof(int) })]
        internal static class TmpSetCharArrayInts
        {
            private static void Postfix(TMP_Text __instance)
            {
                TranslatorPlugin.AfterUnhookedWrite(__instance);
            }
        }

        [HarmonyPatch(typeof(TMPro.TextMeshPro), "OnEnable")]
        internal static class Tmp3DOnEnable
        {
            private static void Postfix(TMP_Text __instance)
            {
                if (__instance == null) return;
                TranslatorPlugin.RegisterText(__instance);
                TranslatorPlugin.TranslateAndStyleNow(__instance);
            }
        }

        [HarmonyPatch(typeof(TMP_Text), "SetText", new Type[] { typeof(char[]) })]
        internal static class TmpSetTextChars
        {
            private static void Postfix(TMP_Text __instance)
            {
                TranslatorPlugin.AfterUnhookedWrite(__instance);
            }
        }

        /// <summary>
        /// Клонирование объектов (`Object.Instantiate`, центральный путь —
        /// `Internal_CloneSingle`). Панели паузы/настроек пересоздаются из
        /// префаба при каждом открытии, и их тексты никто не пишет — ловим
        /// в момент создания и регистрируем весь новый объект (2026-11-30).
        /// </summary>
        [HarmonyPatch]
        internal static class InstantiateHook
        {
            private static System.Reflection.MethodBase TargetMethod()
            {
                Type t = typeof(UnityEngine.Object);
                // Публичные обёртки: generic Instantiate<T> зовёт именно их.
                var m = HarmonyLib.AccessTools.Method(t, "Instantiate",
                    new Type[] { typeof(UnityEngine.Object) });
                if (m == null)
                    m = HarmonyLib.AccessTools.Method(t, "Instantiate",
                        new Type[] { typeof(UnityEngine.Object), typeof(UnityEngine.Vector3),
                                     typeof(UnityEngine.Quaternion) });
                return m;
            }

            private static void Postfix(UnityEngine.Object __result)
            {
                TranslatorPlugin.RegisterHierarchy(__result);
            }
        }

        /// <summary>
        /// `Graphic.OnEnable` — прямое событие «элемент включён»: для legacy
        /// `UI.Text` (кнопки паузы/настроек) переводим сразу, для TMP —
        /// регистрируем. Это снимает зависимость от timeScale/кадров.
        /// </summary>
        [HarmonyPatch(typeof(UnityEngine.UI.Graphic), "OnEnable")]
        internal static class GraphicOnEnable
        {
            private static void Postfix(UnityEngine.UI.Graphic __instance)
            {
                if (__instance == null) return;
                var tmp = __instance as TMP_Text;
                if (tmp != null) { TranslatorPlugin.RegisterText(tmp); return; }
                var legacy = __instance as UnityEngine.UI.Text;
                if (legacy != null) TranslatorPlugin.TranslateLegacyNow(legacy);
            }
        }

        /// <summary>Любой клик по UI-кнопке — повод перечитать сцену: панели
        /// показываются без SetActive, иначе их тексты ждут скана (2026-11-30).</summary>
        [HarmonyPatch(typeof(UnityEngine.UI.Button), "Press")]
        internal static class ButtonPress
        {
            private static void Postfix()
            {
                TranslatorPlugin.RequestRefresh();
            }
        }

        /// <summary>
        /// TMP сообщает о каждом тексте, который будет перерисован в этом кадре
        /// (`RegisterTextObjectForUpdate`). Это единственный надёжный сигнал для
        /// панелей, которые показывают через CanvasGroup/альфу: ни OnEnable, ни
        /// смена Canvas.enabled там не срабатывают (2026-11-30).
        /// </summary>
        [HarmonyPatch]
        internal static class TmpRegisterText
        {
            private static System.Reflection.MethodBase TargetMethod()
            {
                Type t = HarmonyLib.AccessTools.TypeByName("TMPro.TMP_UpdateManager");
                return t != null ? HarmonyLib.AccessTools.Method(t, "RegisterTextObjectForUpdate") : null;
            }

            private static void Postfix(TMP_Text textObject)
            {
                if (textObject != null) TranslatorPlugin.RegisterText(textObject);
            }
        }

        /// <summary>
        /// Последняя точка перед рендером: TMP собирает меши в DoRebuilds
        /// (подписан на Canvas.willRenderCanvases). Здесь переводим/оформляем
        /// ЕЩЁ РАЗ — после всех Update/LateUpdate игры, поэтому кадр с
        /// английским или чужим шрифтом физически не может отрисоваться
        /// (2026-11-29).
        /// </summary>
        [HarmonyPatch(typeof(TMP_UpdateManager), "DoRebuilds")]
        internal static class TmpDoRebuilds
        {
            private static void Prefix()
            {
                TranslatorPlugin.RenderTimePass();
            }
        }

        [HarmonyPatch(typeof(TMP_Text), "set_text")]
        internal static class TmpTextSetter
        {
            private static void Prefix(TMP_Text __instance, ref string value)
            {
                TranslatorPlugin.LogTextWrite(__instance, value, "text=");
                TranslatorPlugin.HuntPauseEnglish("text", __instance, value);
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
                TranslatorPlugin.LogTextWrite(__instance, __0, "SetText=");
                TranslatorPlugin.OnTextAssigned(__instance, ref __0);
            }
        }

        [HarmonyPatch(typeof(TMP_Text), "SetText", new Type[] { typeof(string), typeof(bool) })]
        internal static class TmpSetTextStringBool
        {
            private static void Prefix(TMP_Text __instance, ref string __0)
            {
                TranslatorPlugin.LogTextWrite(__instance, __0, "SetText=");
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
