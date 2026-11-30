using UnityEngine;

namespace NeonTranslatorDX
{
    [DefaultExecutionOrder(30000)]
    public class NeonLateUpdate : MonoBehaviour
    {
        private void LateUpdate()
        {
            // Population живёт в OnPreRender (Canvas.willRenderCanvases): второй
            // полный проход в LateUpdate был чистым дублем и грел CPU.
            NeonFontDebug.HandleInput();
            // TEMPORARY UI research hook: F10 dumps the metrics of whatever
            // screen is open (used to measure the game's own popups).
            if (Input.GetKeyDown(KeyCode.F10)) NeonUiProbe.Run();
            // F8 — перечитать user-config.json (обводки/кегли) без перезапуска.
            if (Input.GetKeyDown(KeyCode.F8)) TranslatorPlugin.ReloadConfig();
            // Esc открывает паузу/настройки — повод перечитать сцену сразу.
            if (Input.GetKeyDown(KeyCode.Escape)) TranslatorPlugin.RequestRefresh();
            // Любой клик: панели игры (настройки/пауза) показываются без
            // SetActive, поэтому перескан в этом же кадре — единственный способ
            // не показывать английский до скана (2026-11-30).
            if (Input.GetMouseButtonDown(0)) TranslatorPlugin.RequestRefresh();
        }
    }
}
