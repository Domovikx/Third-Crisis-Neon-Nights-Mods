using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using TMPro;
using UnityEngine;
using UnityEngine.TextCore;
using UnityEngine.TextCore.LowLevel;

namespace NeonTranslatorDX
{
    // Runtime TMP font pipeline (2026-11-25).
    //
    // Why this exists: the game ships STATIC/small-dynamic TMP atlases
    // (Roboto-Condensed_*, Orbitron-*, Sentinel-*, 1024x1024, ASCII only).
    // TMP's own dynamic path cannot grow them here: it calls
    // `FontEngine.LoadFontFace(Font, size)`, and FontEngine answers
    // `Invalid_File` for the fonts the game hands over. Proven in-game:
    // `preload Roboto-Condensed_DialogueUI (83) = False chars 236->236`.
    //
    // What we do instead: bake our own dynamic TMP font assets straight from the
    // shipped TTF bytes (`FontEngine.LoadFontFace(byte[], size)` succeeds),
    // rasterising SDF glyphs into 2048x2048 atlases with FontEngine's internal
    // `TryAddGlyphToTexture` (the exact call TMP uses). The assets are attached
    // as fallbacks to every game font asset, so the game keeps rendering ASCII
    // with its own material and our glyphs fill the gaps:
    //
    //   game font -> lat (Roboto Condensed) -> SC -> JP -> KR -> marks
    //
    // Policy (chain order, atlas budget, preload criterion) — docs/fonts.md.
    internal static class NeonFonts
    {
        internal sealed class Face
        {
            public string Key;          // "lat", "zh", "ja", "ko", "marks"
            public string File;         // TTF on disk
            public string Family;       // UGUI fallback family name (null: none)
            public byte[] Bytes;
            public int PointSize;
            public int Padding;
            public int AtlasSize = 2048;
            public TMP_FontAsset Asset;
            public string Failure;
        }

        // SDF sampling 48 keeps menu/dialogue text (20–40 px) sharp while a
        // 2048 atlas holds ~1 200 glyphs: zh = 2 atlases (~8 MB), not 8.
        private const int DefaultPointSize = 48;
        private const int DefaultPadding = 5;
        private const int AtlasSize = 2048;

        private static readonly Dictionary<string, Face> Faces = new Dictionary<string, Face>(StringComparer.OrdinalIgnoreCase);
        private static readonly Dictionary<string, TMP_FontAsset> FacesByLang = new Dictionary<string, TMP_FontAsset>(StringComparer.OrdinalIgnoreCase);
        private static readonly Dictionary<int, Face> FaceByAssetId = new Dictionary<int, Face>();
        private static readonly HashSet<int> FallbacksReported = new HashSet<int>();
        private static readonly HashSet<TMP_FontAsset> Primaries = new HashSet<TMP_FontAsset>();
        private static readonly Dictionary<int, TMP_FontAsset> Clones = new Dictionary<int, TMP_FontAsset>();
        private static readonly HashSet<int> AssignedReported = new HashSet<int>();
        private static TMP_FontAsset _latinOverride;
        private static string _lastLang = "en";
        private static readonly HashSet<string> EnsuredTexts = new HashSet<string>();
        private static MethodInfo _tryAddGlyph;
        private static Material _templateMaterial;
        private static bool _internalsResolved;
        private static string _fontsDir;

        // ---------------------------------------------------------------- setup

        internal static void Configure(string dllDir)
        {
            _fontsDir = Path.Combine(dllDir, "fonts");
            ResolveInternals();
            // Hypothesis-2 guard: after the mods/ layout move the fonts folder
            // must be exactly next to the DLL. Log what is actually there.
            string[] shipped = { "RobotoCondensed-Regular.ttf", "NotoSansSC.ttf", "NotoSansJP.ttf",
                "NotoSansKR.ttf", "NotoSansMarks.ttf", "typography.json" };
            foreach (string name in shipped)
            {
                string path = Path.Combine(_fontsDir, name);
                Log("Font face: " + path + " exists=" + File.Exists(path));
            }
        }

        private static void ResolveInternals()
        {
            if (_internalsResolved) return;
            _internalsResolved = true;
            try
            {
                _tryAddGlyph = typeof(FontEngine).GetMethod("TryAddGlyphToTexture",
                    BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic);
                Log("Fonts: TryAddGlyphToTexture " + (_tryAddGlyph != null ? "ok" : "MISSING"));
            }
            catch (Exception ex) { Log("Fonts: internal resolve error - " + ex.Message); }
        }

        // --------------------------------------------------------- face factory

        private static Face CreateFace(string key)
        {
            var f = new Face { Key = key };
            switch (key)
            {
                case "lat":
                    // Owner's choice 2026-11-27: Rubik for every Latin/Cyrillic
                    // language — one readable face instead of the game's
                    // display Orbitron (readability first).
                    f.File = Path.Combine(_fontsDir, "Rubik-Regular.ttf");
                    f.Family = "Rubik";
                    break;
                case "semi":
                    // Вес 600 для кнопок меню и заголовков (2026-11-30):
                    // начертание статическое, сгенерировано из вариативного Rubik.
                    f.File = Path.Combine(_fontsDir, "Rubik-SemiBold.ttf");
                    f.Family = "Rubik";
                    break;
                case "light":
                    // Вес 300 для служебных подписей (версия игры): тот же
                    // Rubik, но тоньше Regular (2026-11-30).
                    f.File = Path.Combine(_fontsDir, "Rubik-Light.ttf");
                    f.Family = "Rubik";
                    break;
                case "zh":
                    f.File = Path.Combine(_fontsDir, "NotoSansSC.ttf");
                    f.Family = "Noto Sans SC";
                    break;
                case "ja":
                    f.File = Path.Combine(_fontsDir, "NotoSansJP.ttf");
                    f.Family = "Noto Sans JP";
                    break;
                case "ko":
                    // Shipped with the mod (subset, wght=400): do not fall back
                    // to %WINDIR%\Fonts\malgun.ttf — another system, another
                    // drawing, and it is absent on many players' machines.
                    f.File = Path.Combine(_fontsDir, "NotoSansKR.ttf");
                    f.Family = "Noto Sans KR";
                    break;
                case "marks":
                    f.File = Path.Combine(_fontsDir, "NotoSansMarks.ttf");
                    f.Family = null;
                    break;
            }
            return f;
        }

        private static Face GetFace(string key)
        {
            Face f;
            if (Faces.TryGetValue(key, out f)) return f;
            f = CreateFace(key);
            Faces[key] = f;
            return f;
        }

        internal static string FaceKeyForLang(string lang)
        {
            return NeonFontCore.FaceKeyForLang(lang);
        }

        /// Face asset for the language, built on first use. `primary` is the
        /// game font whose metrics/material we mirror (may be null).
        internal static TMP_FontAsset AssetForLang(string lang, TMP_FontAsset primary)
        {
            _lastLang = lang ?? _lastLang;
            // A candidate picked in the font demo replaces the latin face of
            // the chain until the game is restarted (never persisted).
            if (_latinOverride != null && FaceKeyForLang(lang) == "lat") return _latinOverride;

            TMP_FontAsset cached;
            if (FacesByLang.TryGetValue(lang, out cached) && cached != null) return cached;

            TMP_FontAsset asset = BuildFace(GetFace(FaceKeyForLang(lang)), primary);
            if (asset == null && FaceKeyForLang(lang) != "lat")
            {
                // No CJK font on this machine: latin still covers ASCII and
                // Cyrillic, so mixed strings keep half the text readable.
                asset = BuildFace(GetFace("lat"), primary);
            }
            if (asset != null) FacesByLang[lang] = asset;
            return asset;
        }

        private static TMP_FontAsset BuildFace(Face f, TMP_FontAsset primary)
        {
            if (f.Asset != null) return f.Asset;
            if (f.Failure != null) return null;
            try
            {
                if (f.File == null || !File.Exists(f.File))
                {
                    f.Failure = "no ttf (" + f.File + ")";
                    Log("Fonts: " + f.Key + " unavailable - " + f.Failure);
                    return null;
                }
                int pointSize = DefaultPointSize;
                int padding = DefaultPadding;
                try
                {
                    // Mirror the game's metrics roughly, but keep the atlas
                    // budget: point 40..64, padding 5.
                    if (primary != null && primary.faceInfo.pointSize > 0)
                        pointSize = Mathf.Clamp(primary.faceInfo.pointSize, 40, 64);
                }
                catch { }

                byte[] bytes = File.ReadAllBytes(f.File);
                FontEngine.InitializeFontEngine();
                FontEngineError err = FontEngine.LoadFontFace(bytes, pointSize);
                if (err != FontEngineError.Success)
                {
                    f.Failure = "LoadFontFace=" + err;
                    Log("Fonts: " + f.Key + " unavailable - " + f.Failure);
                    return null;
                }
                FaceInfo face = FontEngine.GetFaceInfo();

                TMP_FontAsset a = ScriptableObject.CreateInstance<TMP_FontAsset>();
                a.name = "DX-" + f.Key;
                SetField(a, "m_Version", "1.1.0");
                a.faceInfo = face;
                a.atlasPopulationMode = AtlasPopulationMode.Dynamic;
                SetField(a, "m_AtlasWidth", f.AtlasSize);
                SetField(a, "m_AtlasHeight", f.AtlasSize);
                SetField(a, "m_AtlasPadding", padding);
                SetField(a, "m_AtlasRenderMode", GlyphRenderMode.SDFAA);
                Texture2D tex = NewAtlas("DX Atlas " + f.Key, f.AtlasSize);
                SetField(a, "m_AtlasTexture", tex);
                a.atlasTextures = new Texture2D[] { tex };
                SetField(a, "m_AtlasTextureIndex", 0);
                a.isMultiAtlasTexturesEnabled = true;
                SetField(a, "m_FreeGlyphRects", new List<GlyphRect> { new GlyphRect(0, 0, f.AtlasSize - 1, f.AtlasSize - 1) });
                SetField(a, "m_UsedGlyphRects", new List<GlyphRect>());
                a.material = MakeMaterial(primary, tex, padding, f.AtlasSize);
                MakePlain(a.material);
                a.ReadFontAssetDefinition();

                f.Bytes = bytes;
                f.PointSize = pointSize;
                f.Padding = padding;
                f.Asset = a;
                FaceByAssetId[a.GetInstanceID()] = f;
                Log("Fonts: built " + a.name + " from " + Path.GetFileName(f.File)
                    + " point=" + pointSize + " padding=" + padding + " atlas=" + f.AtlasSize + "x" + f.AtlasSize
                    + " family='" + face.familyName + "'");

                // Seed with whatever the primary already bakes (236 glyphs in
                // Roboto-Condensed_DialogueUI) so the fallback is a superset:
                // nothing the game could draw regresses.
                int seed = SeedFrom(primary, f);
                if (seed > 0) Log("Fonts: " + a.name + " seeded " + seed + " primary glyphs");
                return a;
            }
            catch (Exception ex)
            {
                f.Failure = ex.Message;
                Log("Fonts: build " + f.Key + " failed - " + ex);
                return null;
            }
        }

