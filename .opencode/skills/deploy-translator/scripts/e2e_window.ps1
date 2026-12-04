param(
  [ValidateSet("info", "resize", "move", "click", "close")] [string]$Action = "info",
  [int]$ProcessId = 0,
  [int]$Width = 1300,
  [int]$Height = 780,
  [int]$X = 0,
  [int]$Y = 0,
  [int]$Timeout = 20
)
# Окно игры для e2e: DPI-aware info/resize/click/close.
# Все координаты клика — КЛИЕНТСКИЕ пиксели (не экранные, не координаты снимка).
# Жёсткое требование: SetProcessDPIAware до любых GetClientRect/ClientToScreen,
# иначе при 125% координаты виртуализируются и клик уезжает.
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class E2EWin {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref POINT p);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern void SwitchToThisWindow(IntPtr h, bool alt);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint from, uint to, bool attach);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, IntPtr extra);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int ht, bool repaint);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, IntPtr e);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
}
"@
[E2EWin]::SetProcessDPIAware() | Out-Null

# Надёжный foreground: SetForegroundWindow часто молча отказывает фоновому
# процессу, а БЕЗ фокуса WM_LBUTTONDOWN уходит другому окну (при этом hover
# по чипу всё равно логируется — окно под курсором). Лечим AttachThreadInput +
# Alt-трюком и проверяем GetForegroundWindow.
function Set-GameFocus([IntPtr]$h) {
  [E2EWin]::ShowWindow($h, 9) | Out-Null
  $fg = [E2EWin]::GetForegroundWindow()
  if ($fg -eq $h) { return $true }
  $fgPid = [uint32]0
  $fgThread = [E2EWin]::GetWindowThreadProcessId($fg, [ref]$fgPid)
  $cur = [E2EWin]::GetCurrentThreadId()
  [E2EWin]::AttachThreadInput($cur, $fgThread, $true) | Out-Null
  [E2EWin]::BringWindowToTop($h) | Out-Null
  [E2EWin]::SetForegroundWindow($h) | Out-Null
  [E2EWin]::AttachThreadInput($cur, $fgThread, $false) | Out-Null
  Start-Sleep -Milliseconds 150
  if ([E2EWin]::GetForegroundWindow() -eq $h) { return $true }
  # Alt снимает foreground-lock Windows.
  [E2EWin]::keybd_event(0x12, 0, 0, [IntPtr]::Zero)
  [E2EWin]::keybd_event(0x12, 0, 2, [IntPtr]::Zero)
  Start-Sleep -Milliseconds 100
  [E2EWin]::SwitchToThisWindow($h, $true)
  [E2EWin]::SetForegroundWindow($h) | Out-Null
  Start-Sleep -Milliseconds 200
  return ([E2EWin]::GetForegroundWindow() -eq $h)
}

function Get-GameProcess {
  if ($ProcessId -ne 0) {
    return Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
  }
  return Get-Process -Name "Third Crisis Neon Nights" -ErrorAction SilentlyContinue |
    Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
}

$p = Get-GameProcess
if (-not $p) { "NO_PROCESS"; exit 2 }
$h = $p.MainWindowHandle
if ($h -eq [IntPtr]::Zero) {
  $p.Refresh()
  $h = $p.MainWindowHandle
}
if ($h -eq [IntPtr]::Zero) { "NO_WINDOW $($p.Id)"; exit 3 }

function Write-Client {
  $r = New-Object E2EWin+RECT
  [E2EWin]::GetClientRect($h, [ref]$r) | Out-Null
  $pt = New-Object E2EWin+POINT
  [E2EWin]::ClientToScreen($h, [ref]$pt) | Out-Null
  $w = $r.Right - $r.Left
  $hh = $r.Bottom - $r.Top
  "PID $($p.Id)"
  "CLIENT $w $hh $($pt.X) $($pt.Y)"
}

