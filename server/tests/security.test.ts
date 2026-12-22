import assert from 'node:assert/strict'
import test from 'node:test'
import request from 'supertest'
import { app } from '../src/server'

test('health endpoint does not expose secrets', async () => {
  const response = await request(app).get('/api/health')
  assert.ok([200, 503].includes(response.status))
  assert.equal(Object.hasOwn(response.body, 'databaseUrl'), false)
  assert.equal(Object.hasOwn(response.body, 'secret'), false)
})

test('protected profile endpoint requires authentication', async () => {
  const response = await request(app).get('/api/auth/me')
  assert.equal(response.status, 401)
  assert.deepEqual(response.body, { error: 'Authentication required' })
})

test('unknown API route returns JSON 404', async () => {
  const response = await request(app).get('/api/does-not-exist')
  assert.equal(response.status, 404)
  assert.equal(response.body.error, 'Not found')
})
