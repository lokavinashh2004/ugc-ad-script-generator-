/* =====================================================
   AI AD DIRECTOR — Groq-Powered Application Logic
   ===================================================== */

// ── State ──────────────────────────────────────────────────────────────────
let productImageB64 = null;
let productImageMime = 'image/jpeg';
let refVideoName = null;
let fullOutputText = '';
let retryTimer = null;

// ── Init ───────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  setupDragDrop();
  restoreApiKey();
});

// ── Image Upload ───────────────────────────────────────────────────────────
document.getElementById('productImageInput').addEventListener('change', e => {
  const file = e.target.files[0];
  if (!file) return;
  handleImageFile(file);
});

function handleImageFile(file) {
  productImageMime = file.type || 'image/jpeg';
  const reader = new FileReader();
  reader.onload = ev => {
    productImageB64 = ev.target.result.split(',')[1];
    const preview = document.getElementById('productPreview');
    const inner = document.getElementById('uploadInner');
    preview.src = ev.target.result;
    preview.classList.remove('hidden');
    inner.classList.add('hidden');
  };
  reader.readAsDataURL(file);
}

// ── Video Upload ───────────────────────────────────────────────────────────
document.getElementById('refVideoInput').addEventListener('change', e => {
  const file = e.target.files[0];
  if (!file) return;
  refVideoName = file.name;
  const inner = document.getElementById('videoUploadInner');
  inner.innerHTML = `
    <span class="video-upload-icon">✅</span>
    <div>
      <p class="upload-title small">Reference video ready</p>
      <p class="upload-sub">${file.name}</p>
    </div>`;
});

// ── Drag & Drop ────────────────────────────────────────────────────────────
function setupDragDrop() {
  const zone = document.getElementById('uploadZone');
  zone.addEventListener('dragover', e => {
    e.preventDefault();
    zone.classList.add('drag-over');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
  zone.addEventListener('drop', e => {
    e.preventDefault();
    zone.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith('image/')) handleImageFile(file);
  });
}

// ── API Key Persistence ────────────────────────────────────────────────────
// API key is stored in .env (never committed) and in the browser's localStorage.
// On first use, enter your Groq key in the UI — it will be remembered automatically.
const DEFAULT_API_KEY = '';

function restoreApiKey() {
  const saved = localStorage.getItem('groq_api_key') || DEFAULT_API_KEY;
  document.getElementById('apiKey').value = saved;
  localStorage.setItem('groq_api_key', saved);
}

function toggleApiKey() {
  const input = document.getElementById('apiKey');
  input.type = input.type === 'password' ? 'text' : 'password';
}

// ── Main: Generate Ad ──────────────────────────────────────────────────────
async function generateAd() {
  const apiKey = document.getElementById('apiKey').value.trim();
  const productName = document.getElementById('productName').value.trim();
  const platform = document.getElementById('platform').value;
  const model = document.getElementById('modelSelect').value;

  if (!productImageB64) { showError('⚠️ Please upload a product image first.'); return; }
  if (!apiKey) { showError('⚠️ Please enter your Groq API key.'); return; }

  hideError();
  clearRetryCountdown();
  localStorage.setItem('groq_api_key', apiKey);

  const btn = document.getElementById('generateBtn');
  btn.disabled = true;

  showSection('loading');
  animateLoading();

  try {
    const result = await callGroq(apiKey, productName, platform, model);
    fullOutputText = result;
    renderOutput(result, productName, platform, model);
    showSection('output');
  } catch (err) {
    showSection('input');
    handleApiError(err);
  } finally {
    btn.disabled = false;
  }
}

// ── Groq API Call ──────────────────────────────────────────────────────────
async function callGroq(apiKey, productName, platform, model = 'meta-llama/llama-4-scout-17b-16e-instruct') {
  const platformNote = platform ? `Target platform: ${platform}.` : '';
  const nameNote = productName ? `Product name: ${productName}.` : '';
  const videoNote = refVideoName
    ? `A reference video named "${refVideoName}" was also provided. Adapt the camera style, editing style, and dialogue style from that video but create a completely new concept — never copy it.`
    : '';

  const systemPrompt = `You are a world-class professional advertisement director and commercial filmmaker.

Your job is to analyze the product in the image and generate a creative, cinema-quality advertisement concept.

${nameNote}
${platformNote}
${videoNote}

RULES:
- Behave like a real creative director with a unique vision
- Generate new, original ideas — NEVER generic scripts
- Think deeply: Who will buy this? Where is it used? What emotion does it create?
- If the product image contains a person, describe and focus on the product alone (e.g., show it on a mannequin or standalone)
- Return ONLY the formatted output below. NO markdown. NO code blocks. NO extra commentary.

Return the result EXACTLY in this format (include all the divider lines):

--------------------------------------------------
PRODUCT ANALYSIS
[Describe the product type, color, style, and target audience in 3-5 sentences]

--------------------------------------------------
CREATIVE AD CONCEPT
[Describe the advertisement idea as a creative director. Explain the concept and why it fits the product perfectly. 4-6 sentences.]

--------------------------------------------------
VIDEO SCENARIO
[Describe the full video from start to end. Describe each scene vividly. Be specific about visuals, mood, and pacing. 6-10 sentences.]

--------------------------------------------------
TOPVIEW PROMPT
[Write a detailed TopView.ai prompt. Must include: iPhone 16 Pro camera style, deep depth of field, specific lighting style, camera movement direction, full scene details with background, product described in detail, and realistic natural motion. Minimum 120 words.]

--------------------------------------------------
ADVERTISEMENT SCRIPT
[Write a natural, human-style, easy-to-speak advertisement script. Advertisement style. Maximum 120 words. No robotic phrases.]

--------------------------------------------------
CAPTION
[Write a compelling short social media caption with an emoji. Maximum 2 lines.]

--------------------------------------------------
HASHTAGS
[Write 15-20 highly relevant hashtags for the product and platform, separated by spaces]

--------------------------------------------------`;

  // Groq's OpenAI-compatible format with vision (base64 image)
  const requestBody = {
    model,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: systemPrompt },
          {
            type: 'image_url',
            image_url: {
              url: `data:${productImageMime};base64,${productImageB64}`
            }
          }
        ]
      }
    ],
    temperature: 0.95,
    max_tokens: 2048,
    top_p: 0.9,
  };

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify(requestBody)
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    const err = new Error(
      errData?.error?.message || errData?.message || `HTTP ${res.status}`
    );
    err.status = res.status;
    err.code = errData?.error?.code || '';
    throw err;
  }

  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('No output received from Groq.');
  return text;
}

