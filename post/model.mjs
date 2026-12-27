export function parse(input) {
  const s = input.trim()
  if (!s || s.length > 65536) throw Error('Enter a shorter, non-empty command.')
  if (s.startsWith(':')) {
    const [,op,arg=''] = /^:(\S*)\s*([\s\S]*)$/.exec(s)
    if (['undo','redo','export','inspect'].includes(op) && !arg) return [op,{}]
    if (op === 'help' || op === 'describe') return ['describe',arg ? {query:arg} : {}]
    if (op === 'type') return ['eval',{expr:arg}]
    if (op === 'check') return ['check',{expr:arg}]
    if (op === 'replace') return ['replace',{source:arg}]
    if (op === 'delete') return ['delete',{name:arg}]
    throw Error('Unknown command. Try :help')
  }
  return /^(let|fn|type|on|import)\s/.test(s) ? ['define',{source:s}] : ['eval',{expr:s}]
}

export function incomplete(s) {
  let depth=0, quote=false
  for (let i=0;i<s.length;i++) {
    if (quote && s[i]==='\\') { i++; continue }
    if (s[i]==='"') quote=!quote
    else if (!quote && '([{'.includes(s[i])) depth++
    else if (!quote && ')]}'.includes(s[i])) depth--
  }
  return quote || depth>0 || /[=+*/,{-]\s*$/.test(s)
}

// Each grant belongs to a fresh private MessagePort. No bearer token in storage.
export function grant(start) {
  let seq=0, remaining=12, active=true
  return {
    revoke(){ active=false },
    alive(now){ return active && now-start<90000 },
    accept(m,now,version) {
      if (!this.alive(now) || !m || m.seq!==seq+1 || m.version!==version ||
          !['draft','submit','inspect','release'].includes(m.op) || seq>=100) return false
      if (m.op==='draft' && (typeof m.text!=='string' || m.text.length>4096)) return false
      if (m.op==='submit' && !remaining) return false
      if (m.op==='submit') remaining--
      seq++
      return true
    }
  }
}

export function format(r) {
  if (r.status!=='ok') return [r.error?.message, ...(r.diagnostics||[]).map(d=>d.message)]
    .filter(Boolean).join('\n') || r.status
  return r.discovery?.compact ?? r.exportedSource ?? r.presentation?.textFallback ??
    (r.value!==undefined ? JSON.stringify(r.value,null,2) :
      r.definitions?.map(d=>d.source).join('\n') || r.typeString || 'OK')
}
