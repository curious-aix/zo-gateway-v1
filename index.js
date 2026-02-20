const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// Health check
app.get('/', (_req, res) => {
  res.json({ status: 'ok', service: 'zo-gateway-v1' });
});

// Main gateway endpoint
app.post('/zo-gateway-v1', async (req, res) => {
  const start = Date.now();

  // Auth check
  const gatewayKey = process.env.GATEWAY_KEY;
  const providedKey = req.headers['x-gateway-key'];
  if (!gatewayKey || !providedKey || providedKey !== gatewayKey) {
    const latency = Date.now() - start;
    console.log(`[zo-gateway] status=401 latency=${latency}ms`);
    return res.status(401).json({ error: 'Unauthorized: missing or invalid x-gateway-key header' });
  }

  // Input validation
  const { input, conversation_id, output_format } = req.body || {};
  if (!input || typeof input !== 'string') {
    const latency = Date.now() - start;
    console.log(`[zo-gateway] status=400 latency=${latency}ms`);
    return res.status(400).json({ error: 'Bad Request: missing or invalid "input" field (must be a string)' });
  }

  // Build Zo API request body
  const zoBody = { input, stream: false };
  if (conversation_id) zoBody.conversation_id = conversation_id;
  if (output_format) zoBody.output_format = output_format;

  try {
    const zoRes = await fetch('https://api.zo.computer/zo/ask', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.ZO_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(zoBody)
    });

    const latency = Date.now() - start;

    if (!zoRes.ok) {
      let zoBodyText;
      try { zoBodyText = await zoRes.text(); } catch { zoBodyText = 'Unable to read response'; }
      console.log(`[zo-gateway] status=502 zo_status=${zoRes.status} latency=${latency}ms`);
      return res.status(502).json({
        error: 'Upstream Zo API error',
        zo_status: zoRes.status,
        zo_body: zoBodyText
      });
    }

    const zoData = await zoRes.json();
    console.log(`[zo-gateway] status=200 latency=${latency}ms`);
    return res.json({
      output: zoData.output || zoData,
      conversation_id: zoData.conversation_id || conversation_id || null,
      meta: {
        source: 'railway gateway',
        version: 'v1'
      }
    });

  } catch (err) {
    const latency = Date.now() - start;
    console.log(`[zo-gateway] status=502 error_type=${err.name} latency=${latency}ms`);
    return res.status(502).json({
      error: 'Failed to reach Zo API',
      zo_status: 0,
      zo_body: err.message
    });
  }
});

// Catch-all
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found. Use POST /zo-gateway-v1' });
});

app.listen(PORT, () => {
  console.log(`[zo-gateway] Listening on port ${PORT}`);
});
