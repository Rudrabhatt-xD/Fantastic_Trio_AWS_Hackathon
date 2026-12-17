export async function handler(event) {
  if (event.routeKey === 'GET /health') {
    return { statusCode: 200, body: JSON.stringify({ service: 'FogRescue', simulated: true }) }
  }
  const { request } = await import('./api.mjs')
  return request(await import('./store.mjs'),event)
}
