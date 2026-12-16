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
      const url = escapeHtml(link);
      const steps = ['Click Join project.', `Create an account with ${email}, or log in with that address.`,
        'Select Accept invitation.', 'You’ll see the project and its tasks.'];
      const message = { from: sender, to: [email], subject: 'Sprout project invitation',
        text: `Welcome to Sprout! ${adminName} invited you to join ${projectName}.\nRole: ${role} · This link expires in 48 hours.\n\nJoin project: ${link}\n\n${steps.map((step, i) => `${i + 1}. ${step}`).join('\n')}`,
        html: `<div style="max-width:540px;margin:auto;font:16px/1.5 Arial,sans-serif;color:#14211a;border:1px solid #dce6df;border-radius:12px;overflow-wrap:anywhere">
          <div style="background:#175c42;color:white;padding:16px 24px;font-size:22px;font-weight:bold;border-radius:12px 12px 0 0">Sprout</div>
          <div style="padding:24px">
            <h1 style="margin:0;font-size:24px">Welcome to Sprout!</h1>
            <p>${escapeHtml(adminName)} invited you to join <strong>${escapeHtml(projectName)}</strong>.</p>
            <p>Role: <strong>${escapeHtml(role)}</strong> · This link expires in 48 hours.</p>
            <a href="${url}" style="display:inline-block;padding:12px 24px;background:#175c42;color:white;border-radius:8px;font-weight:bold;text-decoration:none">Join project</a>
            <h2 style="font-size:18px;margin:24px 0 8px">How to join</h2>
            <ol style="padding-left:22px">${steps.map(step => `<li>${escapeHtml(step)}</li>`).join('')}</ol>
            <p style="font-size:14px">If the button doesn’t work, copy this link into your browser:<br>
              <a href="${url}" style="color:#175c42;word-break:break-all">${url}</a></p>
          </div>
        </div>` };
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
    const url = escapeHtml(clientOrigin);
    const message = { from: sender, to: [email], subject: 'Welcome to Sprout',
      text: `Welcome to Sprout, ${name}!\n\nOrganize your tasks, collaborate on projects, and use AI to plan your work.\n\nOpen Sprout: ${clientOrigin}`,
      html: `<div style="max-width:540px;margin:auto;font:16px/1.5 Arial,sans-serif;color:#14211a;border:1px solid #dce6df;border-radius:12px;overflow-wrap:anywhere">
        <div style="background:#175c42;color:white;padding:16px 24px;font-size:22px;font-weight:bold;border-radius:12px 12px 0 0">Sprout</div>
        <div style="padding:24px">
          <h1 style="margin:0;font-size:24px">Welcome to Sprout, ${escapeHtml(name)}!</h1>
          <p>Sprout helps you organize tasks, collaborate on projects, and use AI to plan your work.</p>
          <a href="${url}" style="display:inline-block;padding:12px 24px;background:#175c42;color:white;border-radius:8px;font-weight:bold;text-decoration:none">Open Sprout</a>
          <p style="font-size:14px">If the button doesn’t work, open this link:<br><a href="${url}" style="color:#175c42;word-break:break-all">${url}</a></p>
        </div>
      </div>` };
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
