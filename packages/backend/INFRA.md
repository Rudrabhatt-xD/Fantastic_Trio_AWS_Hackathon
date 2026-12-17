# FogRescue infrastructure · 17 December

Run from the repository root with AWS SAM CLI and AWS CLI configured for the team's demo account. Use synthetic data only. The HTTP API exposes public itinerary creation and health routes. Deploying can incur AWS charges.

```powershell
aws sts get-caller-identity --region ap-south-1
sam validate --lint --region ap-south-1
sam build
sam deploy
./packages/backend/verify-infra.ps1
```

Check the AWS account and the change set before confirming. The SAM defaults target Mumbai and the stack fogrescue-member2-demo. To change the default browser origin, supply a single exact origin with `sam deploy --parameter-overrides AppOrigin=https://your-app.example`.

The verifier checks the stack endpoint, Lambda response and active DynamoDB key schemas without creating passenger data. Record the endpoint after successful verification. The HTTP API uses the default stage with no stage prefix.

All tables use on-demand billing. The partition key is the replay token digest. The sort key is the itinerary ID for Itineraries and Recommendations, service ID for ServiceState, station and facility pair for Facilities, and event ID or reserved version key for Events. The version condition prevents concurrent writers from overwriting a newer replay state.

Run `node --test packages/backend/test.mjs` for local application tests. These use a memory store and do not verify cloud deployment.
