// Windows Core Audio: ana ses, mikrofon, cikis aygitlari ve uygulama bazli ses karistirici
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;

[StructLayout(LayoutKind.Sequential)]
struct PropertyKey { public Guid fmtid; public int pid; }
[StructLayout(LayoutKind.Sequential)]
struct PropVariant { public ushort vt; ushort r1, r2, r3; public IntPtr p; public IntPtr p2; }

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorComObject { }
[ComImport, Guid("870af99c-171d-4f9e-af0d-e63df40c2bc9")] class PolicyConfigComObject { }

[ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
  [PreserveSig] int EnumAudioEndpoints(int dataFlow, int stateMask, out IMMDeviceCollection devices);
  [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint);
}
[ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceCollection {
  [PreserveSig] int GetCount(out int count);
  [PreserveSig] int Item(int index, out IMMDevice device);
}
[ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
  [PreserveSig] int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object obj);
  [PreserveSig] int OpenPropertyStore(int access, out IPropertyStore store);
  [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
}
[ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IPropertyStore {
  [PreserveSig] int GetCount(out int count);
  [PreserveSig] int GetAt(int index, out PropertyKey key);
  [PreserveSig] int GetValue(ref PropertyKey key, out PropVariant value);
}
[ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  [PreserveSig] int f(); [PreserveSig] int g(); [PreserveSig] int h(); [PreserveSig] int i();
  [PreserveSig] int SetMasterVolumeLevelScalar(float level, ref Guid ctx);
  [PreserveSig] int j();
  [PreserveSig] int GetMasterVolumeLevelScalar(out float level);
  [PreserveSig] int k(); [PreserveSig] int l(); [PreserveSig] int m(); [PreserveSig] int n();
  [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid ctx);
  [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
}
[ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionManager2 {
  [PreserveSig] int GetAudioSessionControl(); [PreserveSig] int GetSimpleAudioVolume();
  [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator sessions);
}
[ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionEnumerator {
  [PreserveSig] int GetCount(out int count);
  [PreserveSig] int GetSession(int index, out IAudioSessionControl2 session);
}
[ComImport, Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionControl2 {
  [PreserveSig] int GetState(out int state);
  [PreserveSig] int a(); [PreserveSig] int b(); [PreserveSig] int c(); [PreserveSig] int d();
  [PreserveSig] int e(); [PreserveSig] int f(); [PreserveSig] int g(); [PreserveSig] int h();
  [PreserveSig] int i(); [PreserveSig] int j();
  [PreserveSig] int GetProcessId(out uint pid);
  [PreserveSig] int IsSystemSoundsSession();
}
[ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ISimpleAudioVolume {
  [PreserveSig] int SetMasterVolume(float level, ref Guid ctx);
  [PreserveSig] int GetMasterVolume(out float level);
  [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid ctx);
  [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
}
[ComImport, Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioMeterInformation { [PreserveSig] int GetPeakValue(out float peak); }
// Belgelenmemis ama yaygin kullanilan arabirim: varsayilan aygiti degistirir
[ComImport, Guid("f8679f50-850a-41cf-9c72-430f290290c8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IPolicyConfig {
  [PreserveSig] int a(); [PreserveSig] int b(); [PreserveSig] int c(); [PreserveSig] int d(); [PreserveSig] int e();
  [PreserveSig] int f(); [PreserveSig] int g(); [PreserveSig] int h(); [PreserveSig] int i(); [PreserveSig] int j();
  [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int role);
}

public class AudioDevice { public string id; public string name; public bool current; }
public class AudioApp { public string key; public string name; public string path; public int volume; public bool muted; public double peak; public bool active; public bool system; }

public static class AuraAudio {
  [DllImport("ole32.dll")] static extern int PropVariantClear(ref PropVariant v);

  static IMMDeviceEnumerator Enumerator() { return (IMMDeviceEnumerator)new MMDeviceEnumeratorComObject(); }
  static IMMDevice Default(int flow) {
    IMMDevice dev; Marshal.ThrowExceptionForHR(Enumerator().GetDefaultAudioEndpoint(flow, 1, out dev)); return dev;
  }
  static T Activate<T>(IMMDevice dev) {
    Guid iid = typeof(T).GUID; object o;
    Marshal.ThrowExceptionForHR(dev.Activate(ref iid, 23, IntPtr.Zero, out o));
    return (T)o;
  }

  // ---------- Ana ses ve mikrofon ----------
  static IAudioEndpointVolume Vol(int flow) { return Activate<IAudioEndpointVolume>(Default(flow)); }
  public static float Volume {
    get { float v; Marshal.ThrowExceptionForHR(Vol(0).GetMasterVolumeLevelScalar(out v)); return v; }
    set { Guid g = Guid.Empty; Marshal.ThrowExceptionForHR(Vol(0).SetMasterVolumeLevelScalar(Math.Max(0f, Math.Min(1f, value)), ref g)); }
  }
  static bool GetMuted(int flow) { bool m; Marshal.ThrowExceptionForHR(Vol(flow).GetMute(out m)); return m; }
  static void SetMuted(int flow, bool m) { Guid g = Guid.Empty; Marshal.ThrowExceptionForHR(Vol(flow).SetMute(m, ref g)); }
  public static bool Mute { get { return GetMuted(0); } set { SetMuted(0, value); } }
  public static bool MicMute { get { return GetMuted(1); } set { SetMuted(1, value); } }
  public static double MasterPeak {
    get { float p; Activate<IAudioMeterInformation>(Default(0)).GetPeakValue(out p); return Math.Round(p, 3); }
  }

  // ---------- Cikis aygitlari ----------
  static string FriendlyName(IMMDevice dev) {
    IPropertyStore store;
    if (dev.OpenPropertyStore(0, out store) != 0) return "Ses aygiti";
    PropertyKey key = new PropertyKey { fmtid = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"), pid = 14 };
    PropVariant v;
    if (store.GetValue(ref key, out v) != 0) return "Ses aygiti";
    string name = v.vt == 31 ? Marshal.PtrToStringUni(v.p) : "Ses aygiti";
    PropVariantClear(ref v);
    return name;
  }
  public static AudioDevice[] Devices() {
    string def = ""; try { Default(0).GetId(out def); } catch { }
    IMMDeviceCollection col; Marshal.ThrowExceptionForHR(Enumerator().EnumAudioEndpoints(0, 1, out col));
    int n; col.GetCount(out n);
    var list = new List<AudioDevice>();
    for (int i = 0; i < n; i++) {
      IMMDevice dev; if (col.Item(i, out dev) != 0) continue;
      string id; dev.GetId(out id);
      list.Add(new AudioDevice { id = id, name = FriendlyName(dev), current = id == def });
    }
    return list.ToArray();
  }
  public static void SetDefault(string id) {
    var cfg = (IPolicyConfig)new PolicyConfigComObject();
    for (int role = 0; role < 3; role++) Marshal.ThrowExceptionForHR(cfg.SetDefaultEndpoint(id, role));
  }

  // ---------- Uygulama bazli sesler ----------
  static readonly Dictionary<uint, string[]> Procs = new Dictionary<uint, string[]>();
  // { anahtar (surec adi), gorunen ad, exe yolu }
  static string[] Describe(uint pid) {
    string[] info;
    if (Procs.TryGetValue(pid, out info)) return info;
    string key = "pid" + pid, name = key, path = null;
    try {
      using (var p = Process.GetProcessById((int)pid)) {
        key = name = p.ProcessName;
        try {
          path = p.MainModule.FileName;
          string d = p.MainModule.FileVersionInfo.FileDescription;
          if (!string.IsNullOrWhiteSpace(d)) name = d;
        } catch { }
      }
    } catch { }
    info = new string[] { key, name, path };
    Procs[pid] = info;
    return info;
  }

  delegate void SessionAction(string[] info, bool system, int state, IAudioSessionControl2 session);
  static void ForEachSession(SessionAction action) {
    var manager = Activate<IAudioSessionManager2>(Default(0));
    IAudioSessionEnumerator sessions; Marshal.ThrowExceptionForHR(manager.GetSessionEnumerator(out sessions));
    int n; sessions.GetCount(out n);
    for (int i = 0; i < n; i++) {
      IAudioSessionControl2 s; if (sessions.GetSession(i, out s) != 0) continue;
      try {
        int state; s.GetState(out state);
        if (state == 2) continue;
        bool system = s.IsSystemSoundsSession() == 0;
        uint pid; s.GetProcessId(out pid);
        string[] info = system ? new string[] { "system", "Sistem sesleri", null } : Describe(pid);
        action(info, system, state, s);
      } catch { } finally { Marshal.ReleaseComObject(s); }
    }
    Marshal.ReleaseComObject(sessions);
    Marshal.ReleaseComObject(manager);
  }

  // Ayni uygulamanin birden fazla oturumu tek satirda birlestirilir
  public static AudioApp[] Apps() {
    var map = new Dictionary<string, AudioApp>();
    ForEachSession((info, system, state, s) => {
      var vol = (ISimpleAudioVolume)s;
      float level, peak = 0; bool muted;
      vol.GetMasterVolume(out level); vol.GetMute(out muted);
      ((IAudioMeterInformation)s).GetPeakValue(out peak);
      AudioApp a;
      if (!map.TryGetValue(info[0], out a)) {
        a = new AudioApp { key = info[0], name = info[1], path = info[2], volume = (int)Math.Round(level * 100), muted = muted, system = system };
        map[info[0]] = a;
      }
      if (state == 1) { a.active = true; a.volume = (int)Math.Round(level * 100); a.muted = muted; }
      a.peak = Math.Max(a.peak, Math.Round(peak, 3));
    });
    var list = new List<AudioApp>(map.Values);
    list.Sort((x, y) => x.system != y.system ? (x.system ? 1 : -1) : string.Compare(x.name, y.name, StringComparison.CurrentCultureIgnoreCase));
    return list.ToArray();
  }
  public static void SetAppVolume(string key, int percent) {
    float level = Math.Max(0, Math.Min(100, percent)) / 100f;
    ForEachSession((info, system, state, s) => {
      if (info[0] != key) return;
      Guid g = Guid.Empty; var v = (ISimpleAudioVolume)s;
      v.SetMasterVolume(level, ref g);
      if (level > 0) v.SetMute(false, ref g);
    });
  }
  public static void ToggleAppMute(string key) {
    bool? target = null;
    ForEachSession((info, system, state, s) => {
      if (info[0] != key) return;
      Guid g = Guid.Empty; var v = (ISimpleAudioVolume)s;
      if (target == null) { bool m; v.GetMute(out m); target = !m; }
      v.SetMute(target.Value, ref g);
    });
  }
}
