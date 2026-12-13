import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createNetlifyHandler } from '../netlify/functions/api.mjs';

function makeEvent(path, { method = 'GET', body = null } = {}) {
  return {
    path,
    httpMethod: method,
    headers: {
      host: 'queuex.netlify.app',
      ...(body === null ? {} : { 'content-type': 'application/json' }),
    },
    queryStringParameters: null,
    multiValueQueryStringParameters: null,
    body: body === null ? null : JSON.stringify(body),
    isBase64Encoded: false,
    requestContext: {},
  };
}

describe('Netlify API function', () => {
  it('routes rewritten API paths to the existing health endpoint', async () => {
    const handler = createNetlifyHandler({});

    const response = await handler(makeEvent('/api/health'), {});

    assert.equal(response.statusCode, 200);
    assert.deepEqual(JSON.parse(response.body), {
      status: 'ok',
      service: 'queuex-work-schedule',
    });
  });

  it('routes client login requests instead of returning Netlify 404', async () => {
    const handler = createNetlifyHandler({});

    const response = await handler(
      makeEvent('/api/auth/login', { method: 'POST', body: {} }),
      {}
    );

    assert.equal(response.statusCode, 400);
    assert.match(JSON.parse(response.body).error, /email|пароль/i);
  });

  it('normalizes the function path shape Netlify may pass to the handler', async () => {
    const handler = createNetlifyHandler({});

    const response = await handler(makeEvent('/.netlify/functions/api/health'), {});

    assert.equal(response.statusCode, 200);
    assert.deepEqual(JSON.parse(response.body), {
      status: 'ok',
      service: 'queuex-work-schedule',
    });
  });
});
