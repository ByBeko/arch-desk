// Oyun başına NVIDIA sürücü ayarları (NVAPI DRS). NVIDIA'nın resmî başlıklarıyla derlenir (MIT).
//
//   nvhelper get    <exe> <kimlik>...
//   nvhelper set    <exe> <kimlik>:<değer|default>...
//   nvhelper remove <exe>                 (yalnızca bu aracın oluşturduğu profil için)
//
// Çıktı tek satır JSON. Sayılar ondalık.
// Derleme: zig c++ -target x86_64-windows-gnu -O2 -s -I <nvapi başlıkları> -o bin/nvhelper.exe nvhelper.cpp
#include <windows.h>
#include <stdio.h>
#include <stdlib.h>
#include <wchar.h>
#include <string>
#include "sal_compat.h"
#include "nvapi.h"

static const wchar_t *PROFILE_PREFIX = L"Aura Desk - "; // derlenmiş yardımcıyla ve mevcut NVIDIA profilleriyle uyumlu kalsın diye eski ad;

typedef void *(__cdecl *QueryInterfaceFn)(unsigned int);
static QueryInterfaceFn query;
template <typename T> static T get(unsigned int id) { return reinterpret_cast<T>(query(id)); }

static void fail(const char *message, int status = 0) {
    printf("{\"ok\":false,\"error\":\"%s\",\"status\":%d}\n", message, status);
    exit(0);
}

static void copyWide(NvU16 *out, const wchar_t *in) {
    size_t n = wcslen(in);
    if (n >= NVAPI_UNICODE_STRING_MAX) fail("path too long");
    memcpy(out, in, (n + 1) * sizeof(wchar_t));
}

static std::string json(const NvU16 *w) {
    char utf8[4096];
    int n = WideCharToMultiByte(CP_UTF8, 0, reinterpret_cast<const wchar_t *>(w), -1, utf8, sizeof(utf8), nullptr, nullptr);
    std::string out;
    for (int i = 0; i + 1 < n; i++) {
        unsigned char c = utf8[i];
        if (c == '"' || c == '\\') out += '\\';
        if (c >= 32) out += (char)c;
    }
    return out;
}

