/**
 * NeonPointerClick.cs — клик мышью без клавиатурного Submit.
 *
 * Зачем не `Button`: у игры клавиша взаимодействия (E) приходит в UGUI как
 * Submit, и `Button` на чипе языка открывал страницу по E (2026-11-28).
 * Чип должен реагировать только на мышь/тап, поэтому здесь один
 * `IPointerClickHandler` и никакой навигации/сабмита.
 */
using System;
using UnityEngine;
using UnityEngine.EventSystems;

namespace NeonTranslatorDX
{
    internal sealed class NeonPointerClick : MonoBehaviour, IPointerClickHandler, IPointerEnterHandler
    {
        internal Action OnClick;

        public void OnPointerClick(PointerEventData eventData)
        {
            if (eventData != null && eventData.button != PointerEventData.InputButton.Left) return;
            TranslatorPlugin.Log("Chip: click");
            if (OnClick != null) OnClick();
        }

        public void OnPointerEnter(PointerEventData eventData)
        {
            TranslatorPlugin.Log("Chip: hover");
        }
    }
}
