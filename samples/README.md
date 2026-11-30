# Public samples

These files are fictional and deliberately generic. They contain no vendor,
board, company or private-project names.

| File | Use |
| --- | --- |
| `Application.map` | Cortex-M4 application: 128 KiB flash context, 1 KiB pages, 32 KiB SRAM, 30 objects, library members, ramfunc, CRC tail, removed sections and an `UNINIT` IPC slot. |
| `Bootloader.map` | 16 KiB bootloader image at `0x08000000`; open it next to `Application.map` to see sibling-map overlay. |
| `build-history.log` | Five `Program Size:` lines for the build trend chart. |
| `generic-cortex-m.ld` | GNU LD `MEMORY` block with `128K` / `32K` and an extra CCM region. |
| `generic-gcc.map` | GNU LD memory configuration and input-section rows. |

Open `Application.map` with **Embedded Map Viewer: Open Visualization**. The
built-in demo command uses the same generator plus a sample partition set.