// ── Smart Error Handler ────────────────────────────────────────────────────
function handleApiError(err) {
  const msg = err.message || '';
  const isQuota = msg.toLowerCase().includes('rate') ||
    msg.toLowerCase().includes('quota') ||
    msg.includes('429') ||
    err.status === 429;
  const isInvalidKey = msg.includes('invalid') && msg.toLowerCase().includes('api') ||
    err.status === 401;

  const retryMatch = msg.match(/(?:try again in|retry in|please wait)\s*([\d.]+)\s*s/i);
  const retrySeconds = retryMatch ? Math.ceil(parseFloat(retryMatch[1])) : 0;

  if (isQuota) {
    showQuotaError(retrySeconds);
  } else if (isInvalidKey) {
    showError('❌ Invalid Groq API Key — check your key at console.groq.com');
  } else {
    showError('API Error: ' + msg);
  }
}

// ── Quota Error UI ─────────────────────────────────────────────────────────
function showQuotaError(retrySeconds) {
  const currentModel = document.getElementById('modelSelect').value;
  const allModels = [
    { val: 'meta-llama/llama-4-scout-17b-16e-instruct', label: '🦙 Llama 4 Scout 17B (Vision)' },
    { val: 'meta-llama/llama-4-maverick-17b-128e-instruct', label: '🚀 Llama 4 Maverick 17B (Vision)' },
    { val: 'llama-3.2-11b-vision-preview', label: '⚡ Llama 3.2 11B Vision' },
    { val: 'llama-3.2-90b-vision-preview', label: '🔥 Llama 3.2 90B Vision (Best)' },
  ];
  const otherModels = allModels.filter(m => m.val !== currentModel);

  const box = document.getElementById('errorBox');
  box.classList.remove('hidden');
  box.classList.add('quota-error');

  const modelSwitchHtml = otherModels.map(m =>
    `<button class="quota-model-btn" onclick="switchModel('${m.val}')">${m.label}</button>`
  ).join('');

  const countdownHtml = retrySeconds > 0
    ? `<div class="quota-countdown" id="quotaCountdown">Auto-retry in <span id="cdSecs">${retrySeconds}</span>s</div>`
    : '';

  box.innerHTML = `
    <div class="quota-error-inner">
      <div class="quota-icon">⏱️</div>
      <div class="quota-content">
        <div class="quota-title">Groq Rate Limit Hit</div>
        <div class="quota-desc">You've hit Groq's free-tier rate limit. Each model has its own independent quota:</div>
        <div class="quota-steps">
          <div class="qstep">
            <span class="qstep-num">1</span>
            <span>Switch to a different model — each has its own rate limit:</span>
          </div>
          <div class="quota-model-list">${modelSwitchHtml}</div>
          <div class="qstep">
            <span class="qstep-num">2</span>
            <span>Or wait a moment and retry — Groq limits reset every minute.</span>
          </div>
          <div class="qstep">
            <span class="qstep-num">3</span>
            <span>Get a higher limit at <a href="https://console.groq.com" target="_blank" class="quota-link">console.groq.com →</a></span>
          </div>
        </div>
        ${countdownHtml}
        ${retrySeconds > 0
      ? `<button class="quota-retry-btn" id="retryBtn" onclick="retryNow()" disabled>Retry in ${retrySeconds}s</button>`
      : `<button class="quota-retry-btn" onclick="retryNow()">🔄 Retry Now</button>`
    }
      </div>
    </div>`;

  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  if (retrySeconds > 0) startRetryCountdown(retrySeconds);
}