        private static int SeedFrom(TMP_FontAsset primary, Face f)
        {
            if (primary == null || primary.characterTable == null) return 0;
            var list = new List<uint>();
            foreach (var ch in primary.characterTable)
            {
                if (ch == null) continue;
                list.Add(ch.unicode);
                if (list.Count >= 1024) break;
            }
            if (list.Count == 0) return 0;
            return AddChars(f, list, false, null);
        }

        private static Texture2D NewAtlas(string name, int size)
        {
            Texture2D tex = new Texture2D(size, size, TextureFormat.Alpha8, false);
            tex.name = name;
            // Alpha8 keeps only alpha; clear it so the atlas starts transparent
            // (fresh textures have undefined contents).
            tex.SetPixels32(new Color32[size * size]);
            tex.Apply(false, false);
            return tex;
        }

        private static Material MakeMaterial(TMP_FontAsset primary, Texture2D atlas, int padding, int atlasSize)
        {
            if (_templateMaterial == null)
            {
                if (primary != null && primary.material != null && primary.material.shader != null)
                    _templateMaterial = primary.material;
                else
                {
                    Shader s = Shader.Find("TextMeshPro/Mobile/Distance Field");
                    if (s == null) s = Shader.Find("TextMeshPro/Distance Field");
                    if (s != null) _templateMaterial = new Material(s);
                }
            }
            Material mat = _templateMaterial != null ? new Material(_templateMaterial) : new Material(Shader.Find("UI/Default"));
            mat.name = "DX Atlas Material";
            mat.SetTexture("_MainTex", atlas);
            mat.SetFloat("_TextureWidth", atlasSize);
            mat.SetFloat("_TextureHeight", atlasSize);
            mat.SetFloat("_GradientScale", padding + 1f);
            return mat;
        }

        // ------------------------------------------------------- glyph addition

        /// Add every character of `text` that the chain does not cover yet.
        internal static void EnsureText(TMP_Text text, string lang, string value)
        {
            if (text == null || string.IsNullOrEmpty(value) || _tryAddGlyph == null) return;
            try
            {
                TMP_FontAsset primary = text.font;
                if (primary == null) return;

                string cacheKey = lang + "\u0001" + value;
                if (!EnsuredTexts.Contains(cacheKey))
                {
                    var needed = new List<uint>();
                    var seen = new HashSet<uint>();
                    for (int i = 0; i < value.Length; i++)
                    {
                        char ch = value[i];
                        if (ch == '\n' || ch == '\r' || ch == '\t') continue;
                        if (SafeHas(primary, ch) || !seen.Add(ch)) continue;
                        needed.Add(ch);
                    }
                    if (needed.Count > 0)
                    {
                        CoverChain(lang, primary, needed);
                        var miss = new List<string>();
                        foreach (uint u in needed)
                            if (!SafeHas(primary, (char)u) && !ChainHas(lang, (char)u)) miss.Add("U+" + u.ToString("X4"));
                        if (miss.Count > 0)
                        {
                            string sample = value.Length > 42 ? value.Substring(0, 42) + "…" : value;
                            Log("Fonts: unrenderable " + string.Join(",", miss.ToArray())
                                + " in «" + sample + "»");
                        }
                    }
                    EnsuredTexts.Add(cacheKey);
                    if (EnsuredTexts.Count > 4000) EnsuredTexts.Clear();
                }

                var table = primary.fallbackFontAssetTable;
                TMP_FontAsset face = AssetForLang(lang, primary);
                if (table == null || face == null || !table.Contains(face)) AttachFallbacks(primary, lang);
            }
            catch (Exception ex) { Log("Fonts: ensure text error - " + ex.Message); }
        }

        /// Add `unicodes` to every face of the chain that can render them.
        /// Returns the number of characters covered by the union of the chain.
        internal static int CoverChain(string lang, TMP_FontAsset primary, List<uint> unicodes)
        {
            var covered = new HashSet<uint>();
            foreach (string key in NeonFontCore.FallbackOrder(lang))
            {
                Face f = GetFace(key);
                TMP_FontAsset asset = BuildFace(f, primary);
                if (asset == null) continue;
                var subset = new List<uint>();
                foreach (uint u in unicodes)
                    if (!covered.Contains(u)) subset.Add(u);
                if (subset.Count == 0) break;
                var resolved = new HashSet<uint>();
                AddChars(f, subset, false, resolved);
                foreach (uint u in resolved) covered.Add(u);
            }
            return covered.Count;
        }

        /// Rasterise `unicodes` from the face's TTF into the face asset.
        /// Reloading the font face first is mandatory: FontEngine keeps ONE face
        /// globally, and building another face (e.g. Korean) switches it.
        internal static int AddChars(Face f, List<uint> unicodes, bool logPreload, HashSet<uint> resolved)
        {
            int added = 0;
            int failed = 0;
            int noGlyph = 0;
            try
            {
                TMP_FontAsset asset = f.Asset;
                if (asset == null || f.Bytes == null) return 0;
                if (FontEngine.LoadFontFace(f.Bytes, f.PointSize) != FontEngineError.Success)
                {
                    Log("Fonts: " + asset.name + " face reload failed");
                    return 0;
                }
                var glyphs = asset.glyphTable;
                var chars = asset.characterTable;
                var glyphLookup = asset.glyphLookupTable;
                var charLookup = asset.characterLookupTable;
                if (glyphLookup == null || charLookup == null)
                {
                    asset.ReadFontAssetDefinition();
                    glyphLookup = asset.glyphLookupTable;
                    charLookup = asset.characterLookupTable;
                }
                int atlasIndex = 0;
                try { atlasIndex = (int)GetField(asset, "m_AtlasTextureIndex"); } catch { }
                Texture2D tex = asset.atlasTextures[atlasIndex];
                List<GlyphRect> free = FreeRects(asset);
                List<GlyphRect> used = UsedRects(asset);
                int before = chars.Count;

                for (int i = 0; i < unicodes.Count; i++)
                {
                    uint unicode = unicodes[i];
                    if (charLookup.ContainsKey(unicode))
                    {
                        if (resolved != null) resolved.Add(unicode);
                        continue;
                    }
                    uint glyphIndex;
                    if (!FontEngine.TryGetGlyphIndex(unicode, out glyphIndex) || glyphIndex == 0)
                    {
                        // NBSP/SHY fallbacks, same as TMP does.
                        if (unicode == 0xA0) FontEngine.TryGetGlyphIndex(0x20, out glyphIndex);
                        else if (unicode == 0xAD || unicode == 0x2011) FontEngine.TryGetGlyphIndex(0x2D, out glyphIndex);
                        if (glyphIndex == 0) { noGlyph++; continue; }
                    }
                    Glyph glyph;
                    if (!glyphLookup.TryGetValue(glyphIndex, out glyph))
                    {
                        bool ok = TryAddGlyph(glyphIndex, asset.atlasPadding, free, used,
                            asset.atlasRenderMode, asset.atlasTextures[atlasIndex], out glyph);
                        if (!ok && asset.isMultiAtlasTexturesEnabled)
                        {
                            atlasIndex = NewAtlasTexture(asset, atlasIndex);
                            free = FreeRects(asset);
                            used = UsedRects(asset);
                            ok = TryAddGlyph(glyphIndex, asset.atlasPadding, free, used,
                                asset.atlasRenderMode, asset.atlasTextures[atlasIndex], out glyph);
                        }
                        if (!ok || glyph == null) { failed++; continue; }
                        glyph.atlasIndex = atlasIndex;
                        glyphs.Add(glyph);
                        glyphLookup.Add(glyphIndex, glyph);
                    }
                    TMP_Character character = new TMP_Character(unicode, asset, glyph);
                    chars.Add(character);
                    charLookup.Add(unicode, character);
                    if (resolved != null) resolved.Add(unicode);
                    added++;
                }
                tex = asset.atlasTextures[atlasIndex];
                if (tex != null) tex.Apply(false, false);
                if (logPreload)
                {
                    Log("Fonts: preload " + asset.name + " (" + unicodes.Count + ") = " + (failed == 0 && noGlyph == 0)
                        + " chars " + before + "->" + chars.Count + " atlas " + f.AtlasSize + "x" + f.AtlasSize
                        + " textures " + asset.atlasTextureCount
                        + (failed + noGlyph > 0 ? " (missing=" + (failed + noGlyph) + ")" : ""));
                }
            }
            catch (Exception ex) { Log("Fonts: add chars error - " + ex); }
            return added;
        }

