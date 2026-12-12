// Cyaturn Desk görev çubuğu bileşeni: Windows 11 görev çubuğunun XAML arka planını gizler.
// Explorer'a XAML tanılama arabirimiyle (InitializeXamlDiagnosticsEx) yüklenir.
// "Local\AuraDeskTaskbarClear" olayı var olduğu sürece arka plan gizlidir; Cyaturn Desk kapanınca
// (ya da çökünce) olay yok olur ve görünüm kendiliğinden geri gelir.
//
// Derleme: zig c++ -target x86_64-windows-gnu -shared -O2 -s -o aura_tap.dll aura_tap.cpp aura_tap.def -lole32 -loleaut32 -luser32
#define INITGUID
#include <windows.h>
#include <ocidl.h>
#include <inspectable.h>
#include <xamlom.h>
#include <wchar.h>

// {7C1E5B0A-4D0F-4F5E-9C43-2B7A1D9E6A51}
static const CLSID CLSID_AuraTap = {0x7c1e5b0a, 0x4d0f, 0x4f5e, {0x9c, 0x43, 0x2b, 0x7a, 0x1d, 0x9e, 0x6a, 0x51}};
// IAgileObject
static const IID IID_AuraAgile = {0x94ea2b94, 0xe9cc, 0x49e0, {0xc0, 0xff, 0xee, 0x64, 0xca, 0x8f, 0x5b, 0x90}};
// Windows.UI.Xaml.IUIElement
static const IID IID_AuraUIElement = {0x676d0be9, 0xb65c, 0x41c6, {0xba, 0x40, 0x58, 0xcf, 0x87, 0xf2, 0x01, 0xc1}};
// IInspectable (6 yöntem) ardından: DesiredSize, AllowDrop (al/ver), Opacity (al/ver)
enum { SLOT_GET_OPACITY = 9, SLOT_PUT_OPACITY = 10 };
typedef HRESULT(STDMETHODCALLTYPE *GetOpacityFn)(void *, double *);
typedef HRESULT(STDMETHODCALLTYPE *PutOpacityFn)(void *, double);

static const wchar_t *FLAG_NAME = L"Local\\AuraDeskTaskbarClear";

static HMODULE g_module;
static SRWLOCK g_lock = SRWLOCK_INIT;

struct Node { InstanceHandle handle, parent; bool background; };
struct Target { InstanceHandle handle; void *element; double original; DWORD thread; };
static Node g_nodes[8192];
static unsigned g_nodeNext;
static Target g_targets[64];
static DWORD g_timerThreads[16];
// Ağaç bazen alttan üste bildirilir: üstü henüz bilinmeyen arka plan dikdörtgenleri burada bekler
struct Pending { InstanceHandle handle, parent; DWORD thread; };
static Pending g_pending[64];
static unsigned g_pendingNext;

static void Log(const wchar_t *fmt, ...) {
    wchar_t path[MAX_PATH], line[512];
    DWORD n = GetTempPathW(MAX_PATH, path);
    if (!n || n > MAX_PATH - 20) return;
    wcscat(path, L"aura_tap.log");
    va_list args;
    va_start(args, fmt);
    wvsprintfW(line, fmt, args); // yalnızca %s %d %lu %08lx kullanılır
    va_end(args);
    wcscat(line, L"\r\n");
    char utf8[1536];
    int bytes = WideCharToMultiByte(CP_UTF8, 0, line, -1, utf8, sizeof(utf8), nullptr, nullptr);
    if (bytes <= 1) return;
    HANDLE f = CreateFileW(path, FILE_APPEND_DATA, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr, OPEN_ALWAYS, 0, nullptr);
    if (f == INVALID_HANDLE_VALUE) return;
    DWORD written;
    WriteFile(f, utf8, bytes - 1, &written, nullptr);
    CloseHandle(f);
}

static bool WantClear() {
    HANDLE h = OpenEventW(SYNCHRONIZE, FALSE, FLAG_NAME);
    if (!h) return false;
    CloseHandle(h);
    return true;
}

static void SetOpacity(void *element, double value) {
    void **vtbl = *reinterpret_cast<void ***>(element);
    reinterpret_cast<PutOpacityFn>(vtbl[SLOT_PUT_OPACITY])(element, value);
}

// XAML nesnelerine yalnızca kendi arayüz iş parçacığından dokunulur
static void ApplyToThread(DWORD thread) {
    bool clear = WantClear();
    AcquireSRWLockShared(&g_lock);
    for (Target &t : g_targets)
        if (t.element && t.thread == thread) SetOpacity(t.element, clear ? 0.0 : t.original);
    ReleaseSRWLockShared(&g_lock);
}

static void CALLBACK Tick(HWND, UINT, UINT_PTR, DWORD) { ApplyToThread(GetCurrentThreadId()); }

static void EnsureTimer(DWORD thread) {
    for (DWORD &t : g_timerThreads) {
        if (t == thread) return;
        if (!t) {
            if (SetTimer(nullptr, 0, 500, Tick)) t = thread;
            return;
        }
    }
}

