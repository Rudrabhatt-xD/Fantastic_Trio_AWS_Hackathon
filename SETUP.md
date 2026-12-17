# Clear Air Window — Setup Guide (zero AWS experience needed)

Follow the steps in order. Each step says **what you're doing**, **where to click**, and **how to check it worked**.
Total time: about 2–3 hours for Steps 1–6, then the website on Day 3.

> **Most important thing today:** get the collector (Steps 1–5) running **today**. The forecast compares
> "now" with "the same hour yesterday", so every hour of data you collect before the demo makes it better.

---

## What you're building

```
Every 30 min:  EventBridge ─▶ caw-collector (Lambda) ─▶ data.gov.in API
                                     │
                                     ▼
                              AirReadings (DynamoDB)
                                     ▲
On request:    Website (Amplify) ─▶ caw-scorer (Lambda + Function URL)
```

| Name you'll create | AWS service | Purpose |
|---|---|---|
| `AirReadings` | DynamoDB | stores the readings |
| `caw-collector` | Lambda | downloads and cleans data |
| `caw-every-30-min` | EventBridge rule | runs the collector on a timer |
| `caw-scorer` | Lambda | does the maths and answers the website |
| `clear-air-window` | Amplify | hosts the website |

---

## Step 1 — Create your AWS account (15 min)

1. Go to **aws.amazon.com** → **Create an AWS Account**. The newer sign-up lets you use your Google or GitHub login.
2. Choose the **Free plan** if asked. New accounts get free credits — far more than this project needs.
3. Once you're in the **AWS Console** (the website where you click around AWS):
   - **Pick the Mumbai region:** top-right corner, next to your name, choose **Asia Pacific (Mumbai) ap-south-1**.
     ⚠️ Always check this. Things you create in one region are invisible in another — the #1 "where did my table go?!" moment.
   - **Set a budget alert:** search bar at the top → type **Budgets** → **Create budget** → *Use a template* →
     **Monthly cost budget** → amount **$5** → your email → **Create budget**. You'll get an email if anything ever starts costing money.

> If you sign up through the simplified "new" experience and later can't find a service (Amplify, EventBridge…),
> the console may be running in a limited mode — look for an option to upgrade/enable the full service catalog,
> or ask in the hackathon Discord. Lambda and DynamoDB are both included in the free plan.

✅ **Check:** you can see "Asia Pacific (Mumbai)" in the top-right corner.

---

## Step 2 — Get your data.gov.in API key (10 min)

1. Go to **data.gov.in** → **Sign in / Register** (Google login works).
2. Open **My Account** (from your profile/dashboard) → copy your **API key**.
   ⚠️ Use *your own* key. The sample key shown on the website only returns 10 rows per request.
3. Test it — paste this into your browser, replacing `YOUR_KEY`:
   ```
   https://api.data.gov.in/resource/3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69?api-key=YOUR_KEY&format=json&limit=5
   ```

✅ **Check:** you see JSON with `"total": ~4000` and records containing `station`, `pollutant_id`, `pollutant_avg`.

**What the data looks like:** one row per *station per pollutant* (PM2.5, PM10, NO2, SO2, CO, OZONE, NH3).
The collector merges these into one record per station.

---

## Step 3 — Create the DynamoDB table (5 min)

1. Console search bar → **DynamoDB** → left menu **Tables** → **Create table**.
2. Fill in:
   - **Table name:** `AirReadings`
   - **Partition key:** `stationId` — type **String**
   - **Sort key:** `ts` — type **String**
3. **Table settings** → choose **Customize settings** → **Capacity mode: On-demand** (you pay per request — pennies). Leave everything else.
4. **Create table**. Wait until Status = **Active**.
5. Turn on auto-delete of old data: click the table → **Additional settings** tab → **Time to Live (TTL)** → **Turn on** →
   TTL attribute name: `expiresAt` → **Turn on TTL**.

**Why these keys?** All readings for one station live together (`stationId`), sorted by time (`ts`).
So "give me the last 30 hours for station X" is a single fast query — that's what the scorer does.

✅ **Check:** table `AirReadings` shows **Active**.

---

## Step 4 — Create the collector Lambda (30 min)

### 4a. Create the function
1. Console search → **Lambda** → **Create function** → **Author from scratch**.
2. **Function name:** `caw-collector`
3. **Runtime:** the newest **Python 3.x** in the list.
4. Leave the rest → **Create function**.

