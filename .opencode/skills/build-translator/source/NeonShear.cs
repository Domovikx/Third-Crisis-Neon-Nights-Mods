/**
 * NeonShear.cs — настоящий СКОС (shear) для UGUI-графики.
 *
 * `Quaternion.Euler` — это поворот: у повёрнутого прямоугольника остаются
 * прямые углы. Скос — параллелограмм: x' = x + K·(y − y_center), углы меняются.
 * В CSS это `transform: skewX(...)`; в UGUI нативного свойства нет, поэтому
 * правим вершины меша (BaseMeshEffect). Текст внутрь не входит — буквы остаются
 * прямыми, как на игровых плитках.
 */
using UnityEngine;
using UnityEngine.UI;

namespace NeonTranslatorDX
{
    [AddComponentMenu("NeonTranslator/Shear")]
    internal sealed class NeonShear : BaseMeshEffect
    {
        /// <summary>Сдвиг по X на единицу высоты (0.15 ≈ 15° наклона).</summary>
        public float K = 0.15f;

        public override void ModifyMesh(VertexHelper vh)
        {
            if (!IsActive() || vh == null) return;
            var rt = transform as RectTransform;
            float cy = rt != null ? rt.rect.center.y : 0f;
            var v = new UIVertex();
            for (int i = 0; i < vh.currentVertCount; i++)
            {
                vh.PopulateUIVertex(ref v, i);
                v.position.x += K * (v.position.y - cy);
                vh.SetUIVertex(v, i);
            }
        }
    }
}
