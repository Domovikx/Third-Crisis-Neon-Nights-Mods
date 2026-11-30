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
        }
    }
}
