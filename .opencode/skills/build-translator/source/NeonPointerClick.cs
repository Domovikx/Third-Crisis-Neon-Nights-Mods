/**
 * NeonPointerClick.cs — клик мышью без клавиатурного Submit.
 *
 * Зачем не `Button`: у игры клавиша взаимодействия (E) приходит в UGUI как
 * Submit, и `Button` на чипе языка открывал страницу по E (2026-11-28).
 * Чип должен реагировать только на мышь/тап, поэтому здесь один
 * `IPointerClickHandler` и никакой навигации/сабмита.
 *
 * `OnEnter`/`OnExit` нужны подсказке чипа: при наведении показываем
 * «Язык — нажмите, чтобы сменить», иначе крошечная плашка не читается
 * как кнопка (BUG-0049).
 */
using System;
using UnityEngine;
using UnityEngine.EventSystems;

namespace NeonTranslatorDX
{
    internal sealed class NeonPointerClick : MonoBehaviour,
        IPointerClickHandler, IPointerEnterHandler, IPointerExitHandler
    {
        internal Action OnClick;
        internal Action OnEnter;
        internal Action OnExit;

        public void OnPointerClick(PointerEventData eventData)
        {
            if (eventData != null && eventData.button != PointerEventData.InputButton.Left) return;
            TranslatorPlugin.Log("Chip: click");
            if (OnClick != null) OnClick();
        }

        public void OnPointerEnter(PointerEventData eventData)
        {
            TranslatorPlugin.Log("Chip: hover");
            if (OnEnter != null) OnEnter();
        }

        public void OnPointerExit(PointerEventData eventData)
        {
            if (OnExit != null) OnExit();
        }

        private void OnDisable()
        {
            if (OnExit != null) OnExit();
        }
    }
}