### 4b. Paste the code
1. Scroll to the **Code** tab. You'll see a file `lambda_function.py` with sample code.
2. Delete everything in it and paste the full contents of **`collector/lambda_function.py`** from this kit.
3. Click **Deploy** (the button left of the editor). Wait for "Successfully updated".

### 4c. Settings
1. **Configuration** tab → **General configuration** → **Edit** → **Timeout: 1 min 0 sec**, **Memory: 256 MB** → **Save**.
   (Default timeout is 3 seconds — too short to download 4,000 rows.)
2. **Configuration** → **Environment variables** → **Edit** → **Add environment variable**:
   | Key | Value |
   |---|---|
   | `DATA_GOV_API_KEY` | *your key from Step 2* |
   | `TABLE_NAME` | `AirReadings` |

   → **Save**. (Your key lives here, *not* in your code — so it never ends up on GitHub.)

### 4d. Give it permission to write to the table (IAM)
By default a Lambda can't touch anything. We grant exactly what it needs ("least privilege").
1. **Configuration** → **Permissions** → under *Execution role*, click the **role name** (opens IAM in a new tab).
2. **Add permissions** → **Create inline policy** → switch the editor to **JSON** → replace everything with:
   ```json
   {
     "Version": "2012-10-17",
     "Statement": [{
       "Effect": "Allow",
       "Action": ["dynamodb:PutItem", "dynamodb:BatchWriteItem"],
       "Resource": "arn:aws:dynamodb:*:*:table/AirReadings"
     }]
   }
   ```
3. **Next** → Policy name: `caw-collector-write` → **Create policy**.

### 4e. Test it
1. Back on the Lambda → **Test** tab → Event name `manual-run` → leave the JSON as `{}` → **Test**.
2. Expand the result.

✅ **Check:** the result looks like `{"rowsDownloaded": 3900+, "stationsSaved": 400+}`.
Then **DynamoDB → Tables → AirReadings → Explore table items** — you should see hundreds of items,
plus one special item with `stationId = #CATALOG` (the station list the scorer uses).

---

## Step 5 — Run the collector every 30 minutes (EventBridge) (5 min)

1. On `caw-collector`, top of the page → **+ Add trigger**.
2. Source: **EventBridge (CloudWatch Events)**.
3. **Create a new rule** → Rule name: `caw-every-30-min` → Rule type: **Schedule expression** → `rate(30 minutes)`.
4. **Add**.

✅ **Check (after ~30 min):** Console search → **CloudWatch** → **Log groups** → `/aws/lambda/caw-collector` →
newest log stream shows a line like `{"rowsDownloaded": ..., "stationsSaved": ...}`.

🎉 **Your data pipeline is live.** Even if you stop here today, it keeps collecting while you sleep.

---

## Step 6 — Create the scorer Lambda + its web address (30 min)

### 6a. Create and paste
1. **Lambda → Create function** → name `caw-scorer` → same Python runtime → **Create function**.
2. Replace `lambda_function.py` with **`scorer/lambda_function.py`** from the kit → **Deploy**.
3. **Configuration → General configuration → Edit** → Timeout **30 sec**, Memory **512 MB** → **Save**.
4. **Configuration → Environment variables** → add `TABLE_NAME` = `AirReadings` → **Save**.

### 6b. Permission to read the table
Same as 4d, but with this policy (name it `caw-scorer-read`):
```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": ["dynamodb:GetItem", "dynamodb:Query"],
    "Resource": "arn:aws:dynamodb:*:*:table/AirReadings"
  }]
}
```
Notice the scorer can only *read* and the collector can only *write* — good security design to mention in your write-up.

### 6c. Test it
**Test** tab → create an event with this JSON (a ground near ITO, Delhi — change the coordinates to your city):
```json
{"body": "{\"grounds\": [{\"name\": \"Test Ground\", \"lat\": 28.63, \"lon\": 77.24}]}"}
```
✅ **Check:** `statusCode: 200` and a body containing `"confidence"` and `"bestWindows"`.
(Right after setup the forecast says `"basis": "current"` — it switches to yesterday-based once 24 h of data exists.)

