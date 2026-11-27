/**
 * NeonHover.cs — состояние «наведено» для ССЫЛОК страницы языка.
 *
 * Зачем отдельный компонент: цвет выбранного языка (пинк) и цвет подсветки —
 * разные состояния, их нельзя смешивать. Ховер показывает не «выбрано», а
 * «можно нажать»: подчёркивание/линия + циановый текст.
 * Нормальный цвет запоминается при входе, поэтому активный QA-лог (пинк)
 * корректно возвращается после ухода курсора.
 *
 * Плитки языков этот компонент больше не используют (ревью 2026-11-27):
 * у них hover — циановая полоса слева, состояние ведёт `NeonLanguagePage.TileHover`.
 */
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace NeonTranslatorDX
{
    internal sealed class NeonHover : MonoBehaviour, IPointerEnterHandler, IPointerExitHandler
    {
        internal Graphic Underline;
        internal Text Label;
        internal Color LabelHover = new Color(0.13f, 0.88f, 1f, 1f);

        private Color _savedLabel;
        private bool _saved;

        public void OnPointerEnter(PointerEventData eventData) { Set(true); }

        public void OnPointerExit(PointerEventData eventData) { Set(false); }

        private void OnDisable() { Set(false); }

        private void Set(bool on)
        {
            if (Underline != null)
                Underline.color = on ? new Color(0.13f, 0.88f, 1f, 1f) : new Color(0f, 0f, 0f, 0f);
            if (Label == null) return;
            if (on)
            {
                _savedLabel = Label.color;
                _saved = true;
                Label.color = LabelHover;
            }
            else if (_saved)
            {
                Label.color = _savedLabel;
                _saved = false;
            }
        }
    }
}