switch ($Action) {
  "info" {
    Write-Client
  }
  "resize" {
    [E2EWin]::ShowWindow($h, 9) | Out-Null
    [E2EWin]::MoveWindow($h, 20, 10, $Width, $Height, $true) | Out-Null
    [E2EWin]::SetWindowPos($h, [IntPtr]::Zero, 0, 0, 0, 0, 0x0001 -bor 0x0002) | Out-Null
    $focused = Set-GameFocus $h
    Start-Sleep -Milliseconds 900
    $focused = (Set-GameFocus $h) -or $focused
    "FOCUS $(if ($focused) { 'ok' } else { 'fail' })"
    Write-Client
  }
  "move" {
    $r = New-Object E2EWin+RECT
    [E2EWin]::GetClientRect($h, [ref]$r) | Out-Null
    $pt = New-Object E2EWin+POINT
    [E2EWin]::ClientToScreen($h, [ref]$pt) | Out-Null
    $focused = Set-GameFocus $h
    $sx = $pt.X + $X
    $sy = $pt.Y + $Y
    [E2EWin]::SetCursorPos($sx, $sy) | Out-Null
    "FOCUS $(if ($focused) { 'ok' } else { 'fail' })"
    "MOVE $sx $sy"
  }
  "click" {
    $r = New-Object E2EWin+RECT
    [E2EWin]::GetClientRect($h, [ref]$r) | Out-Null
    $pt = New-Object E2EWin+POINT
    [E2EWin]::ClientToScreen($h, [ref]$pt) | Out-Null
    $w = $r.Right - $r.Left
    $hh = $r.Bottom - $r.Top
    if ($X -lt 0 -or $Y -lt 0 -or $X -ge $w -or $Y -ge $hh) {
      "CLICK_OUT_OF_CLIENT $X $Y client ${w}x${hh}"
      exit 4
    }
    $focused = Set-GameFocus $h
    if (-not $focused) {
      # Последняя попытка: клик по заголовку окна активирует его штатно.
      $wr = New-Object E2EWin+RECT
      [E2EWin]::GetWindowRect($h, [ref]$wr) | Out-Null
      $tx = [int](($wr.Left + $wr.Right) / 2)
      $ty = $wr.Top + 10
      [E2EWin]::SetCursorPos($tx, $ty) | Out-Null
      Start-Sleep -Milliseconds 150
      [E2EWin]::mouse_event(0x0002, 0, 0, 0, [IntPtr]::Zero)
      Start-Sleep -Milliseconds 70
      [E2EWin]::mouse_event(0x0004, 0, 0, 0, [IntPtr]::Zero)
      Start-Sleep -Milliseconds 350
      $focused = Set-GameFocus $h
    }
    "FOCUS $(if ($focused) { 'ok' } else { 'fail' })"
    Start-Sleep -Milliseconds 250
    $sx = $pt.X + $X
    $sy = $pt.Y + $Y
    [E2EWin]::SetCursorPos($sx, $sy) | Out-Null
    Start-Sleep -Milliseconds 180
    [E2EWin]::mouse_event(0x0002, 0, 0, 0, [IntPtr]::Zero)
    Start-Sleep -Milliseconds 70
    [E2EWin]::mouse_event(0x0004, 0, 0, 0, [IntPtr]::Zero)
    "CLICK $sx $sy"
  }
  "close" {
    $p.CloseMainWindow() | Out-Null
    $deadline = (Get-Date).AddSeconds($Timeout)
    while ((Get-Date) -lt $deadline) {
      Start-Sleep -Milliseconds 400
      if (-not (Get-Process -Id $p.Id -ErrorAction SilentlyContinue)) { "CLOSED $($p.Id)"; exit 0 }
    }
    Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 600
    if (Get-Process -Id $p.Id -ErrorAction SilentlyContinue) { "STILL_RUNNING $($p.Id)"; exit 5 }
    "KILLED $($p.Id)"
  }
}