int wmain(int argc, wchar_t **argv) {
    if (argc < 3) fail("usage");
    const wchar_t *command = argv[1], *exe = argv[2];

    HMODULE dll = LoadLibraryExW(L"nvapi64.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
    if (!dll) fail("nvapi missing");
    query = reinterpret_cast<QueryInterfaceFn>(GetProcAddress(dll, "nvapi_QueryInterface"));
    if (!query) fail("nvapi entry missing");

    // kimlikler nvapi_interface.h dosyasındandır
    auto Initialize = get<decltype(&NvAPI_Initialize)>(0x0150e828);
    auto CreateSession = get<decltype(&NvAPI_DRS_CreateSession)>(0x0694d52e);
    auto DestroySession = get<decltype(&NvAPI_DRS_DestroySession)>(0xdad9cff8);
    auto LoadSettings = get<decltype(&NvAPI_DRS_LoadSettings)>(0x375dbd6b);
    auto SaveSettings = get<decltype(&NvAPI_DRS_SaveSettings)>(0xfcbc7e14);
    auto CreateProfile = get<decltype(&NvAPI_DRS_CreateProfile)>(0xcc176068);
    auto DeleteProfile = get<decltype(&NvAPI_DRS_DeleteProfile)>(0x17093206);
    auto GetProfileInfo = get<decltype(&NvAPI_DRS_GetProfileInfo)>(0x61cd6fd6);
    auto CreateApplication = get<decltype(&NvAPI_DRS_CreateApplication)>(0x4347a9de);
    auto FindApplication = get<decltype(&NvAPI_DRS_FindApplicationByName)>(0xeee566b2);
    auto SetSetting = get<decltype(&NvAPI_DRS_SetSetting)>(0x577dd202);
    auto GetSetting = get<decltype(&NvAPI_DRS_GetSetting)>(0x73bf8338);
    auto DeleteSetting = get<decltype(&NvAPI_DRS_DeleteProfileSetting)>(0xe4a26362);
    auto RestoreSetting = get<decltype(&NvAPI_DRS_RestoreProfileDefaultSetting)>(0x53f0381e);
    if (!Initialize || !CreateSession || !LoadSettings || !SaveSettings || !FindApplication || !SetSetting || !GetSetting) fail("nvapi functions missing");

    NvAPI_Status s = Initialize();
    if (s != NVAPI_OK) fail("initialize", s);
    NvDRSSessionHandle session = nullptr;
    if ((s = CreateSession(&session)) != NVAPI_OK) fail("session", s);
    if ((s = LoadSettings(session)) != NVAPI_OK) fail("load", s);

    // Oyunun mevcut profili (NVIDIA'nın hazırladığı dahil) varsa o kullanılır
    NvDRSProfileHandle profile = nullptr;
    static NvAPI_UnicodeString name;
    copyWide(name, exe);
    static NVDRS_APPLICATION app;
    memset(&app, 0, sizeof(app));
    app.version = NVDRS_APPLICATION_VER;
    s = FindApplication(session, name, &profile, &app);
    bool found = s == NVAPI_OK, created = false;
    if (!found && s != NVAPI_EXECUTABLE_NOT_FOUND) fail("find", s);

    if (!wcscmp(command, L"set") && !found) {
        const wchar_t *base = wcsrchr(exe, L'\\');
        base = base ? base + 1 : exe;
        std::wstring title = std::wstring(PROFILE_PREFIX) + base;
        static NVDRS_PROFILE info;
        memset(&info, 0, sizeof(info));
        info.version = NVDRS_PROFILE_VER;
        copyWide(info.profileName, title.c_str());
        if ((s = CreateProfile(session, &info, &profile)) != NVAPI_OK) fail("create profile", s);
        static NVDRS_APPLICATION added;
        memset(&added, 0, sizeof(added));
        added.version = NVDRS_APPLICATION_VER;
        copyWide(added.appName, exe);
        if ((s = CreateApplication(session, profile, &added)) != NVAPI_OK) fail("create application", s);
        found = created = true;
    }

    static NVDRS_PROFILE info;
    memset(&info, 0, sizeof(info));
    info.version = NVDRS_PROFILE_VER;
    if (found) GetProfileInfo(session, profile, &info);
    bool ours = found && wcsncmp(reinterpret_cast<const wchar_t *>(info.profileName), PROFILE_PREFIX, wcslen(PROFILE_PREFIX)) == 0;

    std::string results;
    if (!wcscmp(command, L"get") || !wcscmp(command, L"set")) {
        bool writing = !wcscmp(command, L"set");
        for (int i = 3; i < argc; i++) {
            wchar_t *end = nullptr;
            NvU32 id = wcstoul(argv[i], &end, 10);
            char item[200];
            if (writing) {
                if (!end || *end != L':') fail("bad argument");
                NvAPI_Status r;
                if (!wcscmp(end + 1, L"default")) {
                    r = RestoreSetting(session, profile, id);
                    if (r != NVAPI_OK) r = DeleteSetting(session, profile, id);
                    if (r == NVAPI_SETTING_NOT_FOUND) r = NVAPI_OK;
                } else {
                    static NVDRS_SETTING setting;
                    memset(&setting, 0, sizeof(setting));
                    setting.version = NVDRS_SETTING_VER;
                    setting.settingId = id;
                    setting.settingType = NVDRS_DWORD_TYPE;
                    setting.u32CurrentValue = wcstoul(end + 1, nullptr, 10);
                    r = SetSetting(session, profile, &setting);
                }
                snprintf(item, sizeof(item), "{\"id\":%lu,\"ok\":%s,\"status\":%d}", (unsigned long)id, r == NVAPI_OK ? "true" : "false", (int)r);
            } else {
                static NVDRS_SETTING setting;
                memset(&setting, 0, sizeof(setting));
                setting.version = NVDRS_SETTING_VER;
                NvAPI_Status r = found ? GetSetting(session, profile, id, &setting) : NVAPI_SETTING_NOT_FOUND;
                // user: bu profilde kullanıcının (ya da bir aracın) yazdığı değer
                bool user = r == NVAPI_OK && setting.settingLocation == NVDRS_CURRENT_PROFILE_LOCATION && !setting.isCurrentPredefined;
                snprintf(item, sizeof(item), "{\"id\":%lu,\"found\":%s,\"user\":%s,\"value\":%lu,\"status\":%d}", (unsigned long)id,
                         r == NVAPI_OK ? "true" : "false", user ? "true" : "false", (unsigned long)(r == NVAPI_OK ? setting.u32CurrentValue : 0), (int)r);
            }
            if (!results.empty()) results += ',';
            results += item;
        }
        if (writing && (s = SaveSettings(session)) != NVAPI_OK) fail("save", s);
    } else if (!wcscmp(command, L"remove")) {
        if (ours) {
            if ((s = DeleteProfile(session, profile)) != NVAPI_OK) fail("delete", s);
            if ((s = SaveSettings(session)) != NVAPI_OK) fail("save", s);
        }
    } else fail("unknown command");

    printf("{\"ok\":true,\"profile\":\"%s\",\"exists\":%s,\"created\":%s,\"ours\":%s,\"settings\":[%s]}\n",
           found ? json(info.profileName).c_str() : "", found ? "true" : "false", created ? "true" : "false", ours ? "true" : "false", results.c_str());
    DestroySession(session);
    return 0;
}
