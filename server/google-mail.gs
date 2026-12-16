// Run setup once as the sending account. Copy the generated value from Project Settings > Script properties to Render.
function setup() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('GOOGLE_SCRIPT_SECRET')) {
    props.setProperty('GOOGLE_SCRIPT_SECRET', Utilities.getUuid() + Utilities.getUuid());
  }
  console.log('Recipients remaining today: ' + MailApp.getRemainingDailyQuota());
}

function doPost(e) {
  const reply = ok => ContentService.createTextOutput(JSON.stringify({ ok })).setMimeType(ContentService.MimeType.JSON);
  try {
    const { payload, signature } = JSON.parse(e.postData.contents);
    const secret = PropertiesService.getScriptProperties().getProperty('GOOGLE_SCRIPT_SECRET');
    if (!secret || secret.length < 32 || typeof payload !== 'string') return reply(false);
    const expected = Utilities.base64Encode(Utilities.computeHmacSha256Signature(payload, secret, Utilities.Charset.UTF_8));
    if (signature !== expected) return reply(false);
    const msg = JSON.parse(payload);
    if (!Number.isFinite(msg.timestamp) || Math.abs(Date.now() - msg.timestamp) > 120000 ||
        !/^[a-f0-9]{32}$/.test(msg.nonce) || !/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(msg.to) ||
        !['Welcome to Sprout', 'Sprout project invitation'].includes(msg.subject)) return reply(false);
    const lock = LockService.getScriptLock();
    lock.waitLock(3000);
    try {
      const cache = CacheService.getScriptCache();
      if (cache.get(msg.nonce)) return reply(false);
      cache.put(msg.nonce, 'used', 300);
    } finally {
      lock.releaseLock();
    }
    MailApp.sendEmail({ to: msg.to, subject: msg.subject, body: msg.text, htmlBody: msg.html, name: 'Sprout' });
    return reply(true);
  } catch (err) {
    console.error('Mail request failed');
    return reply(false);
  }
}
