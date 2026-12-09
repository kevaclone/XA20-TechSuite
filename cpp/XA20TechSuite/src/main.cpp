#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif

#include <windows.h>
#include <commctrl.h>
#include <commdlg.h>

#include "Rav4Types.h"
#include "Rav4Database.h"
#include "ObdTransport.h"

#include <algorithm>
#include <cstdio>
#include <cwctype>
#include <deque>
#include <fstream>
#include <map>
#include <sstream>
#include <string>
#include <vector>

#pragma comment(lib, "comctl32.lib")
#pragma comment(lib, "comdlg32.lib")
#pragma comment(lib, "advapi32.lib")
#pragma comment(linker, "\"/manifestdependency:type='win32' name='Microsoft.Windows.Common-Controls' version='6.0.0.0' processorArchitecture='*' publicKeyToken='6595b64144ccf1df' language='*'\"")

using namespace xa20;

namespace {

constexpr UINT_PTR TIMER_LIVE_POLL = 1001;

enum CtrlId {
    IDC_COMBO_ADAPTER = 101,
    IDC_COMBO_TARGET = 102,
    IDC_COMBO_PROTOCOL = 103,
    IDC_BTN_REFRESH_PORTS = 104,
    IDC_BTN_CONNECT = 105,
    IDC_STATIC_STATUS = 106,
    IDC_MAIN_TAB = 110,

    // Tab 0: Customize
    IDC_CUST_FILTER_ECU = 201,
    IDC_CUST_LIST = 202,
    IDC_CUST_COMBO_VAL = 203,
    IDC_CUST_BTN_WRITE = 204,
    IDC_CUST_BTN_READALL = 205,
    IDC_CUST_BTN_DEFAULTS = 206,
    IDC_CUST_BTN_BACKUP = 207,
    IDC_CUST_DETAILS = 208,

    // Tab 1: Live Data
    IDC_LIVE_LIST = 301,
    IDC_LIVE_BTN_STREAM = 302,
    IDC_LIVE_BTN_CSV = 303,
    IDC_LIVE_GRAPH = 304,

    // Tab 2: Active Tests
    IDC_ACT_LIST = 401,
    IDC_ACT_COMBO_STATE = 402,
    IDC_ACT_BTN_EXEC = 403,
    IDC_ACT_BTN_RESETALL = 404,
    IDC_ACT_DETAILS = 405,

    // Tab 3: DTC & Repair Database
    IDC_DTC_BTN_MODE_SCAN = 501,
    IDC_DTC_BTN_MODE_DB = 502,
    IDC_DTC_BTN_SCAN = 503,
    IDC_DTC_BTN_CLEAR = 504,
    IDC_DTC_EDIT_SEARCH = 505,
    IDC_DTC_LIST = 506,
    IDC_DTC_DETAILS = 507,

    // Tab 4: Bus Monitor
    IDC_BUS_COMBO_ECU = 601,
    IDC_BUS_EDIT_HEX = 602,
    IDC_BUS_BTN_SEND = 603,
    IDC_BUS_BTN_CLEAR = 604,
    IDC_BUS_LIST = 605
};

struct AppState {
    HINSTANCE hInst = nullptr;
    HWND hwndMain = nullptr;
    HFONT hFontUi = nullptr;
    HFONT hFontBold = nullptr;
    HFONT hFontMono = nullptr;

    // Top bar
    HWND hComboAdapter = nullptr;
    HWND hComboTarget = nullptr;
    HWND hComboProto = nullptr;
    HWND hBtnRefresh = nullptr;
    HWND hBtnConnect = nullptr;
    HWND hStaticStatus = nullptr;
    HWND hTab = nullptr;

    // Tab 0
    HWND hCustFilterEcu = nullptr;
    HWND hCustList = nullptr;
    HWND hCustComboVal = nullptr;
    HWND hCustBtnWrite = nullptr;
    HWND hCustBtnReadAll = nullptr;
    HWND hCustBtnDefaults = nullptr;
    HWND hCustBtnBackup = nullptr;
    HWND hCustDetails = nullptr;

    // Tab 1
    HWND hLiveList = nullptr;
    HWND hLiveBtnStream = nullptr;
    HWND hLiveBtnCsv = nullptr;
    HWND hLiveGraph = nullptr;

    // Tab 2
    HWND hActList = nullptr;
    HWND hActComboState = nullptr;
    HWND hActBtnExec = nullptr;
    HWND hActBtnResetAll = nullptr;
    HWND hActDetails = nullptr;

    // Tab 3
    HWND hDtcBtnModeScan = nullptr;
    HWND hDtcBtnModeDb = nullptr;
    HWND hDtcBtnScan = nullptr;
    HWND hDtcBtnClear = nullptr;
    HWND hDtcEditSearch = nullptr;
    HWND hDtcList = nullptr;
    HWND hDtcDetails = nullptr;

    // Tab 4
    HWND hBusComboEcu = nullptr;
    HWND hBusEditHex = nullptr;
    HWND hBusBtnSend = nullptr;
    HWND hBusBtnClear = nullptr;
    HWND hBusList = nullptr;

    ObdTransport transport;
    std::vector<J2534DeviceInfo> discoveredJ2534;
    std::vector<SerialPortInfo> discoveredPorts;

    std::vector<CustomizeParameter> parameters;
    std::vector<int> filteredParamIndices;
    int selectedParamIdx = -1;

    std::vector<LivePidDefinition> livePids;
    std::map<std::string, std::deque<double>> pidHistory;
    std::vector<std::string> chartedPidIds = { "eng_rpm", "u140f_atf_temp", "eng_maf" };
    bool liveStreaming = true;

    std::vector<ActiveTestDefinition> activeTests;
    int selectedActiveTestIdx = -1;

    bool dtcDbMode = false;
    std::vector<ActiveDtcRecord> activeDtcs;
    std::vector<int> filteredDbIndices;

