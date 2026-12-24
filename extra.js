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
