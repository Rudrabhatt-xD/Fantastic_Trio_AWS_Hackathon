export async function handler(event) {
  if (event.routeKey === 'GET /health') {
    return { statusCode: 200, body: JSON.stringify({ service: 'FogRescue', simulated: true }) }
  }
  return { statusCode: 404 }
}
