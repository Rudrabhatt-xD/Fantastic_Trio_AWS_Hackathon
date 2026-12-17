import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ingest, validate } from './events.mjs'

const mock = name => JSON.parse(readFileSync(new URL('../app/src/api/mocks/'+name+'.json',import.meta.url)))
const delay = mock('update')
function memory() {
  const data = new Map()
  return {
    get: (name,s,id) => data.get([name,s,id].join('/')),
    list: (name,s) => [...data].filter(([k])=>k.startsWith(name+'/'+s+'/')).map(([,v])=>v),
    commit(name, version, writes) {
      if ((this.get('Events',name,'#version')?.version ?? 0) !== version) return false
      data.set('Events/'+name+'/#version',{ version:version+1 })
      for (const w of writes) data.set([w.name,name,w.id].join('/'),{ ...w.value, id:w.id })
      return true
    }
  }
}
test('atomic duplicate suppression and ordering',async()=>{
  const db=memory()
  const send=e=>ingest(db,'demo',e,()=>[])
  assert.deepEqual((await Promise.all([send(delay),send(delay)])).map(x=>x.status),['accepted','duplicate'])
  for (const time of ['20:09','20:10']) {
    const e={...delay,eventId:'old'+time.slice(-2),reportedAt:delay.reportedAt.replace('20:10',time)}
    assert.equal((await send(e)).status,'ignored')
    assert.equal((await send(e)).status,'duplicate')
  }
  assert.equal(db.get('ServiceState','demo',delay.serviceId).eventId,delay.eventId)
})
test('reject invalid events and impossible IST dates',()=>{
  for (const patch of [{newArr:null},{reportedAt:'yesterday'},{type:'unknown'},{source:'live'},
    {newArr:'2026-02-30T11:10:00+05:30'}]) assert.throws(()=>validate({...delay,...patch}))
})
