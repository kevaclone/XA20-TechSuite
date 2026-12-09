#include "ObdTransport.h"
#include "Rav4Database.h"

#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <sstream>

namespace xa20 {

// SAE J2534-1 Constants & Structures
namespace j2534 {
    constexpr unsigned long ISO9141 = 0x03;
    constexpr unsigned long ISO14230 = 0x04;
    constexpr unsigned long SET_CONFIG = 0x02;
    constexpr unsigned long FIVE_BAUD_INIT = 0x04;
    constexpr unsigned long FAST_INIT = 0x05;
    constexpr unsigned long CLEAR_RX_BUFFER = 0x08;
    constexpr unsigned long P1_MAX = 0x07;
    constexpr unsigned long P3_MIN = 0x0A;

    #pragma pack(push, 1)
    struct SConfig {
        unsigned long Parameter;
        unsigned long Value;
    };
    struct SConfigList {
        unsigned long NumOfParams;
        SConfig* ConfigPtr;
    };
    struct SByteArray {
        unsigned long NumOfBytes;
        unsigned char* BytePtr;
    };
    struct PassThruMsg {
        unsigned long ProtocolID;
        unsigned long RxStatus;
        unsigned long TxFlags;
        unsigned long Timestamp;
        unsigned long DataSize;
        unsigned long ExtraDataIndex;
        unsigned char Data[4128];
    };
    #pragma pack(pop)

