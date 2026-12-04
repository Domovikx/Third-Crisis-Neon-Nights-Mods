param(
  [Parameter(Mandatory = $true)] [string]$Out,
  [int]$ProcessId = 0,
  [int]$Timeout = 20
)
# Снимок окна игры КАК ЕГО ВИДИТ ПОЛЬЗОВАТЕЛЬ: копия с экрана по GetWindowRect.
# PrintWindow на этой игре отдаёт сырой кадр больше клиентской области (DPI),
# из-за чего правый/нижний край обрезается и «пропадает» чип в углу.
# SetProcessDPIAware обязателен, иначе снимок берёт чужое окно/смещается.
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class E2EShot {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
"@
[E2EShot]::SetProcessDPIAware() | Out-Null

$p = if ($ProcessId -ne 0) {
  Get-Process -Id $ProcessId -ErrorAction Stop
} else {
  Get-Process -Name "Third Crisis Neon Nights" -ErrorAction Stop | Select-Object -First 1
}
$h = $p.MainWindowHandle
if ($h -eq [IntPtr]::Zero) { throw "нет окна игры" }

[E2EShot]::ShowWindow($h, 9) | Out-Null
[E2EShot]::SetWindowPos($h, [IntPtr](-1), 0, 0, 0, 0, 0x0001 -bor 0x0002) | Out-Null
[E2EShot]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 700

$r = New-Object E2EShot+RECT
[E2EShot]::GetWindowRect($h, [ref]$r) | Out-Null
$w = $r.Right - $r.Left
$hh = $r.Bottom - $r.Top
if ($w -le 0 -or $hh -le 0) { throw "пустой прямоугольник окна" }

$bmp = New-Object System.Drawing.Bitmap $w, $hh
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($r.Left, $r.Top, 0, 0, (New-Object System.Drawing.Size $w, $hh))
$g.Dispose()

# Дешёвая проверка «не пусто»: 10x10 выборка цвета. Пустой/чёрный кадр даст
# 1–2 цвета и среднюю яркость у нуля; меню игры — десятки цветов.
$colors = New-Object 'System.Collections.Generic.HashSet[string]'
$sum = 0
$n = 0
for ($iy = 0; $iy -lt 10; $iy++) {
  for ($ix = 0; $ix -lt 10; $ix++) {
    $px = [int](($ix + 0.5) * $w / 10)
    $py = [int](($iy + 0.5) * $hh / 10)
    if ($px -ge $w) { $px = $w - 1 }
    if ($py -ge $hh) { $py = $hh - 1 }
    $c = $bmp.GetPixel($px, $py)
    [void]$colors.Add("$($c.R),$($c.G),$($c.B)")
    $sum += [int](($c.R + $c.G + $c.B) / 3)
    $n++
  }
}
$mean = if ($n -gt 0) { [int]($sum / $n) } else { 0 }

$dir = Split-Path -Parent $Out
if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
"$Out ${w}x${hh} colors=$($colors.Count) mean=$mean screen=$($r.Left),$($r.Top)"
