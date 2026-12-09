# XA20 TechSuite

OBD-II and Toyota KWP2000 diagnostic, parameter customization, and bi-directional active test workstation built for the **2004–2005 Toyota RAV4 (ACA20)** equipped with the **2AZ-FE 2.4L DOHC VVT-i** engine and **U140F 4-speed automatic AWD transaxle**.

Supports **J2534 MINI-VCI OBD2-to-USB** cables (`MVCI32.dll`), **Bluetooth ELM327** adapters (SPP & BLE), and **USB ELM327** interfaces on **Windows 7 SP1 or later**.

---

## Vehicle & Protocol Coverage

Unlike 2006+ (XA30) RAV4 models that use CAN-bus (ISO 15765-4), the 2004–2005 ACA20 communicates over **OBD-II Pin 7 (K-Line)** using **ISO 9141-2 / ISO 14230-4 (KWP2000)** at **10,400 baud**:

| Module | Address | Header | Capabilities |
| :--- | :---: | :---: | :--- |
| **Engine & ECT (2AZ-FE / U140F)** | `0x10` | `68 6A F1` | Live PIDs, U140F ATF temp & solenoids, ISC/ETCS-i & ECT memory resets, DTCs & Freeze Frame |
| **ABS / VSC / TRAC** | `0x28` | `82 28 F1` | Yaw rate & steering angle telemetry, Yaw/Decel zero-point calibration, DTC read/clear |
| **Main Body & Multiplex ECU** | `0x40` | `82 40 F1` | Wireless door locks, answer-back chirp/hazards, dome fade timers, headlight auto-off, window key-off timer |
| **Combination Meter** | `0x60` | `82 60 F1` | Driver & passenger seatbelt buzzer toggles, key-in-ignition chime cadence |
| **SRS Airbag Center Sensor** | `0x58` | `82 58 F1` | Module identification & fault code monitoring |
| **Transponder Immobilizer** | `0x75` | `82 75 F1` | Key registration status & ECU sync monitoring |

---

## Features

- **Customize Parameters & Reset Utilities**
  - Wireless 2-step unlock vs. single-press all-door unlock
  - Answer-back piezo chirp & hazard flash settings
  - Auto re-lock timer (30s / 60s / Off) & remote panic button
  - Interior dome light fade-out timer (7.5s / 15s / 30s) & illuminated entry
  - Headlight auto-off battery-saver delay & power window key-off timer
  - Driver/passenger seatbelt warning buzzer & key-in-ignition chime cadence
  - Key-cylinder 2-step unlock, ignition-ON fob inhibit, DRL mode, rear wiper interval, moonroof one-touch, and theft-deterrent arming delay
  - Wireless key fob transmitter registration/erase utility
  - **2AZ-FE ETCS-i / ISC Idle Speed Learned Value Reset**
  - **U140F Adaptive Shift & Line Pressure Memory Reset**
  - **A/F & LTFT Reset**, **Knock Correction (KCS) Reset**, **VSC Yaw/Decel Zero-Point Calibration**, and **ECM/Immobilizer Resync**
  - JSON configuration backup and restore
- **Live Data Stream**
  - Real-time 2AZ-FE engine, U140F transaxle (`ATF Temp`, `NT Turbine RPM`, `SLT mA`, commanded gear), VSC/ABS sensors, and Body door/key switch bitmasks
  - Interactive 4-channel SVG oscilloscope plotter and CSV datalog export
- **Bi-Directional Active Tests (KWP2000 Mode `0x30`)**
  - Individual cylinder fuel injector cut (`#1`–`#4`), injection volume trim (`-12.5%` to `+25%`), and ETCS-i electronic throttle sweep
  - Radiator cooling fan relays, A/C magnetic clutch, fuel pump relay, VVT-i Bank 1 OCV, and EVAP purge VSV
  - U140F gear override (`1st`–`4th`), `SLT` line pressure solenoid sweep, and torque converter lock-up (`SLU`) actuation
  - Power door lock motors, dome light, buzzer, turn/hazard flashers, headlamps/taillights, front wipers/washer, rear defogger, and Combination Meter gauge sweep
- **Diagnostic Trouble Codes & Repair Database**
  - Multi-module stored/pending DTC scanner with Mode `0x02` freeze-frame snapshot and Mode `0x04` / KWP `0x14` clear
  - Searchable ACA20 Trouble Code Database detailing symptoms, 2AZ-FE / U140F / VSC / Body root causes (including known ECM shift-solenoid solder faults), and step-by-step fixes
