<div align="center">

# SpectraNode • Web DSP Analyzer

**Browser-native visual DSP workbench, real-time RF spectrum analyzer, and WebUSB RTL-SDR receiver with SQLite-isolated multi-project workspaces.**

[![TypeScript](https://img.shields.io/badge/TypeScript-7.0-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=0F172A)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8.3-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![WebUSB API](https://img.shields.io/badge/Hardware-WebUSB_RTL2832U-2563EB?style=for-the-badge&logo=usb&logoColor=white)](https://developer.mozilla.org/en-US/docs/Web/API/WebUSB_API)
[![Web Audio API](https://img.shields.io/badge/Audio-Web_Audio_48kHz-4F46E5?style=for-the-badge)](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API)
[![Drizzle SQLite](https://img.shields.io/badge/Workspace-SQLite_%2B_Drizzle_ORM-059669?style=for-the-badge)](https://orm.drizzle.team/)

</div>

---

## Overview

**SpectraNode** turns any WebUSB-capable Chromium browser into a high-precision, node-based Software Defined Radio (SDR) receiver and Digital Signal Processing (DSP) workbench. It streams live raw IQ directly from physical **Realtek RTL2832U + Rafael Micro R820T / R820T2 / R828D** USB dongles (or genuine `rtl_sdr` `.cu8` binary captures) via **WebUSB**, executes real-time DSP math in the browser, and persists isolated multi-project DSP pipelines in **SQLite** using **Drizzle ORM**.

### Key Capabilities

- **Native WebUSB RTL2832U + R820T2 / R828D Driver** — Serialized vendor control transfers (`0x40`/`0xC0`), I2C repeater gating, tuner auto-probing (`0x34` / `0x74`), Low-IF (`3.57 MHz`) single-ADC configuration, fractional-N PLL tuning (`24–1766 MHz`), crystal PPM correction, LNA/Mixer/VGA gain staging, dynamic bulk endpoint discovery, automatic V3 re-sync on Play, and hot-plug disconnect recovery.
- **45+ Block DSP Library & Signal-Contract DAG Validator** — Enforces acyclic DAG execution and strict typed port contracts (`IQ`, `Audio`, `Bits/Data`, and polymorphic passthrough propagation) across RF mixers, decimators, filters, carrier/timing sync loops, demodulators, audio processors, and decoders.
- **Real-Time Multi-Stage DSP Engine** — Zero-IF IIR DC blocker, Gram-Schmidt I/Q imbalance corrector, sigma impulse noise blanker, RMS AGC, complex NCO translator + configurable windowed-sinc FIR (`31/63/127` taps; Hann/Hamming/Blackman/Kaiser), power squelch gate, **WBFM**, **NFM**, **AM**, **Synchronous AM (SAM)**, **SSB Weaver (USB/LSB)**, **Quadrature**, and **Envelope** demodulation, plus audio notch, CW peak resonator, digital/Wiener noise reduction, VAD, and peak limiter.
- **IEC 62106 RDS 57 kHz BPSK Decoder** — Costas phase recovery, 1187.5 bps Manchester biphase clock recovery, and 26-bit CRC-10 offset-word syndrome verification (`A/B/C/C'/D`) extracting live **PI**, **PS**, **PTY**, and **RadioText (RT)**.
- **SDR#-Style Tuning & HiDPI Instrumentation UI** — Seven-segment green per-digit VFO (`Hz`–`100 MHz` wheel/click tuning), horizontal mouse-wheel Frequency Ruler, contextual **Block Properties** right drawer, auto-detecting RF/Channel-IQ/Audio canvas FFT & waterfall scopes, and a slide-up HiDPI `devicePixelRatio` **FFT Spectrum & Live Waterfall** dock with built-in EMA smoothing and Viridis/Plasma colormap controls.
- **Isolated Multi-Project Workspaces (SQLite + Drizzle ORM)** — Manage multiple independent RTL-SDR DSP pipelines (`WBFM + RDS`, `NFM + Squelch`, `Airband AM`, `Spectrum Tap`) with automatic schema creation on server start, debounced auto-save, rename, duplicate, and `.cu8` / JSON export.

---

## Screenshots

### Visual Node DSP Workspace & Live RTL2832U Telemetry
![SpectraNode Workspace](docs/app-workspace.png)

---

## Project Structure

```text
rtl-sdr-node-web-dsp/
├── docs/                                # Application screenshots & documentation assets
│   └── app-workspace.png
├── src/
│   ├── components/
│   │   ├── canvas/
│   │   │   ├── DspNodeCard.tsx          # Precision node cards, inline controls & 60 FPS mini-scopes
│   │   │   └── NodeGraphCanvas.tsx      # Pan/zoom/drag/wire SVG+HTML node graph, DAG badge & minimap
│   │   ├── dock/
│   │   │   └── BottomDock.tsx           # Slide-up HiDPI FFT spectrum, waterfall, settings & overview table
│   │   ├── BlockPropertiesDrawer.tsx    # Right-side property inspector on block click (params, bypass, links)
│   │   ├── FrequencyRuler.tsx           # Interactive MHz ruler with left/right wheel panning
│   │   ├── HardwareModal.tsx            # WebUSB pairing, V3 Re-Sync, PPM calibration & .cu8 capture loader
│   │   ├── LeftRail.tsx                 # Workspace manager, 45+ Node Library, Hardware & Presets drawers
│   │   ├── SdrSharpVfo.tsx              # Seven-segment green per-digit SDR# frequency controller
│   │   └── TopBar.tsx                   # Hardware status pill, VFO, sample rate, gain, Play/Pause & JSON I/O
│   ├── data/
│   │   ├── defaultGraph.ts              # Default WBFM/RDS graph, project templates & RF band presets
│   │   └── nodeCatalog.ts               # Categorized 45+ DSP block catalog & port signal signatures
│   ├── db/
│   │   ├── index.ts                     # SQLite (better-sqlite3) connection & auto schema bootstrap
│   │   └── schema.ts                    # Drizzle ORM `projects` table definition
│   ├── dsp/
│   │   ├── dagValidator.ts              # Cycle detection, signal-contract validation & path analysis
│   │   └── dspEngine.ts                 # Radix-2 FFT, conditioning, FIR, demodulators, RDS & Web Audio sink
│   ├── hardware/
│   │   └── rtlsdrWebUsb.ts              # Native WebUSB RTL2832U + R820T2/R828D driver & bulk IQ pump
│   ├── types/
│   │   ├── dsp.ts                       # Graph, node params, hardware diagnostics, RDS & project types
│   │   └── webusb.d.ts                  # W3C WebUSB ambient TypeScript declarations
│   ├── App.tsx                          # Root orchestration, project sync, WebUSB pump & DAG DSP sync
│   ├── index.css                        # Tailwind CSS v4 tokens, typography, sliders & dot-grid canvas
│   └── main.tsx                         # React 19 entry point
├── server.ts                            # Express API server (/api/projects) + Vite dev/static middleware
├── index.html                           # Fonts (Plus Jakarta Sans, JetBrains Mono) & metadata
├── metadata.json                        # Application manifest metadata
├── package.json                         # Scripts and dependencies
├── tsconfig.json                        # Strict TypeScript compiler configuration
└── vite.config.ts                       # Vite 8 + Tailwind CSS v4 build configuration
```

---

## System Architecture

Signal acquisition and real-time DSP math execute **client-side** in the browser for ultra-low-latency audio and 60 FPS canvas scopes, while **Express + SQLite (Drizzle ORM)** manages isolated multi-project workspace persistence:

```text
+-----------------------------------------------------------------------------------+
|                        Physical RTL2832U + R820T2 / R828D Dongle                  |
|                    (or genuine rtl_sdr 8-bit unsigned .cu8 capture)               |
+-----------------------------------------+-----------------------------------------+
                                          | USB Bulk IN (EP1) / Uint8 Interleaved IQ
                                          v
+-----------------------------------------------------------------------------------+
|  1. WebUSB Hardware Driver (src/hardware/rtlsdrWebUsb.ts)                         |
|     • Serialized Control Transfers & I2C Repeater Gate                            |
|     • Low-IF (3.57 MHz) Single-ADC Setup, Fractional-N PLL & Gain Table           |
|     • Automatic Hardware Re-Sync & FIFO Flush on Play                             |
+-----------------------------------------+-----------------------------------------+
                                          | Float32Array Normalized IQ [-1.0, +1.0]
                                          v
+-----------------------------------------------------------------------------------+
|  2. DAG-Validated Real-Time DSP Engine (src/dsp/dspEngine.ts & dagValidator.ts)   |
|     • Conditioning: IIR DC Blocker, I/Q Balancer, Impulse Noise Blanker, RMS AGC    |
|     • Channelizer: Complex NCO / DDC + Windowed-Sinc FIR (31/63/127 taps)         |
|     • Power Squelch Gate & 2048-pt Radix-2 FFT (RF / Channel IQ / Audio PSD)      |
|     +-------------------------------+---------------------------------------------+
|     |                               |                                             |
|     v                               v                                             |
|  Audio Demodulators            57 kHz RDS BPSK Decoder (IEC 62106)                |
|  • WBFM / NFM / Quadrature     • Costas Phase Recovery & 1187.5 bps Clock         |
|  • AM / SAM (PLL) / Envelope   • Differential Manchester + CRC-10 Offset Check    |
|  • SSB Weaver (USB/LSB) + BFO  • Live PI / PS / PTY / RadioText Extraction        |
|  • Audio BPF / Notch / DNR / CW Peak / VAD / Limiter                              |
+-----+-------------------------------+---------------------------------------------+
      | 48 kHz PCM Ring Buffer        | 60 FPS Shared TypedArrays
      v                               v
+---------------------------+   +---------------------------------------------------+
|  Web Audio API Sink       |   |  HiDPI Canvas 2D + React 19 Workbench             |
|  AudioContext @ 48 kHz    |   |  • ResizeObserver + DPR FFT & Waterfall           |
+---------------------------+   |  • Right Block Properties Drawer & Node Scopes    |
                                +-------------------------+-------------------------+
                                                          | REST JSON (/api/projects)
                                                          v
                                +---------------------------------------------------+
                                |  Express + Drizzle ORM + SQLite (data/*.db)       |
                                |  Auto-migrated isolated multi-project storage     |
                                +---------------------------------------------------+
```

---

## Tech Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **UI Framework** | React 19 + TypeScript 7 | Interactive node canvas, right properties drawer, VFO & slide-up scopes |
| **Styling** | Tailwind CSS v4 (`@tailwindcss/vite`) | Precision instrumentation tokens, crisp 1px hairline borders & sliders |
| **Icons** | Lucide React | Clean vector instrumentation glyphs |
| **Hardware I/O** | W3C WebUSB API | Zero-plugin direct USB control & bulk IQ transfers to RTL2832U |
| **Audio Output** | Web Audio API | 48 kHz ring-buffered real-time demodulated audio playback |
| **Visualization** | HTML5 Canvas 2D (`ResizeObserver` + DPR) | Sharp HiDPI FFT PSD traces, Viridis/Plasma waterfalls & constellations |
| **Backend & DB** | Express 4 + `better-sqlite3` + Drizzle ORM | Auto-bootstrapped SQLite persistence for isolated SDR projects |
| **Bundler** | Vite 8 + `tsx` | Unified full-stack dev middleware & optimized production bundle |

---

## How to Build & Run Locally

### Prerequisites

- **Node.js** `>= 20.x` and `npm`
- A Chromium-based browser (**Chrome**, **Edge**, or **Brave**) over `localhost` or **HTTPS** (required by the WebUSB security model)
- **OS USB Driver Setup (for physical RTL2832U dongles):**
  - **Windows:** Run [Zadig](https://zadig.akeo.ie/), enable *Options → List All Devices*, select `Bulk-In, Interface (Interface 0)` (VID `0x0BDA` / PID `0x2838`), and replace the driver with **WinUSB**.
  - **Linux:** Unload the conflicting kernel DVB-T module so WebUSB can claim Interface 0:
    ```bash
    sudo rmmod dvb_usb_rtl28xxu rtl2832
    ```
  - **macOS:** Close any active SDR processes (`rtl_tcp`, GQRX, CubicSDR) before pairing.

### Installation & Development

```bash
# 1. Install dependencies
npm install

# 2. Type-check with TypeScript
npm run lint

# 3. Start full-stack Express + Vite server on http://localhost:3000
npm run dev
```

SQLite database files are automatically created under `data/spectranode.db` (configurable via `SQLITE_DB_PATH`) with schema auto-creation on startup.

### Production Build & Start

```bash
# Build optimized client bundle into dist/
npm run build

# Start production Express server serving dist/ and /api/projects on port 3000
NODE_ENV=production npm start
```
