import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { check, code, ist, ingest, transact } from './events.mjs'
import { snapshot, recommendation, recompute } from './recommend.mjs'
import { affected } from './engine.mjs'

const hash = token => createHash('sha256').update(token).digest('hex')
const secret = () => randomBytes(32).toString('hex')
const integer = n => Number.isSafeInteger(n) && n>=0 && n<=1000000

function itinerary(input) {
  const { itineraryId=randomUUID(), legs, prefs } = input
  check(code(itineraryId) && Array.isArray(legs) && legs.length>=2 && legs.length<=8)
  const clean = legs.map((leg,i)=>{
    check(leg && code(leg.serviceId) && code(leg.from) && code(leg.to) && leg.from!==leg.to)
    check(ist(leg.dep) && ist(leg.arr) && leg.dep<leg.arr)
    check(!i || (legs[i-1].to===leg.from && legs[i-1].arr<=leg.dep))
    const { serviceId,from,to,dep,arr }=leg
    return { serviceId,from,to,dep,arr }
  })
  check(prefs && [prefs.transferMin,prefs.extraTransferMin,prefs.maxExtraFare].every(integer) &&
    ist(prefs.arriveBy) && ['least_outdoor','earliest'].includes(prefs.waiting))
  const { transferMin,extraTransferMin,maxExtraFare,arriveBy,waiting }=prefs
  return { itineraryId, legs:clean, prefs:{ transferMin,extraTransferMin,maxExtraFare,arriveBy,waiting }, companionToken:null }
}

async function create(db,simulation,trip) {
  const id = trip.itineraryId
  return transact(db,simulation,async ()=>{
    check(!await db.get('Itineraries',simulation,id),'Itinerary already exists',409)
    check((await db.list('Itineraries',simulation)).length<20,'Replay full',409)
    const context = await snapshot(db,simulation)
    const times = [...context.services,...context.facilities].filter(([key,value])=>
      affected(trip,{type:key.includes(':')?'facility':'delay',station:value.station,serviceId:key})
    ).map(([,v])=>v.reportedAt)
    return { result:{ itineraryId:id }, writes:[
      { name:'Itineraries',id,value:trip,unique:true },
      recommendation(trip,context,null,times.sort().at(-1)??null,'#created','Scheduled journey')
    ] }
  })
}

function options(record) {
  const { current,updatedAt,previous,changeId,reason }=record
  return { ...current,updatedAt,previous,changeId,reason,simulated:true }
}

async function dispatch(db,event) {
  const route = event.routeKey
  let input={}
  if (route.startsWith('POST ')) {
    check(!event.isBase64Encoded && typeof event.body==='string' && event.body.length<=16384)
    try { input=JSON.parse(event.body) } catch { check(false,'Invalid JSON') }
    check(input && typeof input==='object' && !Array.isArray(input))
  }
  const auth = event.headers?.authorization
  const fresh = route==='POST /itineraries' && !auth
  const token = fresh ? secret() : auth?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
  check(token,'Replay token required',401)
  const simulation = hash(token)
  if (route==='POST /itineraries') {
    const result = await create(db,simulation,itinerary(input))
    return fresh ? { ...result, replayToken:token } : result
  }
  check(await db.get('Events',simulation,'#version'),'Unknown replay',404)
  if (route==='POST /updates') return ingest(db,simulation,input,recompute(db,simulation))
  const id=event.pathParameters?.id
  check(code(id))
  const trip=await db.get('Itineraries',simulation,id)
  check(trip,'Unknown itinerary',404)
  if (route==='GET /itineraries/{id}') return itinerary(trip)
  if (route==='GET /itineraries/{id}/options') return options(await db.get('Recommendations',simulation,id))
  check(false,'Unknown route',404)
}

export async function request(db,event) {
  const headers={'content-type':'application/json','cache-control':'no-store'}
  try {
    const data=await dispatch(db,event)
    return { statusCode:event.routeKey==='POST /itineraries'?201:200, headers, body:JSON.stringify(data) }
  } catch (error) {
    if (!error.status) console.error('Backend failure',error.name)
    return { statusCode:error.status??500, headers,
      body:JSON.stringify({ error:error.status ? error.message : 'Internal error' }) }
  }
}
