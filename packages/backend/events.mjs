export function check(condition, message = 'Invalid input', status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status })
}
export const code = x => typeof x === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(x)
export function ist(x) {
  if (typeof x !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+05:30$/.test(x)) return false
  const time = Date.parse(x)
  return Number.isFinite(time) && new Date(time + 19800000).toISOString().slice(0,19) === x.slice(0,19)
}

export function validate(e) {
  check(e && code(e.eventId) && code(e.station) && ist(e.reportedAt) && e.source === 'simulator')
  if (e.type === 'facility') {
    check(code(e.facilityId) && [true,false,null].includes(e.indoorOpen) &&
      e.serviceId == null && e.newArr == null && e.newDep == null)
    return ['Facilities', e.station + ':' + e.facilityId]
  }
  check(code(e.serviceId) && e.facilityId == null && e.indoorOpen == null)
  if (e.type === 'delay') {
    check((e.newArr != null || e.newDep != null) && [e.newArr,e.newDep].every(v => v == null || ist(v)))
  } else check(e.type === 'cancellation' && e.newArr == null && e.newDep == null)
  return ['ServiceState', e.serviceId]
}

export async function transact(db, simulation, plan) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const version = (await db.get('Events', simulation, '#version'))?.version ?? 0
    const { writes, result } = await plan(version + 1)
    if (!writes || await db.commit(simulation, version, writes)) return result
  }
  check(false, 'Replay busy, retry', 409)
}

export function ingest(db, simulation, e, recompute) {
  const [name, id] = validate(e)
  return transact(db, simulation, async version => {
    if (await db.get('Events', simulation, e.eventId)) return { result: { status: 'duplicate' } }
    const writes = [{ name:'Events', id:e.eventId, unique:true, value:{ reportedAt:e.reportedAt } }]
    const old = await db.get(name, simulation, id)
    if (old && old.reportedAt >= e.reportedAt) return { writes, result:{ status:'ignored' } }
    const state = { ...old, reportedAt:e.reportedAt, eventId:e.eventId, version, station:e.station }
    if (name === 'Facilities') state.indoorOpen = e.indoorOpen
    else if (e.type === 'cancellation') state.cancelled = true
    else {
      if (e.newArr) state.arrival = { station:e.station, time:e.newArr }
      if (e.newDep) state.departure = { station:e.station, time:e.newDep }
    }
    writes.push({ name, id, value:state, timestamp:e.reportedAt })
    writes.push(...await recompute({ name, id, state, version, event:e }))
    return { writes, result:{ status:'accepted', version } }
  })
}
