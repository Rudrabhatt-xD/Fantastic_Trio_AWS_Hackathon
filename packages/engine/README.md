# @fogrescue/engine (Member 1)

Pure TypeScript, no AWS imports, so it runs in tests on your laptop and inside M2's Lambda unchanged.

```bash
npm install                          # from the repo root
npm test -w @fogrescue/engine        # 29 tests
npm run typecheck -w @fogrescue/engine
npm run demo -w @fogrescue/engine    # prints the Agra margins: +25, −10, +20
```

## Thursday (done)

| Task | Where |
|---|---|
| e1 Data model: stations, services, timed events | `src/types.ts`, `src/events.ts` |
| e2 Simulated corridor timetable | `data/stations.json`, `data/timetable.json`, `data/facilities.json`, `data/itineraries/` |
| e3 Transfer margin | `src/margin.ts` — `transferMargin`, `classifyMargin`, `checkTransfers` |

`src/data.ts` validates the JSON, so a typo in a time or station code fails loudly.

## Simulated corridor

Delhi (NDLS) → Agra (AGC) → Bhopal (BPL), plus Jhansi (JHS) for two-change trips. From Agra after the fog delay (ready 21:40):

| Service | Label | Dep | Arr | Fare | Indoor waiting |
|---|---|---|---|---|---|
| SIM-1215 | Original onward | 21:30 | 04:30 | ticketed | none (P2) |
| SIM-1241 → SIM-1301 | Via Jhansi | 21:50 | 06:10 | ₹250 + ₹200 | JHS room, hours unknown |
| SIM-1219 | Express | 22:00 | 05:00 | ₹750 | lounge P5, to 23:00, 5 min on platform |
| SIM-1225 | Earlier | 22:10 | 05:20 | ₹350 | none (P1) |
| SIM-1233 | Indoor | 22:40 | 05:50 | ₹500 | heated room P4, 21:00–23:30, 10 min on platform |
| SIM-1305 | Later Jhansi–Bhopal | 01:30 | 06:40 | ₹220 | none (JHS P2) |

These are chosen so that, once Friday's search and ranking exist, the page 2 and page 4 acceptance tests come out as the brief expects: B for the delay, A when the P4 room closes or the budget is ₹400, no route at ₹300, and the Jhansi route rejected when its train is late.

## Friday (next)

e4 journey search, e5 later-transfer checks, e6 filter + rank, e7 outdoor minutes — built on `toTimedEvents()` and `checkTransfers()`.
