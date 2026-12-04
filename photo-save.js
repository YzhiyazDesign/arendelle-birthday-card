// Keep the print on the device. A file prepared at capture time lets iOS open
// the system sheet inside the later save tap, without waiting for PNG encoding.
const photoSave = (() => {
  const dialog = document.getElementById('resultDialog');
  const image = document.getElementById('resultImage');
  const download = document.getElementById('downloadLink');
  const systemSave = document.getElementById('systemSave');
  const hint = document.getElementById('saveHint');
  const status = document.getElementById('status');
  let current = null;

  function close() {
    if (dialog.open && typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
  }
  function clear() {
    close();
    image.removeAttribute('src');
    download.removeAttribute('href');
    if (current?.url) URL.revokeObjectURL(current.url);
    current = null;
  }
  function prepare(canvas) {
    clear();
    const print = {url: null, file: null, requested: false, sharing: false};
    current = print;
    print.ready = exportMiniPrintBlob(canvas).then(blob => {
      if (current !== print) return;
      print.url = URL.createObjectURL(blob);
      if (navigator.share && typeof File === 'function') {
        try { print.file = new File([blob], download.download, {type: blob.type}); }
        catch { /* The image and download link also work without file sharing. */ }
      }
    }).catch(() => { print.failed = true; });
    return print;
  }
  function canSaveViaSystem(print) {
    if (!print.file || !navigator.share) return false;
    try { return navigator.canShare?.({files: [print.file]}) === true; }
    catch { return false; }
  }
  async function openSystemMenu() {
    const print = current;
    if (!print || !dialog.open || systemSave.hidden || print.sharing) return;
    print.sharing = true;
    systemSave.disabled = true;
    try {
      await navigator.share({files: [print.file]});
    } catch (error) {
      if (current !== print) return;
      hint.textContent = error.name === 'AbortError'
        ? '照片还在这里，可以长按原图保存，或下载 PNG。'
        : '系统保存菜单暂不可用，可以长按原图保存，或下载 PNG。';
    } finally {
      print.sharing = false;
      if (current === print) systemSave.disabled = false;
    }
  }
  function present(print, fromTap) {
    if (current !== print || document.hidden || document.body.dataset.view !== 'photo') return;
    if (print.failed) {
      status.textContent = '照片生成失败，请再点一次保存。';
      return;
    }
    const touch = navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches;
    image.src = print.url;
    download.href = print.url;
    systemSave.hidden = !(touch && canSaveViaSystem(print));
    systemSave.disabled = false;
    hint.textContent = systemSave.hidden
      ? (touch ? '长按上方原图可尝试存入相册，也可以下载 PNG。' : '可在浏览器的下载记录中查看照片。')
      : '在系统菜单里选择保存图像或存储到文件，也可以长按原图。';
    if (!dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    }
    if (!touch) download.click();
    else if (fromTap && !systemSave.hidden) void openSystemMenu();
  }
  function save(canvas, fresh = false) {
    if (current?.requested) return;
    const print = fresh || !current || current.failed ? prepare(canvas) : current;
    if (print.url) { present(print, true); return; }
    print.requested = true;
    const previousStatus = status.textContent;
    status.textContent = '正在准备可保存的照片…';
    print.ready.then(() => {
      print.requested = false;
      if (current === print && status.textContent === '正在准备可保存的照片…') status.textContent = previousStatus;
      present(print, false);
    });
  }
  systemSave.addEventListener('click', openSystemMenu);
  download.addEventListener('click', () => {
    hint.textContent = '已请求下载 PNG，可在浏览器下载记录中查看。';
  });
  document.getElementById('closeResult').addEventListener('click', close);
  return {prepare, save, clear};
})();
