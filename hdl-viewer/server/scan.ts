import fs from 'node:fs'
import path from 'node:path'

export interface ScannedFile {
  path: string
  content: string
}

const SKIP_DIRS = new Set(['node_modules', 'bin', 'obj'])

/** Reads every .hdl file under `root` (subfolders included). */
export function scanHdl(root: string): ScannedFile[] {
  const out: ScannedFile[] = []
  const walk = (dir: string) => {
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      const full = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) walk(full)
      } else if (e.isFile() && e.name.toLowerCase().endsWith('.hdl')) {
        out.push({
          path: path.relative(root, full).split(path.sep).join('/'),
          content: fs.readFileSync(full, 'utf8'),
        })
      }
    }
  }
  walk(root)
  return out.sort((a, b) => a.path.localeCompare(b.path))
}
