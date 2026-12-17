# FogRescue interface contracts

**Draft for the three-member kickoff.** All journey data is simulated. These examples reproduce the [team board](https://claude.ai/artifact/Mk9ymDfg123MTtAfVUtozS) Contracts tab. They show one scenario. The team still needs to agree on the other response states before locking the shared types.

Use full IST timestamps with the date and offset, whole minutes for durations, and INR for extra fares. Preserve nulls and field names when exchanging JSON.

## `POST /itineraries`

M3 sends the passenger's planned journey to M2. Keep the scheduled legs intact when a delay arrives.

[Mock JSON](../packages/app/src/api/mocks/itinerary.json)

```json
{
  "itineraryId": "it-001",
  "legs": [
    {
      "serviceId": "SIM-1201",
      "from": "NDLS",
      "to": "AGC",
      "dep": "2026-12-17T18:10:00+05:30",
      "arr": "2026-12-17T20:50:00+05:30"
    },
    {
      "serviceId": "SIM-1215",
      "from": "AGC",
      "to": "BPL",
      "dep": "2026-12-17T21:30:00+05:30",
      "arr": "2026-12-18T04:30:00+05:30"
    }
  ],
  "prefs": {
    "transferMin": 15,
    "extraTransferMin": 0,
    "maxExtraFare": 600,
    "arriveBy": "2026-12-18T07:00:00+05:30",
    "waiting": "least_outdoor"
  },
  "companionToken": null
}
```

## `POST /updates`

M2's simulator sends a delay, cancellation or facility update. Deduplicate by `eventId` and order updates per service by `reportedAt`. This fixture is for replay tests only. The passenger app never posts disruptions.

[Mock JSON](../packages/app/src/api/mocks/update.json)

```json
{
  "eventId": "evt-0007",
  "type": "delay",
  "serviceId": "SIM-1201",
  "station": "AGC",
  "newArr": "2026-12-17T21:25:00+05:30",
  "newDep": null,
  "facilityId": null,
  "indoorOpen": null,
  "reportedAt": "2026-12-17T20:10:00+05:30",
  "source": "simulator"
}
```

## `GET /itineraries/{id}/options`

M1 computes the journey options. M2 serves the result and M3 displays it. The board example includes only option B. Its explanation mentions A and C for comparison.

[Mock JSON](../packages/app/src/api/mocks/options.json)

```json
{
  "itineraryId": "it-001",
  "updatedAt": "2026-12-17T20:10:00+05:30",
  "stale": false,
  "connection": {
    "station": "AGC",
    "arr": "2026-12-17T21:25:00+05:30",
    "dep": "2026-12-17T21:30:00+05:30",
    "transferMin": 15,
    "marginMin": -10,
    "status": "failed"
  },
  "keepOriginal": true,
  "options": [
    {
      "id": "B",
      "label": "Indoor",
      "dep": "2026-12-17T22:40:00+05:30",
      "arr": "2026-12-18T05:50:00+05:30",
      "extraFare": 500,
      "transfers": 1,
      "waitMin": 60,
      "outdoorMin": {
        "min": 10,
        "max": 10
      },
      "indoorConfirmed": true,
      "seatConfirmed": false
    }
  ],
  "recommendation": {
    "optionId": "B",
    "explanation": "Recommend B. It cuts outdoor waiting by 20 minutes compared with A, costs ₹150 more and arrives 30 minutes later. C exceeds the budget by ₹150."
  },
  "previous": null,
  "noRoute": null
}
```

## Check the Agra replay together

1. M3 loads `it-001` and preserves the original itinerary. The initial margin is +25 minutes.
2. M2 replays `evt-0007`. M1 should find a margin of −10 minutes at Agra. Arrival is 21:25, earliest boarding is 21:40 and departure is 21:30.
3. M3 shows B, ₹500 extra, 10 minutes outdoors, arrival at 05:50 the next day and no seat confirmation. If the range endpoints differ, show both and explain the uncertainty.
4. M2 replays the same event. The passenger should see one change. A later report moving the original departure to 22:00 restores a +20 minute margin. The passenger verifies before switching.

## Decisions for the kickoff

- **M1 and M3** agree on examples for populated `previous`, `noRoute`, and `recommendation` when no replacement is needed or available. Confirm how the response represents extra transfer time.
- **M2 and M3** agree on who generates the itinerary ID, the creation response, how to reload the original journey, and how read-only companion links work.
- **All three** agree on the replay clock for the 15-minute stale rule, a stable change identifier, and cancellation and facility payloads. Confirm the three JSON shapes together before updating `packages/shared/src/types.ts`.