let _retrySecsLeft = 0;
function startRetryCountdown(secs) {
  _retrySecsLeft = secs;
  clearRetryCountdown();
  retryTimer = setInterval(() => {
    _retrySecsLeft--;
    const cdEl = document.getElementById('cdSecs');
    const btnEl = document.getElementById('retryBtn');
    if (cdEl) cdEl.textContent = _retrySecsLeft;
    if (_retrySecsLeft <= 0) {
      clearRetryCountdown();
      const cd = document.getElementById('quotaCountdown');
      if (cd) cd.textContent = '✅ Ready to retry!';
      if (btnEl) { btnEl.disabled = false; btnEl.textContent = '🔄 Retry Now'; }
    } else {
      if (btnEl) btnEl.textContent = `Retry in ${_retrySecsLeft}s`;
    }
  }, 1000);
}

function clearRetryCountdown() {
  if (retryTimer) { clearInterval(retryTimer); retryTimer = null; }
}

function retryNow() {
  clearRetryCountdown();
  hideError();
  generateAd();
}

function switchModel(modelVal) {
  document.getElementById('modelSelect').value = modelVal;
  hideError();
  generateAd();
}

// ── Parse & Render Output ──────────────────────────────────────────────────
const SECTIONS = [
  { key: 'PRODUCT ANALYSIS', icon: '🔍', type: 'analysis', badge: 'Step 1' },
  { key: 'CREATIVE AD CONCEPT', icon: '💡', type: 'concept', badge: 'Step 2' },
  { key: 'VIDEO SCENARIO', icon: '🎥', type: 'scenario', badge: 'Step 3' },
  { key: 'TOPVIEW PROMPT', icon: '✨', type: 'topview', badge: 'TopView' },
  { key: 'ADVERTISEMENT SCRIPT', icon: '🎙️', type: 'script', badge: 'Script' },
  { key: 'CAPTION', icon: '📝', type: 'caption', badge: 'Social' },
  { key: 'HASHTAGS', icon: '#', type: 'hashtags', badge: 'Tags' },
];

function parseOutput(rawText) {
  const result = {};
  const parts = rawText.split(/--{40,}/g).map(s => s.trim()).filter(Boolean);
  parts.forEach(part => {
    for (const sec of SECTIONS) {
      if (part.startsWith(sec.key)) {
        result[sec.key] = part.slice(sec.key.length).trim();
        break;
      }
    }
  });
  return result;
}

function renderOutput(rawText, productName, platform, model) {
  const parsed = parseOutput(rawText);

  const preview = document.getElementById('productPreview');
  document.getElementById('outThumb').src = preview.src;

  const modelLabels = {
    'meta-llama/llama-4-scout-17b-16e-instruct': 'Llama 4 Scout',
    'meta-llama/llama-4-maverick-17b-128e-instruct': 'Llama 4 Maverick',
    'llama-3.2-11b-vision-preview': 'Llama 3.2 11B',
    'llama-3.2-90b-vision-preview': 'Llama 3.2 90B',
  };
  const mLabel = model ? `via ${modelLabels[model] || model}` : '';
  const label = [productName, platform, mLabel].filter(Boolean).join(' · ');
  document.getElementById('outProductLabel').textContent = label || 'Your creative brief is ready';

  const grid = document.getElementById('outputGrid');
  grid.innerHTML = '';

  SECTIONS.forEach((sec, idx) => {
    const content = parsed[sec.key] || '';
    if (!content) return;

    const block = document.createElement('div');
    block.className = 'out-block';
    block.dataset.type = sec.type;
    block.style.animationDelay = `${idx * 0.07}s`;

    const isHashtag = sec.type === 'hashtags';
    const innerHtml = isHashtag
      ? buildHashtagCloud(content)
      : `<div class="out-block-text">${escapeHtml(content)}</div>`;

    block.innerHTML = `
      <div class="out-block-header" onclick="toggleBlock(this)">
        <div class="out-block-title">
          <span class="out-block-icon">${sec.icon}</span>
          ${sec.key}
          <span class="out-block-badge">${sec.badge}</span>
        </div>
        <div class="out-block-actions">
          <button class="copy-btn" onclick="copyBlock(event, this, ${JSON.stringify(content)})">Copy</button>
          <span class="collapse-arrow">▾</span>
        </div>
      </div>
      <div class="out-block-body">
        ${innerHtml}
      </div>`;

    grid.appendChild(block);
  });
}