### 6d. Give it a web address (Function URL)
1. **Configuration → Function URL → Create function URL**.
2. **Auth type: NONE** (anyone can call it — fine for a hackathon demo).
3. Expand **Additional settings** → tick **Configure cross-origin resource sharing (CORS)**:
   - Allow origin: `*`
   - Allow headers: `content-type`
   - Allow methods: `POST`
4. **Save**. Copy the **Function URL** (looks like `https://abc123.lambda-url.ap-south-1.on.aws/`).

**What's CORS?** Browsers block a website from calling a different web address unless that address says "I allow it".
These settings are how your Lambda says yes to your website.

---

## Step 7 — Put the website online with Amplify (Day 3, 20 min)

### 7a. Try it locally first
Open `frontend/index.html` in your browser (double-click it). It runs in **demo mode** with sample data,
so you can see the design immediately.

### 7b. Connect it to your backend
1. Open `frontend/config.js` in a text editor (VS Code).
2. Paste your Function URL into `SCORER_URL: "..."`.
3. Replace the example `GROUNDS` with your real grounds. To get coordinates: right-click the spot in Google Maps → click the numbers at the top of the menu to copy them.
4. Reload `index.html` — the yellow demo banner disappears and real data loads.

### 7c. Deploy
1. Select **the files inside** the `frontend` folder (`index.html`, `app.js`, `config.js`, `sample-data.js`) → right-click → compress to a **.zip**.
   ⚠️ Zip the *files*, not the folder — `index.html` must be at the top level of the zip.
2. Console search → **Amplify** → **Create new app** → **Deploy without Git** → **Next**.
3. App name: `clear-air-window`, Branch name: `main`, Method: **Drag and drop** → drop your zip → **Save and deploy**.

✅ **Check:** Amplify shows a URL like `https://main.d1234abcd.amplifyapp.com` — open it on your phone too.

To update the site later: change files → re-zip → in Amplify open the app → drag the new zip onto the **main** branch.

*(Upgrade for later, optional: push the repo to GitHub and use **Create new app → GitHub** instead; every `git push` then redeploys automatically.)*

---

## When something breaks

| You see | It means | Fix |
|---|---|---|
| `AccessDeniedException` … `dynamodb:...` | Lambda has no permission | Redo Step 4d / 6b; check the table name in the policy |
| `Task timed out after 3.00 seconds` | Default timeout too short | Step 4c — set 1 minute |
| `Set the DATA_GOV_API_KEY environment variable` | Env variable missing | Step 4c |
| `rowsDownloaded: 10` | Using the sample key | Use your personal key from Step 2 |
| `HTTP Error 403` from data.gov.in | Key wrong or not active | Copy the key again; test the URL in the browser |
| Website: "No data yet — has the collector run…" | Table is empty | Run the collector test (Step 4e) |
| Browser console: "blocked by CORS policy" | CORS not set on the Function URL | Step 6d — check origin `*`, header `content-type`, method `POST` |
| Nothing makes sense | — | **CloudWatch → Log groups → `/aws/lambda/<function>`** — the error is always there |

---

## 4-day plan

| Day | Goal |
|---|---|
| **Day 1 (today)** | Steps 1–5. Collector running every 30 min. Push code to GitHub. |
| **Day 2** | Step 6. Scorer working from the Test tab. Read `scorer/lambda_function.py` until you can explain the weight formula. |
| **Day 3** | Step 7. Website live on Amplify with your real grounds. |
| **Day 4** | Polish, write-up, **record the demo video by evening** (< 3 min). Submit before midnight IST. |

### Push to GitHub (Day 1)
```bash
cd clear-air-window
git init && git add . && git commit -m "Clear Air Window: collector, scorer, website"
git branch -M main
# create an empty repo on github.com, then:
git remote add origin https://github.com/<you>/clear-air-window.git
git push -u origin main
```
Never commit your API key — it only lives in the Lambda environment variables.

### Demo video idea (under 3 minutes)
1. **The problem (20 s):** smoggy campus, captain has to decide when and where to practice.
2. **The app (60 s):** open the Amplify URL → best window → compare a well-covered ground with a poorly covered one.
3. **The hard part (50 s):** open "Why this estimate?" → show the far, stale station getting a tiny weight and the "low confidence" label; explain the cautious ranking.
4. **Architecture (30 s):** the diagram from the README — EventBridge → Lambda → DynamoDB → Lambda → Amplify.
5. **Close (10 s):** works for any outdoor activity in any Indian city with CPCB stations.
