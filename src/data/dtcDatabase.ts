import { EcuId } from '../types/obd';

export interface DtcKnowledgeEntry {
  code: string;
  ecuId: EcuId;
  system: string;
  severity: 'Critical' | 'Moderate' | 'Advisory';
  title: string;
  symptoms: string;
  causes: string[];
  fixes: string[];
  techsuiteAction?: string;
}

export const ACA20_DTC_DATABASE: DtcKnowledgeEntry[] = [
  // 2AZ-FE Engine & Emissions
  {
    code: 'P0031',
    ecuId: 'ECM_ECT',
    system: '2AZ-FE A/F Sensor',
    severity: 'Moderate',
    title: 'Air-Fuel Ratio Sensor (Bank 1 Sensor 1) Heater Control Circuit Low',
    symptoms: 'Check Engine Light + VSC/TRAC lights (triggers C1201); delayed closed-loop warm-up.',
    causes: [
      'Open heater element inside upstream wideband A/F sensor (B1S1, mounted in front exhaust manifold)',
      'Blown EFI / A/F heater relay or 15A A/F fuse in engine bay junction block',
      'Damaged wiring harness near exhaust heat shield',
    ],
    fixes: [
      'Measure resistance across A/F sensor heater pins (+B and HT1B); replace sensor if open (spec ~1.8–3.4 Ω at 20°C).',
      'Use Denso 234-9041 (OEM equivalent) rather than generic narrowband O2 sensors.',
      'Check A/F heater fuse and clear DTCs, then reset A/F & LTFT learned values in Customize.',
    ],
    techsuiteAction: 'A/F & Long-Term Fuel Trim (LTFT) Reset',
  },
  {
    code: 'P0037',
    ecuId: 'ECM_ECT',
    system: '2AZ-FE O2 Sensor',
    severity: 'Advisory',
    title: 'Oxygen Sensor Heater Control Circuit Low (Bank 1 Sensor 2)',
    symptoms: 'MIL illuminated; no major drivability loss.',
    causes: [
      'Failed heater coil inside downstream O2 sensor (underneath center floor tunnel)',
      'Road debris damage or water intrusion in underbody 4-pin O2 connector',
    ],
    fixes: [
      'Check heater resistance on B1S2 (pins 1 & 2, spec ~11–16 Ω at 20°C).',
      'Inspect underbody grommet and harness under driver/passenger seat carpet.',
      'Replace downstream sensor with Denso 234-4622 and clear stored codes.',
    ],
  },
  {
    code: 'P0101',
    ecuId: 'ECM_ECT',
    system: '2AZ-FE Air Metering',
    severity: 'Moderate',
    title: 'Mass Air Flow (MAF) Circuit Range / Performance',
    symptoms: 'Rough idle, hesitation under throttle, elevated LTFT fuel trims.',
    causes: [
      'Oil or dust film contaminating hot-wire MAF sensing element',
      'Unmetered air leak between airbox lid, MAF O-ring, and ETCS-i throttle boot',
      'Aftermarket oiled air filter coating the MAF thermistor',
    ],
    fixes: [
      'Clean MAF sensor exclusively with dedicated Mass Air Flow Cleaner spray (never touch wires).',
      'Inspect corrugated intake duct and PCV hose for cracks; verify MAF reads ~2.3–2.8 g/s at warm idle in Live Data.',
      'Reset A/F & LTFT memory after repair.',
    ],
    techsuiteAction: 'Live Data: Mass Air Flow (MAF)',
  },
  {
    code: 'P0115',
    ecuId: 'ECM_ECT',
    system: '2AZ-FE Cooling',
    severity: 'Moderate',
    title: 'Engine Coolant Temperature (ECT) Circuit Malfunction',
    symptoms: 'Cooling fans run constantly; hard cold starts or rich idle.',
    causes: [
      'Unplugged or corroded 2-pin ECT sensor connector on cylinder head water outlet',
      'Failed NTC thermistor inside ECT sensor',
      'Broken wire near upper radiator hose',
    ],
    fixes: [
      'Verify ECT reading in Live Data (compare cold ambient temp vs. -40°C open or +140°C short).',
      'Replace OEM Toyota 89422-35010 ECT sensor and top off Toyota Super Long Life Coolant.',
    ],
  },
  {
    code: 'P0128',
    ecuId: 'ECM_ECT',
    system: '2AZ-FE Cooling',
    severity: 'Advisory',
    title: 'Coolant Thermostat (Coolant Temp Below Regulating Temperature)',
    symptoms: 'Slow cabin heater warm-up; ECT stays below 75°C on highway; reduced fuel economy.',
    causes: [
      'Thermostat stuck partially open or degraded rubber jiggle seal',
      'Aftermarket low-temp thermostat installed (< 82°C)',
    ],
    fixes: [
      'Monitor ECT in Live Data during a cold-to-highway drive; healthy 2AZ-FE holds 86–92°C.',
      'Replace thermostat with OEM 82°C unit (90916-03129) and bleed cooling system.',
    ],
    techsuiteAction: 'Live Data: Coolant Temperature (ECT)',
  },
  {
    code: 'P0171',
    ecuId: 'ECM_ECT',
    system: '2AZ-FE Fuel & Air',
    severity: 'Moderate',
    title: 'System Too Lean (Bank 1)',
    symptoms: 'High positive STFT + LTFT (> +20%), rough idle, possible lean misfire on cold start.',
    causes: [
      'Cracked or hardened intake manifold gaskets (very common on 2004–2005 2AZ-FE in cold weather)',
      'Split PCV hose, brake booster vacuum line, or EVAP purge hose leak',
      'Dirty MAF sensor under-reporting airflow',
      'Weak in-tank fuel pump or clogged fuel sock strainer',
    ],
    fixes: [
      'Check STFT + LTFT in Live Data at idle vs. 2500 RPM: if trims drop toward 0% at 2500 RPM, suspect a vacuum/intake gasket leak.',
      'Smoke-test intake and replace intake manifold gasket with updated OEM orange/composite gasket.',
      'Clean MAF sensor and execute A/F & LTFT Reset afterwards.',
    ],
    techsuiteAction: 'A/F & Long-Term Fuel Trim (LTFT) Reset',
  },
  {
    code: 'P0300',
    ecuId: 'ECM_ECT',
    system: '2AZ-FE Ignition / Fuel',
    severity: 'Critical',
    title: 'Random / Multiple Cylinder Misfire Detected',
    symptoms: 'Flashing or solid MIL, rough shaking idle, loss of power, VSC/TRAC disabled.',
    causes: [
      'Worn iridium spark plugs or cracked ignition coil boots',
      'Large vacuum leak (intake manifold gasket) causing lean misfire across all cylinders',
      'Low fuel rail pressure or contaminated fuel',
    ],
    fixes: [
      'Use Active Test "Control Fuel Injection Cut (Cyl #1–#4)" at warm idle to see which cylinders contribute least.',
      'Inspect spark plugs (Denso SK20R11 iridium, 1.1mm gap) and check for oil in spark plug tubes from leaking valve cover gasket.',
    ],
    techsuiteAction: 'Active Test: Control Fuel Injection Cut',
  },
  {
    code: 'P0301',
    ecuId: 'ECM_ECT',
    system: '2AZ-FE Ignition / Fuel',
    severity: 'Critical',
    title: 'Cylinder 1 Misfire Detected',
    symptoms: 'Engine stumble at idle or under load; MIL may flash under acceleration.',
    causes: [
      'Failing Denso coil-on-plug ignition coil on Cylinder #1 (timing chain side)',
      'Fouled spark plug or oil leaking past spark plug tube seal',
      'Clogged #1 fuel injector or low cylinder compression',
    ],
    fixes: [
      'Swap Cylinder #1 ignition coil with Cylinder #2, clear DTCs, and see if code moves to P0302.',
      'Verify #1 injector operation using Active Test "Cut Cyl #1" while watching RPM drop.',
    ],
    techsuiteAction: 'Active Test: Cut Cyl #1',
  },
  {
    code: 'P0302',
    ecuId: 'ECM_ECT',
    system: '2AZ-FE Ignition / Fuel',
    severity: 'Critical',
    title: 'Cylinder 2 Misfire Detected',
    symptoms: 'Engine shake at idle or under load; MIL + VSC/TRAC lights.',
    causes: [
      'Failed ignition coil #2 or fouled spark plug',
      'Fuel injector #2 electrical or mechanical fault',
    ],
    fixes: [
      'Swap coil #2 with coil #3 to isolate coil vs. plug/injector/compression.',
      'Test injector response with Active Test "Cut Cyl #2".',
    ],
    techsuiteAction: 'Active Test: Cut Cyl #2',
  },
  {
    code: 'P0303',
    ecuId: 'ECM_ECT',
    system: '2AZ-FE Ignition / Fuel',
    severity: 'Critical',
    title: 'Cylinder 3 Misfire Detected',
    symptoms: 'Rough idle, stumble under acceleration.',
    causes: [
      'Failed ignition coil #3 or worn spark plug',
      'Injector #3 circuit or mechanical restriction',
    ],
    fixes: [
      'Swap coil #3 with coil #4 and re-scan.',
      'Inspect coil connector locking tab (brittle plastic tabs on 2AZ-FE often back out).',
    ],
    techsuiteAction: 'Active Test: Cut Cyl #3',
  },
  {
    code: 'P0304',
    ecuId: 'ECM_ECT',
    system: '2AZ-FE Ignition / Fuel',
    severity: 'Critical',
    title: 'Cylinder 4 Misfire Detected',
    symptoms: 'Misfire at idle/load on transmission-side cylinder.',
    causes: [
      'Failed ignition coil #4 or fouled spark plug',
      'Oil-fouled plug boot or failing #4 fuel injector',
    ],
    fixes: [
      'Swap coil #4 with coil #1 to confirm coil failure.',
      'Check for stripped head bolt / coolant intrusion symptoms on high-mileage 2004–2005 2AZ-FE engines if accompanied by coolant loss.',
    ],
    techsuiteAction: 'Active Test: Cut Cyl #4',
  },
  {
    code: 'P0325',
    ecuId: 'ECM_ECT',
    system: '2AZ-FE Ignition Timing',
    severity: 'Moderate',
    title: 'Knock Sensor 1 Circuit Malfunction (Bank 1)',
    symptoms: 'Sluggish acceleration (ECM retards timing into fail-safe); U140F may lock out 4th/Overdrive.',
    causes: [
      'Failed piezoelectric knock sensor under intake manifold',
      'Rodent-chewed knock sensor sub-harness under intake runners',
    ],
    fixes: [
      'Inspect sub-harness under intake manifold for chewed wires before condemning sensor.',
      'Replace knock sensor (OEM Toyota 89615-20090) and execute Knock Correction (KCS) Learned Value Reset.',
    ],
    techsuiteAction: 'Knock Correction (KCS) Learned Value Reset',
  },
  {
    code: 'P0340',
    ecuId: 'ECM_ECT',
    system: '2AZ-FE Valve Timing',
    severity: 'Critical',
    title: 'Camshaft Position Sensor "A" Circuit (Bank 1)',
    symptoms: 'Long cranking / no-start condition, stalling, VVT-i disabled.',
    causes: [
      'Failed intake camshaft position sensor at rear/left of cylinder head',
      'Stuck VVT-i OCV spool valve or stretched timing chain',
      'Loose sensor connector or broken signal wire',
    ],
    fixes: [
      'Inspect cam sensor connector and check for metal debris on magnetic tip.',
      'Test VVT-i OCV actuator with Active Test "Activate VVT-i Oil Control Valve".',
    ],
    techsuiteAction: 'Active Test: VVT-i Oil Control Valve',
  },
  {
    code: 'P0420',
    ecuId: 'ECM_ECT',
    system: '2AZ-FE Exhaust / Catalyst',
    severity: 'Advisory',
    title: 'Catalyst System Efficiency Below Threshold (Bank 1)',
    symptoms: 'Check Engine Light + VSC/TRAC warning (C1201); engine runs normally.',
    causes: [
      'Degraded primary catalytic converter integrated into 2AZ-FE exhaust manifold',
      'Exhaust gasket leak between manifold flange and mid-pipe before B1S2 O2 sensor',
      'Lazy downstream B1S2 O2 sensor or fouled upstream B1S1 A/F sensor',
    ],
    fixes: [
      'Inspect exhaust flange donut gasket and flex pipe for soot leaks.',
      'Use Active Test "Injection Volume Trim (+25% / -12.5%)" to verify B1S1 & B1S2 sensors respond briskly before replacing the catalyst manifold.',
    ],
    techsuiteAction: 'Active Test: Control Fuel Injection Volume Trim',
  },
  {
    code: 'P0441',
    ecuId: 'ECM_ECT',
    system: '2AZ-FE EVAP Emissions',
    severity: 'Advisory',
    title: 'Evaporative Emission System Incorrect Purge Flow',
    symptoms: 'MIL illuminated; occasional fuel smell near airbox or rough idle after fueling.',
    causes: [
      'EVAP Purge VSV (near airbox) stuck open or stuck closed',
      'Cracked rubber EVAP vacuum hoses in engine bay',
      'Charcoal canister switching valve malfunction above rear subframe',
    ],
    fixes: [
      'Trigger Active Test "Activate EVAP Purge VSV Solenoid" and listen/feel for crisp solenoid clicking and vacuum hold.',
      'Inspect all EVAP hoses between intake manifold, purge VSV, and firewall.',
    ],
    techsuiteAction: 'Active Test: Activate EVAP Purge VSV',
  },
  {
    code: 'P0442',
    ecuId: 'ECM_ECT',
    system: '2AZ-FE EVAP Emissions',
    severity: 'Advisory',
    title: 'Evaporative Emission System Leak Detected (Small Leak)',
    symptoms: 'Check Engine Light + VSC/TRAC lights; no drivability impact.',
    causes: [
      'Worn or cross-threaded gas cap seal',
      'Corroded fuel filler neck (common in rust-belt 2004–2005 ACA20s)',
      'Pinched hose or leaking canister vent valve at rear charcoal canister',
    ],
    fixes: [
      'Replace gas cap with genuine OEM Toyota cap (77300-47010) and clear code.',
      'Inspect steel fuel filler neck behind left rear wheel liner for rust pinholes.',
    ],
  },
  {
    code: 'P0446',
    ecuId: 'ECM_ECT',
    system: '2AZ-FE EVAP Emissions',
    severity: 'Advisory',
    title: 'Evaporative Emission System Vent Control Circuit',
    symptoms: 'MIL illuminated; slow fuel pump shut-off while filling tank.',
    causes: [
      'Clogged charcoal canister fresh-air vent filter or spider web blockage',
      'Failed Canister Closed Valve (CCV) mounted on rear EVAP canister',
      'Broken wire above rear AWD differential / subframe',
    ],
    fixes: [
      'Inspect rear charcoal canister connector and test CCV valve actuation.',
      'Verify vent hose from canister to fuel filler housing is unobstructed.',
    ],
  },
  {
    code: 'P0505',
    ecuId: 'ECM_ECT',
    system: '2AZ-FE Idle / ETCS-i',
    severity: 'Moderate',
    title: 'Idle Air Control System Malfunction',
    symptoms: 'High idle (> 1200 RPM) or stalling at stops after battery disconnect.',
    causes: [
      'Carbon buildup around ETCS-i electronic throttle plate bore',
      'Vacuum leak downstream of throttle body',
      'Corrupted idle airflow learned value after battery swap',
    ],
    fixes: [
      'Clean carbon ring from ETCS-i throttle bore and butterfly edge.',
      'Run "ISC Idle Speed Learned Value Reset" in Customize, then idle engine in Park for 5 minutes at 80°C+.',
    ],
    techsuiteAction: 'ISC Idle Speed Learned Value Reset',
  },
  {
    code: 'P2118',
    ecuId: 'ECM_ECT',
    system: '2AZ-FE Electronic Throttle',
    severity: 'Critical',
    title: 'Throttle Actuator Control Motor Current Range / Performance',
    symptoms: 'Limp mode (engine capped ~2000 RPM, sluggish pedal response).',
    causes: [
      'Blown 10A ETCS fuse in engine bay fuse box',
      'Carbon-jammed throttle blade or failing ETCS-i DC motor inside throttle body',
      'Corroded throttle body 6-pin connector',
    ],
    fixes: [
      'Check 10A ETCS fuse first before replacing throttle body.',
      'With Ignition ON / Engine OFF, run Active Test "Control ETCS-i Electronic Throttle Plate" while monitoring TPS % in Live Data.',
    ],
    techsuiteAction: 'Active Test: Control ETCS-i Throttle Plate',
  },
  {
    code: 'P2195',
    ecuId: 'ECM_ECT',
    system: '2AZ-FE A/F Sensor',
    severity: 'Moderate',
    title: 'O2 / A/F Sensor Signal Biased/Stuck Lean (Bank 1 Sensor 1)',
    symptoms: 'Poor fuel economy, rough idle, elevated fuel trims.',
    causes: [
      'Aged or contaminated upstream wideband A/F sensor (B1S1)',
      'Vacuum leak or exhaust manifold crack ahead of A/F sensor',
    ],
    fixes: [
      'Use Active Test "Control Fuel Injection Volume Trim (+25%)" and confirm STFT/O2 reacts immediately.',
      'Check for cracked exhaust manifold or missing studs.',
    ],
    techsuiteAction: 'Active Test: Control Fuel Injection Volume Trim',
  },

  // U140F 4-Speed AWD Transaxle (CRITICAL ACA20 KNOWN ISSUES)
  {
    code: 'P0750',
    ecuId: 'ECM_ECT',
    system: 'U140F Shift Solenoid A (SL1)',
    severity: 'Critical',
    title: 'Shift Solenoid "A" (SL1 / S1) Malfunction',
    symptoms: 'Harsh bang into Reverse/Drive, stuck in 2nd or 3rd gear limp mode, delayed shifts.',
    causes: [
      'KNOWN ACA20 ISSUE: Cold/cracked solder joints inside the 2AZ-FE/U140F ECM driver board (often misdiagnosed as transmission failure!)',
      'Failed Shift Solenoid SL1 coil or open internal transaxle harness',
      'Contaminated or burnt Toyota Type T-IV ATF causing solenoid pintle stick',
    ],
    fixes: [
      'CRITICAL CHECK: On 2001–2005 RAV4 ACA20s, inspect/reflow or replace the ECM (89661-42Bxx) BEFORE pulling the transmission pan if multiple shift codes or harsh Reverse occur together.',
      'Test solenoid resistance from ECM connector (spec 5.0–5.6 Ω for linear solenoids, 11–15 Ω for on/off solenoids).',
      'After repair or solenoid/ECM swap, execute "U140F Transaxle Adaptive Shift Memory Reset" in Customize.',
    ],
    techsuiteAction: 'U140F Transaxle Adaptive Shift Memory Reset',
  },
  {
    code: 'P0753',
    ecuId: 'ECM_ECT',
    system: 'U140F Shift Solenoid A (SL1)',
    severity: 'Critical',
    title: 'Shift Solenoid "A" Electrical Circuit Malfunction',
    symptoms: 'Immediate MIL, harsh engagement, failsafe gear lockup.',
    causes: [
      'Open/shorted solder joint inside ECM U140F solenoid driver circuit',
      'Damaged 10-pin transaxle solenoid connector on top/front of U140F case',
      'Failed SL1 solenoid coil winding',
    ],
    fixes: [
      'Command gears 1st–4th using Active Test "U140F Solenoid Gear Override" and listen for solenoid clicks with KOEO.',
      'Inspect ECM solder joints and U140F pan harness.',
    ],
    techsuiteAction: 'Active Test: U140F Solenoid Gear Override',
  },
  {
    code: 'P0755',
    ecuId: 'ECM_ECT',
    system: 'U140F Shift Solenoid B (SL2)',
    severity: 'Critical',
    title: 'Shift Solenoid "B" (SL2 / S2) Malfunction',
    symptoms: 'Sluggish 1-2 or 2-3 shift, harsh bang into gear, transmission failsafe.',
    causes: [
      '2004–2005 ACA20 ECM internal circuit board solder crack on SL2 driver IC',
      'Sticking SL2 linear solenoid inside U140F valve body',
      'Degraded ATF or metal debris on solenoid screen',
    ],
    fixes: [
      'Verify ECM part number and check for Toyota TSB/ECM driver repair before condemning the U140F transaxle.',
      'Monitor ATF Temp and SLT mA in Live Data; perform Toyota T-IV drain-and-fill and U140F Shift Memory Reset.',
    ],
    techsuiteAction: 'U140F Transaxle Adaptive Shift Memory Reset',
  },
  {
    code: 'P0758',
    ecuId: 'ECM_ECT',
    system: 'U140F Shift Solenoid B (SL2)',
    severity: 'Critical',
    title: 'Shift Solenoid "B" Electrical Circuit Malfunction',
    symptoms: 'MIL on, locked in limp gear, harsh Reverse engagement.',
    causes: [
      'Open circuit in ECM solenoid driver or transaxle internal sub-harness',
      'Shorted SL2 solenoid coil',
    ],
    fixes: [
      'Check continuity from ECM plug to U140F case connector.',
      'Run Active Test "U140F Solenoid Gear Override" to verify electrical command response.',
    ],
    techsuiteAction: 'Active Test: U140F Solenoid Gear Override',
  },
  {
    code: 'P0770',
    ecuId: 'ECM_ECT',
    system: 'U140F Torque Converter (SLU)',
    severity: 'Moderate',
    title: 'Shift Solenoid "E" / Torque Converter Clutch (SLU) Malfunction',
    symptoms: 'Engine stalls when stopping in Drive, or highway RPM ~300 RPM higher than normal (no lock-up).',
    causes: [
      'Sticking SLU lock-up linear solenoid in U140F valve body',
      'ECM driver fault or degraded T-IV ATF',
      'Worn torque converter lock-up clutch lining',
    ],
    fixes: [
      'Test engagement using Active Test "U140F Torque Converter Lock-Up (SLU)" during controlled road/lift test.',
      'Service pan filter, replace SLU solenoid if resistance/stroke fails, and reset U140F shift memory.',
    ],
    techsuiteAction: 'Active Test: U140F Torque Converter Lock-Up (SLU)',
  },
  {
    code: 'P1760',
    ecuId: 'ECM_ECT',
    system: 'U140F Line Pressure (SLT)',
    severity: 'Critical',
    title: 'Linear Solenoid for Line Pressure Control (SLT) Circuit',
    symptoms: 'Extremely harsh shifts at all speeds or severe clutch flare/slip.',
    causes: [
      'Open/shorted SLT solenoid coil or connector',
      'ECM driver fault on SLT output',
    ],
    fixes: [
      'Monitor "SLT Line Pressure Solenoid Current" in Live Data while running Active Test "U140F SLT Line Pressure Solenoid Sweep".',
      'Check SLT resistance (~5.0–5.6 Ω at 20°C) and inspect ECM board.',
    ],
    techsuiteAction: 'Active Test: U140F SLT Line Pressure Solenoid Sweep',
  },
  {
    code: 'P0715',
    ecuId: 'ECM_ECT',
    system: 'U140F Speed Sensors',
    severity: 'Moderate',
    title: 'Input / Turbine Speed Sensor "A" (NT) Circuit',
    symptoms: 'Erratic shifting, harsh 1-2 shift, speedometer works normally.',
    causes: [
      'Failed NT input turbine speed sensor on top of U140F transmission case',
      'Damaged wiring near battery tray / airbox bracket',
    ],
    fixes: [
      'Monitor "U140F Input Turbine Speed (NT)" in Live Data; should track near engine RPM in Park/Neutral.',
      'Replace NT sensor (89413-08020) if signal drops to 0 RPM while idling.',
    ],
    techsuiteAction: 'Live Data: U140F Input Turbine Speed (NT)',
  },

  // ABS / VSC / TRAC & AWD System
  {
    code: 'C0200',
    ecuId: 'ABS_VSC',
    system: 'ABS / Wheel Speed',
    severity: 'Moderate',
    title: 'Right Front Wheel Speed Sensor Signal Malfunction',
    symptoms: 'ABS, VSC, and TRAC OFF lights illuminated; ABS disabled.',
    causes: [
      'Broken front-right ABS wheel speed sensor wire near strut flex point',
      'Rust/iron filings stuck to magnetic sensor tip or cracked reluctor tone ring on CV axle',
    ],
    fixes: [
      'Inspect CV axle tone ring teeth for rust expansion/cracking and clean sensor face.',
      'Replace front-right ABS sensor if resistance is open (spec ~1.0–1.3 kΩ).',
    ],
  },
  {
    code: 'C0205',
    ecuId: 'ABS_VSC',
    system: 'ABS / Wheel Speed',
    severity: 'Moderate',
    title: 'Left Front Wheel Speed Sensor Signal Malfunction',
    symptoms: 'ABS, VSC, and TRAC warning lamps on.',
    causes: [
      'Damaged front-left sensor cable or corroded wheel well plug',
      'Split reluctor ring on front-left CV joint',
    ],
    fixes: [
      'Check sensor resistance and inspect front-left axle tone ring.',
      'Clear ABS/VSC DTCs after repair.',
    ],
  },
  {
    code: 'C0210',
    ecuId: 'ABS_VSC',
    system: 'ABS / AWD Rear Speed',
    severity: 'Moderate',
    title: 'Right Rear Wheel Speed Sensor Signal Malfunction',
    symptoms: 'ABS/VSC/TRAC lights on; AWD viscous coupling operates mechanically but traction intervention disabled.',
    causes: [
      'Corroded rear hub sensor or pinched wire near rear trailing arm',
      'Rear hub bearing play causing air-gap wobble',
    ],
    fixes: [
      'Check rear-right wheel bearing play and clean magnetic hub ring.',
      'Inspect harness above rear subframe.',
    ],
  },
  {
    code: 'C0215',
    ecuId: 'ABS_VSC',
    system: 'ABS / AWD Rear Speed',
    severity: 'Moderate',
    title: 'Left Rear Wheel Speed Sensor Signal Malfunction',
    symptoms: 'ABS/VSC/TRAC lights on.',
    causes: [
      'Failed rear-left ABS sensor or corroded connector behind rear knuckle',
      'Damaged wiring along rear suspension arm',
    ],
    fixes: [
      'Test sensor continuity and replace sensor/harness as needed.',
    ],
  },
  {
    code: 'C1201',
    ecuId: 'ABS_VSC',
    system: 'VSC / Engine Link',
    severity: 'Advisory',
    title: 'Engine Control System Malfunction (VSC/TRAC Fail-Safe)',
    symptoms: 'VSC + TRAC OFF lights illuminate alongside Check Engine Light.',
    causes: [
      'Automatic secondary code set by ABS/VSC ECU whenever the 2AZ-FE ECM stores any emissions/engine DTC (such as P0420 or P0171)',
    ],
    fixes: [
      'Do NOT replace ABS/VSC parts for C1201 alone.',
      'Diagnose and clear the underlying Engine ECM DTC first; C1201 clears automatically once ECM fault is resolved.',
    ],
  },
  {
    code: 'C1231',
    ecuId: 'ABS_VSC',
    system: 'VSC Steering Sensor',
    severity: 'Moderate',
    title: 'Steering Angle Sensor Circuit Malfunction',
    symptoms: 'VSC/TRAC lights on after alignment, clockspring work, or battery disconnect.',
    causes: [
      'Lost steering angle zero-point memory after battery disconnection or wheel alignment',
      'Faulty spiral cable / steering angle sensor under steering wheel',
    ],
    fixes: [
      'Check "Steering Angle Sensor" in Live Data: confirm it reads 0.0° with wheels straight and tracks smoothly when turning.',
      'Park on level ground with wheels straight and run "VSC Yaw Rate & Decel Sensor Zero-Point Calibration" in Customize.',
    ],
    techsuiteAction: 'VSC Yaw Rate & Decel Sensor Zero-Point Calibration',
  },
  {
    code: 'C1336',
    ecuId: 'ABS_VSC',
    system: 'VSC Yaw / Decel Sensor',
    severity: 'Moderate',
    title: 'Zero Point Calibration of Deceleration Sensor Undone',
    symptoms: 'VSC and TRAC OFF lights blinking or solid after clearing ABS codes or replacing yaw sensor.',
    causes: [
      'Zero-point memory cleared without completing level-ground calibration procedure',
    ],
    fixes: [
      'Park ACA20 on a flat, level surface, shift to Park, center steering wheel, and run "VSC Yaw Rate & Decel Sensor Zero-Point Calibration".',
    ],
    techsuiteAction: 'VSC Yaw Rate & Decel Sensor Zero-Point Calibration',
  },

  // Main Body ECU, Cluster & Immobilizer
  {
    code: 'B1242',
    ecuId: 'BODY',
    system: 'Wireless Door Lock',
    severity: 'Advisory',
    title: 'Wireless Door Lock Receiver Circuit Communication Malfunction',
    symptoms: 'Key fob intermittent or unresponsive; doors still lock with interior switch.',
    causes: [
      'Weak CR2016/CR2032 key fob battery or low 12V vehicle battery during cranking',
      'Corroded connector at wireless receiver module in left rear quarter panel',
    ],
    fixes: [
      'Replace fob battery and clear stored Body ECU DTCs.',
      'If fob lost sync, run "Wireless Key Fob Transmitter Registration" in Customize.',
    ],
    techsuiteAction: 'Wireless Key Fob Transmitter Registration',
  },
  {
    code: 'B1244',
    ecuId: 'BODY',
    system: 'Lighting / Twilight',
    severity: 'Advisory',
    title: 'Light Sensor Circuit Malfunction',
    symptoms: 'Auto headlights stay ON during daytime (fail-safe) where auto-light equipped.',
    causes: [
      'Blocked or disconnected solar/twilight sensor on top of dashboard',
      'Normal diagnostic flag if tested indoors/dark garage',
    ],
    fixes: [
      'Shine a bright flashlight directly on the dash twilight sensor and re-scan Body ECU.',
    ],
  },
  {
    code: 'B2799',
    ecuId: 'IMMO',
    system: 'Transponder Immobilizer',
    severity: 'Critical',
    title: 'Engine Immobilizer System Malfunction',
    symptoms: 'Engine cranks, fires for 1–2 seconds, then stalls immediately; security light keeps blinking.',
    causes: [
      'ECM was replaced without syncing rolling code to existing Transponder Key ECU (0x75)',
      'Unregistered key or damaged transponder antenna coil around ignition cylinder',
      'Broken communication wire (IMI/IMO) between Immobilizer ECU and Engine ECM',
    ],
    fixes: [
      'After an ECM swap, insert a registered Master Key (IG ON, engine off), connect a battery maintainer, and run "ECM / Transponder Immobilizer Communication Resync" for 30 minutes.',
      'Verify transponder amplifier coil ring around key cylinder.',
    ],
    techsuiteAction: 'ECM / Transponder Immobilizer Communication Resync',
  },
  {
    code: 'U0100',
    ecuId: 'COMBI',
    system: 'BEAN / K-Line Network',
    severity: 'Critical',
    title: 'Lost Communication with ECM / PCM "A"',
    symptoms: 'Cluster gauges drop to zero, no-start or crank-no-fire, multiple warning lamps.',
    causes: [
      'Missing ECM ignition power (EFI Main Relay or 20A/15A EFI fuse)',
      'Poor ECM ground strap on intake manifold / cylinder head',
      'Failed Engine ECM',
    ],
    fixes: [
      'Check EFI Main Relay, AM2 fuse, and clean engine-to-chassis ground straps.',
      'Verify K-Line Pin 7 continuity and 12V supply at OBD-II Pin 16.',
    ],
  },
];