function buildHashtagCloud(text) {
  const tags = text.match(/#\w+/g) || text.split(/\s+/).filter(t => t.startsWith('#'));
  if (!tags.length) {
    const words = text.replace(/#/g, '').trim().split(/\s+/);
    return `<div class="hashtag-cloud">${words.map(w =>
      `<span class="hashtag-pill">#${w}</span>`).join('')}</div>`;
  }
  return `<div class="hashtag-cloud">${tags.map(t =>
    `<span class="hashtag-pill">${t}</span>`).join('')}</div>`;
}

function escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ── Block Interactions ─────────────────────────────────────────────────────
function toggleBlock(header) {
  header.closest('.out-block').classList.toggle('collapsed');
}

function copyBlock(e, btn, text) {
  e.stopPropagation();
  navigator.clipboard.writeText(text).then(() => {
    btn.textContent = '✓ Copied';
    btn.classList.add('copied');
    setTimeout(() => { btn.textContent = 'Copy'; btn.classList.remove('copied'); }, 2000);
  });
}

function copyAll() {
  navigator.clipboard.writeText(fullOutputText).then(() => {
    const btn = document.getElementById('copyAllBtn');
    btn.innerHTML = '<span>✅</span> Copied!';
    setTimeout(() => { btn.innerHTML = '<span>📋</span> Copy All'; }, 2200);
  });
}

// ── Loading Animation ──────────────────────────────────────────────────────
function animateLoading() {
  const steps = [
    { id: 'lstep1', pct: 25, delay: 0 },
    { id: 'lstep2', pct: 55, delay: 1800 },
    { id: 'lstep3', pct: 80, delay: 3600 },
    { id: 'lstep4', pct: 96, delay: 5500 },
  ];
  const bar = document.getElementById('loadingBar');
  steps.forEach((step, idx) => {
    setTimeout(() => {
      if (idx > 0) {
        const prev = document.getElementById(steps[idx - 1].id);
        prev.classList.remove('active');
        prev.classList.add('done');
      }
      document.getElementById(step.id).classList.add('active');
      bar.style.width = step.pct + '%';
    }, step.delay);
  });
}

// ── Section Switching ──────────────────────────────────────────────────────
function showSection(name) {
  ['inputSection', 'loadingSection', 'outputSection'].forEach(id =>
    document.getElementById(id).classList.add('hidden')
  );
  document.getElementById(name + 'Section').classList.remove('hidden');
}

// ── Reset App ──────────────────────────────────────────────────────────────
function resetApp() {
  productImageB64 = null;
  productImageMime = 'image/jpeg';
  document.getElementById('productPreview').classList.add('hidden');
  document.getElementById('uploadInner').classList.remove('hidden');
  document.getElementById('productImageInput').value = '';

  refVideoName = null;
  document.getElementById('videoUploadInner').innerHTML = `
    <span class="video-upload-icon">🎞️</span>
    <div>
      <p class="upload-title small">Upload reference video</p>
      <p class="upload-sub">MP4, MOV up to 50MB — AI will match the style</p>
    </div>`;
  document.getElementById('refVideoInput').value = '';

  document.getElementById('productName').value = '';
  document.getElementById('platform').value = '';
  document.getElementById('modelSelect').value = 'meta-llama/llama-4-scout-17b-16e-instruct';

  document.getElementById('outputGrid').innerHTML = '';
  fullOutputText = '';

  ['lstep1', 'lstep2', 'lstep3', 'lstep4'].forEach((id, i) => {
    const el = document.getElementById(id);
    el.classList.remove('active', 'done');
    if (i === 0) el.classList.add('active');
  });
  document.getElementById('loadingBar').style.width = '0%';

  hideError();
  showSection('input');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ── Error Helpers ──────────────────────────────────────────────────────────
function showError(msg) {
  const box = document.getElementById('errorBox');
  box.classList.remove('quota-error');
  box.innerHTML = `<span class="error-icon">⚠️</span><span id="errorMsg">${msg}</span>`;
  box.classList.remove('hidden');
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function hideError() {
  clearRetryCountdown();
  const box = document.getElementById('errorBox');
  box.classList.add('hidden');
  box.classList.remove('quota-error');
  box.innerHTML = `<span class="error-icon">⚠️</span><span id="errorMsg"></span>`;
}