static bool UnderTaskbarBackground(InstanceHandle parent) {
    for (int depth = 0; depth < 8 && parent; depth++) {
        const Node *found = nullptr;
        for (const Node &n : g_nodes)
            if (n.handle == parent) { found = &n; break; }
        if (!found) return false;
        if (found->background) return true;
        parent = found->parent;
    }
    return false;
}

class Watcher final : public IVisualTreeServiceCallback {
    LONG refs = 1;
    IUnknown *marshaler = nullptr;
    IXamlDiagnostics *diag;

public:
    // Geri çağrılar arayüz iş parçacığında doğrudan çalışsın diye nesne "çevik" olmalı
    explicit Watcher(IXamlDiagnostics *d) : diag(d) { CoCreateFreeThreadedMarshaler(static_cast<IVisualTreeServiceCallback *>(this), &marshaler); }
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID iid, void **out) override {
        if (iid == IID_IMarshal && marshaler) return marshaler->QueryInterface(iid, out);
        if (iid == IID_IUnknown || iid == IID_AuraAgile || iid == __uuidof(IVisualTreeServiceCallback)) {
            *out = static_cast<IVisualTreeServiceCallback *>(this);
            AddRef();
            return S_OK;
        }
        *out = nullptr;
        return E_NOINTERFACE;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(&refs); }
    ULONG STDMETHODCALLTYPE Release() override {
        ULONG r = InterlockedDecrement(&refs);
        if (!r) delete this;
        return r;
    }

    HRESULT STDMETHODCALLTYPE OnVisualTreeChange(ParentChildRelation relation, VisualElement element, VisualMutationType mutation) override {
        if (mutation == Remove) {
            void *gone = nullptr;
            AcquireSRWLockExclusive(&g_lock);
            for (Target &t : g_targets)
                if (t.element && t.handle == element.Handle) { gone = t.element; t = Target{}; }
            for (Pending &p : g_pending)
                if (p.handle == element.Handle) p = Pending{};
            ReleaseSRWLockExclusive(&g_lock);
            if (gone) reinterpret_cast<IUnknown *>(gone)->Release();
            return S_OK;
        }
        const wchar_t *type = element.Type ? element.Type : L"";
        const wchar_t *name = element.Name ? element.Name : L"";
        static LONG total = 0;
        LONG n = InterlockedIncrement(&total);
        if (n == 1 || n % 500 == 0) Log(L"%ld oge alindi (is parcacigi %lu)", n, GetCurrentThreadId());


        DWORD thread = GetCurrentThreadId();
        InstanceHandle ready[16];
        unsigned count = 0;
        AcquireSRWLockExclusive(&g_lock);
        g_nodes[g_nodeNext] = Node{element.Handle, relation.Parent, wcsstr(type, L"TaskbarBackground") != nullptr};
        g_nodeNext = (g_nodeNext + 1) % ARRAYSIZE(g_nodes);
        if ((!wcscmp(name, L"BackgroundFill") || !wcscmp(name, L"BackgroundStroke")) && wcsstr(type, L"Rectangle")) {
            g_pending[g_pendingNext] = Pending{element.Handle, relation.Parent, thread};
            g_pendingNext = (g_pendingNext + 1) % ARRAYSIZE(g_pending);
        }
        // yeni öğeyle birlikte bağlantısı tamamlanan bekleyenleri al
        for (Pending &p : g_pending) {
            if (!p.handle || p.thread != thread || count >= ARRAYSIZE(ready) || !UnderTaskbarBackground(p.parent)) continue;
            bool known = false;
            for (const Target &t : g_targets)
                if (t.element && t.handle == p.handle) known = true;
            if (!known) ready[count++] = p.handle;
            p = Pending{};
        }
        ReleaseSRWLockExclusive(&g_lock);
        for (unsigned i = 0; i < count; i++) Attach(ready[i], thread);
        return S_OK;
    }

private:
    void Attach(InstanceHandle handle, DWORD thread) {
        IInspectable *inspectable = nullptr;
        HRESULT hr = diag->GetIInspectableFromHandle(handle, &inspectable);
        if (FAILED(hr) || !inspectable) { Log(L"nesne alinamadi 0x%08lx", hr); return; }
        void *ui = nullptr;
        hr = inspectable->QueryInterface(IID_AuraUIElement, &ui);
        inspectable->Release();
        if (FAILED(hr) || !ui) { Log(L"IUIElement yok 0x%08lx", hr); return; }

        // Arayüz sırasını doğrula: saydamlık 0..1 aralığında okunmalı
        double opacity = -1;
        void **vtbl = *reinterpret_cast<void ***>(ui);
        hr = reinterpret_cast<GetOpacityFn>(vtbl[SLOT_GET_OPACITY])(ui, &opacity);
        if (FAILED(hr) || !(opacity >= 0.0 && opacity <= 1.0)) {
            Log(L"saydamlik okunamadi 0x%08lx", hr);
            reinterpret_cast<IUnknown *>(ui)->Release();
            return;
        }

        bool stored = false;
        AcquireSRWLockExclusive(&g_lock);
        for (Target &t : g_targets)
            if (!t.element) { t = Target{handle, ui, opacity > 0 ? opacity : 1.0, thread}; stored = true; break; }
        if (stored) EnsureTimer(thread);
        ReleaseSRWLockExclusive(&g_lock);
        if (!stored) { reinterpret_cast<IUnknown *>(ui)->Release(); return; }
        Log(L"bulundu: gorev cubugu arka plani");
        // Cyaturn Desk görev çubuğuna ulaşıldığını bu işaretten anlar
        wchar_t found[64];
        wsprintfW(found, L"Local\\AuraDeskTapFound9-%lu", GetCurrentProcessId());
        static HANDLE foundEvent = nullptr;
        if (!foundEvent) foundEvent = CreateEventW(nullptr, TRUE, FALSE, found);
        ApplyToThread(thread);
    }
};