    std::deque<BusFrame> busFrames;
    int currentTab = 0;
} g_app;

std::wstring Utf8ToWide(const std::string& s) {
    if (s.empty()) return L"";
    int n = MultiByteToWideChar(CP_UTF8, 0, s.c_str(), (int)s.size(), nullptr, 0);
    std::wstring out(n, L'\0');
    MultiByteToWideChar(CP_UTF8, 0, s.c_str(), (int)s.size(), &out[0], n);
    return out;
}

std::string WideToUtf8(const std::wstring& w) {
    if (w.empty()) return "";
    int n = WideCharToMultiByte(CP_UTF8, 0, w.c_str(), (int)w.size(), nullptr, 0, nullptr, nullptr);
    std::string out(n, '\0');
    WideCharToMultiByte(CP_UTF8, 0, w.c_str(), (int)w.size(), &out[0], n, nullptr, nullptr);
    return out;
}

void SetCtrlFont(HWND h, HFONT f) {
    SendMessageW(h, WM_SETFONT, (WPARAM)f, TRUE);
}

void LvAddColumn(HWND lv, int col, const wchar_t* title, int width, int fmt = LVCFMT_LEFT) {
    LVCOLUMNW lvc{};
    lvc.mask = LVCF_TEXT | LVCF_WIDTH | LVCF_SUBITEM | LVCF_FMT;
    lvc.fmt = fmt;
    lvc.cx = width;
    lvc.pszText = const_cast<wchar_t*>(title);
    lvc.iSubItem = col;
    ListView_InsertColumn(lv, col, &lvc);
}

void LvSetCell(HWND lv, int row, int col, const std::wstring& text) {
    LVITEMW lvi{};
    lvi.iItem = row;
    lvi.iSubItem = col;
    lvi.pszText = const_cast<wchar_t*>(text.c_str());
    if (col == 0) {
        lvi.mask = LVIF_TEXT;
        ListView_InsertItem(lv, &lvi);
    } else {
        ListView_SetItemText(lv, row, col, const_cast<wchar_t*>(text.c_str()));
    }
}

void RefreshTargetDropdown() {
    SendMessageW(g_app.hComboTarget, CB_RESETCONTENT, 0, 0);
    int adapterIdx = (int)SendMessageW(g_app.hComboAdapter, CB_GETCURSEL, 0, 0);

    if (adapterIdx == 0) {
        g_app.discoveredJ2534 = ObdTransport::DiscoverJ2534Devices();
        if (g_app.discoveredJ2534.empty()) {
            SendMessageW(g_app.hComboTarget, CB_ADDSTRING, 0, (LPARAM)L"Auto-Detect MVCI32.dll (Not Found)");
        } else {
            for (const auto& d : g_app.discoveredJ2534) {
                SendMessageW(g_app.hComboTarget, CB_ADDSTRING, 0, (LPARAM)d.name.c_str());
            }
        }
        EnableWindow(g_app.hComboTarget, TRUE);
    } else if (adapterIdx == 1) {
        g_app.discoveredPorts = ObdTransport::DiscoverComPorts();
        if (g_app.discoveredPorts.empty()) {
            SendMessageW(g_app.hComboTarget, CB_ADDSTRING, 0, (LPARAM)L"No COM Ports Found");
        } else {
            for (const auto& p : g_app.discoveredPorts) {
                SendMessageW(g_app.hComboTarget, CB_ADDSTRING, 0, (LPARAM)p.friendlyHint.c_str());
            }
        }
        EnableWindow(g_app.hComboTarget, TRUE);
    } else {
        SendMessageW(g_app.hComboTarget, CB_ADDSTRING, 0, (LPARAM)L"Offline ACA20 Bench Simulator");
        EnableWindow(g_app.hComboTarget, FALSE);
    }
    SendMessageW(g_app.hComboTarget, CB_SETCURSEL, 0, 0);
}

void UpdateConnectionUi() {
    bool conn = g_app.transport.IsConnected();
    SetWindowTextW(g_app.hBtnConnect, conn ? L"Disconnect" : L"Connect Vehicle");
    EnableWindow(g_app.hComboAdapter, !conn);
    EnableWindow(g_app.hComboProto, !conn);
    EnableWindow(g_app.hBtnRefresh, !conn);
    if (!conn) RefreshTargetDropdown();
    else EnableWindow(g_app.hComboTarget, FALSE);

    EnableWindow(g_app.hCustBtnWrite, conn);
    EnableWindow(g_app.hCustBtnReadAll, conn);
    EnableWindow(g_app.hCustBtnDefaults, conn);
    EnableWindow(g_app.hActBtnExec, conn);
    EnableWindow(g_app.hActBtnResetAll, conn);
    EnableWindow(g_app.hDtcBtnScan, conn);
    EnableWindow(g_app.hDtcBtnClear, conn);
    EnableWindow(g_app.hBusBtnSend, conn);

    if (conn) {
        std::wstring msg = L"Online: " + g_app.transport.GetDeviceName() + L" (" + g_app.transport.GetFirmware() + L")";
        SetWindowTextW(g_app.hStaticStatus, msg.c_str());
    } else {
        SetWindowTextW(g_app.hStaticStatus, L"Offline - 2004-2005 RAV4 ACA20 (2AZ-FE / U140F AWD)");
    }
}

void PopulateCustomizeList() {
    ListView_DeleteAllItems(g_app.hCustList);
    g_app.filteredParamIndices.clear();

    int filterSel = (int)SendMessageW(g_app.hCustFilterEcu, CB_GETCURSEL, 0, 0);
    for (int i = 0; i < (int)g_app.parameters.size(); ++i) {
        const auto& p = g_app.parameters[i];
        if (filterSel == 1 && p.ecuId != EcuId::BODY) continue;
        if (filterSel == 2 && p.ecuId != EcuId::COMBI) continue;
        if (filterSel == 3 && p.ecuId != EcuId::ECM_ECT) continue;
        if (filterSel == 4 && p.ecuId != EcuId::ABS_VSC) continue;
        if (filterSel == 5 && p.ecuId != EcuId::IMMO) continue;
        g_app.filteredParamIndices.push_back(i);
    }

    for (int row = 0; row < (int)g_app.filteredParamIndices.size(); ++row) {
        const auto& p = g_app.parameters[g_app.filteredParamIndices[row]];
        const EcuModule* ecu = FindEcu(p.ecuId);
        std::wstring currentLabel = Utf8ToWide(p.currentValueHex);
        for (const auto& opt : p.options) {
            if (opt.valueHex == p.currentValueHex) {
                currentLabel = opt.label;
                break;
            }
        }
        std::wstring kwp = L"0x" + Utf8ToWide(ecu->addressHex) + L" " + Utf8ToWide(p.kwpServiceWrite) + L"/" + Utf8ToWide(p.localIdHex);
        std::wstring stateTag = (p.currentValueHex == p.defaultValueHex) ? L"Factory" : L"Customized";

        LvSetCell(g_app.hCustList, row, 0, p.name);
        LvSetCell(g_app.hCustList, row, 1, ecu->shortName);
        LvSetCell(g_app.hCustList, row, 2, kwp);
        LvSetCell(g_app.hCustList, row, 3, currentLabel);
        LvSetCell(g_app.hCustList, row, 4, stateTag);
    }
}

void OnCustomizeRowSelected(int row) {
    SendMessageW(g_app.hCustComboVal, CB_RESETCONTENT, 0, 0);
    if (row < 0 || row >= (int)g_app.filteredParamIndices.size()) {
        g_app.selectedParamIdx = -1;
        SetWindowTextW(g_app.hCustDetails, L"Select a parameter row to inspect its description and write options.");
        return;
    }
    int idx = g_app.filteredParamIndices[row];
    g_app.selectedParamIdx = idx;
    const auto& p = g_app.parameters[idx];

    int curSel = 0;
    for (int i = 0; i < (int)p.options.size(); ++i) {
        SendMessageW(g_app.hCustComboVal, CB_ADDSTRING, 0, (LPARAM)p.options[i].label.c_str());
        if (p.options[i].valueHex == p.currentValueHex) curSel = i;
    }
    SendMessageW(g_app.hCustComboVal, CB_SETCURSEL, curSel, 0);

    std::wstring detail = p.name + L" [" + p.category + L"]\r\n" + p.description;
    if (!p.cautionNote.empty()) {
        detail += L"\r\nCAUTION: " + p.cautionNote;
    }
    SetWindowTextW(g_app.hCustDetails, detail.c_str());
}

void PopulateLivePidList() {
    ListView_DeleteAllItems(g_app.hLiveList);
    for (int i = 0; i < (int)g_app.livePids.size(); ++i) {
        const auto& pid = g_app.livePids[i];
        LvSetCell(g_app.hLiveList, i, 0, pid.name);
        LvSetCell(g_app.hLiveList, i, 1, pid.group);
        LvSetCell(g_app.hLiveList, i, 2, Utf8ToWide("0x" + pid.modeHex + " " + pid.pidHex));
        LvSetCell(g_app.hLiveList, i, 3, L"-");
        LvSetCell(g_app.hLiveList, i, 4, pid.unit);
        LvSetCell(g_app.hLiveList, i, 5, L"-");
    }
}

void RefreshLivePidRows() {
    for (int i = 0; i < (int)g_app.livePids.size(); ++i) {
        const auto& pid = g_app.livePids[i];
        const auto& hist = g_app.pidHistory[pid.id];
        if (hist.empty()) continue;

        double latest = hist.back();
        double minV = *std::min_element(hist.begin(), hist.end());
        double maxV = *std::max_element(hist.begin(), hist.end());

        wchar_t valBuf[48], mmBuf[64];
        swprintf_s(valBuf, L"%.*f", pid.decimals, latest);
        swprintf_s(mmBuf, L"%.*f / %.*f", pid.decimals, minV, pid.decimals, maxV);
        ListView_SetItemText(g_app.hLiveList, i, 3, valBuf);
        ListView_SetItemText(g_app.hLiveList, i, 5, mmBuf);
    }
    InvalidateRect(g_app.hLiveGraph, nullptr, FALSE);
}

void PopulateActiveTestsList() {
    ListView_DeleteAllItems(g_app.hActList);
    for (int i = 0; i < (int)g_app.activeTests.size(); ++i) {
        const auto& t = g_app.activeTests[i];
        const EcuModule* ecu = FindEcu(t.ecuId);
        std::wstring stateLabel = Utf8ToWide(t.currentCommandHex);
        for (const auto& s : t.states) {
            if (s.commandByteHex == t.currentCommandHex) {
                stateLabel = s.label;
                break;
            }
        }
        LvSetCell(g_app.hActList, i, 0, t.name);
        LvSetCell(g_app.hActList, i, 1, ecu->shortName);
        LvSetCell(g_app.hActList, i, 2, Utf8ToWide("0x30 " + t.kwpLocalIdHex));
        LvSetCell(g_app.hActList, i, 3, stateLabel);
    }
}

void OnActiveTestSelected(int row) {
    SendMessageW(g_app.hActComboState, CB_RESETCONTENT, 0, 0);
    if (row < 0 || row >= (int)g_app.activeTests.size()) {
        g_app.selectedActiveTestIdx = -1;
        SetWindowTextW(g_app.hActDetails, L"Select an Active Test to command relays, injectors, VVT-i, or U140F solenoids.");
        return;
    }
    g_app.selectedActiveTestIdx = row;
    const auto& t = g_app.activeTests[row];
    int sel = 0;
    for (int i = 0; i < (int)t.states.size(); ++i) {
        SendMessageW(g_app.hActComboState, CB_ADDSTRING, 0, (LPARAM)t.states[i].label.c_str());
        if (t.states[i].commandByteHex == t.currentCommandHex) sel = i;
    }
    SendMessageW(g_app.hActComboState, CB_SETCURSEL, sel, 0);

    std::wstring info = t.name + L" (" + t.safetyCondition + L")\r\n" + t.description + L"\r\nWARNING: " + t.warningText;
    SetWindowTextW(g_app.hActDetails, info.c_str());
}

void PopulateDtcList() {
    ListView_DeleteAllItems(g_app.hDtcList);
    g_app.filteredDbIndices.clear();

    if (!g_app.dtcDbMode) {
        ShowWindow(g_app.hDtcEditSearch, SW_HIDE);
        ShowWindow(g_app.hDtcBtnScan, SW_SHOW);
        ShowWindow(g_app.hDtcBtnClear, SW_SHOW);

        for (int i = 0; i < (int)g_app.activeDtcs.size(); ++i) {
            const auto& d = g_app.activeDtcs[i];
            LvSetCell(g_app.hDtcList, i, 0, Utf8ToWide(d.code));
            LvSetCell(g_app.hDtcList, i, 1, FindEcu(d.ecuId)->shortName);
            LvSetCell(g_app.hDtcList, i, 2, d.status);
            LvSetCell(g_app.hDtcList, i, 3, d.description);
        }
        SetWindowTextW(g_app.hDtcDetails, g_app.activeDtcs.empty()
            ? L"No Diagnostic Trouble Codes stored across scanned ACA20 modules."
            : L"Select a scanned trouble code to view causes and repair steps.");
    } else {
        ShowWindow(g_app.hDtcEditSearch, SW_SHOW);
        ShowWindow(g_app.hDtcBtnScan, SW_HIDE);
        ShowWindow(g_app.hDtcBtnClear, SW_HIDE);

        wchar_t qBuf[128] = {};
        GetWindowTextW(g_app.hDtcEditSearch, qBuf, 128);
        std::wstring q(qBuf);
        std::transform(q.begin(), q.end(), q.begin(), towlower);

        const auto& db = GetDtcDatabase();
        for (int i = 0; i < (int)db.size(); ++i) {
            const auto& entry = db[i];
            if (!q.empty()) {
                std::wstring hay = Utf8ToWide(entry.code) + L" " + entry.title + L" " + entry.system + L" " + entry.symptoms;
                for (const auto& c : entry.causes) hay += L" " + c;
                for (const auto& f : entry.fixes) hay += L" " + f;
                std::transform(hay.begin(), hay.end(), hay.begin(), towlower);
                if (hay.find(q) == std::wstring::npos) continue;
            }
            g_app.filteredDbIndices.push_back(i);
        }

        for (int row = 0; row < (int)g_app.filteredDbIndices.size(); ++row) {
            const auto& e = db[g_app.filteredDbIndices[row]];
            LvSetCell(g_app.hDtcList, row, 0, Utf8ToWide(e.code));
            LvSetCell(g_app.hDtcList, row, 1, e.system);
            LvSetCell(g_app.hDtcList, row, 2, e.severity);
            LvSetCell(g_app.hDtcList, row, 3, e.title);
        }
    }
}

void ShowDtcKnowledgeDetails(const std::string& code) {
    const DtcKnowledgeEntry* kb = FindDtcKnowledge(code);
    if (!kb) {
        SetWindowTextW(g_app.hDtcDetails, L"No extended repair entry found for this code.");
        return;
    }
    std::wstring txt = Utf8ToWide(kb->code) + L" - " + kb->title + L"\r\n";
    txt += L"Module: " + FindEcu(kb->ecuId)->name + L" | Severity: " + kb->severity + L"\r\n\r\n";
    txt += L"SYMPTOMS:\r\n" + kb->symptoms + L"\r\n\r\nCOMMON ACA20 CAUSES:\r\n";
    for (const auto& c : kb->causes) txt += L"  - " + c + L"\r\n";
    txt += L"\r\nDIAGNOSTIC & FIX STEPS:\r\n";
    for (size_t i = 0; i < kb->fixes.size(); ++i) {
        wchar_t num[16];
        swprintf_s(num, L"  %zu. ", i + 1);
        txt += num + kb->fixes[i] + L"\r\n";
    }
    if (!kb->techsuiteAction.empty()) {
        txt += L"\r\nRELATED TOOL: " + kb->techsuiteAction;
    }
    SetWindowTextW(g_app.hDtcDetails, txt.c_str());
}

void AppendBusFrame(const BusFrame& frame) {
    g_app.busFrames.push_front(frame);
    if (g_app.busFrames.size() > 200) g_app.busFrames.pop_back();

    LVITEMW lvi{};
    lvi.mask = LVIF_TEXT;
    lvi.iItem = 0;
    lvi.pszText = const_cast<wchar_t*>(frame.timestamp.c_str());
    ListView_InsertItem(g_app.hBusList, &lvi);
    ListView_SetItemText(g_app.hBusList, 0, 1, const_cast<wchar_t*>(frame.direction.c_str()));
    ListView_SetItemText(g_app.hBusList, 0, 2, const_cast<wchar_t*>(frame.ecuAddress.c_str()));
    ListView_SetItemText(g_app.hBusList, 0, 3, const_cast<wchar_t*>(frame.payloadHex.c_str()));
    ListView_SetItemText(g_app.hBusList, 0, 4, const_cast<wchar_t*>(frame.decoded.c_str()));

    if (ListView_GetItemCount(g_app.hBusList) > 200) {
        ListView_DeleteItem(g_app.hBusList, 200);
    }
}

void ShowCurrentTabControls() {
    int t = g_app.currentTab;
    auto vis = [](HWND h, bool show) { ShowWindow(h, show ? SW_SHOW : SW_HIDE); };

    // Tab 0: Customize
    vis(g_app.hCustFilterEcu, t == 0);
    vis(g_app.hCustList, t == 0);
    vis(g_app.hCustComboVal, t == 0);
    vis(g_app.hCustBtnWrite, t == 0);
    vis(g_app.hCustBtnReadAll, t == 0);
    vis(g_app.hCustBtnDefaults, t == 0);
    vis(g_app.hCustBtnBackup, t == 0);
    vis(g_app.hCustDetails, t == 0);

    // Tab 1: Live Data
    vis(g_app.hLiveList, t == 1);
    vis(g_app.hLiveBtnStream, t == 1);
    vis(g_app.hLiveBtnCsv, t == 1);
    vis(g_app.hLiveGraph, t == 1);

    // Tab 2: Active Tests
    vis(g_app.hActList, t == 2);
    vis(g_app.hActComboState, t == 2);
    vis(g_app.hActBtnExec, t == 2);
    vis(g_app.hActBtnResetAll, t == 2);
    vis(g_app.hActDetails, t == 2);

    // Tab 3: Trouble Codes & DB
    vis(g_app.hDtcBtnModeScan, t == 3);
    vis(g_app.hDtcBtnModeDb, t == 3);
    vis(g_app.hDtcBtnScan, t == 3 && !g_app.dtcDbMode);
    vis(g_app.hDtcBtnClear, t == 3 && !g_app.dtcDbMode);
    vis(g_app.hDtcEditSearch, t == 3 && g_app.dtcDbMode);
    vis(g_app.hDtcList, t == 3);
    vis(g_app.hDtcDetails, t == 3);

    // Tab 4: Bus Monitor
    vis(g_app.hBusComboEcu, t == 4);
    vis(g_app.hBusEditHex, t == 4);
    vis(g_app.hBusBtnSend, t == 4);
    vis(g_app.hBusBtnClear, t == 4);
    vis(g_app.hBusList, t == 4);
}

void LayoutControls(int w, int h) {
    int pad = 12;
    // Top bar
    MoveWindow(g_app.hComboAdapter, pad, 12, 230, 26, TRUE);
    MoveWindow(g_app.hComboTarget, pad + 238, 12, 260, 26, TRUE);
    MoveWindow(g_app.hComboProto, pad + 506, 12, 170, 26, TRUE);
    MoveWindow(g_app.hBtnRefresh, pad + 684, 12, 76, 26, TRUE);
    MoveWindow(g_app.hBtnConnect, pad + 768, 12, 130, 26, TRUE);
    MoveWindow(g_app.hStaticStatus, pad + 908, 16, std::max(120, w - (pad + 920)), 20, TRUE);

    int tabY = 48;
    int tabH = std::max(300, h - tabY - pad);
    int tabW = std::max(600, w - pad * 2);
    MoveWindow(g_app.hTab, pad, tabY, tabW, tabH, TRUE);

    RECT rc{ pad, tabY, pad + tabW, tabY + tabH };
    TabCtrl_AdjustRect(g_app.hTab, FALSE, &rc);
    int cx = rc.left + 8;
    int cy = rc.top + 8;
    int cw = std::max(400, (int)(rc.right - rc.left) - 16);
    int ch = std::max(200, (int)(rc.bottom - rc.top) - 16);

    // Tab 0: Customize
    MoveWindow(g_app.hCustFilterEcu, cx, cy, 220, 26, TRUE);
    MoveWindow(g_app.hCustBtnReadAll, cx + 230, cy, 130, 26, TRUE);
    MoveWindow(g_app.hCustBtnDefaults, cx + 368, cy, 130, 26, TRUE);
    MoveWindow(g_app.hCustBtnBackup, cx + 506, cy, 130, 26, TRUE);
    MoveWindow(g_app.hCustList, cx, cy + 34, cw, std::max(140, ch - 138), TRUE);
    int custBotY = cy + ch - 96;
    MoveWindow(g_app.hCustDetails, cx, custBotY, cw - 360, 94, TRUE);
    MoveWindow(g_app.hCustComboVal, cx + cw - 350, custBotY, 350, 26, TRUE);
    MoveWindow(g_app.hCustBtnWrite, cx + cw - 150, custBotY + 34, 150, 30, TRUE);

    // Tab 1: Live Data
    MoveWindow(g_app.hLiveBtnStream, cx, cy, 130, 26, TRUE);
    MoveWindow(g_app.hLiveBtnCsv, cx + 138, cy, 130, 26, TRUE);
    int graphH = 165;
    MoveWindow(g_app.hLiveGraph, cx, cy + 34, cw, graphH, TRUE);
    MoveWindow(g_app.hLiveList, cx, cy + 42 + graphH, cw, std::max(120, ch - 42 - graphH), TRUE);

    // Tab 2: Active Tests
    MoveWindow(g_app.hActBtnResetAll, cx + cw - 190, cy, 190, 26, TRUE);
    MoveWindow(g_app.hActList, cx, cy + 34, cw, std::max(140, ch - 138), TRUE);
    int actBotY = cy + ch - 96;
    MoveWindow(g_app.hActDetails, cx, actBotY, cw - 360, 94, TRUE);
    MoveWindow(g_app.hActComboState, cx + cw - 350, actBotY, 350, 26, TRUE);
    MoveWindow(g_app.hActBtnExec, cx + cw - 170, actBotY + 34, 170, 30, TRUE);

    // Tab 3: Trouble Codes & Repair Database
    MoveWindow(g_app.hDtcBtnModeScan, cx, cy, 170, 26, TRUE);
    MoveWindow(g_app.hDtcBtnModeDb, cx + 178, cy, 190, 26, TRUE);
    MoveWindow(g_app.hDtcBtnScan, cx + 380, cy, 140, 26, TRUE);
    MoveWindow(g_app.hDtcBtnClear, cx + 528, cy, 150, 26, TRUE);
    MoveWindow(g_app.hDtcEditSearch, cx + 380, cy, std::min(360, cw - 380), 26, TRUE);
    int listW = (int)(cw * 0.54);
    MoveWindow(g_app.hDtcList, cx, cy + 34, listW, ch - 34, TRUE);
    MoveWindow(g_app.hDtcDetails, cx + listW + 10, cy + 34, cw - listW - 10, ch - 34, TRUE);

    // Tab 4: Bus Monitor
    MoveWindow(g_app.hBusComboEcu, cx, cy, 190, 26, TRUE);
    MoveWindow(g_app.hBusEditHex, cx + 198, cy, 240, 26, TRUE);
    MoveWindow(g_app.hBusBtnSend, cx + 446, cy, 90, 26, TRUE);
    MoveWindow(g_app.hBusBtnClear, cx + 544, cy, 90, 26, TRUE);
    MoveWindow(g_app.hBusList, cx, cy + 34, cw, ch - 34, TRUE);
}

LRESULT CALLBACK GraphWndProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
    if (msg == WM_PAINT) {
        PAINTSTRUCT ps{};
        HDC hdc = BeginPaint(hwnd, &ps);
        RECT rc{};
        GetClientRect(hwnd, &rc);

        HBRUSH bg = CreateSolidBrush(RGB(250, 251, 253));
        FillRect(hdc, &rc, bg);
        DeleteObject(bg);

        HPEN gridPen = CreatePen(PS_DOT, 1, RGB(226, 232, 240));
        HPEN oldPen = (HPEN)SelectObject(hdc, gridPen);
        for (int i = 1; i <= 3; ++i) {
            int y = (rc.bottom * i) / 4;
            MoveToEx(hdc, 0, y, nullptr);
            LineTo(hdc, rc.right, y);
        }
        SelectObject(hdc, oldPen);
        DeleteObject(gridPen);

        int legendX = 10;
        SetBkMode(hdc, TRANSPARENT);
        SelectObject(hdc, g_app.hFontMono);

        for (const auto& pidId : g_app.chartedPidIds) {
            const LivePidDefinition* def = nullptr;
            for (const auto& p : g_app.livePids) {
                if (p.id == pidId) { def = &p; break; }
            }
            if (!def) continue;

            HPEN tracePen = CreatePen(PS_SOLID, 2, (COLORREF)def->colorRgb);
            SelectObject(hdc, tracePen);

            const auto& hist = g_app.pidHistory[pidId];
            if (hist.size() >= 2) {
                double range = std::max(1.0, def->maxVal - def->minVal);
                for (size_t idx = 0; idx < hist.size(); ++idx) {
                    int x = (int)((idx * (rc.right - 20)) / 39) + 10;
                    double norm = std::clamp((hist[idx] - def->minVal) / range, 0.0, 1.0);
                    int y = rc.bottom - 14 - (int)(norm * (rc.bottom - 36));
                    if (idx == 0) MoveToEx(hdc, x, y, nullptr);
                    else LineTo(hdc, x, y);
                }
            }

            SetTextColor(hdc, (COLORREF)def->colorRgb);
            wchar_t leg[64];
            if (!hist.empty()) {
                swprintf_s(leg, L"%s: %.*f %s", def->shortName.c_str(), def->decimals, hist.back(), def->unit.c_str());
            } else {
                swprintf_s(leg, L"%s: -", def->shortName.c_str());
            }
            TextOutW(hdc, legendX, 6, leg, (int)wcslen(leg));
            legendX += 180;

            SelectObject(hdc, oldPen);
            DeleteObject(tracePen);
        }

        EndPaint(hwnd, &ps);
        return 0;
    }
    return DefWindowProcW(hwnd, msg, wp, lp);
}