        private static int NewAtlasTexture(TMP_FontAsset asset, int currentIndex)
        {
            try
            {
                Face owner;
                int size = FaceByAssetId.TryGetValue(asset.GetInstanceID(), out owner) ? owner.AtlasSize : AtlasSize;
                Texture2D tex = NewAtlas(asset.name + " atlas " + (currentIndex + 1), size);
                Texture2D[] arr = asset.atlasTextures;
                int index = currentIndex + 1;
                if (arr.Length <= index)
                {
                    var bigger = new Texture2D[Math.Max(index + 1, arr.Length * 2)];
                    Array.Copy(arr, bigger, arr.Length);
                    arr = bigger;
                }
                arr[index] = tex;
                asset.atlasTextures = arr;
                SetField(asset, "m_AtlasTextureIndex", index);
                var free = FreeRects(asset);
                var used = UsedRects(asset);
                free.Clear();
                free.Add(new GlyphRect(0, 0, size - 1, size - 1));
                used.Clear();
                Log("Fonts: " + asset.name + " new atlas #" + index);
                return index;
            }
            catch (Exception ex) { Log("Fonts: new atlas error - " + ex.Message); return currentIndex; }
        }

        private static List<GlyphRect> FreeRects(TMP_FontAsset asset)
        {
            var list = GetField(asset, "m_FreeGlyphRects") as List<GlyphRect>;
            return list ?? new List<GlyphRect>();
        }

        private static List<GlyphRect> UsedRects(TMP_FontAsset asset)
        {
            var list = GetField(asset, "m_UsedGlyphRects") as List<GlyphRect>;
            return list ?? new List<GlyphRect>();
        }

        private static bool TryAddGlyph(uint glyphIndex, int padding, List<GlyphRect> free,
            List<GlyphRect> used, GlyphRenderMode mode, Texture2D atlas, out Glyph glyph)
        {
            glyph = null;
            try
            {
                object[] args = new object[]
                {
                    glyphIndex, padding, GlyphPackingMode.BestShortSideFit,
                    free, used, mode, atlas, null,
                };
                bool ok = (bool)_tryAddGlyph.Invoke(null, args);
                glyph = args[7] as Glyph;
                return ok && glyph != null;
            }
            catch (Exception ex)
            {
                Exception inner = ex.InnerException ?? ex;
                Log("Fonts: TryAddGlyph call failed - " + inner.Message);
                return false;
            }
        }

        // ----------------------------------------------------- fallback wiring

        /// Attach the whole chain to a game font asset (order from the core:
        /// own face first, marks last).
        internal static void AttachFallbacks(TMP_FontAsset primary, string lang)
        {
            if (primary == null) return;
            _lastLang = lang ?? _lastLang;
            Primaries.Add(primary);
            try
            {
                var order = NeonFontCore.FallbackOrder(lang);
                List<TMP_FontAsset> table = primary.fallbackFontAssetTable;
                if (table == null) table = new List<TMP_FontAsset>();
                bool changed = false;
                foreach (string key in order)
                {
                    TMP_FontAsset a = AssetForLang(LangForFaceKey(key), primary);
                    if (a == null || a == primary) continue;
                    if (!table.Contains(a)) { table.Add(a); changed = true; }
                }
                if (changed)
                {
                    primary.fallbackFontAssetTable = table;
                    int id = primary.GetInstanceID();
                    if (FallbacksReported.Add(id))
                        Log("Fonts: fallbacks on '" + primary.name + "' -> " + Describe(table));
                }
            }
            catch (Exception ex) { Log("Fonts: attach fallback error - " + ex.Message); }
        }

        private static string LangForFaceKey(string key)
        {
            return key == "lat" ? "en" : key;
        }

        private static string Describe(List<TMP_FontAsset> table)
        {
            var parts = new List<string>();
            foreach (var a in table) if (a != null) parts.Add(a.name + ":" + (a.characterTable != null ? a.characterTable.Count : -1));
            return "[" + string.Join(",", parts.ToArray()) + "]";
        }


        /// Dictionary charset warm-up over the WHOLE chain. `preload = True`
        /// means every non-ASCII character of the language is renderable by at
        /// least one face of the chain — one face alone can never cover the
        /// corpus (fullwidth brackets, stray ideographs, glitch strokes).
        internal static bool PreloadChain(string lang, TMP_FontAsset primary, Dictionary<string, string> translations)
        {
            var needed = new HashSet<uint>();   // не-ASCII, которых нет в игровом атласе
            var corpus = new HashSet<uint>();   // все не-ASCII символов перевода
            if (translations != null)
            {
                foreach (var kv in translations)
                {
                    string s = kv.Value;
                    if (string.IsNullOrEmpty(s)) continue;
                    for (int i = 0; i < s.Length; i++)
                    {
                        char ch = s[i];
                        // 2026-12-03 (BUG-0036): ASCII-пунктуация бывает не
                        // испечена в атласе игрового шрифта (компоненты «Black
                        // Outline» теряют кавычки). `HasCharacter` у такого
                        // атласа врёт, поэтому пунктуацию кладём в НАШИ лица
                        // всегда, не глядя на primary.
                        if (ch < 128)
                        {
                            if (NeonFontCore.NeedsPreloadAlways(ch)) needed.Add(ch);
                            continue;
                        }
                        if (ch >= 0xD800 && ch <= 0xDBFF) { i++; continue; }
                        corpus.Add(ch);
                        if (SafeHas(primary, ch)) continue;
                        needed.Add(ch);
                    }
                }
            }
            if (needed.Count == 0)
            {
                Log("Font: preload chain " + lang + " = True (no non-ASCII characters)");
                return true;
            }
            var list = new List<uint>(needed);
            var asciiMiss = new List<string>();
            foreach (uint u in needed)
                if (u < 128 && NeonFontCore.NeedsPreloadAlways((char)u)) asciiMiss.Add(((char)u).ToString() + " (U+" + u.ToString("X4") + ")");
            if (asciiMiss.Count > 0)
                Log("Font: ASCII punctuation preloaded into our faces: " + string.Join(" ", asciiMiss.ToArray()));
            DateTime started = DateTime.UtcNow;
            int covered = CoverChain(lang, primary, list);
            double seconds = (DateTime.UtcNow - started).TotalSeconds;
            int gameChars = primary != null && primary.characterTable != null ? primary.characterTable.Count : 0;
            bool ok = covered >= list.Count;
            int total = gameChars + corpus.Count;
            Log("Font: preload chain " + lang + " = " + ok + ": needed " + list.Count
                + " (" + corpus.Count + " non-ASCII in corpus, " + (corpus.Count - list.Count) + " already baked), covered " + covered
                + ", unrenderable " + (list.Count - covered)
                + " | game " + gameChars + " + dynamic " + corpus.Count + " -> " + total + " glyphs"
                + " (" + seconds.ToString("0.00") + " s)");
            // Who actually paints the non-ASCII text: first chain face with the
            // most coverage (that is the asset name to quote in reports).
            string painter = "-";
            int best = 0;
            foreach (string key in NeonFontCore.FallbackOrder(lang))
            {
                TMP_FontAsset a = AssetForLang(LangForFaceKey(key), primary);
                if (a == null || a.characterTable == null) continue;
                int hits = 0;
                foreach (uint u in corpus) if (SafeHas(a, (char)u)) hits++;
                if (hits > best) { best = hits; painter = a.name; }
            }
            Log("Font: render " + lang + ": " + corpus.Count + " non-ASCII chars drawn by '" + painter
                + "' (" + best + "/" + corpus.Count + "), chain " + string.Join("->", NeonFontCore.FallbackOrder(lang))
                + ", primary '" + (primary != null ? primary.name : "?") + "' keeps " + gameChars + " baked glyphs");
            if (!ok)
            {
                var missing = new List<string>();
                foreach (uint u in list)
                {
                    bool hit = false;
                    foreach (string key in NeonFontCore.FallbackOrder(lang))
                    {
                        TMP_FontAsset a = AssetForLang(LangForFaceKey(key), primary);
                        if (a != null && SafeHas(a, (char)u)) { hit = true; break; }
                    }
                    if (!hit) missing.Add("U+" + u.ToString("X4"));
                    if (missing.Count >= 12) break;
                }
                Log("Font: preload chain " + lang + " unrenderable: " + string.Join(",", missing.ToArray()));
            }
            return ok;
        }

        /// Reset the lazy per-string marker cache (called on language switch).
        internal static void ResetEnsured()
        {
            EnsuredTexts.Clear();
            TitleMats.Clear();
        }

        private static bool SafeHas(TMP_FontAsset f, char ch)
        {
            try { return f != null && f.HasCharacter(ch); } catch { return false; }
        }

        // --------------------------------------------------- game-font cloning

