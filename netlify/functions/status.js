let blobsStore = null;
const memoryStore = globalThis.__ordersStore || (globalThis.__ordersStore = new Map());

async function getStore() {
  if (blobsStore) return blobsStore;
  try {
    const { getStore: getNetlifyStore } = await import('@netlify/blobs');
    blobsStore = getNetlifyStore({ name: 'orders-store', consistency: 'strong' });
    return blobsStore;
  } catch (_) {
    return null;
  }
}

async function readOrder(id) {
  const store = await getStore();
  if (store) {
    try {
      const data = await store.get(id, { type: 'json' });
      if (data) return data;
    } catch (_) {}
  }
  return memoryStore.get(id) || null;
}

const corsHeaders = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Cache-Control': 'no-store'
};

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: corsHeaders, body: '' };
  }
  if (event.httpMethod !== 'GET') {
    return { statusCode: 405, headers: corsHeaders, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  const qs = event.queryStringParameters || {};
  const id = qs.id;
  const stage = qs.stage || 'form_submitted';

  if (!id) {
    return {
      statusCode: 400,
      headers: corsHeaders,
      body: JSON.stringify({ error: 'Missing id' })
    };
  }

  const order = await readOrder(id);
  if (!order) {
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        id,
        stage,
        stageStatus: 'pending',
        status: 'pending',
        completed: false
      })
    };
  }

  const stages = order.stages || {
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
      status: order.status || 'pending',
      stages,
      completed,
      finalMessage: completed
        ? 'تم تأكيد الطلب بنجاح، المرجو التحدث معنا في الفيسبوك.'
        : null
    })
  };
};