void ExportLiveCsv() {
    wchar_t fileBuf[MAX_PATH] = L"rav4_aca20_datalog.csv";
    OPENFILENAMEW ofn{};
    ofn.lStructSize = sizeof(ofn);
    ofn.hwndOwner = g_app.hwndMain;
    ofn.lpstrFilter = L"CSV Files (*.csv)\0*.csv\0All Files (*.*)\0*.*\0";
    ofn.lpstrFile = fileBuf;
    ofn.nMaxFile = MAX_PATH;
    ofn.Flags = OFN_OVERWRITEPROMPT;
    ofn.lpstrDefExt = L"csv";
    if (!GetSaveFileNameW(&ofn)) return;

    std::ofstream f(fileBuf);
    if (!f.is_open()) return;
    size_t maxSamples = 0;
    for (size_t i = 0; i < g_app.livePids.size(); ++i) {
        if (i > 0) f << ",";
        f << WideToUtf8(g_app.livePids[i].shortName);
        maxSamples = std::max(maxSamples, g_app.pidHistory[g_app.livePids[i].id].size());
    }
    f << "\n";
    for (size_t r = 0; r < maxSamples; ++r) {
        for (size_t i = 0; i < g_app.livePids.size(); ++i) {
            if (i > 0) f << ",";
            const auto& h = g_app.pidHistory[g_app.livePids[i].id];
            if (r < h.size()) f << h[r];
        }
        f << "\n";
    }
}

