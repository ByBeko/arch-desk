# Kabugun masaustunde gosterdigi simgeleri PNG olarak verir.
# stdin: JSON dosya yolu dizisi ; stdout: [{ path, data }] JSON
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$reader = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), (New-Object System.Text.UTF8Encoding($false)))
$paths = $reader.ReadToEnd() | ConvertFrom-Json

Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
public static class ShellIcon {
  [StructLayout(LayoutKind.Sequential)] struct SIZE { public int cx, cy; }
  [StructLayout(LayoutKind.Sequential)] struct BITMAP { public int type, width, height, stride; public ushort planes, bpp; public IntPtr bits; }
  [StructLayout(LayoutKind.Sequential)] struct BITMAPINFOHEADER { public int size, width, height; public ushort planes, bpp; public int compression, imageSize, xppm, yppm, used, important; }
  [StructLayout(LayoutKind.Sequential)] struct DIBSECTION { public BITMAP bm; public BITMAPINFOHEADER header; public int f0, f1, f2; public IntPtr section; public int offset; }
  [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellItemImageFactory { [PreserveSig] int GetImage(SIZE size, int flags, out IntPtr bitmap); }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
  static extern void SHCreateItemFromParsingName(string path, IntPtr ctx, [In] ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory item);
  [DllImport("gdi32.dll")] static extern int GetObject(IntPtr h, int size, ref DIBSECTION obj);
  [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr h);

  public static string Get(string path, int px) {
    Guid iid = typeof(IShellItemImageFactory).GUID;
    IShellItemImageFactory factory;
    SHCreateItemFromParsingName(path, IntPtr.Zero, ref iid, out factory);
    IntPtr h;
    int hr = factory.GetImage(new SIZE { cx = px, cy = px }, 4 /* yalnizca simge */, out h);
    if (hr != 0) Marshal.ThrowExceptionForHR(hr);
    try {
      var d = new DIBSECTION();
      GetObject(h, Marshal.SizeOf(typeof(DIBSECTION)), ref d);
      using (var view = new Bitmap(d.bm.width, d.bm.height, d.bm.stride, PixelFormat.Format32bppPArgb, d.bm.bits))
      using (var copy = new Bitmap(view))
      using (var ms = new MemoryStream()) {
        if (d.header.height > 0) copy.RotateFlip(RotateFlipType.RotateNoneFlipY);
        copy.Save(ms, ImageFormat.Png);
        return "data:image/png;base64," + Convert.ToBase64String(ms.ToArray());
      }
    } finally { DeleteObject(h); }
  }
}
"@

$out = @(foreach ($p in $paths) {
  $data = $null
  try { $data = [ShellIcon]::Get([string]$p, 96) } catch {}
  @{ path = [string]$p; data = $data }
})
[Console]::Out.Write((ConvertTo-Json -InputObject $out -Compress -Depth 3))