        /// Instantiate the GAME's font asset and turn the copy into a dynamic
        /// one, keeping its own TTF (source font), material, padding and render
        /// mode. The original stays untouched for the game UI; the copy carries
        /// the exact same drawing, which is why the translation does not look
        /// like a foreign font.
        internal static TMP_FontAsset CloneGameFace(TMP_FontAsset game)
        {
            if (game == null) return null;
            int id = game.GetInstanceID();
            TMP_FontAsset clone;
            if (Clones.TryGetValue(id, out clone) && clone != null) return clone;
            try
            {
                if (game.sourceFontFile == null)
                {
                    Log("Fonts: clone '" + game.name + "' skipped - no source font file (baked atlas)");
                    return null;
                }
                FontEngine.InitializeFontEngine();
                if (FontEngine.LoadFontFace(game.sourceFontFile, game.faceInfo.pointSize) != FontEngineError.Success)
                {
                    Log("Fonts: clone '" + game.name + "' skipped - source font is not readable by FontEngine");
                    return null;
                }
                clone = UnityEngine.Object.Instantiate(game);
                clone.name = "DXclone-" + game.name;
                clone.atlasPopulationMode = AtlasPopulationMode.Dynamic;
                SetField(clone, "m_AtlasWidth", 2048);
                SetField(clone, "m_AtlasHeight", 2048);

                // Atlas 0: a private copy of the game's baked glyphs (so ASCII
                // keeps the game's exact pixels). Atlas 1: fresh, for new glyphs.
                Texture2D src = game.atlasTexture;
                Texture2D baked = null;
                if (src != null && src.isReadable)
                {
                    baked = new Texture2D(src.width, src.height, TextureFormat.Alpha8, false);
                    baked.name = clone.name + " baked";
                    baked.SetPixels32(src.GetPixels32());
                    baked.Apply(false, false);
                }
                Texture2D fresh = NewAtlas(clone.name + " new", 2048);
                SetField(clone, "m_AtlasTexture", baked);
                clone.atlasTextures = baked != null ? new Texture2D[] { baked, fresh } : new Texture2D[] { fresh };
                SetField(clone, "m_AtlasTextureIndex", 0);
                clone.isMultiAtlasTexturesEnabled = true;
                SetField(clone, "m_AtlasPadding", game.atlasPadding);
                SetField(clone, "m_AtlasRenderMode", game.atlasRenderMode);

                Material mat = game.material != null ? new Material(game.material) : null;
                if (mat != null)
                {
                    mat.name = (game.material.name ?? game.name) + " (DX clone)";
                    if (baked != null) mat.SetTexture("_MainTex", baked);
                    MakePlain(mat);
                    clone.material = mat;
                }
                if (baked != null)
                {
                    var free = FreeRects(clone);
                    var used = UsedRects(clone);
                    if (free == null) free = new List<GlyphRect>();
                    if (used == null) used = new List<GlyphRect>();
                    if (free.Count == 0)
                        free.Add(new GlyphRect(src.width, 0, 2048 - src.width, 2048 - 1));
                    SetField(clone, "m_FreeGlyphRects", free);
                    SetField(clone, "m_UsedGlyphRects", used);
                }
                clone.ReadFontAssetDefinition();
                Clones[id] = clone;
                Log("Fonts: cloned '" + game.name + "' -> '" + clone.name + "' source='"
                    + game.sourceFontFile.name + "' point=" + game.faceInfo.pointSize
                    + " padding=" + game.atlasPadding + " render=" + game.atlasRenderMode
                    + " material='" + (clone.material != null ? clone.material.name : "?") + "'"
                    + " bakedAtlas=" + (baked != null ? src.width + "x" + src.height : "none"));
                return clone;
            }
            catch (Exception ex)
            {
                Log("Fonts: clone '" + game.name + "' error - " + ex);
                return null;
            }
        }

        /// Give a translated label the best face: a clone of the game's own
        /// font when it can grow (Cyrillic), otherwise the game font plus the
        /// dynamic chain. Never touches the game's asset itself.
        /// <summary>Оригинальные шрифт/материал компонента до нашей подмены.</summary>
        private static readonly Dictionary<int, TMP_FontAsset> OriginalFont = new Dictionary<int, TMP_FontAsset>();
        private static readonly Dictionary<int, Material> OriginalMaterial = new Dictionary<int, Material>();

        /// <summary>Вернуть компоненту его родной шрифт (если мы его подменяли).</summary>
        internal static void RestoreFont(TMP_Text text)
        {
            if (text == null) return;
            int id = text.GetInstanceID();
            TMP_FontAsset font;
            if (OriginalFont.TryGetValue(id, out font) && font != null)
            {
                TranslatorPlugin.SuppressFontRedirect++;
                try { text.font = font; }
                finally { TranslatorPlugin.SuppressFontRedirect--; }
                OriginalFont.Remove(id);
            }
            Material material;
            if (OriginalMaterial.TryGetValue(id, out material) && material != null)
            {
                text.fontSharedMaterial = material;
                OriginalMaterial.Remove(id);
            }
        }

        internal static void RestoreFontFor(Component component)
        {
            var text = component as TMP_Text;
            if (text != null) RestoreFont(text);
        }

        /// <summary>
        /// Перенести обводку из материала игры на наше лицо. Без этого белые
        /// подписи на белых плашках становились «белым на белом» (2026-11-28):
        /// подмена fontSharedMaterial теряла OUTLINE_ON/_OutlineWidth/_OutlineColor.
        /// </summary>
        private static void CopyOutline(TMP_Text text, Material source, bool force)
        {
            if (text == null) return;
            try
            {
                float width = 0f;
                Color color = Color.black;
                float softness = 0f;
                if (source != null && source.HasProperty("_OutlineWidth"))
                {
                    width = source.GetFloat("_OutlineWidth");
                    if (source.HasProperty("_OutlineColor")) color = source.GetColor("_OutlineColor");
                    if (source.HasProperty("_OutlineSoftness")) softness = source.GetFloat("_OutlineSoftness");
                }
                if (force) width = Mathf.Max(width, 0.3f);
                if (width <= 0.0001f) return;
                Material target = text.fontMaterial;
                if (target == null) return;
                target.EnableKeyword("OUTLINE_ON");
                target.SetFloat("_OutlineWidth", width);
                target.SetColor("_OutlineColor", color);
                target.SetFloat("_OutlineSoftness", softness);
                text.fontMaterial = target;
                if (AssignedReported.Add(text.GetInstanceID() * 31))
                    Log("Fonts: outline " + (force ? "forced" : "copied") + " (" + width.ToString("0.###")
                        + ") shader='" + (target.shader != null ? target.shader.name : "?")
                        + "' hasWidth=" + target.HasProperty("_OutlineWidth") + " on " + text.name);
            }
            catch (Exception ex) { Log("Fonts: outline copy error - " + ex.Message); }
        }



        /// <summary>
        /// Это имя спикера? Два вида: плашка диалога (`…/LeftNameTag/Text`,
        /// `…/RightNameTag/Text`) и подпись над текстом выбора
        /// (`…/ChoiceContainer/ChoiceTextBox/Speaker`) — она висит прямо на арте
        /// и в игре меньше, чем хочется (2026-11-29). Журнальные строки
        /// (`DialogueHistoryLine/…/Speaker`) — список, их не трогаем.
        /// </summary>
        internal static bool IsSpeakerNamePath(string path)
        {
            if (string.IsNullOrEmpty(path)) return false;
            if (path.IndexOf("NameTag", StringComparison.OrdinalIgnoreCase) >= 0) return true;
            return path.EndsWith("/Speaker", StringComparison.OrdinalIgnoreCase)
                && path.IndexOf("DialogueHistoryLine", StringComparison.OrdinalIgnoreCase) < 0;
        }

        /// <summary>
        /// Подпись над блоком выбора (`…/ChoiceTextBox/Speaker`): она ВСЕГДА на
        /// арте, без плашки. Определять «плашку» тут нельзя — рядом лежат
        /// светлые рамки/подсветки, эвристика принимала их за фон и красила имя
        /// в тёмный цвет на тёмном (2026-11-29).
        /// </summary>
        internal static bool IsChoiceSpeakerPath(string path)
        {
            return !string.IsNullOrEmpty(path)
                && path.EndsWith("/Speaker", StringComparison.OrdinalIgnoreCase)
                && path.IndexOf("ChoiceTextBox", StringComparison.OrdinalIgnoreCase) >= 0;
        }

        private static readonly Dictionary<int, Material> TitleMats = new Dictionary<int, Material>();
        private static readonly HashSet<int> TitleStyleReported = new HashSet<int>();

        /// <summary>
        /// ОТДЕЛЬНЫЙ материал для заголовков с толстой обводкой. Нельзя менять
        /// общий материал лица: `fontMaterial` на части текстов возвращает
        /// шаренный ассет, и обводка утекала на все надписи этим шрифтом
        /// (меню стало «жирным», 2026-11-29).
        /// </summary>
        /// <summary>
        /// Убрать «раздувание» заливки: TMP создаёт материал динамического
        /// атласа с `_FaceDilate = 0.5`, из-за чего текст выглядит жирным
        /// (у нативного материала игры 0.0). Проверено 2026-11-30.
        /// </summary>
        internal static void NormalizeMaterial(Material m)
        {
            if (m == null) return;
            try
            {
                if (m.HasProperty(ShaderUtilities.ID_FaceDilate))
                    m.SetFloat(ShaderUtilities.ID_FaceDilate, 0f);
            }
            catch { }
        }

        private static readonly Dictionary<int, Material> SoftMats = new Dictionary<int, Material>();

        /// <summary>
        /// Материал без обводки, но с максимально мягким краем: для служебной
        /// подписи версии («сглаживание максимум», владелец 2026-11-30).
        /// Копия лица один раз, фильтрация атласа — билинейная, `_Sharpness`
        /// в минус (TMP 3.2+), иначе остаётся дефолт.
        /// </summary>
        internal static Material SoftMaterial(TMP_FontAsset face)
        {
            if (face == null) return null;
            int id = face.GetInstanceID();
            Material cached;
            if (SoftMats.TryGetValue(id, out cached) && cached != null) return cached;
            try
            {
                Material _softMat = new Material(face.material);
                _softMat.name = face.name + " (soft)";
                NormalizeMaterial(_softMat);
                if (_softMat.HasProperty(ShaderUtilities.ID_OutlineWidth))
                    _softMat.SetFloat(ShaderUtilities.ID_OutlineWidth, 0f);
                if (_softMat.HasProperty("_Sharpness"))
                    _softMat.SetFloat("_Sharpness", -0.6f);
                if (_softMat.mainTexture != null) _softMat.mainTexture.filterMode = FilterMode.Bilinear;
                SoftMats[id] = _softMat;
                Log("Fonts: soft material for service labels (sharpness "
                    + (_softMat.HasProperty("_Sharpness") ? "-0.6" : "n/a") + ", face " + face.name + ")");
                return _softMat;
            }
            catch (Exception ex)
            {
                Log("Fonts: soft material error - " + ex.Message);
                return face.material;
            }
        }