void ExportCustomizeBackup() {
    wchar_t fileBuf[MAX_PATH] = L"rav4_aca20_ecu_backup.json";
    OPENFILENAMEW ofn{};
    ofn.lStructSize = sizeof(ofn);
    ofn.hwndOwner = g_app.hwndMain;
    ofn.lpstrFilter = L"JSON Files (*.json)\0*.json\0All Files (*.*)\0*.*\0";
    ofn.lpstrFile = fileBuf;
    ofn.nMaxFile = MAX_PATH;
    ofn.Flags = OFN_OVERWRITEPROMPT;
    ofn.lpstrDefExt = L"json";
    if (!GetSaveFileNameW(&ofn)) return;

    std::ofstream f(fileBuf);
    if (!f.is_open()) return;
    f << "{\n  \"vehicle\": \"2004-2005 Toyota RAV4 ACA20 (2AZ-FE / U140F AWD)\",\n  \"values\": {\n";
    for (size_t i = 0; i < g_app.parameters.size(); ++i) {
        const auto& p = g_app.parameters[i];
        f << "    \"" << p.id << "\": \"" << p.currentValueHex << "\"" << (i + 1 < g_app.parameters.size() ? "," : "") << "\n";
    }
    f << "  }\n}\n";
}

void CreateMainControls(HWND hwnd) {
    HINSTANCE hi = g_app.hInst;
    g_app.hFontUi = CreateFontW(-14, 0, 0, 0, FW_NORMAL, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, L"Segoe UI");
    g_app.hFontBold = CreateFontW(-14, 0, 0, 0, FW_SEMIBOLD, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, L"Segoe UI");
    g_app.hFontMono = CreateFontW(-13, 0, 0, 0, FW_NORMAL, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, L"Consolas");

    g_app.hComboAdapter = CreateWindowW(WC_COMBOBOXW, L"", WS_CHILD | WS_VISIBLE | CBS_DROPDOWNLIST, 0, 0, 0, 180, hwnd, (HMENU)IDC_COMBO_ADAPTER, hi, nullptr);
    SendMessageW(g_app.hComboAdapter, CB_ADDSTRING, 0, (LPARAM)L"J2534 MINI-VCI USB (MVCI32.dll)");
    SendMessageW(g_app.hComboAdapter, CB_ADDSTRING, 0, (LPARAM)L"Bluetooth / USB ELM327 (COM Port)");
    SendMessageW(g_app.hComboAdapter, CB_ADDSTRING, 0, (LPARAM)L"ACA20 Bench ECU Emulator");
    SendMessageW(g_app.hComboAdapter, CB_SETCURSEL, 0, 0);

    g_app.hComboTarget = CreateWindowW(WC_COMBOBOXW, L"", WS_CHILD | WS_VISIBLE | CBS_DROPDOWNLIST, 0, 0, 0, 180, hwnd, (HMENU)IDC_COMBO_TARGET, hi, nullptr);

    g_app.hComboProto = CreateWindowW(WC_COMBOBOXW, L"", WS_CHILD | WS_VISIBLE | CBS_DROPDOWNLIST, 0, 0, 0, 180, hwnd, (HMENU)IDC_COMBO_PROTOCOL, hi, nullptr);
    SendMessageW(g_app.hComboProto, CB_ADDSTRING, 0, (LPARAM)L"ISO 9141-2 (10.4k)");
    SendMessageW(g_app.hComboProto, CB_ADDSTRING, 0, (LPARAM)L"KWP2000 5-Baud");
    SendMessageW(g_app.hComboProto, CB_ADDSTRING, 0, (LPARAM)L"KWP2000 Fast Init");
    SendMessageW(g_app.hComboProto, CB_SETCURSEL, 0, 0);

    g_app.hBtnRefresh = CreateWindowW(L"BUTTON", L"Refresh", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 0, 0, 0, 0, hwnd, (HMENU)IDC_BTN_REFRESH_PORTS, hi, nullptr);
    g_app.hBtnConnect = CreateWindowW(L"BUTTON", L"Connect Vehicle", WS_CHILD | WS_VISIBLE | BS_DEFPUSHBUTTON, 0, 0, 0, 0, hwnd, (HMENU)IDC_BTN_CONNECT, hi, nullptr);
    g_app.hStaticStatus = CreateWindowW(L"STATIC", L"", WS_CHILD | WS_VISIBLE | SS_LEFT, 0, 0, 0, 0, hwnd, (HMENU)IDC_STATIC_STATUS, hi, nullptr);

    g_app.hTab = CreateWindowW(WC_TABCONTROLW, L"", WS_CHILD | WS_VISIBLE | WS_CLIPSIBLINGS, 0, 0, 0, 0, hwnd, (HMENU)IDC_MAIN_TAB, hi, nullptr);
    const wchar_t* tabTitles[] = { L"Customize & Resets", L"Live Data (2AZ-FE / U140F)", L"Active Tests", L"Trouble Codes & Repair DB", L"K-Line Bus Monitor" };
    for (int i = 0; i < 5; ++i) {
        TCITEMW tie{};
        tie.mask = TCIF_TEXT;
        tie.pszText = const_cast<wchar_t*>(tabTitles[i]);
        TabCtrl_InsertItem(g_app.hTab, i, &tie);
    }

    // Tab 0: Customize
    g_app.hCustFilterEcu = CreateWindowW(WC_COMBOBOXW, L"", WS_CHILD | CBS_DROPDOWNLIST, 0, 0, 0, 200, hwnd, (HMENU)IDC_CUST_FILTER_ECU, hi, nullptr);
    const wchar_t* ecuFilters[] = { L"All ACA20 Modules", L"Main Body ECU (0x40)", L"Combination Meter (0x60)", L"Engine & ECT (0x10)", L"ABS / VSC (0x28)", L"Immobilizer (0x75)" };
    for (auto f : ecuFilters) SendMessageW(g_app.hCustFilterEcu, CB_ADDSTRING, 0, (LPARAM)f);
    SendMessageW(g_app.hCustFilterEcu, CB_SETCURSEL, 0, 0);

    g_app.hCustBtnReadAll = CreateWindowW(L"BUTTON", L"Read ECU Memory", WS_CHILD | BS_PUSHBUTTON, 0, 0, 0, 0, hwnd, (HMENU)IDC_CUST_BTN_READALL, hi, nullptr);
    g_app.hCustBtnDefaults = CreateWindowW(L"BUTTON", L"Factory Defaults", WS_CHILD | BS_PUSHBUTTON, 0, 0, 0, 0, hwnd, (HMENU)IDC_CUST_BTN_DEFAULTS, hi, nullptr);
    g_app.hCustBtnBackup = CreateWindowW(L"BUTTON", L"Backup JSON", WS_CHILD | BS_PUSHBUTTON, 0, 0, 0, 0, hwnd, (HMENU)IDC_CUST_BTN_BACKUP, hi, nullptr);
    g_app.hCustList = CreateWindowExW(WS_EX_CLIENTEDGE, WC_LISTVIEWW, L"", WS_CHILD | LVS_REPORT | LVS_SINGLESEL | LVS_SHOWSELALWAYS, 0, 0, 0, 0, hwnd, (HMENU)IDC_CUST_LIST, hi, nullptr);
    ListView_SetExtendedListViewStyle(g_app.hCustList, LVS_EX_FULLROWSELECT | LVS_EX_GRIDLINES);
    LvAddColumn(g_app.hCustList, 0, L"Parameter", 330);
    LvAddColumn(g_app.hCustList, 1, L"ECU", 150);
    LvAddColumn(g_app.hCustList, 2, L"KWP DID", 110);
    LvAddColumn(g_app.hCustList, 3, L"Current Value", 320);
    LvAddColumn(g_app.hCustList, 4, L"State", 100);

    g_app.hCustComboVal = CreateWindowW(WC_COMBOBOXW, L"", WS_CHILD | CBS_DROPDOWNLIST, 0, 0, 0, 180, hwnd, (HMENU)IDC_CUST_COMBO_VAL, hi, nullptr);
    g_app.hCustBtnWrite = CreateWindowW(L"BUTTON", L"Write to ECU", WS_CHILD | BS_PUSHBUTTON, 0, 0, 0, 0, hwnd, (HMENU)IDC_CUST_BTN_WRITE, hi, nullptr);
    g_app.hCustDetails = CreateWindowExW(WS_EX_CLIENTEDGE, L"EDIT", L"", WS_CHILD | ES_MULTILINE | ES_READONLY | WS_VSCROLL, 0, 0, 0, 0, hwnd, (HMENU)IDC_CUST_DETAILS, hi, nullptr);

    // Tab 1: Live Data
    WNDCLASSW gwc{};
    gwc.lpfnWndProc = GraphWndProc;
    gwc.hInstance = hi;
    gwc.lpszClassName = L"XA20LiveGraph";
    RegisterClassW(&gwc);

    g_app.hLiveBtnStream = CreateWindowW(L"BUTTON", L"Pause Stream", WS_CHILD | BS_PUSHBUTTON, 0, 0, 0, 0, hwnd, (HMENU)IDC_LIVE_BTN_STREAM, hi, nullptr);
    g_app.hLiveBtnCsv = CreateWindowW(L"BUTTON", L"Export CSV", WS_CHILD | BS_PUSHBUTTON, 0, 0, 0, 0, hwnd, (HMENU)IDC_LIVE_BTN_CSV, hi, nullptr);
    g_app.hLiveGraph = CreateWindowExW(WS_EX_CLIENTEDGE, L"XA20LiveGraph", L"", WS_CHILD, 0, 0, 0, 0, hwnd, (HMENU)IDC_LIVE_GRAPH, hi, nullptr);
    g_app.hLiveList = CreateWindowExW(WS_EX_CLIENTEDGE, WC_LISTVIEWW, L"", WS_CHILD | LVS_REPORT | LVS_SINGLESEL, 0, 0, 0, 0, hwnd, (HMENU)IDC_LIVE_LIST, hi, nullptr);
    ListView_SetExtendedListViewStyle(g_app.hLiveList, LVS_EX_FULLROWSELECT | LVS_EX_GRIDLINES);
    LvAddColumn(g_app.hLiveList, 0, L"Sensor / PID", 320);
    LvAddColumn(g_app.hLiveList, 1, L"Subsystem", 160);
    LvAddColumn(g_app.hLiveList, 2, L"Mode/PID", 110);
    LvAddColumn(g_app.hLiveList, 3, L"Live Value", 120, LVCFMT_RIGHT);
    LvAddColumn(g_app.hLiveList, 4, L"Unit", 80);
    LvAddColumn(g_app.hLiveList, 5, L"Min / Max", 160, LVCFMT_RIGHT);

    // Tab 2: Active Tests
    g_app.hActBtnResetAll = CreateWindowW(L"BUTTON", L"Release All Overrides", WS_CHILD | BS_PUSHBUTTON, 0, 0, 0, 0, hwnd, (HMENU)IDC_ACT_BTN_RESETALL, hi, nullptr);
    g_app.hActList = CreateWindowExW(WS_EX_CLIENTEDGE, WC_LISTVIEWW, L"", WS_CHILD | LVS_REPORT | LVS_SINGLESEL | LVS_SHOWSELALWAYS, 0, 0, 0, 0, hwnd, (HMENU)IDC_ACT_LIST, hi, nullptr);
    ListView_SetExtendedListViewStyle(g_app.hActList, LVS_EX_FULLROWSELECT | LVS_EX_GRIDLINES);
    LvAddColumn(g_app.hActList, 0, L"Active Test", 380);
    LvAddColumn(g_app.hActList, 1, L"Module", 170);
    LvAddColumn(g_app.hActList, 2, L"KWP 0x30", 110);
    LvAddColumn(g_app.hActList, 3, L"Current Command State", 300);

    g_app.hActComboState = CreateWindowW(WC_COMBOBOXW, L"", WS_CHILD | CBS_DROPDOWNLIST, 0, 0, 0, 180, hwnd, (HMENU)IDC_ACT_COMBO_STATE, hi, nullptr);
    g_app.hActBtnExec = CreateWindowW(L"BUTTON", L"Command Actuator", WS_CHILD | BS_PUSHBUTTON, 0, 0, 0, 0, hwnd, (HMENU)IDC_ACT_BTN_EXEC, hi, nullptr);
    g_app.hActDetails = CreateWindowExW(WS_EX_CLIENTEDGE, L"EDIT", L"", WS_CHILD | ES_MULTILINE | ES_READONLY | WS_VSCROLL, 0, 0, 0, 0, hwnd, (HMENU)IDC_ACT_DETAILS, hi, nullptr);

    // Tab 3: DTC & Repair Database
    g_app.hDtcBtnModeScan = CreateWindowW(L"BUTTON", L"Active Vehicle Scan", WS_CHILD | BS_PUSHBUTTON, 0, 0, 0, 0, hwnd, (HMENU)IDC_DTC_BTN_MODE_SCAN, hi, nullptr);
    g_app.hDtcBtnModeDb = CreateWindowW(L"BUTTON", L"Trouble Code Database", WS_CHILD | BS_PUSHBUTTON, 0, 0, 0, 0, hwnd, (HMENU)IDC_DTC_BTN_MODE_DB, hi, nullptr);
    g_app.hDtcBtnScan = CreateWindowW(L"BUTTON", L"Re-Scan Modules", WS_CHILD | BS_PUSHBUTTON, 0, 0, 0, 0, hwnd, (HMENU)IDC_DTC_BTN_SCAN, hi, nullptr);
    g_app.hDtcBtnClear = CreateWindowW(L"BUTTON", L"Clear DTCs (Mode 04)", WS_CHILD | BS_PUSHBUTTON, 0, 0, 0, 0, hwnd, (HMENU)IDC_DTC_BTN_CLEAR, hi, nullptr);
    g_app.hDtcEditSearch = CreateWindowExW(WS_EX_CLIENTEDGE, L"EDIT", L"", WS_CHILD | ES_AUTOHSCROLL, 0, 0, 0, 0, hwnd, (HMENU)IDC_DTC_EDIT_SEARCH, hi, nullptr);
    SendMessageW(g_app.hDtcEditSearch, EM_SETCUEBANNER, TRUE, (LPARAM)L"Search code (e.g. P0750), cause, or fix...");

    g_app.hDtcList = CreateWindowExW(WS_EX_CLIENTEDGE, WC_LISTVIEWW, L"", WS_CHILD | LVS_REPORT | LVS_SINGLESEL | LVS_SHOWSELALWAYS, 0, 0, 0, 0, hwnd, (HMENU)IDC_DTC_LIST, hi, nullptr);
    ListView_SetExtendedListViewStyle(g_app.hDtcList, LVS_EX_FULLROWSELECT | LVS_EX_GRIDLINES);
    LvAddColumn(g_app.hDtcList, 0, L"Code", 75);
    LvAddColumn(g_app.hDtcList, 1, L"System / Module", 160);
    LvAddColumn(g_app.hDtcList, 2, L"State / Sev", 90);
    LvAddColumn(g_app.hDtcList, 3, L"Description", 290);

    g_app.hDtcDetails = CreateWindowExW(WS_EX_CLIENTEDGE, L"EDIT", L"", WS_CHILD | ES_MULTILINE | ES_READONLY | WS_VSCROLL, 0, 0, 0, 0, hwnd, (HMENU)IDC_DTC_DETAILS, hi, nullptr);

    // Tab 4: Bus Monitor
    g_app.hBusComboEcu = CreateWindowW(WC_COMBOBOXW, L"", WS_CHILD | CBS_DROPDOWNLIST, 0, 0, 0, 180, hwnd, (HMENU)IDC_BUS_COMBO_ECU, hi, nullptr);
    for (const auto& e : GetRav4Ecus()) {
        std::wstring lbl = L"0x" + Utf8ToWide(e.addressHex) + L" - " + e.shortName;
        SendMessageW(g_app.hBusComboEcu, CB_ADDSTRING, 0, (LPARAM)lbl.c_str());
    }
    SendMessageW(g_app.hBusComboEcu, CB_SETCURSEL, 0, 0);

    g_app.hBusEditHex = CreateWindowExW(WS_EX_CLIENTEDGE, L"EDIT", L"01 0C", WS_CHILD | ES_AUTOHSCROLL, 0, 0, 0, 0, hwnd, (HMENU)IDC_BUS_EDIT_HEX, hi, nullptr);
    g_app.hBusBtnSend = CreateWindowW(L"BUTTON", L"Send Hex", WS_CHILD | BS_PUSHBUTTON, 0, 0, 0, 0, hwnd, (HMENU)IDC_BUS_BTN_SEND, hi, nullptr);
    g_app.hBusBtnClear = CreateWindowW(L"BUTTON", L"Clear Log", WS_CHILD | BS_PUSHBUTTON, 0, 0, 0, 0, hwnd, (HMENU)IDC_BUS_BTN_CLEAR, hi, nullptr);

    g_app.hBusList = CreateWindowExW(WS_EX_CLIENTEDGE, WC_LISTVIEWW, L"", WS_CHILD | LVS_REPORT, 0, 0, 0, 0, hwnd, (HMENU)IDC_BUS_LIST, hi, nullptr);
    ListView_SetExtendedListViewStyle(g_app.hBusList, LVS_EX_FULLROWSELECT | LVS_EX_GRIDLINES);
    LvAddColumn(g_app.hBusList, 0, L"Time", 110);
    LvAddColumn(g_app.hBusList, 1, L"Dir", 55);
    LvAddColumn(g_app.hBusList, 2, L"ECU", 75);
    LvAddColumn(g_app.hBusList, 3, L"ISO 9141-2 / KWP2000 Hex", 270);
    LvAddColumn(g_app.hBusList, 4, L"Decoded Message", 450);

    HWND allCtrls[] = {
        g_app.hComboAdapter, g_app.hComboTarget, g_app.hComboProto, g_app.hBtnRefresh, g_app.hBtnConnect, g_app.hStaticStatus, g_app.hTab,
        g_app.hCustFilterEcu, g_app.hCustList, g_app.hCustComboVal, g_app.hCustBtnWrite, g_app.hCustBtnReadAll, g_app.hCustBtnDefaults, g_app.hCustBtnBackup, g_app.hCustDetails,
        g_app.hLiveList, g_app.hLiveBtnStream, g_app.hLiveBtnCsv,
        g_app.hActList, g_app.hActComboState, g_app.hActBtnExec, g_app.hActBtnResetAll, g_app.hActDetails,
        g_app.hDtcBtnModeScan, g_app.hDtcBtnModeDb, g_app.hDtcBtnScan, g_app.hDtcBtnClear, g_app.hDtcEditSearch, g_app.hDtcList, g_app.hDtcDetails,
        g_app.hBusComboEcu, g_app.hBusBtnSend, g_app.hBusBtnClear, g_app.hBusList
    };
    for (HWND h : allCtrls) SetCtrlFont(h, g_app.hFontUi);
    SetCtrlFont(g_app.hBusEditHex, g_app.hFontMono);
}

