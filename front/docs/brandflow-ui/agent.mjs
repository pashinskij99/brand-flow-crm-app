import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const docs = path.dirname(fileURLToPath(import.meta.url))
const root = process.cwd()
const read = name => fs.readFileSync(path.join(docs, name), 'utf8').replace(/\r/g, '')
const sections = new Map(read('SCREENS.md').split(/^## /m).slice(1).map(text => {
  const [heading, flow, ui] = text.split('\n')
  return [heading.split(' | ')[0], { heading, text: text.trim(), flow: flow.split(' ').slice(1), ui: ui.split(' ').slice(1) }]
}))
const [command = 'list', ...args] = process.argv.slice(2)
const fail = message => { throw new Error(message) }
function list() {
  console.log('node docs/brandflow-ui/agent.mjs brief <key> | flow <key> | check [src/...tsx ...]')
  for (const entry of sections.values()) console.log(entry.heading)
}
function section() {
  if (args.length !== 1 || !sections.has(args[0])) fail('Оберіть один ключ із list.')
  return sections.get(args[0])
}
function flow(entry) {
  const lines = read('FLOW.md').split('\n')
  let active = false
  console.log('Snapshot of the supplied UX flow. Verify current product docs and contracts before implementation.')
  for (const line of lines) {
    const m = line.match(/^#{2,3} (\d+(?:\.\d+)?)\.? /)
    if (m) active = entry.flow.some(key => key === m[1] || m[1].startsWith(key + '.'))
    if (active) console.log(line)
  }
}
function brief(entry) {
  console.log(read('CORE.md').trim() + '\n\n## ' + entry.text + '\n')
  const cfgPath = path.join(root,'components.json')
  const dir = path.join(root,'src/components/ui')
  if (!fs.existsSync(cfgPath)) {
    console.log('No components.json here. Run from front/ for the local inventory.')
    return
  }
  const cfg = JSON.parse(fs.readFileSync(cfgPath,'utf8'))
  if (cfg.style !== 'base-mira' || cfg.aliases?.ui !== '@/components/ui' || cfg.tailwind?.baseColor !== 'mist' || cfg.iconLibrary !== 'lucide') {
    fail('UI config changed. Reconcile the actual aliases, tokens and style before adding components.')
  }
  if (!fs.existsSync(dir)) {
    console.log('Cannot confirm the UI folder. Inspect tsconfig paths and existing shared exports first.')
    return
  }
  const found = entry.ui.filter(name=> ['.tsx','.ts','.jsx','.js','/index.ts','/index.tsx'].some(ext=>fs.existsSync(path.join(dir,name+ext))))
  console.log('UI files found (verify exports) — ' + (found.join(', ') || 'none'))
  console.log('Candidates without a matching file (use only what the task needs) — ' + (entry.ui.filter(x=>!found.includes(x)).join(', ') || 'none'))
  console.log('More detail if needed — node docs/brandflow-ui/agent.mjs flow ' + args[0])
}
function changed() {
  const git = (...flags) => execFileSync('git',flags,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']})
  let main
  try { git('rev-parse','--verify','HEAD'); main = true } catch { main = false }
  const files = main ? git('diff','--relative','--diff-filter=ACMRT','--name-only','-z','HEAD','--','src') : git('ls-files','--cached','-z','--','src')
  const other = git('ls-files','--others','--exclude-standard','-z','--','src')
  return [...new Set((files + other).split('\0').filter(Boolean))].filter(f=>/\.[jt]sx$/.test(f) && fs.existsSync(f))
}
function check() {
  if (!fs.existsSync('components.json') || !fs.existsSync('src')) fail('Запусти з front/.')
  let files
  try { files = args.length ? args : changed() } catch { fail('Git недоступний. Передай явні шляхи до TSX/JSX у front/src.') }
  let ts
  try { ts = createRequire(path.join(root,'package.json'))('typescript') }
  catch { fail('Для check потрібен локальний typescript з devDependencies фронтенду.') }
  let count = 0, warnings = 0, errors = 0
  const projectSrc = fs.realpathSync('src')
  for (const f of files) {
    const real = fs.realpathSync(f)
    if (!real.startsWith(projectSrc + path.sep) || !/\.[jt]sx$/i.test(real)) fail('Очікується TSX/JSX у src — ' + f)
    const rel = path.relative(projectSrc,real).split(path.sep).join('/')
    if (/^components\/ui\/|(^|\/)(__tests__|test|fixtures)\/|\.(test|spec|stories)\.[jt]sx$/.test(rel)) continue
    count++
    const source = ts.createSourceFile(f,fs.readFileSync(real,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX)
    const report = (node, message, error=false) => {
      const {line,character} = source.getLineAndCharacterOfPosition(node.getStart(source))
      if (error) errors++; else warnings++
      console.log((error?'ERROR ':'REVIEW ') + f + ':' + (line+1) + ':' + (character+1) + ' — ' + message)
    }
    for (const diag of source.parseDiagnostics || []) {
      const line = source.getLineAndCharacterOfPosition(diag.start || 0).line + 1
      console.log('ERROR ' + f + ':' + line + ' — ' + ts.flattenDiagnosticMessageText(diag.messageText,' '))
      errors++
    }
    function visit(n) {
      if (ts.isImportDeclaration(n)) {
        const mod = n.moduleSpecifier.text
        if (/^(@radix-ui\/|radix-ui(?:\/|$)|@mui\/|@chakra-ui\/|antd(?:\/|$)|@headlessui\/|react-icons(?:\/|$)|@heroicons\/)/.test(mod))
          report(n,'Use the local shadcn and Lucide exports. Check for a conflicting library.')
        if (mod.startsWith('@base-ui/')) report(n,'Check for a shadcn wrapper before using Base UI directly.')
      }
      if (ts.isCallExpression(n) && /^(window\.)?(confirm|alert|prompt)$/.test(n.expression.getText(source)))
        report(n,'Replace a browser dialog with the appropriate shadcn component.')
      if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) {
        const tag = n.tagName.getText(source)
        const props = n.attributes.properties.filter(ts.isJsxAttribute)
        const attr = key => props.find(a=>a.name.getText(source)===key)
        if (['button','input','textarea','select','dialog'].includes(tag))
          report(n,'Check shadcn equivalent for <'+tag+'>. Document a necessary native exception.')
        if (attr('asChild')) report(n,'Check the real Base Mira API. Do not assume Radix asChild.')
        if (['div','span','tr','li'].includes(tag) && attr('onClick')) report(n,'Use an accessible link or action with keyboard support.')
        if (tag==='Button' && /icon/.test(attr('size')?.getText(source) || '') && !attr('aria-label') && !attr('aria-labelledby'))
          report(n,'Verify the icon button has a meaningful accessible name, including any sr-only text.')
        if (attr('className')) {
          const cls = attr('className').getText(source)
          if (/(?:text|bg|ring|border|from|to|fill|stroke)-(?:white\b|black\b|(?:red|blue|green|slate|amber|emerald|violet|gray|zinc|neutral|indigo|stone|rose|yellow|teal|sky|cyan|lime|orange|fuchsia|purple|pink)-\d+|\[(?:#|rgb|oklch|hsl))/.test(cls)) report(n,'Check hard-coded colors against semantic tokens in both themes.')
          if (/\b(?:heading-(?:xl|lg|md)|animate-infinite-scroll|text-[4-9]xl)\b/.test(cls)) report(n,'Check marketing typography or animation on a CRM surface.')
        }
      }
      ts.forEachChild(n, visit)
    }
    visit(source)
  }
  console.log('UI scan — files ' + count + ', review ' + warnings + ', syntax errors ' + errors + '. No visual or runtime checks performed.')
  if (!count) console.log('No matching files checked. Pass changed TSX/JSX paths directly.')
  if (errors) process.exitCode = 1
  else if (!count) process.exitCode = 2
}
try {
  if (command==='list') list()
  else if (command==='brief') brief(section())
  else if (command==='flow') flow(section())
  else if (command==='check') check()
  else fail('Use list, brief, flow or check.')
} catch (error) { console.error(error.message); process.exitCode = 2 }