- **Windows 7+ J2534 & Bluetooth Bridge + Bench Emulator**
  - Exportable zero-dependency Python 3.8+ bridge (`rav4_win7_bridge.py`) with `MVCI32.dll` registry auto-discovery, Win32 Bluetooth COM driver, and standalone `--cli` mode
  - Built-in ACA20 Bench ECU Emulator for offline testing without a vehicle connected

---

## Hardware & OS Compatibility

| Interface | Windows 7 SP1 / 8 | Windows 10 / 11 | Notes |
| :--- | :---: | :---: | :--- |
| **J2534 MINI-VCI USB (`MVCI32.dll`)** | Via Win7 Bridge | Via Win7 Bridge | Requires 32-bit Python (x86) because `MVCI32.dll` is 32-bit |
| **Bluetooth ELM327 (SPP COM Port)** | Via Win7 Bridge | Direct (Web Serial) or Bridge | Pair adapter in Windows and note outgoing `COMx` port |
| **Bluetooth Low Energy (BLE 4.0+)** | Not supported natively | Direct (Web Bluetooth) | Tested with GATT serial ELM327 adapters (Chrome/Edge) |
| **USB ELM327 (FTDI / CH340)** | Via Win7 Bridge | Direct (Web Serial) or Bridge | Standard 38400 or 115200 baud |

---

## Getting Started — Option 1: Native Windows C++ App (Visual Studio, No Node.js or Python Required)

A standalone, zero-dependency **Win32 C++17** version is included in `/cpp/` and compiles directly in **Microsoft Visual Studio** into a single `XA20TechSuite.exe` compatible with **Windows 7 SP1 or later**:

1. Install **Visual Studio 2022** (or Visual Studio 2019) with the **Desktop development with C++** workload.
2. Open `cpp\XA20TechSuite.sln`. *(If using VS 2019, accept the one-click "Retarget Projects" prompt).*
3. Ensure the solution platform is set to **`Win32` (x86)** (required so the app can load 32-bit `MVCI32.dll` directly in-process).
4. Set configuration to **`Release`** and press **`Ctrl + Shift + B`** (Build Solution).
5. Run `cpp\Release\XA20TechSuite.exe`. It is statically linked (`/MT`), requires no Node.js, no Python, and no external DLLs, and directly supports:
   - **J2534 MINI-VCI USB (`MVCI32.dll`)** via native Win32 `LoadLibraryW` + Windows Registry auto-discovery
   - **Bluetooth SPP / USB ELM327 COM Ports** via native Win32 `CreateFileW("\\.\COMx")`
   - **ACA20 Bench ECU Emulator** for offline testing

---

## Getting Started — Option 2: Web UI (Optional)

### Prerequisites
- Node.js 18+ and `npm`

### Run the Web Application
```bash
npm install
npm run dev
```
Open `http://localhost:3000` in your browser.

### Production Build & Type Check
```bash
npm run lint
npm run build
```

---

## Windows 7+ J2534 MINI-VCI & Bluetooth Bridge Setup

Browsers cannot directly invoke 32-bit Windows J2534 PassThru DLLs (`MVCI32.dll`) or open Bluetooth SPP COM ports on Windows 7. Use the built-in local bridge generated from the **Win7 Bridge** tab inside the app:

1. Install your **XHorse MVCI Driver for TOYOTA TIS** (or pair your Bluetooth ELM327 adapter and note its outgoing `COMx` port in Device Manager).
2. Install **32-bit Python 3.8.10 (Windows x86)** — Python 3.8 is the final release supporting Windows 7 SP1, and the 32-bit build is required to load 32-bit `MVCI32.dll`.
3. In the app, open the **Win7 Bridge** tab and download:
   - `rav4_win7_bridge.py`
   - `run_bridge_win7.bat`
   - `README_WIN7.txt`
4. Place all three files in the same folder and double-click `run_bridge_win7.bat`.
5. Click **Connect Vehicle** in XA20 TechSuite and select **J2534 MINI-VCI USB / Win7+ Bridge** (leave Target as `AUTO` for MINI-VCI, or enter `COM4` for a Bluetooth COM port).

For headless command-line diagnostics on Windows 7 without a browser:
```bat
py -3-32 rav4_win7_bridge.py --cli
```

---

## Safety Notice

- Perform ECU parameter writes (`Customize`) and learned-value resets with **Ignition ON, Engine OFF (KOEO)** and a healthy 12V battery (`>= 12.2 V`).
- Only run U140F transaxle gear overrides or VVT-i OCV active tests under safe workshop conditions as noted in each test card.
- Always take a JSON backup from the **Customize** toolbar before modifying factory Body ECU or Combination Meter settings.