void HandleConnectClick() {
    if (g_app.transport.IsConnected()) {
        KillTimer(g_app.hwndMain, TIMER_LIVE_POLL);
        g_app.transport.Disconnect();
        UpdateConnectionUi();
        return;
    }

    int adapterIdx = (int)SendMessageW(g_app.hComboAdapter, CB_GETCURSEL, 0, 0);
    int targetIdx = (int)SendMessageW(g_app.hComboTarget, CB_GETCURSEL, 0, 0);
    int protoIdx = (int)SendMessageW(g_app.hComboProto, CB_GETCURSEL, 0, 0);

    AdapterMode mode = (adapterIdx == 0) ? AdapterMode::J2534MiniVci
                     : (adapterIdx == 1) ? AdapterMode::SerialElm327 : AdapterMode::Simulator;
    ProtocolType proto = (protoIdx == 0) ? ProtocolType::Iso9141_2
                       : (protoIdx == 1) ? ProtocolType::Iso14230_5Baud : ProtocolType::Iso14230_Fast;

    std::wstring target;
    if (mode == AdapterMode::J2534MiniVci && targetIdx >= 0 && targetIdx < (int)g_app.discoveredJ2534.size()) {
        target = g_app.discoveredJ2534[targetIdx].dllPath;
    } else if (mode == AdapterMode::SerialElm327 && targetIdx >= 0 && targetIdx < (int)g_app.discoveredPorts.size()) {
        target = g_app.discoveredPorts[targetIdx].portName;
    }

    std::wstring err;
    if (!g_app.transport.Connect(mode, proto, target, 38400, err)) {
        MessageBoxW(g_app.hwndMain, err.c_str(), L"XA20 TechSuite Connection Error", MB_ICONERROR | MB_OK);
        return;
    }
    UpdateConnectionUi();
    SetTimer(g_app.hwndMain, TIMER_LIVE_POLL, 900, nullptr);
}

