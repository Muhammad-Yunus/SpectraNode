<div align="center">

# SpectraNode • Web DSP Analyzer

**Zero-backend, browser-native visual node DSP workbench and real-time RF spectrum analyzer powered by WebUSB RTL2832U hardware and Web Audio API.**

[![TypeScript](https://img.shields.io/badge/TypeScript-7.0-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=0F172A)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8.3-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![WebUSB API](https://img.shields.io/badge/Hardware-WebUSB_RTL2832U-2563EB?style=for-the-badge&logo=usb&logoColor=white)](https://developer.mozilla.org/en-US/docs/Web/API/WebUSB_API)
[![Web Audio API](https://img.shields.io/badge/Audio-Web_Audio_48kHz-4F46E5?style=for-the-badge)](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API)
[![Zero Backend](https://img.shields.io/badge/Architecture-Zero_Backend-059669?style=for-the-badge)](#system-architecture)

</div>

---

## Overview

**SpectraNode** turns any WebUSB-capable Chromium browser into a high-precision, node-based Software Defined Radio (SDR) receiver and Digital Signal Processing (DSP) workbench. It communicates directly with physical **Realtek RTL2832U + Rafael Micro R820T / R820T2** USB dongles (or genuine `rtl_sdr` `.cu8` binary IQ captures) without native plugins, daemons, or backend servers.

### Key Capabilities

- **Native WebUSB RTL2832U + R820T2 Driver** — Vendor control transfers (`0x40`/`0xC0`), I2C repeater gating, chip probing (`0x69`/`0x96`), fractional-N PLL tuning (`24–1766 MHz`), crystal PPM correction, R820T2 IF bandwidth & LNA/Mixer/VGA gain staging, dynamic bulk endpoint discovery, and hot-plug disconnect detection.
- **Graph-Aware Real-Time DSP Engine** — Single-pole IIR DC blocker, RMS automatic gain control (AGC), complex NCO frequency translator + Blackman-windowed sinc FIR decimating filter, polar WBFM discriminator with `75µs`/`50µs` de-emphasis, 19 kHz stereo pilot lock detector, and squelch gating.
- **IEC 62106 RDS 57 kHz BPSK Decoder** — Costas phase recovery, 1187.5 bps Manchester biphase clock recovery, and 26-bit CRC-10 offset-word syndrome verification (`A/B/C/C'/D`) extracting live **PI**, **PS**, and **RadioText (RT)**.
- **60 FPS Instrumentation Canvas** — Interactive node graph with pan/zoom, live port wiring, minimap, draggable passband frequency ruler, 2048-point Hann-windowed Radix-2 FFT spectrum, and synchronized Viridis/Plasma waterfall spectrogram.

---

## Screenshots

### Visual Node DSP Workspace & Telemetry Dock
![SpectraNode Workspace](docs/app-workspace.png)

<details>
<summary>View Additional Screenshots (WebUSB Hardware Setup & Node Library)</summary>

| WebUSB Hardware & Driver Interface | Interactive DSP Node Library |
| :---: | :---: |
| ![Hardware Setup](docs/hardware-webusb.png) | ![Node Library](docs/node-library.png) |

</details>

---

## Project Structure

```text
rtl-sdr-node-web-dsp/
├── docs/                                # Application screenshots & documentation assets
│   ├── app-workspace.png
│   ├── hardware-webusb.png
│   └── node-library.png
├── src/
│   ├── components/
│   │   ├── canvas/
│   │   │   ├── DspNodeCard.tsx          # Frosted-glass node cards & 60 FPS Canvas 2D mini-scopes
│   │   │   └── NodeGraphCanvas.tsx      # Pan/zoom/drag/wire SVG+HTML node graph & minimap
│   │   ├── dock/
│   │   │   └── BottomDock.tsx           # 60 FPS FFT spectrum, waterfall & signal overview table
│   │   ├── FrequencyRuler.tsx           # Interactive MHz ruler with draggable passband bracket
│   │   ├── HardwareModal.tsx            # WebUSB pairing, PPM calibration & .cu8 capture loader
│   │   ├── LeftRail.tsx                 # Vertical tool rail & floating drawers (Library/Inspector)
│   │   └── TopBar.tsx                   # Hardware status pill, RF tuner, gain, transport & JSON I/O
│   ├── data/
│   │   └── defaultGraph.ts              # Default 7-node WBFM/RDS topology, presets & catalog
│   ├── dsp/
│   │   └── dspEngine.ts                 # Radix-2 FFT, DC/AGC, FIR decimator, WBFM, RDS & WebAudio
│   ├── hardware/
│   │   └── rtlsdrWebUsb.ts              # Native WebUSB RTL2832U + R820T2 driver & bulk loop
│   ├── types/
│   │   ├── dsp.ts                       # Core graph, hardware diagnostics & telemetry interfaces
│   │   └── webusb.d.ts                  # W3C WebUSB ambient TypeScript declarations
│   ├── App.tsx                          # Root state orchestration & graph-aware DSP execution
│   ├── index.css                        # Tailwind CSS v4 tokens, typography & dot-grid canvas
│   └── main.tsx                         # React 19 entry point
├── index.html                           # Fonts (Plus Jakarta Sans, JetBrains Mono) & SEO meta
├── metadata.json                        # Application manifest metadata
├── package.json                         # Scripts and dependencies
├── tsconfig.json                        # Strict TypeScript compiler configuration
└── vite.config.ts                       # Vite 8 + Tailwind CSS v4 build configuration
```

---

## System Architecture

All signal acquisition, DSP mathematics, spectrum analysis, and audio playback execute **100% client-side** inside the browser:

```text
+-----------------------------------------------------------------------------------+
|                        Physical RTL2832U + R820T2 USB Dongle                      |
|                    (or genuine rtl_sdr 8-bit unsigned .cu8 capture)               |
+-----------------------------------------+-----------------------------------------+
                                          | USB Bulk IN (EP1) / Uint8 Interleaved IQ
                                          v
+-----------------------------------------------------------------------------------+
|  1. Hardware Abstraction Layer (src/hardware/rtlsdrWebUsb.ts)                     |
|     • Control Transfers (0x40/0xC0) & I2C Repeater Gate                           |
|     • R820T2 Fractional-N PLL Tuning, PPM Offset, Gain Table & IF Bandwidth       |
+-----------------------------------------+-----------------------------------------+
                                          | Float32Array Normalized IQ [-1.0, +1.0]
                                          v
+-----------------------------------------------------------------------------------+
|  2. Graph-Aware DSP Pipeline (src/dsp/dspEngine.ts)                               |
|     • DC Blocker (IIR HPF) & RMS Automatic Gain Control                           |
|     • 2048-pt Hann-Windowed Cooley-Tukey Radix-2 FFT (dBm PSD)                    |
|     • Complex NCO Mixer + 31-Tap Windowed-Sinc FIR Decimator (2.4 MSPS -> 240 kHz)|
|     • Optional Power Squelch Gate                                                 |
|     +-------------------------------+---------------------------------------------+
|     |                               |                                             |
|     v                               v                                             |
|  WBFM Polar Discriminator      57 kHz RDS BPSK Decoder (IEC 62106)                |
|  • atan2 Phase Delta           • Costas Phase Recovery & 1187.5 bps Clock         |
|  • 19 kHz Stereo Pilot PLL     • Differential Manchester + CRC-10 Offset Check    |
|  • 75µs/50µs De-Emphasis       • Live PI / PS / RadioText Group Extraction        |
+-----+-------------------------------+---------------------------------------------+
      | 48 kHz PCM Ring Buffer        | 60 FPS Shared TypedArray Buffers
      v                               v
+---------------------------+   +---------------------------------------------------+
|  Web Audio API Sink       |   |  Canvas 2D & React 19 Instrumentation UI            |
|  AudioContext @ 48 kHz    |   |  • Node Scopes, Main FFT, Viridis/Plasma Waterfall|
+---------------------------+   +---------------------------------------------------+
```

---

## Tech Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **UI Framework** | React 19 + TypeScript 7 | Modular interactive node canvas, drawers, and controls |
| **Styling** | Tailwind CSS v4 (`@tailwindcss/vite`) | Light-mode precision instrumentation tokens & frosted surfaces |
| **Icons** | Lucide React | Clean vector instrumentation glyphs |
| **Hardware I/O** | W3C WebUSB API | Zero-plugin direct USB control & bulk IQ transfers to RTL2832U |
| **Audio Output** | Web Audio API | 48 kHz ring-buffered real-time demodulated audio playback |
| **Visualization** | HTML5 Canvas 2D | 60 FPS FFT PSD traces, spectrograms, constellations & oscilloscopes |
| **Bundler** | Vite 8 | Fast ESM development and optimized static production bundle |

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

# 3. Start development server on http://localhost:3000
npm run dev
```

### Production Build

```bash
# Build optimized static assets into dist/
npm run build

# Preview production bundle locally
npm run preview
```

---

## How to Deploy

Because the application has **zero backend dependencies**, the compiled `dist/` directory can be hosted on any HTTPS static CDN or container service (HTTPS is mandatory in production for WebUSB and Web Audio APIs):

- **Cloudflare Pages / Vercel / Netlify:**
  - **Build command:** `npm run build`
  - **Output directory:** `dist`
- **GitHub Pages:** Publish the `dist/` artifact via GitHub Actions (`actions/deploy-pages`).
- **Nginx / Docker Static Container:** Serve `dist/` over TLS (`https://`) with standard SPA fallback (`try_files $uri /index.html;`).