    using FnPassThruOpen = long(__stdcall*)(void*, unsigned long*);
    using FnPassThruClose = long(__stdcall*)(unsigned long);
    using FnPassThruConnect = long(__stdcall*)(unsigned long, unsigned long, unsigned long, unsigned long, unsigned long*);
    using FnPassThruDisconnect = long(__stdcall*)(unsigned long);
    using FnPassThruReadMsgs = long(__stdcall*)(unsigned long, PassThruMsg*, unsigned long*, unsigned long);
    using FnPassThruWriteMsgs = long(__stdcall*)(unsigned long, PassThruMsg*, unsigned long*, unsigned long);
    using FnPassThruIoctl = long(__stdcall*)(unsigned long, unsigned long, void*, void*);
    using FnPassThruReadVersion = long(__stdcall*)(unsigned long, char*, char*, char*);
}

ObdTransport::ObdTransport() = default;

ObdTransport::~ObdTransport() {
    Disconnect();
}

std::wstring ObdTransport::ToWide(const std::string& s) {
    if (s.empty()) return L"";
    int n = MultiByteToWideChar(CP_UTF8, 0, s.c_str(), (int)s.size(), nullptr, 0);
    std::wstring out(n, L'\0');
    MultiByteToWideChar(CP_UTF8, 0, s.c_str(), (int)s.size(), &out[0], n);
    return out;
}

void ObdTransport::EmitFrame(const std::wstring& dir, const std::wstring& ecu, const std::wstring& payload, const std::wstring& decoded) {
    if (!frameCallback_) return;
    SYSTEMTIME st{};
    GetLocalTime(&st);
    wchar_t buf[32];
    swprintf_s(buf, L"%02d:%02d:%02d.%03d", st.wHour, st.wMinute, st.wSecond, st.wMilliseconds);
    frameCallback_(BusFrame{ buf, dir, ecu, payload, decoded });
}

std::vector<J2534DeviceInfo> ObdTransport::DiscoverJ2534Devices() {
    std::vector<J2534DeviceInfo> results;
    const wchar_t* regPaths[] = {
        L"SOFTWARE\\WOW6432Node\\PassThruSupport.04.04",
        L"SOFTWARE\\PassThruSupport.04.04"
    };

    for (const wchar_t* basePath : regPaths) {
        HKEY hBase = nullptr;
        if (RegOpenKeyExW(HKEY_LOCAL_MACHINE, basePath, 0, KEY_READ, &hBase) != ERROR_SUCCESS) {
            continue;
        }
        wchar_t subName[256];
        DWORD idx = 0;
        while (true) {
            DWORD subLen = 256;
            if (RegEnumKeyExW(hBase, idx++, subName, &subLen, nullptr, nullptr, nullptr, nullptr) != ERROR_SUCCESS) {
                break;
            }
            HKEY hSub = nullptr;
            if (RegOpenKeyExW(hBase, subName, 0, KEY_READ, &hSub) == ERROR_SUCCESS) {
                wchar_t dllBuf[MAX_PATH] = {};
                wchar_t nameBuf[256] = {};
                DWORD dllSize = sizeof(dllBuf);
                DWORD nameSize = sizeof(nameBuf);
                if (RegQueryValueExW(hSub, L"FunctionLibrary", nullptr, nullptr, (LPBYTE)dllBuf, &dllSize) == ERROR_SUCCESS) {
                    if (GetFileAttributesW(dllBuf) != INVALID_FILE_ATTRIBUTES) {
                        if (RegQueryValueExW(hSub, L"Name", nullptr, nullptr, (LPBYTE)nameBuf, &nameSize) != ERROR_SUCCESS) {
                            wcscpy_s(nameBuf, subName);
                        }
                        results.push_back({ nameBuf, dllBuf });
                    }
                }
                RegCloseKey(hSub);
            }
        }
        RegCloseKey(hBase);
    }

    // Standard XHorse MVCI default path fallback
    const wchar_t* defaultMvci = L"C:\\Program Files (x86)\\XHorse Electronics\\MVCI Driver for TOYOTA TIS\\MVCI32.dll";
    if (GetFileAttributesW(defaultMvci) != INVALID_FILE_ATTRIBUTES) {
        bool exists = false;
        for (const auto& r : results) {
            if (_wcsicmp(r.dllPath.c_str(), defaultMvci) == 0) {
                exists = true;
                break;
            }
        }
        if (!exists) {
            results.insert(results.begin(), { L"XHorse MVCI MINI-VCI (MVCI32.dll)", defaultMvci });
        }
    }
    return results;
}

std::vector<SerialPortInfo> ObdTransport::DiscoverComPorts() {
    std::vector<SerialPortInfo> ports;
    HKEY hKey = nullptr;
    if (RegOpenKeyExW(HKEY_LOCAL_MACHINE, L"HARDWARE\\DEVICEMAP\\SERIALCOMM", 0, KEY_READ, &hKey) == ERROR_SUCCESS) {
        wchar_t valName[256];
        wchar_t data[128];
        DWORD idx = 0;
        while (true) {
            DWORD valLen = 256;
            DWORD dataSize = sizeof(data);
            DWORD type = 0;
            if (RegEnumValueW(hKey, idx++, valName, &valLen, nullptr, &type, (LPBYTE)data, &dataSize) != ERROR_SUCCESS) {
                break;
            }
            if (type == REG_SZ) {
                std::wstring port(data);
                std::wstring dev(valName);
                std::wstring hint = port + L" (" + dev + L")";
                ports.push_back({ port, hint });
            }
        }
        RegCloseKey(hKey);
    }
    std::sort(ports.begin(), ports.end(), [](const SerialPortInfo& a, const SerialPortInfo& b) {
        return a.portName < b.portName;
    });
    return ports;
}

bool ObdTransport::Connect(AdapterMode mode, ProtocolType protocol, const std::wstring& target, int baudRate, std::wstring& outError) {
    Disconnect();
    mode_ = mode;
    protocol_ = protocol;

    if (mode == AdapterMode::Simulator) {
        connected_ = true;
        deviceName_ = L"ACA20 Bench ECU Emulator (2AZ-FE + U140F)";
        firmware_ = L"SIM-KWP2000 v1.5";
        EmitFrame(L"INFO", L"BUS", L"55 08 08", L"5-Baud Init OK (0x33) - Sync 0x55 - Keywords 08 08 (ISO 9141-2 10.4 kbps)");
        return true;
    }

    if (mode == AdapterMode::J2534MiniVci) {
        return OpenJ2534(target, protocol, outError);
    }

    return OpenSerialElm(target, baudRate, protocol, outError);
}

void ObdTransport::Disconnect() {
    if (j2534Module_) {
        auto fnDisconnect = (j2534::FnPassThruDisconnect)GetProcAddress(j2534Module_, "PassThruDisconnect");
        auto fnClose = (j2534::FnPassThruClose)GetProcAddress(j2534Module_, "PassThruClose");
        if (fnDisconnect && j2534ChannelId_) fnDisconnect(j2534ChannelId_);
        if (fnClose && j2534DeviceId_) fnClose(j2534DeviceId_);
        FreeLibrary(j2534Module_);
        j2534Module_ = nullptr;
        j2534DeviceId_ = 0;
        j2534ChannelId_ = 0;
        j2534ActiveInitAddr_.clear();
    }
    if (comHandle_ != INVALID_HANDLE_VALUE) {
        CloseHandle(comHandle_);
        comHandle_ = INVALID_HANDLE_VALUE;
        lastElmHeader_.clear();
    }
    if (connected_) {
        EmitFrame(L"INFO", L"BUS", L"CLOSE", L"Diagnostic link closed.");
    }
    connected_ = false;
    deviceName_ = L"Not Connected";
    firmware_ = L"-";
}

bool ObdTransport::OpenJ2534(const std::wstring& dllPath, ProtocolType proto, std::wstring& outError) {
    std::wstring resolved = dllPath;
    if (resolved.empty()) {
        auto list = DiscoverJ2534Devices();
        if (list.empty()) {
            outError = L"No J2534 PassThru DLL found in Windows Registry. Install XHorse MVCI Driver for TOYOTA TIS (32-bit MVCI32.dll).";
            return false;
        }
        resolved = list[0].dllPath;
        deviceName_ = list[0].name;
    } else {
        deviceName_ = L"J2534 MINI-VCI";
    }

    j2534Module_ = LoadLibraryW(resolved.c_str());
    if (!j2534Module_) {
        DWORD err = GetLastError();
        wchar_t msg[512];
        swprintf_s(msg, L"Failed to load J2534 DLL (%s). Win32 Error %lu. Note: MVCI32.dll requires building XA20TechSuite as Win32 (x86).", resolved.c_str(), err);
        outError = msg;
        return false;
    }

    auto fnOpen = (j2534::FnPassThruOpen)GetProcAddress(j2534Module_, "PassThruOpen");
    auto fnConnect = (j2534::FnPassThruConnect)GetProcAddress(j2534Module_, "PassThruConnect");
    auto fnIoctl = (j2534::FnPassThruIoctl)GetProcAddress(j2534Module_, "PassThruIoctl");
    auto fnReadVer = (j2534::FnPassThruReadVersion)GetProcAddress(j2534Module_, "PassThruReadVersion");

    if (!fnOpen || !fnConnect || !fnIoctl) {
        outError = L"Loaded DLL does not export required SAE J2534-1 entry points.";
        Disconnect();
        return false;
    }

    long rc = fnOpen(nullptr, &j2534DeviceId_);
    if (rc != 0) {
        wchar_t msg[256];
        swprintf_s(msg, L"PassThruOpen failed (J2534 error %ld). Verify MINI-VCI USB cable is plugged in.", rc);
        outError = msg;
        Disconnect();
        return false;
    }

    j2534ProtocolId_ = (proto == ProtocolType::Iso9141_2) ? j2534::ISO9141 : j2534::ISO14230;
    rc = fnConnect(j2534DeviceId_, j2534ProtocolId_, 0, 10400, &j2534ChannelId_);
    if (rc != 0) {
        wchar_t msg[256];
        swprintf_s(msg, L"PassThruConnect(10400 baud) failed with J2534 error %ld.", rc);
        outError = msg;
        Disconnect();
        return false;
    }

    j2534::SConfig cfg[2] = { { j2534::P1_MAX, 40 }, { j2534::P3_MIN, 110 } };
    j2534::SConfigList cfgList{ 2, cfg };
    fnIoctl(j2534ChannelId_, j2534::SET_CONFIG, &cfgList, nullptr);

    if (fnReadVer) {
        char fw[80] = {}, dllV[80] = {}, apiV[80] = {};
        if (fnReadVer(j2534DeviceId_, fw, dllV, apiV) == 0 && fw[0]) {
            firmware_ = ToWide(fw);
        } else {
            firmware_ = L"J2534 v04.04";
        }
    }

    J2534InitEcu("33");
    connected_ = true;
    EmitFrame(L"INFO", L"J2534", L"PassThruConnect(10400)", L"Connected via " + deviceName_ + L" (" + firmware_ + L")");
    return true;
}

bool ObdTransport::J2534InitEcu(const std::string& targetAddrHex) {
    if (!j2534Module_ || j2534ActiveInitAddr_ == targetAddrHex) return true;
    auto fnIoctl = (j2534::FnPassThruIoctl)GetProcAddress(j2534Module_, "PassThruIoctl");
    if (!fnIoctl) return false;

    fnIoctl(j2534ChannelId_, j2534::CLEAR_RX_BUFFER, nullptr, nullptr);
    unsigned char addrByte = (unsigned char)strtoul(targetAddrHex.c_str(), nullptr, 16);
    unsigned char outBytes[16] = {};
    j2534::SByteArray inArr{ 1, &addrByte };
    j2534::SByteArray outArr{ 16, outBytes };

    long rc = fnIoctl(j2534ChannelId_, j2534::FIVE_BAUD_INIT, &inArr, &outArr);
    if (rc == 0) {
        j2534ActiveInitAddr_ = targetAddrHex;
        return true;
    }
    return false;
}

std::string ObdTransport::J2534Transact(const std::string& ecuAddrHex, const std::string& headerHex, const std::string& payloadHex) {
    if (!j2534Module_) return "NO DATA";
    std::string initTarget = (headerHex.rfind("68", 0) == 0) ? "33" : ecuAddrHex;
    J2534InitEcu(initTarget);

    auto fnWrite = (j2534::FnPassThruWriteMsgs)GetProcAddress(j2534Module_, "PassThruWriteMsgs");
    auto fnRead = (j2534::FnPassThruReadMsgs)GetProcAddress(j2534Module_, "PassThruReadMsgs");
    if (!fnWrite || !fnRead) return "NO DATA";

    std::vector<uint8_t> bytes = ParseHexBytes(headerHex + " " + payloadHex);
    if (bytes.empty() || bytes.size() > 4128) return "NO DATA";

    j2534::PassThruMsg txMsg{};
    txMsg.ProtocolID = j2534ProtocolId_;
    txMsg.DataSize = (unsigned long)bytes.size();
    memcpy(txMsg.Data, bytes.data(), bytes.size());

    unsigned long numTx = 1;
    if (fnWrite(j2534ChannelId_, &txMsg, &numTx, 1000) != 0) {
        return "ERROR";
    }

    j2534::PassThruMsg rxMsg{};
    unsigned long numRx = 1;
    if (fnRead(j2534ChannelId_, &rxMsg, &numRx, 2000) != 0 || numRx == 0) {
        return "NO DATA";
    }
    return FormatHexBytes(rxMsg.Data, rxMsg.DataSize);
}

bool ObdTransport::OpenSerialElm(const std::wstring& comPort, int baudRate, ProtocolType proto, std::wstring& outError) {
    if (comPort.empty()) {
        outError = L"Select a Bluetooth SPP or USB ELM327 COM port first.";
        return false;
    }
    std::wstring path = (comPort.rfind(L"\\\\.\\", 0) == 0) ? comPort : (L"\\\\.\\" + comPort);
    comHandle_ = CreateFileW(path.c_str(), GENERIC_READ | GENERIC_WRITE, 0, nullptr, OPEN_EXISTING, 0, nullptr);
    if (comHandle_ == INVALID_HANDLE_VALUE) {
        DWORD err = GetLastError();
        wchar_t msg[256];
        swprintf_s(msg, L"Cannot open %s (Win32 Error %lu). Ensure adapter is paired and not open in another app.", comPort.c_str(), err);
        outError = msg;
        return false;
    }

    DCB dcb{};
    dcb.DCBlength = sizeof(DCB);
    if (GetCommState(comHandle_, &dcb)) {
        dcb.BaudRate = (DWORD)baudRate;
        dcb.ByteSize = 8;
        dcb.Parity = NOPARITY;
        dcb.StopBits = ONESTOPBIT;
        dcb.fDtrControl = DTR_CONTROL_ENABLE;
        dcb.fRtsControl = RTS_CONTROL_ENABLE;
        SetCommState(comHandle_, &dcb);
    }

    COMMTIMEOUTS to{};
    to.ReadIntervalTimeout = 50;
    to.ReadTotalTimeoutConstant = 200;
    to.ReadTotalTimeoutMultiplier = 10;
    to.WriteTotalTimeoutConstant = 500;
    SetCommTimeouts(comHandle_, &to);
    PurgeComm(comHandle_, PURGE_RXCLEAR | PURGE_TXCLEAR);

    std::string resetResp = SendElmCommand("ATZ", 2500);
    if (resetResp.empty()) {
        outError = L"No response from ELM327 adapter on " + comPort + L". Check baud rate (38400 or 115200).";
        Disconnect();
        return false;
    }

    firmware_ = ToWide(resetResp);
    deviceName_ = L"ELM327 (" + comPort + L")";
    SendElmCommand("ATE0", 800);
    SendElmCommand("ATL0", 800);
    SendElmCommand("ATS1", 800);
    SendElmCommand("ATH1", 800);
    SendElmCommand("ATST64", 800);
    const char* spCmd = (proto == ProtocolType::Iso9141_2) ? "ATSP3"
                      : (proto == ProtocolType::Iso14230_5Baud) ? "ATSP4" : "ATSP5";
    SendElmCommand(spCmd, 1200);

    connected_ = true;
    EmitFrame(L"INFO", L"ELM", L"ATZ / " + ToWide(spCmd), L"Connected via " + deviceName_);
    return true;
}

std::string ObdTransport::SendElmCommand(const std::string& cmd, DWORD timeoutMs) {
    if (comHandle_ == INVALID_HANDLE_VALUE) return "";
    std::string out = cmd + "\r";
    DWORD written = 0;
    WriteFile(comHandle_, out.data(), (DWORD)out.size(), &written, nullptr);

    std::string acc;
    DWORD start = GetTickCount();
    char buf[256];
    while (GetTickCount() - start < timeoutMs) {
        DWORD readBytes = 0;
        if (ReadFile(comHandle_, buf, sizeof(buf) - 1, &readBytes, nullptr) && readBytes > 0) {
            acc.append(buf, readBytes);
            size_t promptPos = acc.find('>');
            if (promptPos != std::string::npos) {
                std::string line = acc.substr(0, promptPos);
                for (char& ch : line) {
                    if (ch == '\r' || ch == '\n') ch = ' ';
                }
                while (!line.empty() && line.back() == ' ') line.pop_back();
                while (!line.empty() && line.front() == ' ') line.erase(line.begin());
                return line;
            }
        }
        Sleep(15);
    }
    return acc;
}

std::string ObdTransport::ReadCustomizeParameter(EcuId ecuId, const std::string& localIdHex, const std::string& fallbackHex) {
    const EcuModule* ecu = FindEcu(ecuId);
    std::string req = "21 " + localIdHex;
    EmitFrame(L"TX", L"0x" + ToWide(ecu->addressHex), ToWide(ecu->kwpHeaderHex + " " + req), L"Read Parameter 0x" + ToWide(localIdHex));

    if (mode_ == AdapterMode::Simulator) {
        auto it = simMemory_.find(localIdHex);
        std::string val = (it != simMemory_.end()) ? it->second : fallbackHex;
        EmitFrame(L"RX", L"0x" + ToWide(ecu->addressHex), L"61 " + ToWide(localIdHex) + L" " + ToWide(val), L"Positive Response");
        return val;
    }

    std::string resp;
    if (mode_ == AdapterMode::J2534MiniVci) {
        resp = J2534Transact(ecu->addressHex, ecu->kwpHeaderHex, req);
    } else {
        if (lastElmHeader_ != ecu->kwpHeaderHex) {
            SendElmCommand("ATSH " + ecu->kwpHeaderHex, 600);
            lastElmHeader_ = ecu->kwpHeaderHex;
        }
        resp = SendElmCommand("21" + localIdHex, 2000);
    }

    EmitFrame(L"RX", L"0x" + ToWide(ecu->addressHex), ToWide(resp), L"Read Parameter Response");
    auto bytes = ExtractPayloadBytes(resp);
    if (bytes.size() >= 3) {
        char hx[8];
        sprintf_s(hx, "%02X", bytes[2]);
        return hx;
    }
    return fallbackHex;
}

bool ObdTransport::WriteCustomizeParameter(EcuId ecuId, const std::string& serviceWriteHex, const std::string& localIdHex, const std::string& valueHex, const std::wstring& paramName, std::wstring& outError) {
    const EcuModule* ecu = FindEcu(ecuId);
    std::string req = serviceWriteHex + " " + localIdHex + " " + valueHex;
    EmitFrame(L"TX", L"0x" + ToWide(ecu->addressHex), ToWide(ecu->kwpHeaderHex + " " + req), L"Write \"" + paramName + L"\" -> 0x" + ToWide(valueHex));

    if (mode_ == AdapterMode::Simulator) {
        simMemory_[localIdHex] = valueHex;
        unsigned int sid = (unsigned int)strtoul(serviceWriteHex.c_str(), nullptr, 16) + 0x40;
        char rx[32];
        sprintf_s(rx, "%02X %s %s", sid, localIdHex.c_str(), valueHex.c_str());
        EmitFrame(L"RX", L"0x" + ToWide(ecu->addressHex), ToWide(rx), L"ECU EEPROM Write Confirmed");
        return true;
    }

    std::string resp;
    if (mode_ == AdapterMode::J2534MiniVci) {
        resp = J2534Transact(ecu->addressHex, ecu->kwpHeaderHex, req);
    } else {
        if (lastElmHeader_ != ecu->kwpHeaderHex) {
            SendElmCommand("ATSH " + ecu->kwpHeaderHex, 600);
            lastElmHeader_ = ecu->kwpHeaderHex;
        }
        resp = SendElmCommand(serviceWriteHex + localIdHex + valueHex, 2500);
    }

    EmitFrame(L"RX", L"0x" + ToWide(ecu->addressHex), ToWide(resp), L"Write Response");
    if (resp.find("NO DATA") != std::string::npos || resp.find("ERROR") != std::string::npos || resp.find("7F") != std::string::npos) {
        outError = L"ECU rejected write request: " + ToWide(resp);
        return false;
    }
    return true;
}

bool ObdTransport::RunActiveTest(EcuId ecuId, const std::string& localIdHex, const std::string& commandByteHex, const std::wstring& testName, std::wstring& outError) {
    const EcuModule* ecu = FindEcu(ecuId);
    std::string req = "30 " + localIdHex + " " + commandByteHex;
    EmitFrame(L"TX", L"0x" + ToWide(ecu->addressHex), ToWide(ecu->kwpHeaderHex + " " + req), L"Active Test: " + testName + L" (0x" + ToWide(commandByteHex) + L")");

    if (mode_ == AdapterMode::Simulator) {
        activeTestOverrides_[localIdHex] = commandByteHex;
        EmitFrame(L"RX", L"0x" + ToWide(ecu->addressHex), ToWide("70 " + localIdHex + " " + commandByteHex), L"Actuator Command Accepted");
        return true;
    }

    std::string resp;
    if (mode_ == AdapterMode::J2534MiniVci) {
        resp = J2534Transact(ecu->addressHex, ecu->kwpHeaderHex, req);
    } else {
        if (lastElmHeader_ != ecu->kwpHeaderHex) {
            SendElmCommand("ATSH " + ecu->kwpHeaderHex, 600);
            lastElmHeader_ = ecu->kwpHeaderHex;
        }
        resp = SendElmCommand("30" + localIdHex + commandByteHex, 2000);
    }
    EmitFrame(L"RX", L"0x" + ToWide(ecu->addressHex), ToWide(resp), L"Active Test Reply");
    if (resp.find("7F") != std::string::npos || resp.find("NO DATA") != std::string::npos) {
        outError = L"Actuator command rejected: " + ToWide(resp);
        return false;
    }
    return true;
}

std::vector<uint8_t> ObdTransport::ReadPidBytes(EcuId ecuId, const std::string& modeHex, const std::string& pidHex) {
    if (mode_ == AdapterMode::Simulator) {
        simTick_++;
        return GenerateSimPidBytes(modeHex, pidHex);
    }

    const EcuModule* ecu = FindEcu(ecuId);
    std::string resp;
    if (mode_ == AdapterMode::J2534MiniVci) {
        resp = J2534Transact(ecu->addressHex, ecu->kwpHeaderHex, modeHex + " " + pidHex);
    } else {
        if (lastElmHeader_ != ecu->kwpHeaderHex) {
            SendElmCommand("ATSH " + ecu->kwpHeaderHex, 600);
            lastElmHeader_ = ecu->kwpHeaderHex;
        }
        resp = SendElmCommand(modeHex + pidHex, 1500);
    }

    auto bytes = ExtractPayloadBytes(resp);
    if (bytes.size() > 2) {
        return std::vector<uint8_t>(bytes.begin() + 2, bytes.end());
    }
    return {};
}

std::string ObdTransport::SendRawCommand(EcuId ecuId, const std::string& payloadHex) {
    const EcuModule* ecu = FindEcu(ecuId);
    EmitFrame(L"TX", L"0x" + ToWide(ecu->addressHex), ToWide(payloadHex), L"Manual frame to " + ecu->shortName);

    std::string resp;
    if (mode_ == AdapterMode::Simulator) {
        resp = SimulateKwpReply(ecuId, payloadHex);
    } else if (mode_ == AdapterMode::J2534MiniVci) {
        resp = J2534Transact(ecu->addressHex, ecu->kwpHeaderHex, payloadHex);
    } else {
        if (lastElmHeader_ != ecu->kwpHeaderHex) {
            SendElmCommand("ATSH " + ecu->kwpHeaderHex, 600);
            lastElmHeader_ = ecu->kwpHeaderHex;
        }
        resp = SendElmCommand(payloadHex, 2500);
    }

    EmitFrame(L"RX", L"0x" + ToWide(ecu->addressHex), ToWide(resp), L"ECU Response");
    return resp;
}

void ObdTransport::ClearAllDtcs() {
    EmitFrame(L"TX", L"0x10", L"68 6A F1 04", L"Clear Emissions & Stored DTCs (Mode 04)");
    if (mode_ == AdapterMode::Simulator) {
        EmitFrame(L"RX", L"0x10", L"48 6B 10 44", L"Mode 04 Positive Response (MIL Off)");
        EmitFrame(L"TX", L"0x28", L"82 28 F1 14 FF 00", L"Clear ABS/VSC/TRAC DTCs");
        EmitFrame(L"RX", L"0x28", L"83 F1 28 54 FF 00", L"ABS/VSC DTC Memory Cleared");
        EmitFrame(L"TX", L"0x40", L"82 40 F1 14 FF 00", L"Clear Main Body DTCs");
        EmitFrame(L"RX", L"0x40", L"83 F1 40 54 FF 00", L"Main Body DTC Memory Cleared");
        return;
    }

    if (mode_ == AdapterMode::J2534MiniVci) {
        std::string r = J2534Transact("10", "68 6A F1", "04");
        EmitFrame(L"RX", L"0x10", ToWide(r), L"Clear DTC Response");
        return;
    }

    SendElmCommand("ATSH 68 6A F1", 600);
    lastElmHeader_ = "68 6A F1";
    std::string r = SendElmCommand("04", 2000);
    EmitFrame(L"RX", L"0x10", ToWide(r), L"Clear DTC Response");
}

std::vector<uint8_t> ObdTransport::ParseHexBytes(const std::string& hexText) {
    std::vector<uint8_t> out;
    std::istringstream iss(hexText);
    std::string tok;
    while (iss >> tok) {
        if (tok.size() == 2 && isxdigit((unsigned char)tok[0]) && isxdigit((unsigned char)tok[1])) {
            out.push_back((uint8_t)strtoul(tok.c_str(), nullptr, 16));
        }
    }
    return out;
}

std::vector<uint8_t> ObdTransport::ExtractPayloadBytes(const std::string& hexLine) {
    auto tokens = ParseHexBytes(hexLine);
    if (tokens.size() >= 5 && (tokens[0] == 0x48 || (tokens[0] & 0x80) == 0x80)) {
        return std::vector<uint8_t>(tokens.begin() + 3, tokens.end() - 1);
    }
    return tokens;
}

std::string ObdTransport::FormatHexBytes(const uint8_t* data, size_t len) {
    std::string out;
    char buf[4];
    for (size_t i = 0; i < len; ++i) {
        sprintf_s(buf, "%02X", data[i]);
        if (i > 0) out += ' ';
        out += buf;
    }
    return out;
}

std::string ObdTransport::SimulateKwpReply(EcuId ecuId, const std::string& payloadHex) {
    std::string clean;
    for (char c : payloadHex) {
        if (!isspace((unsigned char)c)) clean += (char)toupper((unsigned char)c);
    }
    if (clean.rfind("0100", 0) == 0) return "48 6B 10 41 00 BE 3E B8 11";
    if (clean.rfind("0902", 0) == 0) return "48 6B 10 49 02 01 4A 54 45 48";
    if (clean.rfind("03", 0) == 0) return "48 6B 10 43 04 20 00 00 00 00";
    if (clean.rfind("21", 0) == 0 && clean.size() >= 4) {
        std::string lid = clean.substr(2, 2);
        auto it = simMemory_.find(lid);
        std::string val = (it != simMemory_.end()) ? it->second : "01";
        return "83 F1 " + FindEcu(ecuId)->addressHex + " 61 " + lid + " " + val;
    }
    return "82 F1 " + FindEcu(ecuId)->addressHex + " 7F 00 11";
}

std::vector<uint8_t> ObdTransport::GenerateSimPidBytes(const std::string& modeHex, const std::string& pidHex) {
    double t = simTick_ * 0.18;
    std::string key = modeHex + pidHex;

    bool fanForced = activeTestOverrides_["15"] == "01";
    bool vvtiForced = activeTestOverrides_["18"] == "01";
    std::string injCut = activeTestOverrides_["11"];
    std::string injTrim = activeTestOverrides_["13"];
    std::string etcs = activeTestOverrides_["14"];
    bool acForced = activeTestOverrides_["19"] == "01";
    std::string gearOverride = activeTestOverrides_["24"];
    std::string sltOverride = activeTestOverrides_["26"];

    if (key == "010C") {
        double baseRpm = 735.0;
        if (vvtiForced) baseRpm = 540.0;
        else if (!injCut.empty() && injCut != "00") baseRpm = 610.0;
        else if (acForced) baseRpm = 810.0;
        double rpm = baseRpm + sin(t * ((!injCut.empty() && injCut != "00") ? 5.0 : 1.0)) * 22.0;
        int raw = (int)round(rpm * 4.0);
        return { (uint8_t)((raw >> 8) & 0xFF), (uint8_t)(raw & 0xFF) };
    }
    if (key == "0105") {
        double ect = fanForced ? 83.0 + sin(t * 0.2) : 89.0 + sin(t * 0.3) * 1.5;
        return { (uint8_t)round(ect + 40.0) };
    }
    if (key == "0110") {
        double maf = (acForced ? 3.15 : 2.48) + sin(t * 1.4) * 0.12;
        int raw = (int)round(maf * 100.0);
        return { (uint8_t)((raw >> 8) & 0xFF), (uint8_t)(raw & 0xFF) };
    }
    if (key == "0111") {
        double tps = 11.8 + sin(t * 0.8) * 0.4;
        if (etcs == "01") tps = 4.5;
        else if (etcs == "02") tps = 50.0;
        else if (etcs == "03") tps = 88.2;
        return { (uint8_t)round((tps * 255.0) / 100.0) };
    }
    if (key == "0106") {
        double baseStft = 1.4;
        if (injTrim == "F6") baseStft = 12.5;
        else if (injTrim == "FA") baseStft = 6.2;
        else if (injTrim == "0A") baseStft = -12.5;
        else if (injTrim == "14") baseStft = -21.0;
        double stft = baseStft + sin(t * 1.9) * 1.2;
        return { (uint8_t)round((stft * 128.0) / 100.0 + 128.0) };
    }
    if (key == "0107") return { (uint8_t)round((2.8 * 128.0) / 100.0 + 128.0) };
    if (key == "010E") return { (uint8_t)round((12.5 + sin(t * 1.5) + 64.0) * 2.0) };
    if (key == "2144") {
        double angle = vvtiForced ? 34.5 : 1.5 + (std::max)(0.0, sin(t * 0.6)) * 2.0;
        return { (uint8_t)round(angle * 2.0) };
    }
    if (key == "2182") return { (uint8_t)round(71.0 + sin(t * 0.15) * 1.2 + 40.0) };
    if (key == "2183") {
        int raw = (int)round((685.0 + sin(t) * 16.0) * 4.0);
        return { (uint8_t)((raw >> 8) & 0xFF), (uint8_t)(raw & 0xFF) };
    }
    if (key == "2185") {
        double ma = 780.0 + sin(t * 0.9) * 15.0;
        if (sltOverride == "01") ma = 220.0;
        else if (sltOverride == "02") ma = 980.0;
        return { (uint8_t)round(ma / 5.0) };
    }
    if (key == "2184") {
        uint8_t g = (!gearOverride.empty() && gearOverride != "00") ? (uint8_t)strtoul(gearOverride.c_str(), nullptr, 16) : 1;
        return { g };
    }
    if (key == "010D") return { 0 };
    if (key == "2121") return { 128 };
    if (key == "2122") {
        int raw = 32768 + (int)round(sin(t * 0.2) * 5.0);
        return { (uint8_t)((raw >> 8) & 0xFF), (uint8_t)(raw & 0xFF) };
    }
    if (key == "0142") {
        int mv = (int)round((13.86 + sin(t * 0.7) * 0.08) * 1000.0);
        return { (uint8_t)((mv >> 8) & 0xFF), (uint8_t)(mv & 0xFF) };
    }
    if (key == "2161") return { 0x00 };
    if (key == "2162") return { 0x01 };
    return { 0x00, 0x00 };
}

} // namespace xa20