LRESULT CALLBACK MainWndProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
    switch (msg) {
    case WM_CREATE: {
        g_app.hwndMain = hwnd;
        g_app.parameters = CreateInitialCustomizeParameters();
        g_app.livePids = GetRav4LivePids();
        g_app.activeTests = CreateInitialActiveTests();
        g_app.activeDtcs = CreateInitialSimDtcs();

        g_app.transport.SetFrameCallback([](const BusFrame& frame) {
            AppendBusFrame(frame);
        });

        CreateMainControls(hwnd);
        RefreshTargetDropdown();
        PopulateCustomizeList();
        PopulateLivePidList();
        PopulateActiveTestsList();
        PopulateDtcList();
        UpdateConnectionUi();
        ShowCurrentTabControls();
        return 0;
    }

    case WM_SIZE:
        LayoutControls(LOWORD(lp), HIWORD(lp));
        return 0;

    case WM_TIMER:
        if (wp == TIMER_LIVE_POLL && g_app.transport.IsConnected() && g_app.liveStreaming && g_app.currentTab == 1) {
            for (const auto& pid : g_app.livePids) {
                auto bytes = g_app.transport.ReadPidBytes(pid.ecuId, pid.modeHex, pid.pidHex);
                if (!bytes.empty()) {
                    double val = pid.parseHex(bytes);
                    auto& hist = g_app.pidHistory[pid.id];
                    hist.push_back(val);
                    if (hist.size() > 40) hist.pop_front();
                }
            }
            RefreshLivePidRows();
        }
        return 0;

    case WM_NOTIFY: {
        LPNMHDR nm = (LPNMHDR)lp;
        if (nm->idFrom == IDC_MAIN_TAB && nm->code == TCN_SELCHANGE) {
            g_app.currentTab = TabCtrl_GetCurSel(g_app.hTab);
            ShowCurrentTabControls();
        } else if (nm->idFrom == IDC_CUST_LIST && nm->code == LVN_ITEMCHANGED) {
            auto* lvn = (LPNMLISTVIEW)lp;
            if (lvn->uNewState & LVIS_SELECTED) OnCustomizeRowSelected(lvn->iItem);
        } else if (nm->idFrom == IDC_ACT_LIST && nm->code == LVN_ITEMCHANGED) {
            auto* lvn = (LPNMLISTVIEW)lp;
            if (lvn->uNewState & LVIS_SELECTED) OnActiveTestSelected(lvn->iItem);
        } else if (nm->idFrom == IDC_DTC_LIST && nm->code == LVN_ITEMCHANGED) {
            auto* lvn = (LPNMLISTVIEW)lp;
            if (lvn->uNewState & LVIS_SELECTED) {
                if (!g_app.dtcDbMode && lvn->iItem < (int)g_app.activeDtcs.size()) {
                    ShowDtcKnowledgeDetails(g_app.activeDtcs[lvn->iItem].code);
                } else if (g_app.dtcDbMode && lvn->iItem < (int)g_app.filteredDbIndices.size()) {
                    ShowDtcKnowledgeDetails(GetDtcDatabase()[g_app.filteredDbIndices[lvn->iItem]].code);
                }
            }
        }
        return 0;
    }

    case WM_COMMAND: {
        int id = LOWORD(wp);
        int code = HIWORD(wp);

        if (id == IDC_COMBO_ADAPTER && code == CBN_SELCHANGE) {
            RefreshTargetDropdown();
        } else if (id == IDC_BTN_REFRESH_PORTS) {
            RefreshTargetDropdown();
        } else if (id == IDC_BTN_CONNECT) {
            HandleConnectClick();
        } else if (id == IDC_CUST_FILTER_ECU && code == CBN_SELCHANGE) {
            PopulateCustomizeList();
        } else if (id == IDC_CUST_BTN_READALL) {
            for (auto& p : g_app.parameters) {
                p.currentValueHex = g_app.transport.ReadCustomizeParameter(p.ecuId, p.localIdHex, p.currentValueHex);
            }
            PopulateCustomizeList();
            MessageBoxW(hwnd, L"Refreshed all ACA20 customize parameters from ECU memory.", L"Read Complete", MB_ICONINFORMATION);
        } else if (id == IDC_CUST_BTN_WRITE) {
            if (g_app.selectedParamIdx >= 0) {
                auto& p = g_app.parameters[g_app.selectedParamIdx];
                int sel = (int)SendMessageW(g_app.hCustComboVal, CB_GETCURSEL, 0, 0);
                if (sel >= 0 && sel < (int)p.options.size()) {
                    std::wstring err;
                    if (g_app.transport.WriteCustomizeParameter(p.ecuId, p.kwpServiceWrite, p.localIdHex, p.options[sel].valueHex, p.name, err)) {
                        p.currentValueHex = p.isUtility ? "00" : p.options[sel].valueHex;
                        PopulateCustomizeList();
                        MessageBoxW(hwnd, L"ECU parameter write confirmed.", L"Success", MB_ICONINFORMATION);
                    } else {
                        MessageBoxW(hwnd, err.c_str(), L"ECU Write Failed", MB_ICONERROR);
                    }
                }
            }
        } else if (id == IDC_CUST_BTN_DEFAULTS) {
            if (MessageBoxW(hwnd, L"Restore all Body & Cluster parameters to factory defaults?", L"Confirm Defaults", MB_YESNO | MB_ICONQUESTION) == IDYES) {
                std::wstring err;
                for (auto& p : g_app.parameters) {
                    if (!p.isUtility && p.currentValueHex != p.defaultValueHex) {
                        g_app.transport.WriteCustomizeParameter(p.ecuId, p.kwpServiceWrite, p.localIdHex, p.defaultValueHex, p.name, err);
                    }
                    p.currentValueHex = p.defaultValueHex;
                }
                PopulateCustomizeList();
            }
        } else if (id == IDC_CUST_BTN_BACKUP) {
            ExportCustomizeBackup();
        } else if (id == IDC_LIVE_BTN_STREAM) {
            g_app.liveStreaming = !g_app.liveStreaming;
            SetWindowTextW(g_app.hLiveBtnStream, g_app.liveStreaming ? L"Pause Stream" : L"Resume Stream");
        } else if (id == IDC_LIVE_BTN_CSV) {
            ExportLiveCsv();
        } else if (id == IDC_ACT_BTN_EXEC) {
            if (g_app.selectedActiveTestIdx >= 0) {
                auto& t = g_app.activeTests[g_app.selectedActiveTestIdx];
                int sel = (int)SendMessageW(g_app.hActComboState, CB_GETCURSEL, 0, 0);
                if (sel >= 0 && sel < (int)t.states.size()) {
                    std::wstring err;
                    if (g_app.transport.RunActiveTest(t.ecuId, t.kwpLocalIdHex, t.states[sel].commandByteHex, t.name, err)) {
                        t.currentCommandHex = t.states[sel].commandByteHex;
                        PopulateActiveTestsList();
                    } else {
                        MessageBoxW(hwnd, err.c_str(), L"Active Test Error", MB_ICONERROR);
                    }
                }
            }
        } else if (id == IDC_ACT_BTN_RESETALL) {
            std::wstring err;
            for (auto& t : g_app.activeTests) {
                if (t.currentCommandHex != "00") {
                    g_app.transport.RunActiveTest(t.ecuId, t.kwpLocalIdHex, "00", t.name, err);
                    t.currentCommandHex = "00";
                }
            }
            PopulateActiveTestsList();
        } else if (id == IDC_DTC_BTN_MODE_SCAN) {
            g_app.dtcDbMode = false;
            PopulateDtcList();
        } else if (id == IDC_DTC_BTN_MODE_DB) {
            g_app.dtcDbMode = true;
            PopulateDtcList();
        } else if (id == IDC_DTC_BTN_SCAN) {
            g_app.transport.SendRawCommand(EcuId::ECM_ECT, "03");
            g_app.transport.SendRawCommand(EcuId::ABS_VSC, "18 00 FF 00");
            g_app.transport.SendRawCommand(EcuId::BODY, "18 00 FF 00");
            PopulateDtcList();
        } else if (id == IDC_DTC_BTN_CLEAR) {
            if (MessageBoxW(hwnd, L"Clear stored DTCs and reset MIL / readiness monitors?", L"Clear DTCs (Mode 04)", MB_YESNO | MB_ICONWARNING) == IDYES) {
                g_app.transport.ClearAllDtcs();
                g_app.activeDtcs.clear();
                PopulateDtcList();
            }
        } else if (id == IDC_DTC_EDIT_SEARCH && code == EN_CHANGE) {
            if (g_app.dtcDbMode) PopulateDtcList();
        } else if (id == IDC_BUS_BTN_SEND) {
            int ecuIdx = (int)SendMessageW(g_app.hBusComboEcu, CB_GETCURSEL, 0, 0);
            const auto& ecus = GetRav4Ecus();
            EcuId ecuId = (ecuIdx >= 0 && ecuIdx < (int)ecus.size()) ? ecus[ecuIdx].id : EcuId::ECM_ECT;
            wchar_t hexBuf[256] = {};
            GetWindowTextW(g_app.hBusEditHex, hexBuf, 256);
            g_app.transport.SendRawCommand(ecuId, WideToUtf8(hexBuf));
        } else if (id == IDC_BUS_BTN_CLEAR) {
            g_app.busFrames.clear();
            ListView_DeleteAllItems(g_app.hBusList);
        }
        return 0;
    }

    case WM_DESTROY:
        KillTimer(hwnd, TIMER_LIVE_POLL);
        g_app.transport.Disconnect();
        DeleteObject(g_app.hFontUi);
        DeleteObject(g_app.hFontBold);
        DeleteObject(g_app.hFontMono);
        PostQuitMessage(0);
        return 0;
    }
    return DefWindowProcW(hwnd, msg, wp, lp);
}

} // namespace

