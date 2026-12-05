using System;
using System.Collections.Generic;

namespace NeonTranslatorDX
{
    // Strings of the MOD's own UI (language panel, font page). The game's
    // strings come from po/<lang>.po; these do not exist there, so they live
    // here. The panel title reuses the game's own translation of "Language"
    // (available in all 10 po files) via TranslatorPlugin.Translate.
    internal static class NeonUiStrings
    {
        // lang -> { hint (Esc + chip), apply, close, corner-chip tooltip }
        private static readonly Dictionary<string, string[]> Table =
            new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase)
        {
            { "en", new[] { "Esc — close  ·  click the chip to switch", "Apply", "Close", "Language — click to switch" } },
            { "ru", new[] { "Esc — закрыть  ·  клик по плашке — сменить язык", "Применить", "Закрыть", "Язык — нажмите, чтобы сменить" } },
            { "zh", new[] { "Esc — 关闭  ·  点击角标切换", "应用", "关闭", "语言 — 点击切换" } },
            { "ja", new[] { "Esc — 閉じる  ·  チップをクリックで切替", "適用", "閉じる", "言語 — クリックで切替" } },
            { "ko", new[] { "Esc — 닫기  ·  칩을 클릭해 전환", "적용", "닫기", "언어 — 클릭하여 전환" } },
            { "de", new[] { "Esc — schließen  ·  Klick auf die Plakette wechselt", "Anwenden", "Schließen", "Sprache — klicken zum Wechseln" } },
            { "es", new[] { "Esc — cerrar  ·  clic en la placa para cambiar", "Aplicar", "Cerrar", "Idioma — clic para cambiar" } },
            { "fr", new[] { "Esc — fermer  ·  clic sur la pastille pour changer", "Appliquer", "Fermer", "Langue — cliquer pour changer" } },
            { "it", new[] { "Esc — chiudi  ·  clic sulla targhetta per cambiare", "Applica", "Chiudi", "Lingua — clic per cambiare" } },
            { "pl", new[] { "Esc — zamknij  ·  kliknij plakietkę, aby zmienić", "Zastosuj", "Zamknij", "Język — kliknij, aby zmienić" } },
            { "pt", new[] { "Esc — fechar  ·  clique na placa para trocar", "Aplicar", "Fechar", "Idioma — clique para trocar" } },
        };

        private static string[] Row(string lang)
        {
            string[] row;
            if (lang != null && Table.TryGetValue(lang, out row)) return row;
            return Table["en"];
        }

        internal static string Hint(string lang) { return Row(lang)[0]; }
        internal static string Apply(string lang) { return Row(lang)[1]; }
        internal static string Close(string lang) { return Row(lang)[2]; }
        internal static string ChipTooltip(string lang) { return Row(lang)[3]; }

        // Full-screen page texts (thanks + footer actions).
        private static readonly Dictionary<string, string[]> Page =
            new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase)
        {
            { "en", new[] { "Thank you for choosing our patch!", "Report a bug", "Rate on Steam" } },
            { "ru", new[] { "Спасибо, что выбрали наш патч!", "Сообщить об ошибке", "Оценить в Steam" } },
            { "zh", new[] { "感谢您选择我们的补丁！", "报告问题", "在 Steam 上评分" } },
            { "ja", new[] { "私たちのパッチを選んでくれてありがとう！", "不具合を報告", "Steamで評価" } },
            { "ko", new[] { "저희 패치를 선택해 주셔서 감사합니다!", "버그 신고", "Steam에서 평가" } },
            { "de", new[] { "Danke, dass du unseren Patch gewählt hast!", "Fehler melden", "Auf Steam bewerten" } },
            { "es", new[] { "¡Gracias por elegir nuestro parche!", "Reportar un error", "Valorar en Steam" } },
            { "fr", new[] { "Merci d'avoir choisi notre patch !", "Signaler un bug", "Noter sur Steam" } },
            { "it", new[] { "Grazie per aver scelto la nostra patch!", "Segnala un bug", "Valuta su Steam" } },
            { "pl", new[] { "Dziękujemy, że wybrałeś naszą łatkę!", "Zgłoś błąd", "Oceń na Steam" } },
            { "pt", new[] { "Obrigado por escolher o nosso patch!", "Reportar um erro", "Avaliar na Steam" } },
        };

        private static string[] PageRow(string lang)
        {
            string[] row;
            if (lang != null && Page.TryGetValue(lang, out row)) return row;
            return Page["en"];
        }

        internal static string Thanks(string lang) { return PageRow(lang)[0]; }
        internal static string Bug(string lang) { return PageRow(lang)[1]; }
        internal static string Steam(string lang) { return PageRow(lang)[2]; }

        /// Panel title: the game's own word for "Language" (all po files have
        /// it), upper-cased for the neon header; falls back to "LANGUAGE".
        internal static string Title(string lang)
        {
            string s = TranslatorPlugin.Translate("Language");
            if (string.IsNullOrEmpty(s)) s = "LANGUAGE";
            return s.ToUpperInvariant();
        }
    }
}
