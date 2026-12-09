#pragma once

#include <string>
#include <vector>
#include <functional>
#include <cstdint>

namespace xa20 {

enum class AdapterMode {
    J2534MiniVci = 0,
    SerialElm327 = 1,
    Simulator = 2
};

enum class ProtocolType {
    Iso9141_2 = 0,
    Iso14230_5Baud = 1,
    Iso14230_Fast = 2
};

enum class EcuId {
    ECM_ECT = 0,
    ABS_VSC = 1,
    BODY = 2,
    COMBI = 3,
    SRS = 4,
    IMMO = 5
};

struct EcuModule {
    EcuId id;
    std::wstring name;
    std::wstring shortName;
    std::string addressHex;
    std::string kwpHeaderHex;
    std::wstring partNumber;
};

struct ParameterOption {
    std::wstring label;
    std::string valueHex;
};

struct CustomizeParameter {
    std::string id;
    EcuId ecuId;
    std::wstring category;
    std::wstring name;
    std::wstring description;
    std::string kwpServiceRead;
    std::string kwpServiceWrite;
    std::string localIdHex;
    std::string bitMaskHex;
    bool isUtility;
    std::string defaultValueHex;
    std::string currentValueHex;
    std::wstring cautionNote;
    std::vector<ParameterOption> options;
};

struct LivePidDefinition {
    std::string id;
    EcuId ecuId;
    std::wstring group;
    std::wstring name;
    std::wstring shortName;
    std::string modeHex;
    std::string pidHex;
    std::wstring unit;
    double minVal;
    double maxVal;
    int decimals;
    uint32_t colorRgb;
    std::function<double(const std::vector<uint8_t>&)> parseHex;
};

struct ActiveTestState {
    std::wstring label;
    std::string commandByteHex;
    bool isDefault;
};

struct ActiveTestDefinition {
    std::string id;
    EcuId ecuId;
    std::wstring name;
    std::wstring system;
    std::wstring description;
    std::string kwpLocalIdHex;
    std::wstring safetyCondition;
    std::wstring warningText;
    std::vector<ActiveTestState> states;
    std::string currentCommandHex;
};

struct DtcKnowledgeEntry {
    std::string code;
    EcuId ecuId;
    std::wstring system;
    std::wstring severity;
    std::wstring title;
    std::wstring symptoms;
    std::vector<std::wstring> causes;
    std::vector<std::wstring> fixes;
    std::wstring techsuiteAction;
};

struct ActiveDtcRecord {
    std::string code;
    EcuId ecuId;
    std::wstring status;
    std::wstring description;
};

struct BusFrame {
    std::wstring timestamp;
    std::wstring direction;
    std::wstring ecuAddress;
    std::wstring payloadHex;
    std::wstring decoded;
};

} // namespace xa20