        internal static Material OutlinedMaterial(TMP_FontAsset face, float width = 0.55f,
            float softness = 0.08f)
        {
            if (face == null || face.material == null) return null;
            // Ключ — пара (лицо, его материал): после смены языка материал
            // пересоздаётся, и старый «обводочный» больше не годится
            // (иначе обводка пропадала при переключении, 2026-11-29).
            int id = face.GetInstanceID() * 397 ^ face.material.GetInstanceID()
                ^ Mathf.RoundToInt(width * 1000f) ^ (Mathf.RoundToInt(softness * 1000f) << 1);
            Material mat;
            if (TitleMats.TryGetValue(id, out mat) && mat != null) return mat;
            try
            {
                mat = new Material(face.material);
                NormalizeMaterial(mat);
                mat.name = face.name + " (outlined " + width.ToString("0.##") + ")";
                if (mat.HasProperty(ShaderUtilities.ID_OutlineWidth))
                {
                    mat.SetFloat(ShaderUtilities.ID_OutlineWidth, width);
                    mat.SetColor(ShaderUtilities.ID_OutlineColor, new Color(0f, 0f, 0f, 1f));
                    if (mat.HasProperty(ShaderUtilities.ID_OutlineSoftness))
                        mat.SetFloat(ShaderUtilities.ID_OutlineSoftness, softness);
                }
                TitleMats[id] = mat;
                return mat;
            }
            catch (Exception ex)
            {
                Log("Fonts: title material error - " + ex.Message);
                return null;
            }
        }

        private static string GetTransformPathOf(TMP_Text text)
        {
            try { return TranslatorPlugin.GetPath(text.transform); } catch { return "?"; }
        }

        private static readonly Dictionary<int, int> NameBaseSize = new Dictionary<int, int>();
        private static readonly Dictionary<int, int> NameAuthored = new Dictionary<int, int>();
        private static readonly HashSet<int> FaceSkipReported = new HashSet<int>();
        private static readonly HashSet<int> FaceOkReported = new HashSet<int>();
        private static readonly Dictionary<int, int> NameFitSize = new Dictionary<int, int>();
        private static readonly Dictionary<int, string> NameFitKey = new Dictionary<int, string>();
        private static readonly Dictionary<int, string> NameTraceLast = new Dictionary<int, string>();
        private static int _nameTraceLines;

        /// <summary>
        /// Трасса состояний имени: пишем строку ТОЛЬКО когда связка
        /// (шрифт/кегль/материал/цвет) изменилась. Так видно, какие два
        /// состояния мигают и кто кого перебивает (2026-11-29).
        /// </summary>
        private static readonly HashSet<int> NameCompsDumped = new HashSet<int>();
        private static readonly HashSet<int> NameTagScriptOff = new HashSet<int>();

        /// <summary>
        /// Выключить игровой `DialogueNameTag` на плашке имени: он КАЖДЫЙ кадр
        /// возвращает кегль 36 / UpperCase / свой материал и перебивает наш
        /// стиль (логи NameTrace: 36/UpperCase ↔ 50/Bold). (2026-11-29)
        /// </summary>
        internal static void SilenceNameTagScript(TMP_Text text)
        {
            if (text == null) return;
            try
            {
                Transform t = text.transform;
                int depth = 0;
                while (t != null && depth < 3)
                {
                    if (NameTagScriptOff.Add(t.GetInstanceID()))
                    {
                        foreach (Component c in t.GetComponents<Component>())
                        {
                            var mb = c as MonoBehaviour;
                            if (mb == null || !mb.enabled) continue;
                            string n = mb.GetType().Name;
                            if (n == "DialogueNameTag")
                            {
                                mb.enabled = false;
                                Log("NameTag script off[f" + Time.frameCount + "]: '" + t.name + "' (" + n + ")");
                            }
                        }
                    }
                    t = t.parent;
                    depth++;
                }
            }
            catch { }
        }

        /// <summary>Разово: какие компоненты висят на объекте имени и его родителях.</summary>
        private static void DumpNameComponents(TMP_Text text)
        {
            if (text == null) return;
            Transform t = text.transform;
            int depth = 0;
            while (t != null && depth < 3)
            {
                int id = t.GetInstanceID();
                if (NameCompsDumped.Add(id))
                {
                    var sb = new System.Text.StringBuilder();
                    foreach (Component c in t.GetComponents<Component>())
                    {
                        if (c == null) continue;
                        if (sb.Length > 0) sb.Append(", ");
                        sb.Append(c.GetType().Name);
                    }
                    Log("NameComps[" + depth + "]: '" + t.name + "' -> " + sb);
                }
                t = t.parent;
                depth++;
            }
        }

        internal static void TraceName(TMP_Text text, string path)
        {
            if (text == null || _nameTraceLines > 800) return;
            DumpNameComponents(text);
            try
            {
                int id = text.GetInstanceID();
                string mat = text.fontSharedMaterial != null ? text.fontSharedMaterial.name : "-";
                var rr = text.rectTransform != null ? text.rectTransform.rect : new Rect();
                string state = (text.font != null ? text.font.name : "-") + "|"
                    + Mathf.RoundToInt(text.fontSize) + "|" + mat + "|"
                    + text.fontStyle + "|" + text.color
                    + "|" + Mathf.RoundToInt(rr.width) + "x" + Mathf.RoundToInt(rr.height)
                    + "/" + text.textInfo.lineCount + "L@"
                    + Mathf.RoundToInt(text.transform.position.x) + ","
                    + Mathf.RoundToInt(text.transform.position.y);
                string prev;
                if (NameTraceLast.TryGetValue(id, out prev) && prev == state) return;
                NameTraceLast[id] = state;
                _nameTraceLines++;
                Log("NameTrace[f" + Time.frameCount + "]: '" + text.text + "' " + state
                    + (prev != null ? "  (было " + prev + ")" : "")
                    + " on " + path);
            }
            catch { }
        }
        private static readonly HashSet<int> NameFitReported = new HashSet<int>();

        private static Transform FindChildNamed(Transform root, string name, int depth)
        {
            if (root == null) return null;
            if (string.Equals(root.name, name, StringComparison.OrdinalIgnoreCase)) return root;
            if (depth <= 0) return null;
            for (int i = 0; i < root.childCount; i++)
            {
                Transform found = FindChildNamed(root.GetChild(i), name, depth - 1);
                if (found != null) return found;
            }
            return null;
        }

        /// <summary>
        /// Имя должно влезть в плашку ОДНОЙ строкой: после нашего ×1.25 длинные
        /// имена («Голограмма») переносились на две строки. Ужимаем кегль от
        /// базового (а не от текущего — иначе ужималось бы каждый кадр) и
        /// выключаем перенос (2026-11-29).
        /// </summary>
        internal static void FitNameWidth(TMP_Text text)
        {
            if (text == null || string.IsNullOrEmpty(text.text)) return;
            try
            {
                var trt = text.rectTransform;
                if (trt == null) return;
                int id = text.GetInstanceID();
                int baseSize;
                if (!NameBaseSize.TryGetValue(id, out baseSize) || baseSize <= 0)
                {
                    baseSize = Mathf.RoundToInt(text.fontSize);
                    NameBaseSize[id] = baseSize;
                }
                // Плашка имени собрана из НЕСКОЛЬКИХ объектов (NameTag +
                // Outline + ArrowRight), поэтому «просто растянуть плашку»
                // нельзя — разъедется стрелка/обводка. Значит единственный
                // корректный путь: имя обязано влезть в СВОЙ rect одной строкой,
                // иначе аккуратно ужимаем кегль (2026-11-29).
                text.enableWordWrapping = false;

                // Ширина плашки приходит из layout'а (HorizontalLayoutGroup +
                // ContentSizeFitter), а он пересчитывается в конце кадра. В
                // момент открытия диалога rect ещё держит ширину ПРОШЛОГО
                // имени: фит мерил по ней (50), а через кадр сжимал до 37 —
                // виден прыжок кегля. Пересчитываем layout ДО замера, чтобы
                // фит был верным сразу (2026-11-29).
                float textW = trt.rect.width;
                if (textW < 2f)
                {
                    ForceLayout(text.transform.parent);
                    textW = trt.rect.width;
                }

                // Кэш: пока текст, ширина и база не изменились — ничего не
                // делаем (иначе каждый кадр переназначали кегль 50 -> 37).
                string key = text.text + "|" + Mathf.RoundToInt(textW) + "|" + baseSize;
                int cachedSize;
                string cachedKey;
                bool hasCached = NameFitSize.TryGetValue(id, out cachedSize);
                if (hasCached
                    && NameFitKey.TryGetValue(id, out cachedKey) && cachedKey == key)
                {
                    if (Mathf.RoundToInt(text.fontSize) != cachedSize) text.fontSize = cachedSize;
                    return;
                }

                float plateW = 0f;
                Transform parent = text.transform.parent;
                Transform node = FindChildNamed(parent, "NameTag", 2);
                var prt = node as RectTransform;
                if (prt != null) plateW = prt.rect.width;
                float avail = textW - 4f;
                if (plateW > 1f) avail = Mathf.Min(avail, plateW - 92f);
                if (avail <= 1f)
                {
                    // Плашка ещё не размечена (диалог только открылся) — мерить
                    // нечем. Показываем ПРОШЛЫЙ верный кегль, а не базовый:
                    // иначе кадр виден в 50, а через кадр — в 37 (2026-11-29).
                    if (hasCached && Mathf.RoundToInt(text.fontSize) != cachedSize)
                        text.fontSize = cachedSize;
                    return;
                }
                text.fontSize = baseSize;
                float pref = text.GetPreferredValues(text.text, 0f, 0f).x;
                int size = baseSize;
                int guard = 0;
                while (size > 10 && pref > avail && guard++ < 80)
                {
                    size--;
                    text.fontSize = size;
                    pref = text.GetPreferredValues(text.text, 0f, 0f).x;
                }
                NameFitSize[id] = size;
                NameFitKey[id] = key;
                if (NameFitReported.Add(id + text.text.GetHashCode() * 31 + size))
                    Log("NameFit: '" + text.text + "' pref=" + Mathf.RoundToInt(pref)
                        + " textW=" + Mathf.RoundToInt(textW) + " plate=" + Mathf.RoundToInt(plateW)
                        + " avail=" + Mathf.RoundToInt(avail) + " size=" + size + "/" + baseSize);
            }
            catch (Exception ex) { Log("Fonts: name fit error - " + ex.Message); }
        }

