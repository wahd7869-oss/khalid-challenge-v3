let blobsStore = null;
const memoryStore = globalThis.__ordersStore || (globalThis.__ordersStore = new Map());

async function getStoreWithDiag() {
  if (blobsStore) return { store: blobsStore, mode: 'blobs' };
  try {
    const { getStore: getNetlifyStore } = await import('@netlify/blobs');
    const siteID = process.env.NETLIFY_SITE_ID || process.env.SITE_ID;
    const token = process.env.NETLIFY_BLOBS_TOKEN || process.env.NETLIFY_API_TOKEN;
    blobsStore =
      siteID && token
        ? getNetlifyStore({ name: 'orders-store', siteID, token, consistency: 'strong' })
        : getNetlifyStore({ name: 'orders-store', consistency: 'strong' });
    return { store: blobsStore, mode: 'blobs' };
  } catch (err) {
    return { store: null, mode: 'memory', blobError: err?.message || String(err) };
  }
}

const corsHeaders = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Cache-Control': 'no-store'
};

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: corsHeaders, body: '' };
  if (event.httpMethod !== 'GET') {
    return { statusCode: 405, headers: corsHeaders, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  const qs = event.queryStringParameters || {};
  const id = qs.id;
  const stage = qs.stage || 'form_submitted';
  if (!id) return { statusCode: 400, headers: corsHeaders, body: JSON.stringify({ error: 'Missing id' }) };

  const { store, mode, blobError } = await getStoreWithDiag();
  let order = null;
  let readError = null;

  if (store) {
    try {
      order = await store.get(id, { type: 'json' });
    } catch (err) {
      readError = err?.message || String(err);
    }
  }
  if (!order) order = memoryStore.get(id) || null;

  const stages = order?.stages || {
    form_submitted: 'pending',
    code1_submitted: 'pending',
    code2_submitted: 'pending'
  };
  const stageStatus = stages[stage] || 'pending';
  const completed = stages.code2_submitted === 'approved';

  return {
    statusCode: 200,
    headers: corsHeaders,
    body: JSON.stringify({
      id,
      stage,
      stageStatus,
      status: order?.status || 'pending',
      stages,
      completed,
      finalMessage: completed ? 'تم تأكيد الطلب بنجاح، المرجو التحدث معنا في الفيسبوك.' : null,
      debug: { mode, foundOrder: Boolean(order), blobError, readError }
    })
  };
};
