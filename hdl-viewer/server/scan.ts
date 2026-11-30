import fs from 'node:fs'
import path from 'node:path'

export interface ScannedFile {
  path: string
  content: string
}

const SKIP_DIRS = new Set(['node_modules', 'bin', 'obj'])

/** Reads every file under `root` (subfolders included) whose extension is in `exts` (lower case, with the dot). */
export function scanFiles(root: string, exts: string[]): ScannedFile[] {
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
      } else if (e.isFile() && exts.includes(path.extname(e.name).toLowerCase())) {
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

/** Every .hdl file under `root`. */
export const scanHdl = (root: string) => scanFiles(root, ['.hdl'])

/** Every Markdown (.md) file under `root`: shown as pages next to the chips. */
export const scanDocs = (root: string) => scanFiles(root, ['.md'])

/** Extensions whose changes make the page reload. */
export const WATCHED_EXTS = ['.hdl', '.md']
