#pragma once

#include "Rav4Types.h"
#include <vector>

namespace xa20 {

const std::vector<EcuModule>& GetRav4Ecus();
std::vector<CustomizeParameter> CreateInitialCustomizeParameters();
const std::vector<LivePidDefinition>& GetRav4LivePids();
std::vector<ActiveTestDefinition> CreateInitialActiveTests();
const std::vector<DtcKnowledgeEntry>& GetDtcDatabase();
std::vector<ActiveDtcRecord> CreateInitialSimDtcs();
const EcuModule* FindEcu(EcuId id);
const DtcKnowledgeEntry* FindDtcKnowledge(const std::string& code);

} // namespace xa20