        /// <summary>Пересчитать layout вверх по иерархии (ширина/высота плашки).</summary>
        private static void ForceLayout(Transform t)
        {
            try
            {
                int depth = 0;
                while (t != null && depth < 3)
                {
                    var rt = t as RectTransform;
                    if (rt != null) UnityEngine.UI.LayoutRebuilder.ForceRebuildLayoutImmediate(rt);
                    t = t.parent;
                    depth++;
                }
            }
            catch { }
        }

        /// <summary>Главное меню и заголовки: белая заливка + чёрная обводка.</summary>
        internal static bool IsMenuTitlePath(string path)
        {
            if (string.IsNullOrEmpty(path)) return false;
            return path.IndexOf("Main Menu", StringComparison.OrdinalIgnoreCase) >= 0
                || path.IndexOf("TitleLabel", StringComparison.OrdinalIgnoreCase) >= 0;
        }

        /// <summary>
        /// Идемпотентно привести заголовок к виду «белый + обводка». Вызывается
        /// каждый кадр: игра при смене языка/перерисовке возвращает свой материал,
        /// и обводка слетала (2026-11-29).
        /// </summary>
        internal static void EnsureTitleStyle(TMP_Text text, string path = null)
        {
            if (text == null) return;
            try
            {
                // Кнопки главного меню: тёмные чернила, обычный материал, БЕЗ
                // обводки (владелец 2026-11-30). Иначе покадровый проход
                // возвращал белый контур поверх нашего же решения.
                bool menuButton = path != null
                    && path.IndexOf("Main Menu", StringComparison.OrdinalIgnoreCase) >= 0
                    && path.IndexOf("TitleLabel", StringComparison.OrdinalIgnoreCase) < 0;
                if (menuButton)
                {
                    Color ink = new Color(0.043f, 0.055f, 0.086f, 1f);
                    if (text.color != ink) text.color = ink;
                    Material plain = text.font != null ? text.font.material : null;
                    if (plain != null && text.fontSharedMaterial != plain)
                        text.fontSharedMaterial = plain;
                    return;
                }
                Material outlined = OutlinedMaterial(text.font, NeonUiConfig.OutlineWidthFor(path));
                if (outlined == null) return;
                Color white = new Color(1f, 1f, 1f, 1f);
                if (text.color != white) text.color = white;
                if (text.fontSharedMaterial != outlined) text.fontSharedMaterial = outlined;
                // Диагностика (раз на текст): какое лицо/материал/кегль реально.
                if (TitleStyleReported.Add(text.GetInstanceID()))
                {
                    float w = -1f;
                    var m = text.fontSharedMaterial;
                    if (m != null && m.HasProperty(ShaderUtilities.ID_OutlineWidth))
                        w = m.GetFloat(ShaderUtilities.ID_OutlineWidth);
                    Log("TitleStyle: font='" + (text.font != null ? text.font.name : "-")
                        + "' mat='" + (m != null ? m.name : "-") + "' width=" + w.ToString("0.00")
                        + " color=" + text.color + " style=" + text.fontStyle + " size=" + text.fontSize
                        + " on " + GetTransformPathOf(text));
                }
            }
            catch (Exception ex) { Log("Fonts: title style error - " + ex.Message); }
        }

        /// <summary>
        /// Привести лицо и материал заголовка к нужному виду, если игра их
        /// вернула. Дешёвый путь: сначала сравнение материала/лица, тяжёлый
        /// AssignFace — только когда действительно сбилось (2026-11-29).
        /// </summary>
        internal static void EnsureTitleFaceAndStyle(TMP_Text text, string lang, string path)
        {
            if (text == null) return;
            try
            {
                TMP_FontAsset want = AssetForLang(lang, text.font);
                if (want != null && text.font != want)
                    AssignFace(text, lang, text.text, path);
                EnsureTitleStyle(text);
            }
            catch (Exception ex) { Log("Fonts: title face error - " + ex.Message); }
        }


        /// <summary>
        /// Читаемость имени. Плашка ЕСТЬ (светлая или цветная) → только цвет:
        /// светлая плашка — тёмные чернила, цветная/тёмная — белый; синтетическую
        /// обводку на плашке НЕ ставим (решение владельца). Плашки нет, имя
        /// поверх арта — белый, и обводка-тень, иначе буквы тонут (2026-11-28).
        /// Всё в try/catch: `fontMaterial` на некоторых игровых атласах кидает
        /// «Method has zero rva» и обрывал AssignFace (из-за этого отваливался
        /// клик по чипу языка — он строится тем же вызовом).
        /// </summary>
        internal static void EnsureReadableName(TMP_Text text, string path)
        {
            if (text == null) return;
            // Подпись над выбором — только кегль (владелец просил не трогать
            // цвет), остальные имена: БЕЛАЯ заливка + чёрная обводка, как в
            // меню (2026-11-29).
            if (IsChoiceSpeakerPath(path)) return;
            try
            {
                // Кегль и подгонку тоже делаем ЗДЕСЬ: имена, переведённые через
                // локализацию игры (UILocalization), не проходят через
                // ApplyTypography, и раньше они оставались без нашего размера
                // и вылезали за плашку (2026-11-29).
                int id = text.GetInstanceID();
                int authored;
                if (!NameAuthored.TryGetValue(id, out authored) || authored <= 0)
                {
                    authored = Mathf.RoundToInt(text.fontSize);
                    NameAuthored[id] = authored;
                }
                SilenceNameTagScript(text);
                if (text.enableAutoSizing) text.enableAutoSizing = false;
                if (text.fontStyle != FontStyles.Bold) text.fontStyle = FontStyles.Bold;
                int wanted = Mathf.RoundToInt(authored * NeonUiConfig.NameScale);
                if (Mathf.RoundToInt(text.fontSize) != wanted) text.fontSize = wanted;
                FitNameWidth(text);
                if (text.color != Color.white) text.color = new Color(1f, 1f, 1f, 1f);
                Material outlined = OutlinedMaterial(text.font, NeonUiConfig.OutlineWidthFor(path));
                if (outlined != null && text.fontSharedMaterial != outlined)
                    text.fontSharedMaterial = outlined;
            }
            catch (Exception ex) { Log("Fonts: name style error - " + ex.Message); }
        }

        /// <summary>Плашка под текстом светлая? Идём вверх по иерархии до Image.</summary>
        private static bool IsOnLightPlate(TMP_Text text)
        {
            try
            {
                Transform t = text.transform;
                int depth = 0;
                while (t != null && depth < 6)
                {
                    var img = t.GetComponent<UnityEngine.UI.Image>();
                    if (img != null && img.color.a > 0.2f)
                        return img.color.grayscale > 0.55f;
                    t = t.parent;
                    depth++;
                }
            }
            catch { }
            // Неизвестно — считаем светлой: лучше обводка, чем нечитаемый текст.
            return true;
        }

        private static void RememberOriginalFont(TMP_Text text)
        {
            if (text == null) return;
            int id = text.GetInstanceID();
            if (!OriginalFont.ContainsKey(id)) OriginalFont[id] = text.font;
            if (text.fontSharedMaterial != null && !OriginalMaterial.ContainsKey(id))
                OriginalMaterial[id] = text.fontSharedMaterial;
        }

        /// <summary>
        /// Какое лицо обязано быть у этого пути: имена и заголовки — всегда
        /// наше, остальное решает обычный путь (null = не вмешиваемся).
        /// </summary>
        internal static TMP_FontAsset FaceForPath(string lang, string path, TMP_FontAsset primary)
        {
            if (!IsSpeakerNamePath(path) && !IsMenuTitlePath(path)) return null;
            if (UsesSemiFace(path))
            {
                TMP_FontAsset semi = AssetForSemi(primary);
                if (semi != null) return semi;
            }
            return AssetForLang(lang, primary);
        }

        /// <summary>Компактное состояние оформления (для трассы).</summary>
        internal static string StyleState(TMP_Text text)
        {
            if (text == null) return "-";
            try
            {
                return (text.font != null ? text.font.name : "-") + "|"
                    + Mathf.RoundToInt(text.fontSize) + "|"
                    + (text.fontSharedMaterial != null ? text.fontSharedMaterial.name : "-") + "|"
                    + text.fontStyle;
            }
            catch { return "-"; }
        }

        internal static bool IsOurFace(TMP_FontAsset f)
        {
            return f != null && !string.IsNullOrEmpty(f.name)
                && f.name.StartsWith("DX-", StringComparison.Ordinal);
        }

        /// <summary>
        /// Служебные подписи (версия игры, отладочный оверлей) не переводим и
        /// лицо им не меняем: наш Rubik по весу тяжелее игрового Orbitron
        /// Regular, и «v 0.5.8-sr» выглядела жирной (2026-11-30).
        /// </summary>
        private static bool IsServiceLabel(string path, string value)
        {
            // Подпись версии и отладочный оверлей — отдельное ЛЁГКОЕ лицо
            // (Rubik Light, вес 300): Regular на них выглядел жирным.
            if (!string.IsNullOrEmpty(path)
                && (path.IndexOf("Version UI", StringComparison.OrdinalIgnoreCase) >= 0
                    || path.IndexOf("Graphy", StringComparison.OrdinalIgnoreCase) >= 0))
                return true;
            return false;
        }

        private static TMP_FontAsset _lightFace, _semiFace;

        /// <summary>Rubik SemiBold (600) — кнопки меню и заголовки экранов.</summary>
        internal static TMP_FontAsset AssetForSemi(TMP_FontAsset primary)
        {
            if (_semiFace != null) return _semiFace;
            _semiFace = BuildFace(GetFace("semi"), primary);
            if (_semiFace != null) AttachChainTo(_semiFace, _lastLang);
            return _semiFace;
        }

        /// <summary>Меню и заголовки — начертание 600.</summary>
        internal static bool UsesSemiFace(string path)
        {
            // Меню вернули на Regular 400 (владелец 2026-11-30); SemiBold
            // оставлен только для заголовков экранов.
            if (string.IsNullOrEmpty(path)) return false;
            return path.IndexOf("TitleLabel", StringComparison.OrdinalIgnoreCase) >= 0;
        }

