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

import { recommendation, recompute } from './recommend.mjs'
const trip=mock('itinerary')
const recovery={...delay,eventId:'recover',serviceId:'SIM-1215',newArr:null,
  newDep:delay.newArr.replace('21:25','22:00'),reportedAt:delay.reportedAt.replace('20:10','20:20')}
const close={...delay,eventId:'close',type:'facility',serviceId:null,newArr:null,
  facilityId:'room',indoorOpen:false,reportedAt:delay.reportedAt.replace('20:10','20:15')}
test('Agra recovers without overwriting the itinerary or duplicating history',async()=>{
  const db=memory(), id=trip.itineraryId
  const send=e=>ingest(db,'s',e,recompute(db,'s'))
  const read=()=>db.get('Recommendations','s',id)
  db.commit('s',0,[{name:'Itineraries',id,value:trip},
    recommendation(trip,{services:new Map(),facilities:new Map()},null,null,'created','created')])
  assert.equal(read().current.connection.marginMin,25)
  await send(delay)
  assert.equal(read().current.connection.marginMin,-10)
  assert.equal(read().current.recommendation.optionId,'B')
  await send({...delay,eventId:'repeat',reportedAt:delay.reportedAt.replace('20:10','20:11')})
  assert.equal(read().changeId,delay.eventId)
  await send(close)
  assert.equal(read().previous.recommendation.optionId,'B')
  assert.equal(read().current.recommendation.optionId,'A')
  await send(recovery)
  assert.equal(read().current.connection.marginMin,20)
  assert.equal(read().current.recommendation,null)
  assert.deepEqual(db.get('Itineraries','s',id).legs,mock('itinerary').legs)
})

import { request } from './api.mjs'
function client(db=memory()) {
  return async (routeKey,body,token,status=200,queryStringParameters)=>{
    const res=await request(db,{routeKey,body:JSON.stringify(body),pathParameters:{id:trip.itineraryId},
      headers:token?{authorization:'Bearer '+token}:{},queryStringParameters})
    assert.equal(res.statusCode,status,res.body)
    return JSON.parse(res.body)
  }
}
const post='POST /itineraries', update='POST /updates', get='GET /itineraries/{id}', read=get+'/options'
test('contract replay, validation and isolated sessions',async()=>{
  const call=client()
  await call(post,{...trip,legs:[]},null,400)
  const {replayToken:t}=await call(post,trip,null,201)
  const {replayToken:other}=await call(post,trip,null,201)
  await call(post,trip,t,409)
  await call(update,delay,null,401)
  await call(update,delay,t)
  assert.deepEqual(await call(get,null,t),trip)
  assert.equal((await call(read,null,t)).connection.marginMin,-10)
  assert.equal((await call(read,null,other)).connection.marginMin,25)
})
