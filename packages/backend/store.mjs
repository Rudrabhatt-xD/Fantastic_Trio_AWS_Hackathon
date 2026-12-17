import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, QueryCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb'

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))
const table = name => process.env[name]

export async function get(name, simulation, id) {
  const result = await db.send(new GetCommand({
    TableName: table(name), Key: { simulation, id }, ConsistentRead: true
  }))
  return result.Item
}

export async function list(name, simulation) {
  const items = []
  let cursor
  do {
    const page = await db.send(new QueryCommand({
      TableName: table(name), KeyConditionExpression: 'simulation = :s',
      ExpressionAttributeValues: { ':s': simulation },
      ConsistentRead: true, ExclusiveStartKey: cursor
    }))
    items.push(...page.Items)
    cursor = page.LastEvaluatedKey
  } while (cursor)
  return items
}

// One version per small replay session serializes cross-service updates and trip creation.
export async function commit(simulation, version, writes) {
  const items = [{
    Put: {
      TableName: table('Events'), Item: { simulation, id: '#version', version: version + 1 },
      ConditionExpression: version ? '#v = :old' : 'attribute_not_exists(id)',
      ...(version && { ExpressionAttributeNames: { '#v': 'version' },
        ExpressionAttributeValues: { ':old': version } })
    }
  }]
  for (const { name, id, value, unique, timestamp } of writes) {
    const put = { TableName: table(name), Item: { ...value, simulation, id } }
    if (unique) put.ConditionExpression = 'attribute_not_exists(id)'
    if (timestamp) {
      put.ConditionExpression = 'attribute_not_exists(id) OR reportedAt < :ts'
      put.ExpressionAttributeValues = { ':ts': timestamp }
    }
    items.push({ Put: put })
  }
  try {
    await db.send(new TransactWriteCommand({ TransactItems: items }))
  } catch (error) {
    if (error.name !== 'TransactionCanceledException' ||
        !error.CancellationReasons?.some(r => ['ConditionalCheckFailed','TransactionConflict'].includes(r.Code))) throw error
    return false
  }
  return true
}
