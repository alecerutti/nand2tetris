# HDL Viewer

Viewer and tester for nand2tetris `.hdl` chips. Point it at a folder, it finds every
`.hdl` file (subfolders included) and for each chip it shows:

- **truth table**: the rows written in the file's comment, checked by simulating your
  implementation, plus the full computed table for small chips;
- **schematic**: parts and wires, laid out automatically. You can drag the blocks around;
  **Auto** restores the automatic layout, which is also how every chip opens;
- **chip block**: the chip itself drawn as the block other chips see when they use it as a part,
  with its IN and OUT pins wired to it;
- **memory map** (only for `Memory`): the address space as a proportional bar plus a table
  with first/last address, size, selecting `address[14..13]` bits and symbol of RAM, Screen and Keyboard;
- Nand gate and DFF counts, errors (unknown pins, width mismatches, unconnected wires,
  combinational loops…) and the source with the relevant lines highlighted.

It also shows the **Markdown (`.md`) files** of the folder as pages, e.g. the notes of a
project without chips such as `project4/README.md` (Hack machine language).

## Start (Windows)

Double-click **`HDL-Viewer.exe`**. Nothing to install by hand. The launcher:

1. checks [Node.js](https://nodejs.org) 20 or later. If it is missing or too old, it offers
   to install it with `winget`, or opens nodejs.org;
2. runs `npm install` in a console window, only the first time or when
   `package.json` / `package-lock.json` change;
3. starts the server in the background and opens the browser at <http://localhost:5173>.
   If that port is busy, it uses the next free one.

HDL Viewer then stays in the **notification area** (the icon next to the clock):

- double-click it to open the page again;
- right-click it for *Change HDL folder…*, *Show HDL folder in Explorer*, *Show server log*
  and *Quit HDL Viewer*. Quitting also stops the server.

Starting the exe again while it is running just reopens the page.
If `package.json` or `package-lock.json` change while it runs (e.g. after a `git pull` that adds
a package), it stops the server, runs `npm install` again and restarts it; the open page reloads by itself.
The folder shown by default is `..\project-submissions`. You can also drop a folder onto
`HDL-Viewer.exe` to open it. The chosen folder is remembered in
`%LOCALAPPDATA%\HDL Viewer\settings.txt`, together with the server log.
To keep the icon handy, right-click the exe → *Pin to Start*, or *Send to → Desktop*.

When you save a `.hdl` or `.md` file the page refreshes by itself.

The exe is built from [`launcher/HdlViewer.cs`](launcher/HdlViewer.cs) with the C# compiler
that comes with Windows. To rebuild it after changing the launcher, run `launcher\build.ps1`.
The icon comes from `launcher\make-icon.ps1`.

From a terminal (any OS): `npm install`, then `npm run dev`. Use the `HDL_ROOT` environment
variable to choose the folder.

## Usage

- **Tree on the left**: folders and chips, with each chip's test result. Rows marked ≡ are `.md` pages,
  listed by their first `#` heading. The "Filter" box searches the paths (and the page titles).
- **Markdown pages**: rendered with [marked](https://marked.js.org) (GitHub-style tables included).
  Relative links to other `.md` or `.hdl` files open inside the viewer; **Markdown** shows the raw text.
- **Schematic**: drag the blocks, scroll to zoom and drag the background to pan.
  The buttons at the bottom left zoom, fit the whole schematic and show it full screen (Esc exits).
  Wires are grey, buses (more than 1 bit) thicker. With the mouse over a wire, that wire turns blue
  and is drawn on top, while the other wires fade.
  Double-click a block to open that chip. The browser's Back button works.
  Positions moved by hand are remembered per chip until you press **Auto**
  or change the chip's parts.
- **Truth table**: written in the `/** */` comment above `CHIP`. The convention is described in [HDL-COMMENTS.md](HDL-COMMENTS.md).
- The border between the truth table and the schematic can be dragged to change how much room each one gets.

## Command-line check

```powershell
npm run check                          # checks every chip in ..\project-submissions
npm run check -- C:\other\folder
```

It exits with a non-zero code if any chip has errors or failing tests,
so it can be used in a script too.

## How it works

| Part | Where |
|---|---|
| HDL parser, connection analysis, gate counts | `src/hdl/parser.ts`, `src/hdl/library.ts` |
| Simulator (expands down to Nand/DFF, then evaluates in topological order) | `src/hdl/simulator.ts` |
| Built-in chips (Nand, DFF, registers, RAM, Screen, Keyboard, ROM32K, CPU, Memory…) | `src/hdl/builtins.ts` |
| Truth tables and sequences | `src/hdl/tester.ts`, `src/hdl/doc.ts`, `src/hdl/values.ts` |
| Schematic layout ([ELK](https://eclipse.dev/elk/), *layered* algorithm) | `src/ui/layout.ts` |
| User interface ([React Flow](https://reactflow.dev)) | `src/ui/` |
| Chip block and memory map | `src/ui/ChipBlock.tsx`, `src/ui/MemoryMap.tsx` |
| Markdown pages | `src/ui/DocView.tsx`, `src/ui/docs.ts` |
| Server: reading the files and live reload | `vite.config.ts`, `server/scan.ts` |
| Windows launcher (`HDL-Viewer.exe`) | `launcher/` |

Some design choices:

- **Part lookup**: a chip is looked up first in the same folder, then anywhere in the tree,
  finally among the built-ins. This is why `project5/Memory` finds `project3/RAM16K`.
- **Very large chips**: above 25,000 gates a part is simulated with its built-in version.
  For example, inside `RAM16K` each `RAM4K` would need more than a million gates. The page
  says so: in that case the test only checks the level of the chip you have open.
- **Layout**: positions and wire routes are computed by ELK. After you move a block by hand,
  its wires follow a simple step route, which may cross other blocks;
  **Auto** goes back to the clean layout.

## Development

```powershell
npm test            # automated tests (parser, simulator, errors)
npm run typecheck
```
