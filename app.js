// Photo Privacy Cleaner by SWC
// Strips EXIF by drawing image to canvas and re-encoding as JPEG or PNG.
// All work is client side.

const els = {
  fileInput: document.getElementById('fileInput'),
  dropzone: document.getElementById('dropzone'),
  browseBtn: document.getElementById('browseBtn'),
  gallery: document.getElementById('gallery'),
  itemTemplate: document.getElementById('itemTemplate'),
  cleanAllBtn: document.getElementById('cleanAllBtn'),
  downloadAllBtn: document.getElementById('downloadAllBtn'),
  clearBtn: document.getElementById('clearBtn'),
  resizeToggle: document.getElementById('resizeToggle'),
  resizeSelect: document.getElementById('resizeSelect'),
  qualityRange: document.getElementById('qualityRange'),
  qualityValue: document.getElementById('qualityValue'),
};

let items = []; // {file, url, cleanedBlob, cleanedUrl, sizeBefore, sizeAfter, el, selected}

function fmtBytes(bytes){
  const units = ['B','KB','MB','GB'];
  let i = 0;
  let v = bytes;
  while(v >= 1024 && i < units.length - 1){
    v /= 1024;
    i++;
  }
  return v.toFixed(v < 10 ? 2 : 1) + ' ' + units[i];
}

function updateGlobalButtons(){
  const any = items.length > 0;
  const anySelected = items.some(it => it.selected);
  const anyCleaned = items.some(it => it.cleanedBlob);
  els.cleanAllBtn.disabled = !(anySelected);
  els.downloadAllBtn.disabled = !(anyCleaned);
  els.clearBtn.disabled = !any;
}

function createItem(file, url){
  const clone = els.itemTemplate.content.firstElementChild.cloneNode(true);
  const imgBefore = clone.querySelector('img.before');
  const imgAfter = clone.querySelector('img.after');
  const title = clone.querySelector('.title');
  const sizeBeforeEl = clone.querySelector('.size.before');
  const sizeAfterEl = clone.querySelector('.size.after');
  const savingEl = clone.querySelector('.saving');
  const selectBox = clone.querySelector('.selectItem');
  const cleanBtn = clone.querySelector('button[data-action="clean"]');
  const dlBtn = clone.querySelector('button[data-action="download"]');

  imgBefore.src = url;
  title.textContent = file.name;
  sizeBeforeEl.textContent = 'Original ' + fmtBytes(file.size);
  sizeAfterEl.textContent = 'Cleaned pending';

  const it = {file, url, cleanedBlob: null, cleanedUrl: null, sizeBefore: file.size, sizeAfter: 0, el: clone, selected: true};
  selectBox.checked = true;

  selectBox.addEventListener('change', () => { it.selected = selectBox.checked; updateGlobalButtons(); });
  cleanBtn.addEventListener('click', () => cleanItem(it, imgAfter, sizeAfterEl, savingEl, dlBtn));
  dlBtn.addEventListener('click', () => downloadItem(it));

  els.gallery.prepend(clone);
  items.push(it);
  updateGlobalButtons();
}

function readFiles(fileList){
  const files = Array.from(fileList).filter(f => f.type.startsWith('image/'));
  if(files.length === 0) return;
  for(const f of files){
    const url = URL.createObjectURL(f);
    createItem(f, url);
  }
}

function setupDnD(){
  const dz = els.dropzone;
  ['dragenter','dragover'].forEach(evt => dz.addEventListener(evt, e => {
    e.preventDefault();
    e.stopPropagation();
    dz.classList.add('dragover');
  }));
  ['dragleave','drop'].forEach(evt => dz.addEventListener(evt, e => {
    e.preventDefault();
    e.stopPropagation();
    if(evt === 'drop'){
      const files = e.dataTransfer.files;
      readFiles(files);
    }
    dz.classList.remove('dragover');
  }));
  dz.addEventListener('click', () => els.fileInput.click());
}

