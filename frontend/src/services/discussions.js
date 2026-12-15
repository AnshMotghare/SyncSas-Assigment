import { request, write } from './api.js';

const path = projectId => `projects/${encodeURIComponent(projectId)}/discussions`;

export const listPosts = projectId => request(path(projectId));
export const savePost = (projectId, id, fields) => id
  ? write(`${path(projectId)}/${id}`, fields, 'PATCH')
  : write(path(projectId), fields);
export const saveReply = (projectId, postId, id, fields) => {
  const replies = `${path(projectId)}/${postId}/replies`;
  return id ? write(`${replies}/${id}`, fields, 'PATCH') : write(replies, fields);
};
export const removeMessage = (projectId, postId, replyId) =>
  write(`${path(projectId)}/${postId}${replyId ? `/replies/${replyId}` : ''}`, undefined, 'DELETE');
