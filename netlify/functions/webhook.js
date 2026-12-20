let blobsStore = null;
const memoryStore = globalThis.__ordersStore || (globalThis.__ordersStore = new Map());

async function getStore() {
  if (blobsStore) return blobsStore;
  try {
    const { getStore: getNetlifyStore } = await import('@netlify/blobs');
    const siteID = process.env.NETLIFY_SITE_ID || process.env.SITE_ID;
    const token = process.env.NETLIFY_BLOBS_TOKEN || process.env.NETLIFY_API_TOKEN;
    blobsStore =
      siteID && token
        ? getNetlifyStore({ name: 'orders-store', siteID, token, consistency: 'strong' })
        : getNetlifyStore({ name: 'orders-store', consistency: 'strong' });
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

async function writeOrder(id, order) {
  memoryStore.set(id, order);
  const store = await getStore();
  if (store) {
    await store.setJSON(id, order);
  }
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 200, body: 'OK' };
  }

  const BOT_TOKEN = process.env.BOT_TOKEN || '9293834726:AAG7Dideb-peFmKEKKSXr-IY-nATvFMkWuk';

  try {
    const update = JSON.parse(event.body || '{}');
    const cb = update.callback_query;
    if (!cb || !cb.data) {
      return { statusCode: 200, body: JSON.stringify({ ok: true }) };
    }

    const parts = String(cb.data).split(':');
    const action = parts[0];
    const stage = parts[1];
    const id = parts.slice(2).join(':');

    const prev = (await readOrder(id)) || {
      id,
      status: 'pending',
      stages: {
        form_submitted: 'pending',
        code1_submitted: 'pending',
        code2_submitted: 'pending'
      }
    };

    const nextState = action === 'approve' ? 'approved' : 'rejected';
    const stages = {
      form_submitted: prev.stages?.form_submitted || 'pending',
      code1_submitted: prev.stages?.code1_submitted || 'pending',
      code2_submitted: prev.stages?.code2_submitted || 'pending'
    };
    if (stage) stages[stage] = nextState;

    const order = {
      ...prev,
      id,
      status: nextState === 'rejected' ? 'rejected' : stage === 'code2_submitted' ? 'approved' : 'in_progress',
      stages,
      updatedAt: Date.now()
    };

    await writeOrder(id, order);

    const badge = nextState === 'approved' ? '✅ تمت الموافقة' : '❌ تم الرفض';
    await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ callback_query_id: cb.id, text: badge, show_alert: false })
    });

    if (cb.message?.chat?.id && cb.message?.message_id) {
      await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/editMessageText`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: cb.message.chat.id,
          message_id: cb.message.message_id,
          text: `${cb.message.text || ''}\n\n${badge} على المرحلة: ${stage}`
        })
      });
    }

    return { statusCode: 200, body: JSON.stringify({ ok: true, id, stage, status: nextState }) };
  } catch (e) {
    return { statusCode: 500, body: JSON.stringify({ ok: false, error: e.message }) };
  }
};
