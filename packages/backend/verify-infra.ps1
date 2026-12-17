# Run after sam deploy. Read-only checks against the Mumbai stack.
param([string]$StackName = 'fogrescue-member2-demo')
$ErrorActionPreference = 'Stop'
$region = 'ap-south-1'
$stackJson = aws cloudformation describe-stacks --stack-name $StackName --region $region --output json
if ($LASTEXITCODE -ne 0) { throw 'Cannot read stack' }
$stack = ($stackJson | ConvertFrom-Json).Stacks[0]
$endpoint = ($stack.Outputs | Where-Object OutputKey -eq 'Endpoint').OutputValue
if ($endpoint -notmatch '^https://[a-z0-9]+\.execute-api\.ap-south-1\.amazonaws\.com$') {
    throw 'Expected a Mumbai API Gateway endpoint'
}
$health = Invoke-RestMethod -Uri "$endpoint/health" -TimeoutSec 15
if ($health.service -ne 'FogRescue' -or $health.simulated -ne $true) { throw 'Health check failed' }
Write-Output "Healthy API at $endpoint/health"
$resources = aws cloudformation list-stack-resources --stack-name $StackName --region $region --output json
if ($LASTEXITCODE -ne 0) { throw 'Cannot list stack resources' }
$items = ($resources | ConvertFrom-Json).StackResourceSummaries
foreach ($name in 'Itineraries','ServiceState','Recommendations','Facilities','Events') {
    $physical = ($items | Where-Object LogicalResourceId -eq $name).PhysicalResourceId
    if (-not $physical) { throw "Missing $name" }
    $description = aws dynamodb describe-table --table-name $physical --region $region --output json
    if ($LASTEXITCODE -ne 0) { throw "Cannot read $name" }
    $table = ($description | ConvertFrom-Json).Table
    $partition = ($table.KeySchema | Where-Object KeyType -eq 'HASH').AttributeName
    $sort = ($table.KeySchema | Where-Object KeyType -eq 'RANGE').AttributeName
    if ($table.TableStatus -ne 'ACTIVE' -or $partition -ne 'simulation' -or $sort -ne 'id') {
        throw "Unexpected state or keys for $name"
    }
    Write-Output "$name is active with simulation and id keys"
}
