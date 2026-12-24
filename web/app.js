const $ = id => document.getElementById(id);
const el = (tag, props) => Object.assign(document.createElement(tag), props);
let items = [], current = null, tab = 'transcript', audioUrl = null;
const picked = new Set(), aiBusy = new Set();

/* storage: everything stays in this browser */
const dbReady = new Promise((ok, no) => {
  const r = indexedDB.open('localscribe', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('items', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
async function store(method, arg) {
  const db = await dbReady;
  return new Promise((ok, no) => {
    const tx = db.transaction('items', 'readwrite'), req = tx.objectStore('items')[method](arg);
    tx.oncomplete = () => ok(req.result);
    tx.onabort = () => no(tx.error);
  });
}
const save = item => items.includes(item) && store('put', item).catch(() => toast('Could not save. Your disk may be full.'));

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').hidden = true, 5000);
}
async function post(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'X-App': '1' }, body }).catch(() => { throw new Error('LocalScribe is not running. Open start.bat again.'); });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `The server answered ${r.status}. Reload the page.`);
  return r;
}

/* queue: two recordings at a time, to stay inside the free limits */
const working = new Set();
function pump() {
  for (const item of [...items].reverse()) {
    if (working.size >= 2) break;
    if (item.status === 'queued' && !working.has(item)) work(item);
  }
}
async function work(item) {
  working.add(item);
  // the lock stops a second open tab from transcribing the same recording
  await navigator.locks.request('ls-' + item.id, { ifAvailable: true }, async lock => {
    if (!lock) { item.status = 'elsewhere'; return; }
    item.status = 'working'; item.started = Date.now(); refresh(item);
    try {
      const q = new URLSearchParams({ lang: item.lang, words: item.words || '' });
      if (item.url) q.set('url', item.url);
      const data = await (await post('/transcribe?' + q, item.file || null)).json();
      item.segs = data.segments;
      item.audio = await (await fetch('data:audio/mpeg;base64,' + data.audio)).blob();
      if (data.title) item.name = data.title;
      item.status = 'done';
      delete item.file; delete item.error;
    } catch (e) { item.status = 'failed'; item.error = e.message; }
    await save(item);
  });
  working.delete(item);
  refresh(item);
  pump();
}

async function enqueue(sources) {
  const lang = $('lang').value, fresh = sources.map((s, i) => ({
    id: crypto.randomUUID(), created: Date.now() + i, lang, words: $('words').value, status: 'queued',
    name: s.url || s.name.replace(/\.[^.]+$/, ''), url: s.url, file: s.url ? undefined : s,
  }));
  if (!fresh.length) return;
  items.unshift(...fresh.slice().reverse());
  for (const item of fresh) await save(item);
  renderList();
  if (fresh.length === 1) open(fresh[0]); else toast(`${fresh.length} recordings added to the queue.`);
  pump();
}

