import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { listPosts, removeMessage, savePost, saveReply } from '../../services/discussions.js';
import Avatar from '../Avatar.jsx';
import Button from '../Button.jsx';

const desktop = () => window.matchMedia('(min-width: 64rem)');
function subscribe(notify) {
  const media = desktop();
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
}

function Modal({ label, onClose, full, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} aria-label={label} onCancel={event => { event.preventDefault(); onClose(); }}
    className={`m-auto overscroll-contain bg-surface-container-lowest p-lg text-on-surface backdrop:bg-black/40 ${full
      ? 'h-dvh max-h-none w-full max-w-none' : 'w-[min(32rem,92vw)] rounded-md'}`}>
    {children}
  </dialog>;
}

function Byline({ item }) {
  return <span className="flex items-center gap-sm text-label-md text-on-surface-variant">
    <Avatar name={item.author} />
    <span>{item.author} · <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time></span>
  </span>;
}

const input = 'mt-xs block w-full rounded-md border border-outline-variant bg-surface p-sm focus:ring-2 focus:ring-primary';

function Composer({ item, reply, cancel, submit, busy, error }) {
  const action = item ? 'Save changes' : reply ? 'Send reply' : 'Publish post';
  return <form className="flex flex-col gap-md" onSubmit={async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    if (await submit(fields)) form.reset();
  }}>
    {!reply && <label>Title<input className={input} name="title" defaultValue={item?.title} required maxLength={120} /></label>}
    <label>{reply ? (item ? 'Edit reply' : 'Add a reply') : 'Message'}
      <textarea className={input} name="body" rows={reply ? 3 : 6} required maxLength={4000}
        placeholder={reply ? 'Write a reply…' : 'Start a conversation…'} defaultValue={item?.body} readOnly={busy} />
    </label>
    {error && <p role="alert" className="text-error">{error}</p>}
    <div className="flex flex-wrap justify-end gap-sm">
      {cancel && <Button secondary disabled={busy} onClick={cancel}>Cancel</Button>}
      <Button type="submit" disabled={busy}>{busy ? 'Saving…' : action}</Button>
    </div>
  </form>;
}

export default function Discussions({ projectId }) {
  return <Board key={projectId} projectId={projectId} />;
}

function Board({ projectId }) {
  const wide = useSyncExternalStore(subscribe, () => desktop().matches, () => false);
  const [posts, setPosts] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState(null);
  const [editor, setEditor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = posts?.find(post => post.id === selected);

  useEffect(() => {
    let current = true;
    listPosts(projectId).then(data => { if (current) setPosts(data.posts); })
      .catch(err => { if (current) setError(err.message); });
    return () => { current = false; };
  }, [projectId, attempt]);

  function select(id) {
    setSelected(id);
    setError('');
  }
  function edit(value) {
    if (busy) return;
    setError('');
    setEditor(value);
  }
  async function change(operation) {
    setBusy(true);
    setError('');
    try {
      const { post } = await operation();
      if (!post) setPosts(posts.filter(item => item.id !== active.id));
      else if (posts.some(item => item.id === post.id)) setPosts(posts.map(item => item.id === post.id ? post : item));
      else setPosts([post, ...posts]);
      select(post?.id ?? null);
      setEditor(null);
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally { setBusy(false); }
  }

  function message(item, reply = false) {
    const kind = reply ? 'reply' : 'post';
    return <div key={item.id} className={reply ? 'rounded-md bg-surface-container-low p-md' : ''}>
      {!reply && <h3 className="mb-sm font-headline text-title-lg">{item.title}</h3>}
      <Byline item={item} />
      <p className="mt-sm whitespace-pre-wrap text-body-md">{item.body}</p>
      {item.mine && <div className="flex justify-end gap-md text-label-lg">
        <button type="button" disabled={busy} className="min-h-11 text-primary" aria-label={`Edit ${kind}`}
          onClick={() => edit({ item, reply })}>Edit</button>
        <button type="button" disabled={busy} className="min-h-11 text-error" aria-label={`Delete ${kind}`}
          onClick={() => {
            if (window.confirm(reply ? 'Delete this reply?' : 'Delete this post and all its replies?')) {
              change(() => removeMessage(projectId, active.id, reply ? item.id : undefined));
            }
          }}>Delete</button>
      </div>}
    </div>;
  }

  if (!posts) return error ? <div role="alert">{error} <Button secondary onClick={() => {
    setError(''); setAttempt(attempt + 1);
  }}>Retry</Button></div> : <p role="status">Loading discussions…</p>;

  const thread = active && <article key={active.id} className="flex min-w-0 flex-col gap-md [overflow-wrap:anywhere] lg:rounded-md lg:border lg:border-outline-variant lg:bg-surface-container-lowest lg:p-lg lg:shadow-sm">
    {wide && <Button secondary className="self-end" disabled={busy} onClick={() => select(null)}>Close</Button>}
    {message(active)}
    <h4 className="border-t border-outline-variant pt-md font-headline text-title-md">Replies ({active.replies.length})</h4>
    {active.replies.length ? active.replies.map(reply => message(reply, true)) : <p>No replies yet.</p>}
    <Composer reply busy={busy} error={!editor && error}
      submit={fields => change(() => saveReply(projectId, active.id, null, fields))} />
  </article>;
  const heading = editor?.reply ? 'Edit reply' : editor?.item ? 'Edit post' : 'New post';
  return <section aria-label="Discussions" className="flex flex-col gap-md text-on-surface">
    <div className="flex flex-wrap items-center justify-between gap-sm">
      <h2 className="font-headline text-title-lg">Discussions ({posts.length})</h2>
      <Button icon="add" disabled={busy} onClick={() => edit({})}>New post</Button>
    </div>
    {!posts.length ? <p role="status">No discussions yet. Start a conversation with a new post.</p> :
      <div className="grid items-start gap-md lg:grid-cols-[5fr_7fr]">
        <div className="flex min-w-0 flex-col gap-sm">
          {posts.map(post => <button key={post.id} type="button" disabled={busy} onClick={() => select(post.id)}
            aria-pressed={post.id === selected}
            className="rounded-md border border-outline-variant bg-surface-container-lowest p-md text-left shadow-sm [overflow-wrap:anywhere] hover:border-primary focus-visible:ring-2 focus-visible:ring-primary aria-pressed:border-primary aria-pressed:bg-primary-container/25">
            <span className="flex justify-between gap-sm font-headline text-title-md">{post.title}
              <span className="shrink-0 rounded-full bg-surface-container-low px-sm text-label-md">{post.replies.length} {post.replies.length === 1 ? 'reply' : 'replies'}</span>
            </span>
            <span className="my-sm line-clamp-2 text-body-md text-on-surface-variant">{post.body}</span>
            <Byline item={post} />
          </button>)}
        </div>
        {wide ? thread : active && <Modal full label="Discussion thread" onClose={() => !busy && select(null)}>
          <Button secondary icon="arrow_back" className="mb-md" disabled={busy} onClick={() => select(null)}>Back to discussions</Button>
          {thread}
        </Modal>}
      </div>}
    {editor && <Modal label={heading} onClose={() => edit(null)}>
      <h3 className="mb-md font-headline text-title-lg">{heading}</h3>
      <Composer {...editor} cancel={() => edit(null)} busy={busy} error={error}
        submit={fields => change(() => editor.reply
          ? saveReply(projectId, active.id, editor.item.id, fields)
          : savePost(projectId, editor.item?.id, fields))} />
    </Modal>}
  </section>;
}
