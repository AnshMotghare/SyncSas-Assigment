import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import nodemailer from 'nodemailer';
import { Project } from '../models/Project.js';
import { sendError } from '../middleware/errors.js';

export const freshInvitation = invitedBy => ({
  invitedBy, nonce: randomBytes(32).toString('hex'), delivery: 'pending', deliveryStartedAt: new Date(),
  expiresAt: new Date(Date.now() + 48 * 3600_000),
});

const escapeHtml = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

export function invitations({ clientOrigin, jwtSecret, transport, env = transport ? {} : process.env,
  apiKey = env.RESEND_API_KEY?.trim(),
  from = env.RESEND_FROM?.trim() || 'Sprout <onboarding@resend.dev>' }) {
  const script = env.GOOGLE_SCRIPT_URL?.trim();
  const secret = env.GOOGLE_SCRIPT_SECRET?.trim();
  const user = !script && env.SMTP_USER?.trim();
  const pass = env.SMTP_PASS?.replace(/\s/g, '');
  const smtp = user && pass && nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 587, secure: false, requireTLS: true,
    connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 15000,
    auth: { user, pass },
  });
  const sender = smtp ? env.MAIL_FROM?.trim() || `Sprout <${user}>` : from;

  function rollingHills({ heading, copy, action, link, hint = '', footer }) {
    const url = escapeHtml(link);
    // Email clients cannot reach localhost. Use the static site even when the API is asleep.
    const origin = escapeHtml(env.EMAIL_ASSET_ORIGIN?.trim().replace(/\/+$/, '') || 'https://sprout-frontend-77e3.onrender.com');
    return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f1f4f0">
      <tr><td align="center" style="padding:20px 8px">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0"
          style="max-width:540px;background:#fff;border:1px solid #d9e3db;border-radius:20px;table-layout:fixed">
          <tr><td style="background:#ecf6e7;border-radius:20px 20px 0 0">
            <img width="540" alt="Sprout" src="${origin}/sprout-rolling-hills.png"
              style="display:block;width:100%;max-width:540px;height:auto;border-radius:20px 20px 0 0;font:bold 22px Arial,sans-serif;color:#183b30">
          </td></tr>
          <tr><td align="left" style="padding:24px 6% 30px;font:16px/1.5 Arial,sans-serif;color:#465e55;overflow-wrap:anywhere;word-break:break-word">
            <h1 style="margin:0;color:#183b30;font:bold 32px/1.15 Georgia,serif;letter-spacing:-1px">${escapeHtml(heading)}</h1>
            <p style="margin:14px 0 18px">${copy}</p>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
              <tr><td align="center" bgcolor="#185946" style="border-radius:32px">
                <a href="${url}" style="display:block;padding:14px;color:#fff;font:bold 16px/1.4 Arial,sans-serif;text-decoration:none">${action} &nbsp;→</a>
              </td></tr>
            </table>
            ${hint ? `<p style="font-size:14px;margin:16px 0 0">${hint}</p>` : ''}
            <p style="margin:22px 0 0;border-top:1px solid #e1e9e3;padding-top:16px;color:#53695e;font-size:13px">
              ${footer}<br>If the button doesn’t work, copy this link into your browser:<br>
              <a href="${url}" style="color:#185946;word-break:break-all">${url}</a>
            </p>
          </td></tr>
        </table>
      </td></tr>
    </table>`;
  }

  function token(projectId, invite) {
    const ids = `${projectId}${invite._id}`;
    const mac = createHmac('sha256', jwtSecret).update(`sprout:project-invite:v1:${ids}:${invite.nonce}`).digest('base64url');
    return ids + mac;
  }

  function present(projectId, invite) {
    const { _id, email, role, expiresAt, delivery, accepted } = invite;
    const status = accepted ? 'accepted' : expiresAt <= Date.now() ? 'expired' : 'pending';
    const result = { id: String(_id), email, role, status, expiresAt, delivery };
    // A process restart can interrupt an in-flight send. Never retry it automatically.
    if (delivery === 'pending' && (!invite.deliveryStartedAt || Date.now() - invite.deliveryStartedAt > 100_000))
      result.delivery = 'unconfirmed';
    if (status === 'pending') result.link = `${clientOrigin}/join#${token(projectId, invite)}`;
    return result;
  }

  // shortcut: per-process sending budget; use a shared store before scaling out.
  const counts = new Map();
  let reset = 0;
  function reserve(req, emails) {
    if (!emails.length || req.mailReserved) return true; // transaction retry
    if (Date.now() >= reset) {
      counts.clear();
      reset = Date.now() + 15 * 60_000;
    }
    const budgets = [[req.user.id, emails.length, 30], [`ip:${req.ip}`, emails.length, 60],
      ...emails.map(email => [email, 1, 5])];
    if (budgets.some(([key, n, limit]) => (counts.get(key) ?? 0) + n > limit)) return false;
    for (const [key, n] of budgets) counts.set(key, (counts.get(key) ?? 0) + n);
    req.mailReserved = true;
    return true;
  }

  async function sendApi(message, timeout = 15000) {
    if (script) {
      try {
        if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(script) || !secret || secret.length < 32)
          throw new Error('configuration');
        const { to, subject, text, html } = message;
        const payload = JSON.stringify({ to: to[0], subject, text, html, timestamp: Date.now(), nonce: randomBytes(16).toString('hex') });
        const signature = createHmac('sha256', secret).update(payload).digest('base64');
        const response = await (transport ?? fetch)(script, {
          method: 'POST', signal: AbortSignal.timeout(timeout),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ payload, signature }),
        });
        if (!response.ok) throw new Error('Unexpected mail response');
        const result = await response.json();
        if (result.ok === true) return true;
        if (result.ok !== false) throw new Error('Missing confirmation');
      } catch {
        console.warn('Google mail delivery unconfirmed. Check Apps Script executions before retrying.');
        return null;
      }
      console.warn('Google mail failed. Check deployment access, script secret and Apps Script executions.');
      return false;
    }
    if (!apiKey) return false;
    const response = await (transport ?? fetch)('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(8000), redirect: 'error',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...message, from }),
    });
    return response.ok && Boolean((await response.json()).id);
  }

  async function deliver(projectId, invite, { projectName = 'a Sprout project', adminName = 'A project admin' } = {}) {
    let delivery = 'failed';
    const { email, role, link } = present(projectId, invite);
    if ((script || smtp || apiKey) && link) {
      const roleLabel = role === 'admin' ? 'an admin' : 'a member';
      const message = { from: sender, to: [email], subject: 'Sprout project invitation',
        text: `${adminName} invited you to join ${projectName} as ${roleLabel}. This invitation expires in 48 hours.\n\nJoin project: ${link}\n\nSign in or register with ${email}, then select Accept invitation to see the project’s tasks.`,
        html: rollingHills({
          heading: 'Join ' + projectName, action: 'Join project', link,
          copy: `${escapeHtml(adminName)} invited you to join <strong>${escapeHtml(projectName)}</strong> as ${roleLabel}. This invitation expires in <strong>48 hours</strong>.`,
          hint: `Sign in or register with <strong>${escapeHtml(email)}</strong>, then select <strong>Accept invitation</strong> to see the project’s tasks.`,
          footer: 'If you weren’t expecting this invitation, you can ignore it.',
        }) };
      try {
        if (smtp) {
          const result = await smtp.sendMail(message);
          if (result.accepted.length) delivery = 'sent';
        } else {
          const confirmed = await sendApi(message, 90000);
          delivery = confirmed === null ? 'unconfirmed' : confirmed ? 'sent' : 'failed';
        }
      } catch {
        if (smtp) {
          try { if (await sendApi(message)) delivery = 'sent'; } catch { /* Keep failed state. */ }
        }
      }
    }
    await Project.updateOne({ _id: projectId, 'invitations.nonce': invite.nonce },
      { $set: { 'invitations.$.delivery': delivery } });
  }

  function dispatch(projectId, invite, context) {
    const work = deliver(projectId, invite, context);
    if (!script) return work;
    // The invitation is committed before dispatch. The nonce protects a later manual resend.
    work.catch(() => console.warn('Could not record invitation delivery. Check project storage.'));
  }

  async function welcome({ name, email }) {
    if (!script && !smtp && !apiKey) return false;
    const heading = `Welcome to Sprout, ${name}!`;
    const copy = 'Start with one thing you’d like to finish this week. Add it to My Tasks and choose a deadline to see it on your calendar.';
    const message = { from: sender, to: [email], subject: 'Welcome to Sprout',
      text: `${heading}\n\n${copy}\n\nOpen Sprout: ${clientOrigin}`,
      html: rollingHills({ heading, copy, action: 'Open Sprout', link: clientOrigin,
        footer: 'You’re receiving this because you joined Sprout.' }) };
    if (smtp) {
      try { return Boolean((await smtp.sendMail(message)).accepted.length); } catch { /* Try Resend below. */ }
    }
    try { return Boolean(await sendApi(message)); } catch { return false; }
  }

  async function accept(req, res) {
    const value = req.body?.token;
    const invalid = () => sendError(res, 400, 'BAD_REQUEST', 'Invalid or expired invitation.');
    if (typeof value !== 'string' || !/^[a-f0-9]{48}[A-Za-z0-9_-]{43}$/.test(value) ||
        Object.keys(req.body).length !== 1 || Object.keys(req.query).length) return invalid();
    const projectId = value.slice(0, 24);
    const id = value.slice(24, 48);
    const project = await Project.findById(projectId).select('invitations');
    const invite = project?.invitations.id(id);
    if (!invite || !timingSafeEqual(Buffer.from(value), Buffer.from(token(projectId, invite))) ||
        invite.accepted || invite.expiresAt <= Date.now()) return invalid();
    if (invite.email !== req.user.email) return sendError(res, 403, 'FORBIDDEN', 'Use the invited email address.');

    // Recheck authorization and consume the exact generation in the same roster write.
    const { modifiedCount } = await Project.updateOne({ _id: projectId,
      'members.user': { $ne: req.user._id },
      members: { $elemMatch: { user: invite.invitedBy, role: 'admin' } },
      invitations: { $elemMatch: { _id: id, nonce: invite.nonce, accepted: false,
        email: req.user.email, expiresAt: { $gt: new Date() } } },
    }, { $set: { 'invitations.$[target].accepted': true },
      $push: { members: { user: req.user._id, role: invite.role } }, $inc: { __v: 1 } },
    { arrayFilters: [{ 'target._id': invite._id }] });
    if (!modifiedCount) return invalid();
    res.json({ success: true, data: { projectId } });
  }

  return { present, reserve, deliver, dispatch, welcome, accept };
}
