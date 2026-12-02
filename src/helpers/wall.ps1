# Tek bir monitore Windows duvar kagidi atar (IDesktopWallpaper).
# stdin: JSON { x, y, file } ; x,y monitorun fiziksel sol ust kosesi
$ErrorActionPreference = 'Stop'
$reader = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), (New-Object System.Text.UTF8Encoding($false)))
$in = $reader.ReadToEnd() | ConvertFrom-Json

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class AuraWall {
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int left, top, right, bottom; }
  [ComImport, Guid("B92B56A9-8B55-4E14-9A89-0199BBB6F93B"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDesktopWallpaper {
    [PreserveSig] int SetWallpaper([MarshalAs(UnmanagedType.LPWStr)] string monitor, [MarshalAs(UnmanagedType.LPWStr)] string file);
    [PreserveSig] int GetWallpaper([MarshalAs(UnmanagedType.LPWStr)] string monitor, out IntPtr file);
    [PreserveSig] int GetMonitorDevicePathAt(uint index, out IntPtr monitor);
    [PreserveSig] int GetMonitorDevicePathCount(out uint count);
    [PreserveSig] int GetMonitorRECT([MarshalAs(UnmanagedType.LPWStr)] string monitor, out RECT rect);
  }
  [ComImport, Guid("C2CF3110-460E-4fc1-B9D0-8A1C0C9CC4BD")] class DesktopWallpaperClass { }

  public static bool Set(int x, int y, string file) {
    var wall = (IDesktopWallpaper)new DesktopWallpaperClass();
    uint count; Marshal.ThrowExceptionForHR(wall.GetMonitorDevicePathCount(out count));
    for (uint i = 0; i < count; i++) {
      IntPtr p; if (wall.GetMonitorDevicePathAt(i, out p) != 0) continue;
      string monitor = Marshal.PtrToStringUni(p); Marshal.FreeCoTaskMem(p);
      RECT r; if (wall.GetMonitorRECT(monitor, out r) != 0) continue;
      if (Math.Abs(r.left - x) > 2 || Math.Abs(r.top - y) > 2) continue;
      Marshal.ThrowExceptionForHR(wall.SetWallpaper(monitor, file));
      return true;
    }
    return false;
  }
}
"@
if (-not [AuraWall]::Set([int]$in.x, [int]$in.y, [string]$in.file)) { exit 2 }