function loadImage(url){
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

async function cleanItem(it, imgAfter, sizeAfterEl, savingEl, dlBtn){
  const quality = Number(els.qualityRange.value) / 100;
  const doResize = els.resizeToggle.checked;
  const target = Number(els.resizeSelect.value);

  const img = await loadImage(it.url);
  let w = img.naturalWidth;
  let h = img.naturalHeight;

  if(doResize && target > 0){
    if(w >= h){
      if(w > target){ h = Math.round(h * target / w); w = target; }
    }else{
      if(h > target){ w = Math.round(w * target / h); h = target; }
    }
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = w;
  canvas.height = h;
  ctx.drawImage(img, 0, 0, w, h);

  const isJPEG = it.file.type === 'image/jpeg' || it.file.type === 'image/jpg';
  const mime = isJPEG ? 'image/jpeg' : 'image/png';
  const blob = await new Promise(res => canvas.toBlob(res, mime, isJPEG ? quality : undefined));

  it.cleanedBlob = blob;
  it.cleanedUrl = URL.createObjectURL(blob);
  it.sizeAfter = blob.size;

  imgAfter.src = it.cleanedUrl;
  sizeAfterEl.textContent = 'Cleaned ' + fmtBytes(it.sizeAfter);
  const saved = Math.max(0, it.sizeBefore - it.sizeAfter);
  const pct = it.sizeBefore > 0 ? (saved * 100 / it.sizeBefore) : 0;
  savingEl.textContent = saved > 0 ? 'Saved ' + fmtBytes(saved) + '  ' + pct.toFixed(1) + '%' : 'Same size';

  dlBtn.disabled = false;
  updateGlobalButtons();
}

function downloadItem(it){
  const a = document.createElement('a');
  const ext = it.cleanedBlob && it.file.type.startsWith('image/png') ? '.png' : '.jpg';
  a.download = it.file.name.replace(/\.[^.]+$/, '') + '.cleaned' + ext;
  a.href = it.cleanedUrl || it.url;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

async function cleanSelected(){
  const cardEls = items.filter(i => i.selected).map(i => i.el);
  for(const it of items.filter(i => i.selected)){
    const imgAfter = it.el.querySelector('img.after');
    const sizeAfterEl = it.el.querySelector('.size.after');
    const savingEl = it.el.querySelector('.saving');
    const dlBtn = it.el.querySelector('button[data-action="download"]');
    await cleanItem(it, imgAfter, sizeAfterEl, savingEl, dlBtn);
  }
}

async function downloadAll(){
  // Build a zip in memory using JSZip if present. If not, trigger sequential downloads.
  if(typeof JSZip === 'undefined'){
    for(const it of items.filter(i => i.cleanedBlob)){ downloadItem(it); }
    return;
  }
  const zip = new JSZip();
  for(const it of items.filter(i => i.cleanedBlob)){
    const name = it.file.name.replace(/\.[^.]+$/, '') + '.cleaned' + (it.cleanedBlob.type.includes('png') ? '.png' : '.jpg');
    zip.file(name, it.cleanedBlob);
  }
  const blob = await zip.generateAsync({type:'blob'});
  const a = document.createElement('a');
  a.download = 'cleaned-photos.zip';
  a.href = URL.createObjectURL(blob);
  a.click();
}

function clearAll(){
  items.forEach(it => {
    URL.revokeObjectURL(it.url);
    if(it.cleanedUrl) URL.revokeObjectURL(it.cleanedUrl);
    it.el.remove();
  });
  items = [];
  updateGlobalButtons();
}

function init(){
  els.browseBtn.addEventListener('click', () => els.fileInput.click());
  els.fileInput.addEventListener('change', e => readFiles(e.target.files));
  setupDnD();

  els.qualityRange.addEventListener('input', () => els.qualityValue.textContent = els.qualityRange.value);

  els.resizeToggle.addEventListener('change', () => {
    els.resizeSelect.disabled = !els.resizeToggle.checked;
  });

  els.cleanAllBtn.addEventListener('click', cleanSelected);
  els.downloadAllBtn.addEventListener('click', downloadAll);
  els.clearBtn.addEventListener('click', clearAll);

  // keyboard paste support
  window.addEventListener('paste', e => {
    const files = Array.from(e.clipboardData.items).map(i => i.getAsFile()).filter(Boolean);
    if(files.length) readFiles(files);
  });
}

document.addEventListener('DOMContentLoaded', init);

// Sharing preset
;(() => {
  const field = id => document.getElementById(id);
  const control = field('toolExtra');
  control.addEventListener('click', () => {
    if (!field('resizeToggle').checked) field('resizeToggle').click();
    field('resizeSelect').value = '1280';
    field('qualityRange').value = '80';
    field('qualityRange').dispatchEvent(new Event('input'));
  });
})();