        /// <summary>Rubik Light (вес 300) — только для служебных подписей.</summary>
        internal static TMP_FontAsset AssetForLight(TMP_FontAsset primary)
        {
            if (_lightFace != null) return _lightFace;
            _lightFace = BuildFace(GetFace("light"), primary);
            if (_lightFace != null) AttachChainTo(_lightFace, _lastLang);
            return _lightFace;
        }

        internal static void AssignFace(TMP_Text text, string lang, string value, string path)
        {
            if (text == null || string.IsNullOrEmpty(value)) return;
            if (IsServiceLabel(path, value))
            {
                // Служебная подпись: Rubik Light (если он есть в пакете).
                // Вес 400 (владелец 2026-11-30): раньше тут был Light 300.
                TMP_FontAsset lightFace = AssetForLang(_lastLang, text.font) ?? AssetForLight(text.font);
                if (lightFace != null && lightFace != text.font)
                {
                    RememberOriginalFont(text);
                    text.font = lightFace;
                    text.fontStyle = FontStyles.Normal;
                }
                if (lightFace != null)
                {
                    // Владелец 2026-11-30: белый текст + ТОНКАЯ чёрная обводка
                    // (у имён 0.55 — тут 0.22, иначе «жирнит»).
                    text.color = new Color(1f, 1f, 1f, 1f);
                    // Толщина — из user-config (outlineWidths). 0 = без обводки
                    // вообще: ставим обычный материал лица (2026-11-30).
                    // У служебных подписей дефолт — без обводки.
                    float width = NeonUiConfig.OutlineWidthFor(path, 0f);
                    Material thin = width <= 0.001f
                        ? SoftMaterial(lightFace)
                        : OutlinedMaterial(lightFace, width);
                    if (thin != null && text.fontSharedMaterial != thin) text.fontSharedMaterial = thin;
                }
                return;
            }
            try
            {
                // Родной шрифт возвращаем ТОЛЬКО если лицо сейчас не наше.
                // Иначе получался промежуточный кадр в игровом Orbitron
                // («апперкейс и кривые стили»), который затем менялся на наш
                // (2026-11-29, по логам WhoSets игра ничего не писала).
                if (!IsOurFace(text.font)) RestoreFont(text);
                // Имена — тёмный текст сразу, до ветвления по шрифту: для CJK
                // лицо может совпасть с исходным, и цвет иначе не ставился.
                if (IsSpeakerNamePath(path))
                    EnsureReadableName(text, path);
                // Материал игры до подмены: в нём живёт обводка (белый текст на
                // белой плашке читается только благодаря ей) — 2026-11-28.
                Material sourceMaterial = text.fontSharedMaterial;
                TMP_FontAsset primary = text.font;
                // Readability first: every label uses our per-language face
                // (Rubik for Latin/Cyrillic, Noto for CJK), never the game's
                // display font.
                TMP_FontAsset readable = UsesSemiFace(path)
                    ? (AssetForSemi(primary) ?? AssetForLang(lang, primary))
                    : AssetForLang(lang, primary);
                // Диагностика списка сохранений: почему лицо не подменилось.
                if (path != null && path.IndexOf("SaveList", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    if (readable == null || readable == primary)
                    {
                        if (FaceSkipReported.Add(text.GetInstanceID()))
                            Log("FaceSkip[f" + Time.frameCount + "]: primary="
                                + (primary != null ? primary.name : "-") + " readable="
                                + (readable != null ? readable.name : "null") + " on " + path);
                    }
                    else if (FaceOkReported.Add(text.GetInstanceID()))
                        Log("FaceOk[f" + Time.frameCount + "]: " + primary.name + " -> "
                            + readable.name + " on " + path);
                }
                if (readable != null && readable != primary)
                {
                    AttachChainTo(readable, lang);
                    RememberOriginalFont(text);
                    text.font = readable;
                    text.fontStyle = FontStyles.Normal;
                    if (readable.material != null) text.fontSharedMaterial = readable.material;
                    // У игровых «Outline»-ассетов обводка ЗАПЕЧЕНА в атласе, а не
                    // в материале: после подмены лица её нет вовсе (белое на
                    // белом). Таким текстам ставим явную чёрную обводку.
                    // Запечённая обводка теряется при подмене лица. Синтетическую
                    // ставим ТОЛЬКО на светлой плашке (белое на белом); на цветной
                    // (имя в диалоге) она только мешает читаемости (2026-11-28).
                    bool bakedOutline = primary != null &&
                        primary.name.IndexOf("Outline", StringComparison.OrdinalIgnoreCase) >= 0;
                    // ПОЛИТИКА ЧИТАЕМОСТИ ПО КЛАССАМ (2026-11-28): глобальных
                    // правил нет — у игры разные стили в разных местах.
                    //   NameTag            → тёмный текст (плашки светлые/цветные);
                    //   LoadingScreen      → обводка (белый текст на светлой плашке);
                    //   MissionWidgetCanvas→ обводка (заголовок контракта);
                    //   остальное          → как в игре (меню, диалоги, кнопки).
                    bool nameTag = IsSpeakerNamePath(path);
                    // Заголовки экранов сохранения/паузы лежат на СВЕТЛОЙ плашке:
                    // белый текст с тонкой обводкой на ней не читается (2026-11-29).
                    bool titleLabel = path != null
                        && path.IndexOf("TitleLabel", StringComparison.OrdinalIgnoreCase) >= 0;
                    bool isMainMenu = path != null
                        && path.IndexOf("Main Menu", StringComparison.OrdinalIgnoreCase) >= 0;
                    // Только сам ЗАГОЛОВОК контракта (белая плашка), не строки
                    // целей: они на тёмном фоне и должны остаться светлыми.
                    bool missionTitle = path != null &&
                        path.IndexOf("MissionWidgetCanvas", StringComparison.OrdinalIgnoreCase) >= 0 &&
                        path.IndexOf("Title", StringComparison.OrdinalIgnoreCase) >= 0;
                    bool loading = path != null &&
                        (path.IndexOf("LoadingScreen", StringComparison.OrdinalIgnoreCase) >= 0
                         || path.IndexOf("ChapterPopup", StringComparison.OrdinalIgnoreCase) >= 0);
                    if (nameTag)
                    {
                        EnsureReadableName(text, path);
                    }
                    else if (isMainMenu)
                    {
                        // Владелец 2026-11-30: в меню — обычный Rubik Regular
                        // тёмными чернилами на белой плашке, БЕЗ обводки.
                        // Белые «контурные» буквы на белом читались как полые.
                        text.color = new Color(0.043f, 0.055f, 0.086f, 1f);
                        if (text.font != null && text.font.material != null)
                            text.fontSharedMaterial = text.font.material;
                    }
                    else if (titleLabel)
                    {
                        // Заголовки экранов (загрузка/сохранение) — белые с
                        // чёрной обводкой: игра сама рисует их так (2026-11-29).
                        text.color = new Color(1f, 1f, 1f, 1f);
                        Material outlined = OutlinedMaterial(text.font, NeonUiConfig.OutlineWidthFor(path));
                        if (outlined != null) text.fontSharedMaterial = outlined;
                    }
                    else if (missionTitle)
                        text.color = new Color(0.043f, 0.055f, 0.086f, text.color.a);
                    else if (loading)
                        CopyOutline(text, sourceMaterial, true);
                    if (AssignedReported.Add(text.GetInstanceID()))
                        Log("Fonts: readable face='" + readable.name + "' source='" + primary.name
                            + "' on " + path);
                    return;
                }
                var missing = new List<uint>();
                for (int i = 0; i < value.Length; i++)
                {
                    char ch = value[i];
                    if (ch < 128 || ch == (char)10) continue;
                    if (SafeHas(primary, ch)) continue;
                    uint u = ch;
                    if (!missing.Contains(u)) missing.Add(u);
                }
                if (missing.Count == 0)
                {
                    AttachChainTo(primary, lang);
                    return;
                }
                TMP_FontAsset clone = CloneGameFace(primary);
                if (clone != null)
                {
                    // TMP grows the CLONE itself: LoadFontFace(game.sourceFontFile)
                    // works, and the clone has a fresh 2048 atlas + multi-atlas.
                    int addedToClone = 0;
                    try
                    {
                        uint[] stillMissing = null;
                        clone.TryAddCharacters(missing.ToArray(), out stillMissing, false);
                        addedToClone = missing.Count - (stillMissing != null ? stillMissing.Length : 0);
                    }
                    catch (Exception ex) { Log("Fonts: clone add error - " + ex.Message); }
                    AttachChainTo(clone, lang);
                    if (addedToClone > 0)
                    {
                        RememberOriginalFont(text);
                        text.font = clone;
                        if (clone.material != null) text.fontSharedMaterial = clone.material;
                        if (AssignedReported.Add(text.GetInstanceID()))
                        {
                            bool plain = CharsVisible(text);
                            bool tagWorks = false;
                            if (!plain)
                            {
                                string saved = text.text;
                                text.text = "<color=#FFFFFF>" + saved + "</color>";
                                tagWorks = CharsVisible(text);
                                if (!tagWorks) text.text = saved;
                            }
                            Log("Fonts: assign font='" + clone.name + "' source='" + primary.name
                                + "' glyphs=" + (clone.characterTable != null ? clone.characterTable.Count : -1)
                                + " material='" + (clone.material != null ? clone.material.name : "?")
                                + "' fallbacks=" + (clone.fallbackFontAssetTable != null ? clone.fallbackFontAssetTable.Count : 0)
                                + " added=" + addedToClone
                                + " colorTagWorks=" + (!plain && tagWorks) + " plainWorks=" + plain
                                + " on " + path);
                        }
                        return;
                    }
                }
                // The game font cannot grow (Orbitron has no Cyrillic): put a
                // CLONE of the game's own Roboto Condensed in front of the
                // dynamic chain, so Cyrillic keeps the game's drawing/material.
                TMP_FontAsset gameLatin = GameLatinFace(missing);
                AttachChainTo(primary, lang);
                if (gameLatin != null)
                {
                    var table = primary.fallbackFontAssetTable;
                    if (table == null) table = new List<TMP_FontAsset>();
                    if (table.Count == 0 || table[0] != gameLatin)
                    {
                        table.Remove(gameLatin);
                        table.Insert(0, gameLatin);
                        primary.fallbackFontAssetTable = table;
                        if (AssignedReported.Add(primary.GetInstanceID()))
                            Log("Fonts: fallbackFont='" + gameLatin.name + "' source='Roboto-Condensed_DialogueUI'"
                                + " glyphs=" + (gameLatin.characterTable != null ? gameLatin.characterTable.Count : -1)
                                + " material='" + (gameLatin.material != null ? gameLatin.material.name : "?")
                                + "' fallbacks=" + table.Count + " on '" + primary.name + "'");
                    }
                    if (AssignedReported.Add(text.GetInstanceID()))
                        Log("Fonts: fallback front font='" + gameLatin.name + "' (via fallback) source='" + primary.name
                            + "' colorTagWorks=False plainWorks=" + CharsVisible(text)
                            + " on " + path);
                }
            }
            catch (Exception ex) { Log("Fonts: assign face error - " + ex.Message); }
        }

        /// <summary>
        /// Убрать тень/обводку/подложку: владелец требует чистый шрифт —
        /// тени убивают читабельность. Правим только КЛОН материала, игровые
        /// ассеты не трогаем.
        /// </summary>
        private static void MakePlain(Material mat)
        {
            if (mat == null) return;
            try
            {
                // Копия шаблона наследует _FaceDilate игры (0.5) — из-за этого
                // весь наш текст выглядел жирнее нативного (2026-11-30).
                if (mat.HasProperty(ShaderUtilities.ID_FaceDilate)) mat.SetFloat(ShaderUtilities.ID_FaceDilate, 0f);
                if (mat.HasProperty(ShaderUtilities.ID_OutlineWidth)) mat.SetFloat(ShaderUtilities.ID_OutlineWidth, 0f);
                if (mat.HasProperty(ShaderUtilities.ID_OutlineSoftness)) mat.SetFloat(ShaderUtilities.ID_OutlineSoftness, 0f);
                if (mat.HasProperty(ShaderUtilities.ID_UnderlaySoftness)) mat.SetFloat(ShaderUtilities.ID_UnderlaySoftness, 0f);
                if (mat.HasProperty(ShaderUtilities.ID_UnderlayDilate)) mat.SetFloat(ShaderUtilities.ID_UnderlayDilate, 0f);
                if (mat.HasProperty(ShaderUtilities.ID_UnderlayOffsetX)) mat.SetFloat(ShaderUtilities.ID_UnderlayOffsetX, 0f);
                if (mat.HasProperty(ShaderUtilities.ID_UnderlayOffsetY)) mat.SetFloat(ShaderUtilities.ID_UnderlayOffsetY, 0f);
                if (mat.HasProperty(ShaderUtilities.ID_UnderlayColor)) mat.SetColor(ShaderUtilities.ID_UnderlayColor, new Color(0f, 0f, 0f, 0f));
                if (mat.HasProperty("_GlowPower")) mat.SetFloat("_GlowPower", 0f);
                if (mat.HasProperty("_GlowColor")) mat.SetColor("_GlowColor", new Color(0f, 0f, 0f, 0f));
            }
            catch { }
        }

        private static TMP_FontAsset _gameLatin;
        private static bool _gameLatinSearched;

        /// Clone of the game's own Roboto Condensed (the dialogue face), used
        /// for Cyrillic when the primary game font has no such glyphs.
        private static TMP_FontAsset GameLatinFace(List<uint> missing)
        {
            if (!_gameLatinSearched)
            {
                _gameLatinSearched = true;
                try
                {
                    foreach (var f in Resources.FindObjectsOfTypeAll<TMP_FontAsset>())
                    {
                        if (f == null || f.sourceFontFile == null) continue;
                        string src = f.sourceFontFile.name ?? "";
                        if (src.IndexOf("Roboto-Condensed", StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            _gameLatin = f;
                            break;
                        }
                    }
                }
                catch { }
            }
            if (_gameLatin == null) return null;
            TMP_FontAsset clone = CloneGameFace(_gameLatin);
            if (clone == null) return null;
            try
            {
                uint[] still = null;
                clone.TryAddCharacters(missing.ToArray(), out still, false);
            }
            catch { }
            AttachChainTo(clone, _lastLang);
            return clone;
        }

        private static bool CharsVisible(TMP_Text text)
        {
            try
            {
                text.ForceMeshUpdate();
                var ti = text.textInfo;
                if (ti == null) return false;
                for (int i = 0; i < ti.characterCount; i++)
                {
                    var ci = ti.characterInfo[i];
                    if (ci.character <= 127) continue;
                    // "drawn by an asset" is the honest signal; isVisible also
                    // depends on the canvas being on screen this frame.
                    return ci.fontAsset != null;
                }
            }
            catch { }
            return false;
        }

        private static int resolvedCount(TMP_FontAsset asset, List<uint> chars)
        {
            int n = 0;
            try { foreach (uint u in chars) if (asset.HasCharacter((char)u)) n++; } catch { }
            return n;
        }

        /// Attach the dynamic chain (SC -> JP -> KR -> marks, plus our latin
        /// face as the last resort) to a game asset or a clone.
        internal static void AttachChainTo(TMP_FontAsset primary, string lang)
        {
            if (primary == null) return;
            _lastLang = lang ?? _lastLang;
            Primaries.Add(primary);
            try
            {
                List<TMP_FontAsset> table = primary.fallbackFontAssetTable;
                if (table == null) table = new List<TMP_FontAsset>();
                bool changed = false;
                foreach (string key in NeonFontCore.FallbackOrder(lang))
                {
                    TMP_FontAsset a = AssetForLang(LangForFaceKey(key), primary);
                    if (a == null || a == primary) continue;
                    if (!table.Contains(a)) { table.Add(a); changed = true; }
                }
                if (changed)
                {
                    primary.fallbackFontAssetTable = table;
                    int id = primary.GetInstanceID();
                    if (FallbacksReported.Add(id))
                        Log("Fonts: fallbacks on '" + primary.name + "' -> " + Describe(table));
                }
            }
            catch (Exception ex) { Log("Fonts: attach chain error - " + ex.Message); }
        }

        // ------------------------------------------------ specimen / demo API

        /// Face that draws the script's own text (zh/ja/ko, otherwise latin).
        internal static TMP_FontAsset FaceForScript(string script)
        {
            string lang = (script == "zh" || script == "ja" || script == "ko") ? script : "en";
            return AssetForLang(lang, null);
        }

        /// True when ANY face of the chain can rasterise the character.
        internal static bool ChainHas(string lang, char ch)
        {
            foreach (string key in NeonFontCore.FallbackOrder(lang))
            {
                TMP_FontAsset a = AssetForLang(LangForFaceKey(key), null);
                if (a == null || a.characterTable == null) continue;
                if (a.HasCharacter(ch)) return true;
            }
            return false;
        }

        /// Add the characters of `text` to one specific face asset (used by the
        /// hidden font page, which draws with standalone candidate faces).
        internal static int EnsureChars(TMP_FontAsset asset, string text)
        {
            Face f;
            if (asset == null || string.IsNullOrEmpty(text) ||
                !FaceByAssetId.TryGetValue(asset.GetInstanceID(), out f)) return 0;
            var list = new List<uint>();
            var seen = new HashSet<uint>();
            for (int i = 0; i < text.Length; i++)
            {
                char ch = text[i];
                if (ch < 128 || ch == (char)10 || ch == (char)13) continue;
                if (seen.Add(ch)) list.Add(ch);
            }
            return list.Count == 0 ? 0 : AddChars(f, list, false, null);
        }

        /// Top up every chain face with the characters of `text`.
        internal static void EnsureChainChars(string lang, string text)
        {
            if (string.IsNullOrEmpty(text)) return;
            var list = new List<uint>();
            var seen = new HashSet<uint>();
            for (int i = 0; i < text.Length; i++)
            {
                char ch = text[i];
                if (ch < 128 || ch == (char)10 || ch == (char)13) continue;
                if (seen.Add(ch)) list.Add(ch);
            }
            if (list.Count > 0) CoverChain(lang, null, list);
        }

        /// Build a standalone face for the font-demo compare tab.
        internal static TMP_FontAsset BuildStandalone(string file, string name, int pointSize, int atlasSize)
        {
            var f = new Face
            {
                Key = name,
                File = file,
                Family = null,
                PointSize = pointSize,
                Padding = 5,
                AtlasSize = atlasSize,
            };
            return BuildFace(f, null);
        }

        /// Swap the latin face of the chain (session-only, never persisted).
        internal static void ApplyLatinOverride(TMP_FontAsset asset)
        {
            _latinOverride = asset;
            foreach (TMP_FontAsset primary in new List<TMP_FontAsset>(Primaries))
            {
                try
                {
                    List<TMP_FontAsset> list = primary.fallbackFontAssetTable;
                    if (list == null) continue;
                    list.RemoveAll(delegate (TMP_FontAsset a)
                    {
                        return a == null || a.name == null || a.name.StartsWith("DX-", StringComparison.Ordinal);
                    });
                    primary.fallbackFontAssetTable = list;
                    AttachFallbacks(primary, _lastLang);
                }
                catch { }
            }
            Log("FontDemo: latin face = '" + (asset != null ? asset.name : "?") + "' (session only, not saved)");
        }

        // ------------------------------------------------------------ helpers

        private static object GetField(object obj, string name)
        {
            FieldInfo f = obj.GetType().GetField(name, BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic);
            return f != null ? f.GetValue(obj) : null;
        }

        private static void SetField(object obj, string name, object value)
        {
            FieldInfo f = obj.GetType().GetField(name, BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic);
            if (f != null) f.SetValue(obj, value);
        }

        internal static void Log(string message)
        {
            TranslatorPlugin.Log(message);
        }
    }
}
