import { request, write } from './api.js';

export async function listProjects() {
  return (await request('projects')).projects;
}

export async function getProject(id) {
  return (await request(`projects/${encodeURIComponent(id)}`)).project;
}

export async function listProjectTasks(id) {
  return (await request(`projects/${encodeURIComponent(id)}/tasks`)).tasks;
}
export async function listTaskRequests(id) {
  return (await request(`projects/${encodeURIComponent(id)}/task-requests`)).requests;
}

export const saveProjectTask = (id, task, payload) => task
  ? write(`projects/${id}/tasks/${task.id}`, payload, 'PATCH')
  : write(`projects/${id}/tasks`, payload);
export const deleteProjectTask = (id, taskId) => write(`projects/${id}/tasks/${taskId}`, undefined, 'DELETE');
export const createTaskRequest = (id, payload) => write(`projects/${encodeURIComponent(id)}/task-requests`, payload);
export const reviewTaskRequest = (id, requestId, status) => write(`projects/${encodeURIComponent(id)}/task-requests/${requestId}`, { status }, 'PATCH');
export const addMember = (id, email, role) => write(`projects/${id}/members`, { email: email.trim(), role });
export const resendInvitation = (id, inviteId) => write(`projects/${id}/invitations/${inviteId}/resend`);
export const cancelInvitation = (id, inviteId) => write(`projects/${id}/invitations/${inviteId}`, undefined, 'DELETE');
export const acceptInvitation = token => write('invitations/accept', { token });
export const changeRole = (id, userId, role) => write(`projects/${id}/members/${userId}`, { role }, 'PATCH');
export const removeMember = (id, userId) => write(`projects/${id}/members/${userId}`, undefined, 'DELETE');

export async function createProject({ name, description, category, memberEmails }) {
  const payload = { name: name.trim(), description: description.trim(), category };
  if (memberEmails?.length) payload.memberEmails = memberEmails;
  return (await write('projects', payload)).project;
}