int WINAPI wWinMain(HINSTANCE hInstance, HINSTANCE, PWSTR, int nCmdShow) {
    g_app.hInst = hInstance;

    INITCOMMONCONTROLSEX icex{};
    icex.dwSize = sizeof(icex);
    icex.dwICC = ICC_LISTVIEW_CLASSES | ICC_TAB_CLASSES | ICC_STANDARD_CLASSES;
    InitCommonControlsEx(&icex);

    WNDCLASSEXW wc{};
    wc.cbSize = sizeof(wc);
    wc.style = CS_HREDRAW | CS_VREDRAW;
    wc.lpfnWndProc = MainWndProc;
    wc.hInstance = hInstance;
    wc.hCursor = LoadCursor(nullptr, IDC_ARROW);
    wc.hbrBackground = (HBRUSH)(COLOR_WINDOW);
    wc.lpszClassName = L"XA20TechSuiteMainWnd";
    RegisterClassExW(&wc);

    HWND hwnd = CreateWindowExW(
        0,
        L"XA20TechSuiteMainWnd",
        L"XA20 TechSuite (C++ Win32) - 2004-2005 Toyota RAV4 ACA20 (2AZ-FE / U140F AWD)",
        WS_OVERLAPPEDWINDOW,
        CW_USEDEFAULT, CW_USEDEFAULT, 1240, 780,
        nullptr, nullptr, hInstance, nullptr
    );

    if (!hwnd) return 1;
    ShowWindow(hwnd, nCmdShow);
    UpdateWindow(hwnd);

    MSG msg{};
    while (GetMessageW(&msg, nullptr, 0, 0)) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }
    return (int)msg.wParam;
}
