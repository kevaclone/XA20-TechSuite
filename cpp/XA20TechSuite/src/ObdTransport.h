#pragma once

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>

#include "Rav4Types.h"
#include <map>
#include <string>
#include <vector>
#include <functional>

namespace xa20 {

struct J2534DeviceInfo {
    std::wstring name;
    std::wstring dllPath;
};

struct SerialPortInfo {
    std::wstring portName;     // e.g. L"COM4"
    std::wstring friendlyHint; // e.g. L"COM4 (\\Device\\BthModem0)"
};

class ObdTransport {
public:
    using FrameCallback = std::function<void(const BusFrame&)>;

    ObdTransport();
    ~ObdTransport();

    void SetFrameCallback(FrameCallback cb) { frameCallback_ = std::move(cb); }

    static std::vector<J2534DeviceInfo> DiscoverJ2534Devices();
    static std::vector<SerialPortInfo> DiscoverComPorts();

    bool Connect(AdapterMode mode,
                 ProtocolType protocol,
                 const std::wstring& target, // DLL path for J2534 or COM port name for Serial
                 int baudRate,
                 std::wstring& outError);
    void Disconnect();

    bool IsConnected() const { return connected_; }
    AdapterMode GetMode() const { return mode_; }
    ProtocolType GetProtocol() const { return protocol_; }
    std::wstring GetDeviceName() const { return deviceName_; }
    std::wstring GetFirmware() const { return firmware_; }

    std::string ReadCustomizeParameter(EcuId ecuId, const std::string& localIdHex, const std::string& fallbackHex);
    bool WriteCustomizeParameter(EcuId ecuId, const std::string& serviceWriteHex, const std::string& localIdHex, const std::string& valueHex, const std::wstring& paramName, std::wstring& outError);
    bool RunActiveTest(EcuId ecuId, const std::string& localIdHex, const std::string& commandByteHex, const std::wstring& testName, std::wstring& outError);
    std::vector<uint8_t> ReadPidBytes(EcuId ecuId, const std::string& modeHex, const std::string& pidHex);
    std::string SendRawCommand(EcuId ecuId, const std::string& payloadHex);
    void ClearAllDtcs();

private:
    void EmitFrame(const std::wstring& dir, const std::wstring& ecu, const std::wstring& payload, const std::wstring& decoded);

    // J2534 MINI-VCI runtime bindings
    bool OpenJ2534(const std::wstring& dllPath, ProtocolType proto, std::wstring& outError);
    bool J2534InitEcu(const std::string& targetAddrHex);
    std::string J2534Transact(const std::string& ecuAddrHex, const std::string& headerHex, const std::string& payloadHex);

    // Win32 COM Port ELM327
    bool OpenSerialElm(const std::wstring& comPort, int baudRate, ProtocolType proto, std::wstring& outError);
    std::string SendElmCommand(const std::string& cmd, DWORD timeoutMs);

    // Simulator helpers
    std::vector<uint8_t> GenerateSimPidBytes(const std::string& modeHex, const std::string& pidHex);
    std::string SimulateKwpReply(EcuId ecuId, const std::string& payloadHex);

    static std::vector<uint8_t> ParseHexBytes(const std::string& hexText);
    static std::vector<uint8_t> ExtractPayloadBytes(const std::string& hexLine);
    static std::string FormatHexBytes(const uint8_t* data, size_t len);
    static std::wstring ToWide(const std::string& s);

    bool connected_ = false;
    AdapterMode mode_ = AdapterMode::Simulator;
    ProtocolType protocol_ = ProtocolType::Iso9141_2;
    std::wstring deviceName_ = L"Not Connected";
    std::wstring firmware_ = L"-";

    // J2534 handles
    HMODULE j2534Module_ = nullptr;
    unsigned long j2534DeviceId_ = 0;
    unsigned long j2534ChannelId_ = 0;
    unsigned long j2534ProtocolId_ = 3; // ISO9141
    std::string j2534ActiveInitAddr_;

    // Serial COM handle
    HANDLE comHandle_ = INVALID_HANDLE_VALUE;
    std::string lastElmHeader_;

    // Simulator state
    std::map<std::string, std::string> simMemory_;
    std::map<std::string, std::string> activeTestOverrides_;
    int simTick_ = 0;

    FrameCallback frameCallback_;
};

} // namespace xa20
