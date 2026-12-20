const $ = (id) => document.getElementById(id);
export function setupModel() {
  let worker,
    busy = false,
    ready = false,
    cached = false;
  function state(label, disable = false) {
    busy = disable;
    $('downloadModel').disabled = busy || ready;
    $('draftReply').disabled = busy;
    $('clearModel').disabled = busy;
    $('modelStatus').textContent = label;
  }
  function stop() {
    worker?.terminate();
    worker = null;
    ready = false;
  }
  function error(msg) {
    stop();
    cached = false;
    $('clearModel').hidden = false;
    $('modelProgress').hidden = true;
    $('downloadModel').textContent = 'Retry download';
    state('Model unavailable. ' + msg);
  }
  function launch() {
    const url = URL.createObjectURL(
      new Blob([__AURA_WORKER__], { type: 'text/javascript' })
    );
    worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.onerror = (e) => error(e.message || 'Worker failed to start.');
    worker.onmessage = ({ data: { type, text, loaded, total } }) => {
      $('modelProgress').hidden = type !== 'progress';
      if (type === 'progress') {
        $('modelProgress').value = loaded / total;
        state(
          text +
            ' · ' +
            (loaded / 1e6).toFixed(1) +
            ' / ' +
            Math.ceil(total / 1e6) +
            ' MB',
          true
        );
      } else if (type === 'cached') {
        $('clearModel').hidden = !loaded;
        const full = (cached = loaded === total);
        $('downloadModel').textContent = full
          ? 'Load cached model'
          : loaded
            ? 'Resume download'
            : 'Download model';
        state(
          full
            ? 'Cached locally · ready for offline use.'
            : loaded
              ? 'Partially cached · ' + (loaded / 1e6).toFixed(1) + ' MB'
              : 'No model downloaded.'
        );
        if (!loaded) stop();
      } else if (type === 'error') error(text);
      else {
        ready = cached = true;
        $('clearModel').hidden = false;
        $('downloadModel').textContent = 'Model loaded';
        if (type === 'reply') {
          $('draft').value = text;
          $('draftBox').hidden = false;
        }
        state(type === 'reply' ? 'Draft ready. Review before encoding.' : text);
      }
    };
  }
  function send(type, message) {
    if (busy) return;
    state(
      type === 'generate' ? 'Preparing a reply…' : 'Checking local files…',
      true
    );
    try {
      if (!worker) launch();
      worker.postMessage({
        type,
        message,
        clock: new Date().toLocaleTimeString()
      });
    } catch (e) {
      error(e.message);
    }
  }
  $('downloadModel').onclick = () => send('load');
  $('clearModel').onclick = () => {
    stop();
    send('clear');
  };
  $('draftReply').onclick = () => {
    const prompt = $('opened').hidden ? $('body').value : $('recovered').value;
    if (!prompt.trim() || prompt.length > 400) {
      state('Enter a prompt or open a request of up to 400 characters.');
      return;
    }
    if (
      !cached &&
      !confirm('Download and cache the local model and runtime (about 167 MB)?')
    )
      return;
    send('generate', prompt);
  };
  send('check');
}
