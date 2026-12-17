import { isDeepStrictEqual } from 'node:util'
import { affected, route } from './engine.mjs'

export async function snapshot(db, simulation) {
  const read = async name => new Map((await db.list(name,simulation)).map(item=>[item.id,item]))
  return { services:await read('ServiceState'), facilities:await read('Facilities') }
}

export function recommendation(trip, context, old, updatedAt, changeId, reason, engine=route) {
  const current = engine(trip,context)
  const changed = !old || !isDeepStrictEqual(current,old.current)
  return { name:'Recommendations', id:trip.itineraryId, value: {
    current, updatedAt,
    previous:changed ? old?.current ?? null : old.previous,
    reason:changed ? reason : old.reason,
    changeId:changed ? changeId : old.changeId
  } }
}

export function recompute(db,simulation,engine=route) {
  return async ({ name,id,state,event })=>{
    const trips = (await db.list('Itineraries',simulation)).filter(t=>affected(t,event))
    if (!trips.length) return []
    const context = await snapshot(db,simulation)
    const map = name==='Facilities' ? context.facilities : context.services
    map.set(id,state)
    return Promise.all(trips.map(async trip=>{
      const old = await db.get('Recommendations',simulation,trip.itineraryId)
      const reason = event.type==='facility' ? id+' indoor access '+(
        state.indoorOpen===null ? 'unknown' : state.indoorOpen ? 'opened' : 'closed') :
        id+' '+event.type+' at '+event.station
      return recommendation(trip,context,old,
        old?.updatedAt > event.reportedAt ? old.updatedAt : event.reportedAt,event.eventId,reason,engine)
    }))
  }
}
