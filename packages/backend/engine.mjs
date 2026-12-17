// Temporary simulator adapter until Member 1 supplies the corridor engine.
export const alternatives = [
  ['A','Earlier','22:10','05:20',350,0],
  ['B','Indoor','22:40','05:50',500,50],
  ['C','Express','22:00','05:00',750,15]
]
export const minutes = (later,earlier) => (Date.parse(later)-Date.parse(earlier))/60000
const time = (day,hm) => '2026-12-'+day+'T'+hm+':00+05:30'

function apply(leg,services) {
  const state = services.get(leg.serviceId)
  return {
    ...leg, cancelled:!!state?.cancelled,
    dep:state?.departure?.station === leg.from ? state.departure.time : leg.dep,
    arr:state?.arrival?.station === leg.to ? state.arrival.time : leg.arr
  }
}

export function affected(trip, event) {
  if (event.type === 'facility') return trip.legs.some(l=>l.to === event.station)
  return trip.legs.some(l=>l.serviceId === event.serviceId) ||
    (trip.legs.some(l=>l.to === 'AGC') && alternatives.some(([id])=>event.serviceId === 'SIM-'+id))
}

export function route(trip, { services, facilities }, baseline=false) {
  const { prefs } = trip
  const transferMin = prefs.transferMin + prefs.extraTransferMin
  const legs = trip.legs.map(l=>apply(l,services))
  const links = legs.slice(1).map((next,i)=>{
    const { to:station, arr } = legs[i]
    const marginMin = minutes(next.dep,arr)-transferMin
    const cancelled = legs[i].cancelled || next.cancelled
    const status = cancelled || marginMin<0 ? 'failed' : marginMin<10 ? 'tight' : 'feasible'
    return { station, arr, dep:next.dep, transferMin, marginMin, status, cancelled }
  })
  const connection = links.find(c=>c.status==='failed') ?? links.find(c=>c.status==='tight') ?? links[0]
  const result = { itineraryId:trip.itineraryId, connection, keepOriginal:true,
    options:[], recommendation:null, noRoute:null }
  if (connection.status !== 'failed') return result
  const i = links.indexOf(connection)
  if (legs[i].cancelled || connection.station !== 'AGC' || legs.at(-1).to !== 'BPL' ||
      !connection.arr.startsWith('2026-12-17')) {
    result.noRoute = 'No simulated replacement from this position. Verify with staff.'
    return result
  }
  const room = facilities.get('AGC:room')
  const open = room ? room.indoorOpen : true // Page 2 confirms access for the sample.
  let reachable = 0, affordable = 0
  for (const [id,label,d,a,extraFare,cover] of alternatives) {
    const { dep,arr,cancelled } = apply({ serviceId:'SIM-'+id, from:'AGC', to:'BPL',
      dep:time(17,d), arr:time(18,a) },services)
    const waitMin = minutes(dep,connection.arr)-transferMin
    if (cancelled || waitMin<0 || arr<=dep) continue
    reachable++
    if (extraFare>prefs.maxExtraFare) continue
    affordable++
    if (arr>prefs.arriveBy) continue
    const covered = Math.min(waitMin,cover)
    const outdoorMin = { min:waitMin-(open===false ? 0 : covered), max:waitMin-(open ? covered : 0) }
    result.options.push({ id,label,dep,arr,extraFare,transfers:i+1,waitMin,outdoorMin,
      indoorConfirmed:open===true && covered>0, seatConfirmed:false })
  }
  const earliest = baseline || prefs.waiting==='earliest'
  result.options.sort((a,b)=>(earliest ? 0 : a.outdoorMin.max-b.outdoorMin.max) ||
    minutes(a.arr,b.arr) || a.extraFare-b.extraFare)
  const [best,other] = result.options
  if (!best) {
    result.noRoute = !reachable ? 'No reachable service. Verify departures.' :
      !affordable ? 'No affordable service. Review the budget?' : 'No arrival by the deadline. Review it?'
    return result
  }
  let explanation = 'Recommend '+best.id+' for ₹'+best.extraFare+' extra.'
  if (other) explanation += ' Compared with '+other.id+': '+
    (best.outdoorMin.max-other.outdoorMin.max)+' min outdoors, ₹'+(best.extraFare-other.extraFare)+
    ' fare difference and '+minutes(best.arr,other.arr)+' min arrival difference.'
  if (open===null) explanation += ' Indoor access is uncertain. Ranking assumes no cover.'
  result.recommendation = { optionId:best.id, explanation }
  return result
}