struct Connection { IVisualTreeService *service; IXamlDiagnostics *diag; };

static DWORD WINAPI Advise(void *param) {
    Connection connection = *static_cast<Connection *>(param);
    delete static_cast<Connection *>(param);
    IVisualTreeService *service = connection.service;
    CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    Log(L"izleme isteniyor");
    HRESULT hr = service->AdviseVisualTreeChange(new Watcher(connection.diag));
    Log(L"izleme basladi 0x%08lx", hr);
    service->Release();
    CoUninitialize();
    return 0;
}

class Tap final : public IObjectWithSite {
    LONG refs = 1;
    IUnknown *site = nullptr;

public:
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID iid, void **out) override {
        if (iid == IID_IUnknown || iid == IID_IObjectWithSite) {
            *out = static_cast<IObjectWithSite *>(this);
            AddRef();
            return S_OK;
        }
        *out = nullptr;
        return E_NOINTERFACE;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(&refs); }
    ULONG STDMETHODCALLTYPE Release() override {
        ULONG r = InterlockedDecrement(&refs);
        if (!r) delete this;
        return r;
    }
    HRESULT STDMETHODCALLTYPE SetSite(IUnknown *newSite) override {
        if (site) site->Release();
        site = newSite;
        if (!site) return S_OK;
        Log(L"bilesen yuklendi (Explorer %lu)", GetCurrentProcessId());
        site->AddRef();

        // Zamanlayıcılar çalışırken kütüphane bellekten atılmamalı
        HMODULE pinned;
        GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_PIN | GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS, reinterpret_cast<LPCWSTR>(&Tick), &pinned);

        IVisualTreeService *service = nullptr;
        IXamlDiagnostics *diag = nullptr;
        HRESULT hr = site->QueryInterface(__uuidof(IVisualTreeService), reinterpret_cast<void **>(&service));
        if (SUCCEEDED(hr)) hr = site->QueryInterface(__uuidof(IXamlDiagnostics), reinterpret_cast<void **>(&diag));
        if (FAILED(hr)) {
            Log(L"tanilama arabirimi yok 0x%08lx", hr);
            if (service) service->Release();
            return hr;
        }
        // Cyaturn Desk aynı Explorer'a ikinci kez yüklemesin diye işaret bırak
        wchar_t marker[64];
        wsprintfW(marker, L"Local\\AuraDeskTap10-%lu", GetCurrentProcessId());
        CreateEventW(nullptr, TRUE, FALSE, marker);

        Connection *connection = new Connection{service, diag}; // diag, izleyici yaşadıkça tutulur
        HANDLE thread = CreateThread(nullptr, 0, Advise, connection, 0, nullptr);
        if (thread) CloseHandle(thread);
        else { service->Release(); diag->Release(); delete connection; }
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE GetSite(REFIID iid, void **out) override {
        return site ? site->QueryInterface(iid, out) : E_FAIL;
    }
};

class Factory final : public IClassFactory {
public:
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID iid, void **out) override {
        if (iid == IID_IUnknown || iid == IID_IClassFactory) {
            *out = static_cast<IClassFactory *>(this);
            return S_OK;
        }
        *out = nullptr;
        return E_NOINTERFACE;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return 2; }
    ULONG STDMETHODCALLTYPE Release() override { return 1; }
    HRESULT STDMETHODCALLTYPE CreateInstance(IUnknown *outer, REFIID iid, void **out) override {
        if (outer) return CLASS_E_NOAGGREGATION;
        Tap *tap = new Tap();
        HRESULT hr = tap->QueryInterface(iid, out);
        tap->Release();
        return hr;
    }
    HRESULT STDMETHODCALLTYPE LockServer(BOOL) override { return S_OK; }
};

static Factory g_factory;

extern "C" HRESULT WINAPI DllGetClassObject(REFCLSID clsid, REFIID iid, void **out) {
    if (clsid != CLSID_AuraTap) return CLASS_E_CLASSNOTAVAILABLE;
    return g_factory.QueryInterface(iid, out);
}

extern "C" HRESULT WINAPI DllCanUnloadNow(void) { return S_FALSE; }

BOOL WINAPI DllMain(HINSTANCE instance, DWORD reason, LPVOID) {
    if (reason == DLL_PROCESS_ATTACH) {
        g_module = instance;
        DisableThreadLibraryCalls(instance);
    }
    return TRUE;
}