/* library */
const length = item => clock(item.segs?.at(-1)?.end || 0);
const clock = s => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(Math.floor(s) % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const date = item => new Date(item.created).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
function state(item) {
  if (item.status === 'queued') return 'Waiting in queue';
  if (item.status === 'working') return `Transcribing, ${clock((Date.now() - item.started) / 1000)}`;
  if (item.status === 'failed') return 'Failed. Open to see why';
  if (item.status === 'elsewhere') return 'Running in another tab';
  return `${date(item)}, ${length(item)}`;
}
function visible() {
  const q = $('libSearch').value.toLowerCase();
  return items.filter(i => !q || i.name.toLowerCase().includes(q) || (i.segs || []).some(s => s.text.toLowerCase().includes(q)));
}
function renderList() {
  const rows = visible().map(item => {
    const li = el('li', { className: item === current ? 'current' : '' });
    const box = el('input', { type: 'checkbox', checked: picked.has(item), ariaLabel: 'Select ' + item.name });
    box.onchange = () => { box.checked ? picked.add(item) : picked.delete(item); renderBatch(); };
    const button = el('button', { className: 'open' });
    button.append(el('span', { className: 'name', textContent: item.name, dir: 'auto' }), el('span', { className: 'sub ' + item.status, textContent: state(item) }));
    li.append(box, button);
    li.onclick = e => { if (e.target !== box) open(item); };
    return li;
  });
  $('list').replaceChildren(...rows.length ? rows : [el('li', { className: 'empty', textContent: items.length ? 'No transcript matches your search.' : 'Your transcripts will appear here.' })]);
  renderBatch();
}
function renderBatch() {
  $('batch').hidden = !items.length;
  $('picked').textContent = picked.size ? `${picked.size} selected` : 'Tick recordings to download or delete several';
  $('batchExport').disabled = $('batchDelete').disabled = !picked.size;
}

/* open one recording */
function open(item) {
  current = item;
  tab = 'transcript';
  $('find').value = $('replace').value = '';
  $('add').hidden = !!item;
  $('doc').hidden = !item;
  if (audioUrl) URL.revokeObjectURL(audioUrl);
  audioUrl = item?.audio ? URL.createObjectURL(item.audio) : null;
  audioUrl ? $('player').src = audioUrl : $('player').removeAttribute('src');
  $('player').playbackRate = +$('speed').value;
  $('dock').hidden = !audioUrl;
  if (item) renderDoc();
  renderList();
}
function refresh(item) { item === current && item.status !== 'queued' && item.status !== 'working' ? open(item) : (item === current && renderDoc(), renderList()); }

function renderDoc() {
  const item = current, done = item.status === 'done';
  $('title').value = item.name;
  $('meta').textContent = done ? `Added ${date(item)}. Length ${length(item)}. ${item.segs.length} ${item.segs.length === 1 ? 'line' : 'lines'}.` : '';
  $('pending').hidden = done;
  $('ready').hidden = !done;
  if (!done) {
    $('pendingText').textContent = item.status === 'failed' ? item.error : state(item);
    $('pendingText').className = item.status === 'failed' ? 'bad' : 'note';
    $('retry').hidden = item.status !== 'failed' && item.status !== 'elsewhere';
    return;
  }
  renderTranscript();
  renderTab();
}
function renderTranscript() {
  $('segments').replaceChildren(...current.segs.map((s, i) => {
    const item = current, row = el('div', { className: 'seg' });
    const time = el('button', { textContent: clock(s.start), title: 'Play from here' });
    time.onclick = () => { $('player').currentTime = s.start; $('player').play(); };
    const p = el('p', { dir: 'auto' }), text = el('span', { textContent: s.text, contentEditable: 'plaintext-only' });
    text.oninput = () => { s.text = text.textContent; save(item); };
    p.append(text);
    if (s.speaker !== undefined && s.speaker !== current.segs[i - 1]?.speaker) {
      const who = el('button', { className: 'who', textContent: speakerName(item, s.speaker), title: 'Rename this speaker' });
      who.onclick = () => {
        const name = prompt('Name for this speaker', speakerName(item, s.speaker))?.trim();
        if (name) { item.speakers = { ...item.speakers, [s.speaker]: name }; save(item); renderTranscript(); }
      };
      row.append(who);
    }
    row.append(time, p);
    return row;
  }));
  if (!current.segs.length) $('segments').append(el('p', { className: 'note', textContent: 'No speech was found in this recording.' }));
}
function renderTab() {
  const isText = tab === 'transcript', text = current[tab];
  document.querySelectorAll('[data-tab]').forEach(b => b.ariaSelected = b.dataset.tab === tab);
  $('segments').hidden = $('findBar').hidden = $('timesLabel').hidden = $('tools').hidden = !isText;
  $('aiBar').hidden = isText;
  $('prose').hidden = isText;
  for (const o of $('export').options) o.disabled = !isText && ['srt', 'vtt', 'csv'].includes(o.value);
  if (isText) return;
  const running = aiBusy.has(current.id + tab);
  $('target').hidden = tab !== 'translation';
  $('question').hidden = tab !== 'ask';
  $('run').disabled = running;
  $('run').textContent = running ? 'Working...' : tab === 'ask' ? 'Ask' : tab === 'translation' ? 'Translate' : text ? 'Summarize again' : 'Summarize';
  $('prose').textContent = text || { summary: 'Get a short summary, the key points and questions with answers.', translation: 'Choose a language and translate the whole transcript.', ask: 'Ask anything about this recording, for example "What did we agree on?"' }[tab];
  $('prose').className = text ? '' : 'note';
}

/* export */
function stamp(s, sep) {
  const ms = Math.round(s * 1000), p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}${sep}${p(ms % 1000, 3)}`;
}
const speakerName = (item, n) => item.speakers?.[n] || `Speaker ${n + 1}`;
const named = (item, s) => (s.speaker === undefined ? '' : speakerName(item, s.speaker) + ': ') + s.text;
// splits long lines into shorter subtitles, sharing the time by length
function cues(item) {
  const max = +$('cue').value;
  return item.segs.flatMap(s => {
    if (!max || s.text.length <= max) return [{ ...s, line: named(item, s) }];
    const parts = [''];
    for (const word of s.text.split(/\s+/)) {
      const last = parts.at(-1);
      if (last && (last + ' ' + word).length > max) parts.push(word); else parts[parts.length - 1] = last ? last + ' ' + word : word;
    }
    const total = parts.join('').length;
    let at = s.start;
    return parts.map((text, n) => {
      const start = at;
      at += (s.end - s.start) * text.length / total;
      return { start, end: at, line: n ? text : named(item, { ...s, text }) };
    });
  });
}
const builders = {
  txt: item => item.segs.map(s => ($('times').checked ? `[${clock(s.start)}] ` : '') + named(item, s)).join('\n'),
  srt: item => cues(item).map((c, i) => `${i + 1}\n${stamp(c.start, ',')} --> ${stamp(c.end, ',')}\n${c.line}\n`).join('\n'),
  vtt: item => 'WEBVTT\n\n' + cues(item).map(c => `${stamp(c.start, '.')} --> ${stamp(c.end, '.')}\n${c.line}\n`).join('\n'),
  csv: item => '\ufeffstart,end,speaker,text\n' + item.segs.map(s => {
    const quote = v => `"${(/^[=+\-@]/.test(v) ? "'" + v : v).replace(/"/g, '""')}"`;  // stops spreadsheets running it as a formula
    return `${s.start},${s.end},${quote(s.speaker === undefined ? '' : speakerName(item, s.speaker))},${quote(s.text)}`;
  }).join('\n'),
};
builders.docx = builders.txt;
function download(blob, name) {
  const a = el('a', { href: URL.createObjectURL(blob), download: name.replace(/[<>:"/\\|?*]/g, '').slice(0, 100) });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const shown = () => tab === 'transcript' ? builders.txt(current) : current[tab] || '';

$('export').onchange = async () => {
  const x = $('export').value, item = current;
  $('export').value = '';
  if (x === 'pdf') return print();  // the browser's print window saves as PDF
  const text = tab === 'transcript' ? builders[x](item) : item[tab];
  if (!text) return toast('There is nothing to download yet.');
  try {
    const blob = x === 'docx' ? await (await post('/docx', JSON.stringify({ text }))).blob() : new Blob([text]);
    download(blob, `${item.name}.${x}`);
  } catch (e) { toast(e.message); }
};
$('batchExport').onclick = async () => {
  const x = $('batchFormat').value, done = [...picked].filter(i => i.status === 'done');
  if (!done.length) return toast('None of the selected recordings has finished yet.');
  try {
    const files = done.map(i => ({ name: `${i.name}.${x}`, text: builders[x](i) }));
    download(await (await post('/zip', JSON.stringify({ files, docx: x === 'docx' }))).blob(), 'transcripts.zip');
  } catch (e) { toast(e.message); }
};

/* actions */
async function remove(list) {
  const busy = list.some(i => working.has(i));
  if (!confirm(`Delete ${list.length === 1 ? `"${list[0].name}"` : `${list.length} recordings`}? This cannot be undone.${busy ? ' One is still being transcribed.' : ''}`)) return;
  for (const item of list) {
    items.splice(items.indexOf(item), 1);
    picked.delete(item);
    await store('delete', item.id);
  }
  list.includes(current) ? open(null) : renderList();
}
$('delete').onclick = $('drop1').onclick = () => remove([current]);
$('batchDelete').onclick = () => remove([...picked]);
$('selectAll').onclick = () => { visible().forEach(i => picked.add(i)); renderList(); };
$('new').onclick = () => open(null);
$('libSearch').oninput = renderList;
$('retry').onclick = () => { current.status = 'queued'; save(current); refresh(current); pump(); };
$('title').onchange = () => { current.name = $('title').value.trim() || current.name; $('title').value = current.name; save(current); renderList(); };
$('copy').onclick = () => navigator.clipboard.writeText(shown()).then(() => toast('Copied.'), () => toast('Could not copy.'));
$('times').onchange = () => $('segments').classList.toggle('plain', !$('times').checked);
document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; renderTab(); });

$('run').onclick = async () => {
  const item = current, task = tab, key = item.id + task, question = $('question').value.trim();
  if (task === 'ask' && !question) return toast('Type a question first.');
  aiBusy.add(key); renderTab();
  try {
    const body = { task: task === 'translation' ? 'translate' : task, question, text: item.segs.map(s => named(item, s)).join('\n'), language: $('target').value };
    const answer = (await (await post('/ai', JSON.stringify(body))).json()).text;
    item[task] = task === 'ask' ? `${question}\n\n${answer}${item.ask ? '\n\n\n' + item.ask : ''}` : answer;
    if (task === 'ask') $('question').value = '';
    await save(item);
  } catch (e) { toast(e.message); }
  aiBusy.delete(key);
  if (item === current) renderTab();
};

$('find').oninput = () => {
  const q = $('find').value.toLowerCase();
  [...$('segments').children].forEach((row, i) => row.hidden = !!q && !current.segs[i]?.text.toLowerCase().includes(q));
};
$('replaceAll').onclick = () => {
  const q = $('find').value, to = $('replace').value;
  if (!q) return toast('Type the word to find first.');
  const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
  let n = 0;
  for (const s of current.segs) s.text = s.text.replace(re, () => (n++, to));
  $('find').value = '';
  save(current); renderTranscript();
  toast(`Replaced ${n} ${n === 1 ? 'match' : 'matches'}.`);
};

/* adding */
$('files').onchange = () => { enqueue([...$('files').files]); $('files').value = ''; };
addEventListener('dragover', e => { e.preventDefault(); $('drop').classList.add('over'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) $('drop').classList.remove('over'); });
addEventListener('drop', e => { e.preventDefault(); $('drop').classList.remove('over'); enqueue([...e.dataTransfer.files]); });
$('addLinks').onclick = () => {
  const lines = $('links').value.split(/\s+/).filter(Boolean), good = lines.filter(l => /^https?:\/\//i.test(l));
  if (!good.length) return toast('Paste at least one link that starts with http.');
  $('links').value = lines.filter(l => !good.includes(l)).join('\n');
  if (!$('whole').checked) return enqueue(good.map(url => ({ url })));
  $('addLinks').disabled = true;
  toast('Reading the playlist...');
  Promise.all(good.map(async url => (await (await post('/playlist', JSON.stringify({ url }))).json()).urls))
    .then(found => enqueue(found.flat().map(url => ({ url }))))
    .catch(e => { $('links').value = good.join('\n'); toast(e.message); })
    .finally(() => $('addLinks').disabled = false);
};

/* player */
const player = $('player');
let playing = -1;
player.ontimeupdate = () => {
  const i = current?.segs?.findIndex(s => player.currentTime >= s.start && player.currentTime < s.end) ?? -1;
  const rows = $('segments').children;
  rows[playing]?.classList.remove('on');
  rows[i]?.classList.add('on');
  playing = i;
};
$('back').onclick = () => player.currentTime -= 5;
$('fwd').onclick = () => player.currentTime += 5;
$('speed').onchange = () => player.playbackRate = +$('speed').value;
addEventListener('keydown', e => {
  if (e.code !== 'Space' || $('dock').hidden || e.target.closest('input, textarea, select, button, audio, label, dialog, [contenteditable]')) return;
  e.preventDefault();
  player.paused ? player.play() : player.pause();
});

/* settings */
function showKey(saved) {
  $('keySaved').hidden = !saved;
  $('keyForm').hidden = saved;
  $('key').value = '';
}
$('settings').onclick = async () => {
  showKey((await (await fetch('/status')).json()).hasKey);
  $('dialog').showModal();
};
$('changeKey').onclick = () => { showKey(false); $('key').focus(); };
$('closeDialog').onclick = () => $('dialog').close();
$('quit').onclick = async () => {
  if (working.size && !confirm('A recording is still being transcribed. Quit anyway?')) return;
  try {
    await post('/quit');
    document.body.replaceChildren(el('p', { textContent: 'LocalScribe has stopped. You can close this tab.', style: 'padding: 24px' }));
  } catch (e) { toast(e.message); }
};
$('question').onkeydown = e => { if (e.key === 'Enter' && !$('run').disabled) $('run').click(); };
$('saveKey').onclick = async () => {
  if (!$('key').value.trim()) return toast('Paste your key first.');
  try { await post('/key', JSON.stringify({ key: $('key').value })); $('key').value = ''; $('dialog').close(); toast('Key saved.'); }
  catch (e) { toast(e.message); }
};

setInterval(() => { if (working.size) { renderList(); if (current?.status === 'working') $('pendingText').textContent = state(current); } }, 1000);

(async () => {
  items = (await store('getAll')).sort((a, b) => b.created - a.created);
  for (const i of items) if (i.status === 'working' || i.status === 'elsewhere') i.status = 'queued';
  renderList();
  pump();
  const status = await (await fetch('/status')).json();
  if (!status.hasKey) $('dialog').showModal();
})().catch(e => toast('Could not load your library: ' + e.message));

/* words to spell correctly are remembered */
$('words').value = localStorage.getItem('words') || '';
$('words').onchange = () => localStorage.setItem('words', $('words').value);
navigator.storage?.persist?.();  // ask the browser not to clear the library when disk runs low

/* microphone */
let recorder, recordTimer;
$('record').onclick = async () => {
  if (recorder) return recorder.stop();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [], started = Date.now();
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = e => chunks.push(e.data);
    recorder.onstop = () => {
      clearInterval(recordTimer);
      stream.getTracks().forEach(t => t.stop());
      const name = 'Recording ' + new Date(started).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(/:/g, '.');
      enqueue([new File(chunks, name + '.webm', { type: recorder.mimeType })]);
      recorder = null;
      $('record').textContent = 'Record from microphone';
      $('record').className = '';
    };
    recorder.start(1000);
    $('record').className = 'danger';
    const tick = () => $('record').textContent = `Stop recording (${clock((Date.now() - started) / 1000)})`;
    tick();
    recordTimer = setInterval(tick, 1000);
  } catch { recorder = null; toast('Could not use the microphone. Allow it in the browser and try again.'); }
};
addEventListener('beforeunload', e => { if (recorder) e.preventDefault(); });

/* speaker labels: match each line to the person who talks most during it */
$('who').onclick = async () => {
  const item = current;
  if (!item.audio) return toast('This transcript has no saved audio.');
  $('who').disabled = true;
  $('who').textContent = 'Listening for speakers...';
  toast('This runs on your computer and can take several minutes. The first time also downloads about 45 MB.');
  try {
    const { turns } = await (await post('/speakers?count=' + (+$('count').value || 0), item.audio)).json();
    const order = [...new Set(turns.map(t => t.speaker))];
    for (const s of item.segs) {
      const talk = {};
      for (const t of turns) {
        const overlap = Math.min(s.end, t.end) - Math.max(s.start, t.start);
        if (overlap > 0) talk[t.speaker] = (talk[t.speaker] || 0) + overlap;
      }
      const best = Object.keys(talk).sort((a, b) => talk[b] - talk[a])[0];
      if (best === undefined) delete s.speaker; else s.speaker = order.indexOf(+best);
    }
    delete item.speakers;
    await save(item);
    if (item === current) renderTranscript();
    toast(`Found ${order.length} ${order.length === 1 ? 'speaker' : 'speakers'} in "${item.name}". Click a name to rename it.`);
  } catch (e) { toast(e.message); }
  $('who').disabled = false;
  $('who').textContent = 'Identify speakers';
};

/* burn subtitles into a video */
$('burn').onclick = () => $('video').click();
$('video').onchange = async () => {
  const file = $('video').files[0], item = current;
  $('video').value = '';
  if (!file) return;
  $('burn').disabled = true;
  $('burn').textContent = 'Adding subtitles...';
  toast('This can take longer than the video itself on a slow computer.');
  try {
    const body = new Blob([JSON.stringify(builders.srt(item)) + '\n', file]);
    download(await (await post('/burn', body)).blob(), `${item.name} (subtitled).mp4`);
  } catch (e) { toast(e.message); }
  $('burn').disabled = false;
  $('burn').textContent = 'Add subtitles to a video';
};

/* backup: one recording per line, so large libraries never become one giant string */
const asDataUrl = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
$('backup').onclick = async () => {
  const done = items.filter(i => i.status === 'done');
  if (!done.length) return toast('There is nothing to back up yet.');
  const lines = [];
  for (const item of done) lines.push(new Blob([JSON.stringify({ ...item, audio: item.audio ? await asDataUrl(item.audio) : null }) + '\n']));
  download(new Blob(lines), `localscribe-backup-${new Date().toISOString().slice(0, 10)}.jsonl`);
};
async function restoreLine(line) {
  const item = JSON.parse(line);
  if (typeof item.id !== 'string' || !Array.isArray(item.segs)) throw new Error('bad line');
  if (items.some(i => i.id === item.id)) return 0;
  item.audio = item.audio?.startsWith('data:') ? await (await fetch(item.audio)).blob() : undefined;
  item.status = 'done';
  items.push(item);
  await save(item);
  return 1;
}
$('restore').onclick = () => $('backupFile').click();
$('backupFile').onchange = async () => {
  const file = $('backupFile').files[0];
  $('backupFile').value = '';
  if (!file) return;
  let pieces = [], added = 0;
  try {
    const reader = file.stream().pipeThrough(new TextDecoderStream()).getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const split = value.split('\n');
      pieces.push(split[0]);
      for (const next of split.slice(1)) {
        added += await restoreLine(pieces.join(''));
        pieces = [next];
      }
    }
    if (pieces.join('').trim()) added += await restoreLine(pieces.join(''));
    toast(`Restored ${added} ${added === 1 ? 'recording' : 'recordings'}.`);
  } catch { toast(`That is not a LocalScribe backup file. Restored ${added}.`); }
  items.sort((a, b) => b.created - a.created);
  renderList();
};
