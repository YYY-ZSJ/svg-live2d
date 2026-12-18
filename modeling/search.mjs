// 从独立技能读取同一批资料，按编号合并，避免维护另一份总表。
import {readFileSync} from 'node:fs'
import {parseArgs} from 'node:util'
import tools from './tools.json' with {type:'json'}

function collect(file) {
  const index = new Map()
  for (const {id, skill} of tools) {
    const data = readFileSync(new URL('../'+skill+'/references/'+file+'.jsonl', import.meta.url), 'utf8')
    for (const line of data.trim().split(/\r?\n/)) {
      const row = JSON.parse(line)
      const other = index.get(row.id)
      if (!/^[\dA-F]{10}$/.test(row.id) || !row.title || !row.skills?.includes(id)) {
        throw Error('索引条目无效 '+skill+' '+row.id)
      }
      if (other && JSON.stringify(other) !== line) throw Error('同一编号的内容不一致 '+row.id)
      index.set(row.id, row)
    }
  }
  return index
}

function verify(refs, notes) {
  for (const item of refs.values()) {
    if (!item.notes?.length || !['http:', 'https:'].includes(new URL(item.url).protocol)) {
      throw Error('来源记录缺失 '+item.id)
    }
  }
  for (const item of notes.values()) {
    if (!item.text || item.refs?.some(id => !refs.has(id))) throw Error('摘记或链接缺失 '+item.id)
  }
  console.log(refs.size+' 个来源 · '+notes.size+' 段摘记')
}

function main() {
  const flag = {type:'boolean'}, str = {type:'string'}
  const {values, positionals} = parseArgs({allowPositionals:true, options:{
    check:flag, notes:flag, skill:str, course:str, help:flag
  }})
  const refs = collect('资料索引'), notes = collect('制作摘记')
  if (values.check) return verify(refs, notes)
  const courses = new Set([...refs.values()].flatMap(r => Object.keys(r.syllabus ?? {})))
  if (values.help || (!positionals.length && !values.course)) {
    console.log('node modeling/search.mjs [--notes] [--skill '+tools.map(t=>t.id).join('|')+'] 关键词 [更多词]')
    console.log('--course 按课表检索，可选 '+[...courses].join('、')+'。--check 检查编号和引用。')
    return
  }
  const {skill,course} = values
  if (skill !== undefined && !tools.some(t=>t.id===skill)) throw Error('未知专题，请用 --help 查看')
  if (course !== undefined && (values.notes || !courses.has(course))) throw Error('请指定资料课表，见 --help')
  const terms = positionals.map(t => t.toLowerCase())
  const rows = [...(values.notes ? notes : refs).values()].filter(row => {
    if (skill && !row.skills.includes(skill)) return false
    if (course && !row.syllabus?.[course]) return false
    const text = JSON.stringify(row).toLowerCase()
    return terms.every(q => text.includes(q))
  })
  if (course) rows.sort((a,b) => a.syllabus[course] - b.syllabus[course])
  for (const row of rows) {
    const no = course ? row.syllabus[course]+'. ' : ''
    const info = values.notes ? [row.project+' '+row.versions.join('、'),row.text] : [row.url,...row.notes]
    console.log([no+row.id+'　'+row.title,...info].join('\n')+'\n')
  }
  console.log('找到 '+rows.length+' 条')
}
try { main() } catch (error) { console.error(error.message); process.exitCode = 1 }
