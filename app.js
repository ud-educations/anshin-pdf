pdfjsLib.GlobalWorkerOptions.workerSrc =
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.worker.min.js';

/* ── State ── */
let _currentBlobURL = null; // blob URL管理
const S = {
  pdfDoc:null, cur:1, total:0, rendering:false, pending:null,
  mode:'select',
  drawing:false, selecting:false, ss:null, se:null,
  selText:'', items:[],
  speaking:false, utterance:null,
  resumeCharIndex: 0,   // 途中停止した charIndex（つづきから再開用）
  penColor:'#4a52d4', penSize:6,
  hist:{}, voices:[], rate:0.9,
  textSpacing:'normal',
  undoStack:{}, // ページ別 strokeのImageDataスタック
  redoStack:{}, // redo用
  focus:false,
  darkMode:false,
  // PDF表示サイズ（%）
  pdfSizePct: 90,
  sizeLocked: false,
  // パームリジェクション：ペン操作中のpointer ID
  activePenPointerId: null,
  // スワイプ検出用
  swipeStartX:null, swipeStartY:null,
  // 形態素解析用キャッシュ
  segmenter: null,
  segCache:{},
};

/* ── DOM ── */
const $ = id => document.getElementById(id);
const uzone=$('uzone'), ubox=$('ubox'), finput=$('finput'), main=$('main');
const bnav=$('bnav'), pinfo=$('page-info'), pd=$('pd');
const cv=$('cv'), tl=$('tl'), sb=$('sb'), dl=$('dl'), ol=$('ol'), cw=$('cw');
const stcont=$('stcont'), ldo=$('ldo'), toastEl=$('toast'), fntext=$('fntext');
const vs=$('vs'), mlbl=$('mlbl');
const mascot=$('mascot'), mbub=$('mbub'), fmtog=$('fmtog');
const pCtx = cv.getContext('2d'), dCtx = dl.getContext('2d');

/* ── Intl.Segmenter (形態素解析代替) ── */
// Intl.Segmenter が使えるブラウザ（Chrome 87+, Safari 16+）では
// word granularity でセグメント分割して精度の高いハイライトを実現
try {
  if (Intl && Intl.Segmenter) {
    S.segmenter = new Intl.Segmenter('ja', { granularity: 'word' });
  }
} catch(e) {}

function segmentText(text) {
  if (S.segCache[text]) return S.segCache[text];
  let segs;
  if (S.segmenter) {
    segs = [...S.segmenter.segment(text)].map(s => ({
      text: s.segment,
      index: s.index,
      isWord: s.isWordLike
    }));
  } else {
    // フォールバック: 1文字ずつ
    segs = [...text].map((ch, i) => ({ text: ch, index: i, isWord: true }));
  }
  S.segCache[text] = segs;
  return segs;
}

/* ── Toast / Load ── */
function toast(m, c='#333') {
  toastEl.style.background = c;
  toastEl.textContent = m;
  toastEl.classList.add('show');
  setTimeout(() => toastEl.classList.remove('show'), 2400);
}
function showLoad(t='よみこんでいます...') { $('lt').textContent = t; ldo.classList.add('show'); }
function hideLoad() { ldo.classList.remove('show'); }

/* ── Error Modal ── */
function showError(title, msg) {
  $('err-title').textContent = title;
  $('err-msg').innerHTML = msg;
  $('err-modal').classList.add('show');
}
$('err-ok').addEventListener('click', () => $('err-modal').classList.remove('show'));

/* ── Dark Mode ── */
$('dark-toggle').addEventListener('click', () => {
  S.darkMode = !S.darkMode;
  document.documentElement.setAttribute('data-theme', S.darkMode ? 'dark' : 'light');
  const dtBtn = $('dark-toggle');
  dtBtn.textContent = S.darkMode ? t('darkOff') : t('darkOn');
  dtBtn.setAttribute('aria-pressed', String(S.darkMode));
  safeStorage('set', 'ud_pdf_dark', S.darkMode ? '1' : '0');
  // ブラウザタブの theme-color を動的更新
  const tcMeta = document.querySelector('meta[name="theme-color"]:not([media])');
  if (tcMeta) tcMeta.content = S.darkMode ? '#1a1a3e' : '#4a52d4';
});

/* ── しゅうちゅうモード ── */
fmtog.addEventListener('change', () => {
  const enabling = fmtog.checked;
  if (!enabling && S.focus) {
    // 解除時: PINがあれば要求
    fmtog.checked = true; // 一旦戻す
    if (hasPIN()) {
      openPINModal('unlock', () => {
        fmtog.checked = false;
        S.focus = false;
        document.body.classList.remove('focus-mode');
        enablePinchLock(false);
        $('mini-bar').classList.remove('visible');
        if (S.pdfDoc) $('top-right-btns').classList.add('visible');
        togglePanel(true);
        $('focus-sel-banner').classList.remove('has-text');
        $('focus-sel-text').textContent = '';
        toast(t('lockFree')+' OFF', '#4a52d4');
      });
      return;
    }
    fmtog.checked = false;
    S.focus = false;
    document.body.classList.remove('focus-mode');
    enablePinchLock(false);
    $('mini-bar').classList.remove('visible');
    if (S.pdfDoc) $('top-right-btns').classList.add('visible');
    togglePanel(true);
    $('focus-sel-banner').classList.remove('has-text');
    $('focus-sel-text').textContent = '';
    toast(t('lockFree')+' OFF', '#4a52d4');
    return;
  }
  S.focus = enabling;
  document.body.classList.toggle('focus-mode', S.focus);
  if (S.focus) {
    // 初回PINセットアップ
    if (!hasPIN()) {
      openPINModal('setup', () => {});
    }
    setMode('select');
    enablePinchLock(true);
    // パネルを強制的に閉じる
    togglePanel(false);
    $('top-right-btns').classList.remove('visible'); // 右上ボタン非表示
    // ミニバーを表示・初期化
    miniBar.classList.add('visible');
    mbRed.disabled = !S.selText;
    if (mbPrev) mbPrev.disabled = S.cur <= 1;
    if (mbNext) mbNext.disabled = S.cur >= S.total;
    updateResumeBtn();
    // 選択テキストをバナーに反映
    if (S.selText) {
      $('focus-sel-text').textContent = S.selText;
      $('focus-sel-banner').classList.add('has-text');
    }
    if (S.pdfDoc) setTimeout(() => renderPage(S.cur), 50);
    toast(t('focusBanner'), '#4a52d4');
  } else {
    enablePinchLock(false);
    // ミニバーを隠す
    miniBar.classList.remove('visible');
    // トップ右ボタンを再表示
    if (S.pdfDoc) $('top-right-btns').classList.add('visible');
    togglePanel(true);
    // バナーを隠す
    $('focus-sel-banner').classList.remove('has-text');
    $('focus-sel-text').textContent = '';
    toast(t('lockFree')+' OFF', '#4a52d4');
  }
});

// しゅうちゅうモード中: 全リンクを無効化
document.addEventListener('click', e => {
  if (!S.focus) return;
  const a = e.target.closest('a');
  if (a && a.href && a.href !== '#' && !a.href.startsWith('javascript:')) {
    e.preventDefault(); e.stopPropagation();
  }
}, true);

document.addEventListener('contextmenu', e => { if (S.focus) e.preventDefault(); });

/* ── ピンチロック：しゅうちゅうモードON時のみ有効 ── */
// iOS Safari固有イベント
const _noGesture = e => e.preventDefault();
// 2本指touchmove
const _noPinch = e => { if (e.touches && e.touches.length >= 2) e.preventDefault(); };
// PC: Ctrl+ホイールズーム
const _noCtrlWheel = e => { if (e.ctrlKey) e.preventDefault(); };

function enablePinchLock(on) {
  if (on) {
    document.addEventListener('gesturestart',  _noGesture,    { passive: false });
    document.addEventListener('gesturechange', _noGesture,    { passive: false });
    document.addEventListener('gestureend',    _noGesture,    { passive: false });
    document.addEventListener('touchmove',     _noPinch,      { passive: false });
    document.addEventListener('wheel',         _noCtrlWheel,  { passive: false });
  } else {
    document.removeEventListener('gesturestart',  _noGesture);
    document.removeEventListener('gesturechange', _noGesture);
    document.removeEventListener('gestureend',    _noGesture);
    document.removeEventListener('touchmove',     _noPinch);
    document.removeEventListener('wheel',         _noCtrlWheel);
  }
}

/* ── Upload ── */
ubox.addEventListener('click', () => finput.click());
finput.addEventListener('change', e => { if (e.target.files[0]) validateAndLoadPDF(e.target.files[0]); });
ubox.addEventListener('dragover', e => { e.preventDefault(); ubox.classList.add('drag-over'); });
ubox.addEventListener('dragleave', () => ubox.classList.remove('drag-over'));
ubox.addEventListener('drop', e => {
  e.preventDefault(); ubox.classList.remove('drag-over');
  const f = e.dataTransfer.files[0];
  if (f && f.type === 'application/pdf') loadPDF(f);
  else showError('⚠️ よみこめません', 'PDFファイルをえらんでね！<br>せんせいやおうちのひとにきいてみよう！');
});
$('btn-chg').addEventListener('click', () => {
  showConfirm('📂',
    LANG==='en'?'Change File':'ファイルをかえますか？',
    LANG==='en'?'All handwritten notes will be lost.':'メモなどの内容はすべて消えます。',
    () => {
      stopSpeech();
      uzone.style.display = ''; main.style.display = 'none';
      bnav.style.display = 'none'; pinfo.style.display = 'none';
      finput.value = ''; S.pdfDoc = null;
    }
  );
});


/* ================================================================
   PDFファイル検証（50MB上限 + マジックバイト確認 + ページ数確認）
================================================================ */
const PDF_MAX_BYTES = 50 * 1024 * 1024; // 50MB
const PDF_MAX_PAGES = 200;

async function validateAndLoadPDF(file) {
  // 1. MIMEタイプ確認
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    showError('⚠️', LANG==='en'?'Please select a PDF file.':'PDFファイルをえらんでください。'); return;
  }
  // 2. ファイルサイズ確認（50MB）
  if (file.size > PDF_MAX_BYTES) {
    const mb = (file.size/1024/1024).toFixed(1);
    showError('📦', LANG==='en'
      ? `File is too large (${mb}MB). Maximum is 50MB.`
      : `ファイルが大きすぎます（${mb}MB）。50MB以内のPDFをえらんでください。`);
    return;
  }
  // 3. マジックバイト確認（%PDF-）
  try {
    const buf = await file.slice(0, 5).arrayBuffer();
    const header = new Uint8Array(buf);
    const magic = String.fromCharCode(...header);
    if (!magic.startsWith('%PDF')) {
      showError('⚠️', LANG==='en'?'This file is not a valid PDF.':'このファイルはPDFではありません。'); return;
    }
  } catch(e) { /* 読み取れない場合は続行 */ }
  // 検証OK → 通常ロード
  loadPDF(file);
}

/* ── Load PDF ── */
async function loadPDF(file) {
  showLoad(t('loadText'));
  // 前のblob URLをrevokeしてメモリ解放
  if (_currentBlobURL) { URL.revokeObjectURL(_currentBlobURL); _currentBlobURL = null; }
  const url = URL.createObjectURL(file);
  _currentBlobURL = url;
  fntext.textContent = file.name;
  try {
    S.pdfDoc = await pdfjsLib.getDocument({ url }).promise;
    // ページ数上限確認
    if (S.pdfDoc.numPages > PDF_MAX_PAGES) {
      const actualPages = S.pdfDoc.numPages;
      S.pdfDoc = null;
      showError('📄', LANG==='en'
        ? `This PDF has ${actualPages} pages. Maximum is ${PDF_MAX_PAGES}.`
        : `ページ数が多すぎます（${actualPages}ページ）。上限${PDF_MAX_PAGES}ページのPDFをえらんでください。`);
      hideLoad(); return;
    }
    S.total = S.pdfDoc.numPages; S.cur = 1; S.hist = {};
    uzone.style.display = 'none'; main.style.display = 'flex';
    bnav.style.display = 'flex'; pinfo.style.display = '';
    await renderPage(1); updateNav();
    showSizeRow();
    showPanelToggle();
    showModeSwitchBar();
    updateOnlineStatus();
    showTutorial();
    // カラーオーバーレイを「なし」にリセット（ページ切替後も確実に）
    const _initOv = document.querySelector('.overlay-btn[data-ov="none"]');
    if (_initOv) applyOverlay(_initOv);
    toast(t('toastOpen'), '#2d9a5f');
  } catch(err) {
    showError(t('errTitle'), t('errMsg'));
    console.error(err);
  } finally { hideLoad(); }
}

/* ── Render Page ── */
async function renderPage(n) {
  if (S.rendering) { S.pending = n; return; }
  S.rendering = true;
  stopSpeech();

  const page = await S.pdfDoc.getPage(n);

  // pdfSizePct に応じた表示幅を計算
  // applyCwSize と同じロジック: vcの幅 × (pct/100) で算出
  // ただし pct=100 のとき padding=0 → vcW がほぼ window.innerWidth と等しい
  const vcEl   = $('vc');
  const vcW    = vcEl.clientWidth || window.innerWidth;
  const displayW = vcW * (S.pdfSizePct / 100);

  // #cw の幅を pdfSizePct に合わせる（CSSで上書きされていない場合）
  if (!S.sizeLocked || !document.body.classList.contains('focus-mode')) {
    applyCwSize(S.pdfSizePct);
  }

  const vpBase = page.getViewport({ scale: 1.0 });
  const fitScale = displayW / vpBase.width;
  const vp = page.getViewport({ scale: fitScale });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const hiVp = page.getViewport({ scale: fitScale * dpr });

  // PDF canvas（高精細）
  cv.width = hiVp.width; cv.height = hiVp.height;
  cv.style.width = vp.width + 'px'; cv.style.height = vp.height + 'px';

  // draw-layer（論理ピクセル統一 + 内部スケール）
  dl.width = Math.round(vp.width * dpr); dl.height = Math.round(vp.height * dpr);
  dl.style.width = vp.width + 'px'; dl.style.height = vp.height + 'px';
  dCtx.setTransform(1,0,0,1,0,0);
  dCtx.scale(dpr, dpr);

  // overlay（論理ピクセル = ポインタ座標の基準）
  ol.width = vp.width; ol.height = vp.height;

  // 手書き復元
  if (S.hist[n]) {
    const tmp = document.createElement('canvas');
    tmp.width = Math.round(vp.width * dpr); tmp.height = Math.round(vp.height * dpr);
    tmp.getContext('2d').putImageData(S.hist[n], 0, 0);
    dCtx.drawImage(tmp, 0, 0, vp.width, vp.height);
  } else {
    dCtx.clearRect(0, 0, vp.width, vp.height);
  }

  await page.render({ canvasContext: pCtx, viewport: hiVp }).promise;

  // Text layer
  tl.innerHTML = ''; tl.style.width = vp.width + 'px'; tl.style.height = vp.height + 'px';
  S.items = [];
  const tc = await page.getTextContent();
  const seen = new Set();
  tc.items.forEach(item => {
    if (!item.str || item.str.trim() === '' || item.height < 0.5) return;
    const tx = pdfjsLib.Util.transform(vp.transform, item.transform);
    const fh = Math.sqrt(tx[2]*tx[2] + tx[3]*tx[3]);
    const x = tx[4], y = tx[5] - fh;
    const w = item.width * fitScale;
    const key = `${Math.round(x)},${Math.round(y)},${item.str}`;
    if (seen.has(key)) return; seen.add(key);
    const sp = document.createElement('span');
    sp.textContent = item.str;
    sp.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${fh}px;font-size:${fh}px;`;
    const ang = Math.atan2(tx[1], tx[0]);
    if (ang !== 0) sp.style.transform = `rotate(${ang}rad)`;
    tl.appendChild(sp);
    S.items.push({ str: item.str, x, y, width: w, height: fh, span: sp });
  });

  pd.textContent = (typeof t==='function') ? t('pageDisp')(n,S.total) : `${n} / ${S.total}`;
  pinfo.textContent = (typeof t==='function') ? t('pageNum')(n,S.total) : `${n} / ${S.total}ページ`;
  updateSelText('');
  updateUndoButtons();
  // ページ切替時は読み上げ再開位置をリセット
  S.resumeCharIndex = 0;
  S._lastCharIndex  = 0;
  if (typeof updateResumeBtn === 'function') updateResumeBtn();
  // ページ切替後もふりがな・テキスト間隔を維持
  if (typeof applyRubyToLayer === 'function') applyRubyToLayer();
  // ページに描画メモがある場合は dCanvas に復元
  (function() {
    const pg = S.cur;
    const stack = undoStack[pg];
    if (!stack || stack.length === 0) return;
    const lastImg = stack[stack.length - 1];
    const img = new Image();
    img.onload = () => {
      const dc = dCtx;
      if (dc) { dc.clearRect(0,0,dCanvas.width,dCanvas.height); dc.drawImage(img,0,0); }
    };
    img.src = lastImg;
  })();
  if (S.textSpacing && S.textSpacing !== 'normal' && typeof SPACING_MAP !== 'undefined') {
    const sp = SPACING_MAP[S.textSpacing];
    if (sp) document.querySelectorAll('#tl span').forEach(span => {
      span.style.letterSpacing = sp.letterSpacing;
      span.style.lineHeight = sp.lineHeight;
    });
  }
  S.rendering = false;
  if (S.pending !== null) { const nx = S.pending; S.pending = null; renderPage(nx); }
}

/* ── Mode ── */
function setMode(m) {
  S.mode = m;
  document.querySelectorAll('.tbtn').forEach(b => b.classList.remove('on'));
  $(m === 'select' ? 'b-sel' : 'b-drw').classList.add('on');
  mlbl.textContent = m === 'select' ? t('modeSelect') : t('modeDraw');
}
$('b-sel').addEventListener('click', () => {
  if (S.speaking) { toast('⏹️ よみあげをとめてからえらぶモードにかえてね', '#fda137'); return; }
  setMode('select');
});
$('b-drw').addEventListener('click', () => {
  if (S.speaking) { toast('⏹️ よみあげをとめてからかくモードにかえてね', '#fda137'); return; }
  setMode('draw');
});
$('b-ers').addEventListener('click', () => {
  if (!S.pdfDoc) return;
  showConfirm('🧹',
    LANG==='en'?'Clear Notes':'メモをけしますか？',
    LANG==='en'?'All handwritten notes on this page will be deleted.':'このページのメモがすべて消えます。もとに戻せません。',
    () => {
      // undoスタックも同時クリア
      S.undoStack[S.cur] = []; S.redoStack[S.cur] = [];
      dCtx.setTransform(1,0,0,1,0,0);
      dCtx.clearRect(0, 0, dl.width, dl.height);
      const dpr = Math.min(window.devicePixelRatio||1, 2);
      dCtx.scale(dpr, dpr);
      delete S.hist[S.cur];
      toast(t('toastErase'), '#fda137');
    }
  );
});

/* ── Save as PNG ── */
$('b-save').addEventListener('click', () => {
  if (!S.pdfDoc) return;
  // PDF + 手書きを合成してPNGダウンロード
  const merged = document.createElement('canvas');
  merged.width = cv.width; merged.height = cv.height;
  const mCtx = merged.getContext('2d');
  mCtx.drawImage(cv, 0, 0);
  // draw-layerはCSS表示サイズ合わせで描画
  mCtx.drawImage(dl, 0, 0, cv.width, cv.height);
  merged.toBlob(blob => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `page${S.cur}_memo.png`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast(t('toastSave'), '#4a52d4');
  }, 'image/png');
});

/* ── Pen color ── */
function selectPenDot(d) {
  document.querySelectorAll('.pdot').forEach(x => {
    x.classList.remove('on');
    x.setAttribute('aria-checked', 'false');
  });
  d.classList.add('on');
  d.setAttribute('aria-checked', 'true');
  S.penColor = d.dataset.color;
  srAnnounce((d.getAttribute('aria-label') || d.title) + 'を選択しました');
  updateSettingsBadge();
}

document.querySelectorAll('.pdot').forEach(d => {
  // クリック
  d.addEventListener('click', () => selectPenDot(d));
  // キーボード：Space / Enter で選択
  d.addEventListener('keydown', e => {
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); selectPenDot(d); }
    // 左右矢印で隣の色に移動
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const dots = [...document.querySelectorAll('.pdot')];
      const idx = dots.indexOf(d);
      const next = e.key === 'ArrowRight'
        ? dots[(idx + 1) % dots.length]
        : dots[(idx - 1 + dots.length) % dots.length];
      next.focus();
    }
  });
});

/* ── おおきさバー（5段階） ── */
// サイズ定義: ちいさい=60%, ちいさめ=70%, ふつう=80%, おおきめ=90%, おおきい=100%
const btnSizeLock = $('btn-size-lock');

// applyCwSize: 全サイズを padding 方式で統一（急変なし）
// pct=100 のとき padding:0 で画面端まで。marginLeftハックは使わない
function applyCwSize(pct) {
  const vc = $('vc');
  // #vc 自体の width を 100vw にして max-width を解除し
  // padding だけで幅を制御する
  vc.style.maxWidth   = 'none';
  vc.style.width      = '100%';
  vc.style.marginLeft = '';

  if (pct >= 100) {
    vc.style.padding      = '0';
    cw.style.borderRadius = '0';
  } else {
    // padding を両端に入れて中央寄せ
    // 例: pct=90 → margin=(100-90)/2=5% → padding:0 5%
    const margPct = (100 - pct) / 2;
    vc.style.padding      = `0 ${margPct}%`;
    cw.style.borderRadius = '14px';
  }
  cw.style.width = '100%';
}

// 5段階ボタンのクリック処理
document.querySelectorAll('.sz-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    if (S.sizeLocked) return;
    // アクティブ切り替え
    document.querySelectorAll('.sz-btn').forEach(b => b.classList.remove('sz-active'));
    btn.classList.add('sz-active');
    S.pdfSizePct = parseInt(btn.dataset.pct, 10);
    applyCwSize(S.pdfSizePct);
    if (S.pdfDoc) renderPage(S.cur);
    updateSettingsBadge();
  });
});

btnSizeLock.addEventListener('click', () => {
  S.sizeLocked = !S.sizeLocked;
  const sizeBtns = $('size-btns');
  sizeBtns.classList.toggle('locked', S.sizeLocked);
  btnSizeLock.textContent = S.sizeLocked ? '🔒 こてい' : '🔓 じゆう';
  btnSizeLock.className   = S.sizeLocked ? 'locked'    : 'unlocked';
  const label = document.querySelector('.sz-btn.sz-active')?.textContent || '';
  toast(
    S.sizeLocked ? `🔒 ${label}` : t('lockFree'),
    S.sizeLocked ? '#e05050' : '#4a52d4'
  );
  updateSettingsBadge();
});

/* ── PDF読み込み後：設定パネルを利用可能にして初期サイズ適用 ── */
function showSizeRow() {
  // size-rowは設定パネル内に統合済み。初期サイズのみ適用
  applyCwSize(S.pdfSizePct);
}

/* ================================================================
   ツールパネル 折りたたみ / トグル
================================================================ */
const panelToggle = $('panel-toggle');
const toolPanel   = $('tool-panel');
const panelBadge  = $('panel-badge');
const bnavEl      = $('bnav');
let panelOpen = true;  // 初期は開いた状態

function updatePanelBadge() {
  // パネルが閉じているとき現在モードをバッジ表示
  if (!panelOpen) {
    const modeLabel = S.mode === 'select' ? '🖱️ えらぶ' : '✏️ かく';
    panelBadge.textContent = modeLabel;
    panelBadge.classList.add('show');
  } else {
    panelBadge.classList.remove('show');
  }
}

function togglePanel(forceOpen) {
  panelOpen = forceOpen !== undefined ? forceOpen : !panelOpen;
  if (panelOpen) {
    toolPanel.classList.remove('collapsed');
    bnavEl.classList.remove('nav-hidden');
    panelToggle.classList.add('open');
    // padding-bottom を確保（bnav分）
    $('main').style.paddingBottom = '160px';
  } else {
    toolPanel.classList.add('collapsed');
    bnavEl.classList.add('nav-hidden');
    panelToggle.classList.remove('open');
    // パネルが閉じているので下部余白を最小化
    // mini-bar表示中（集中モード）は高さ分を確保
    $('main').style.paddingBottom = S.focus ? '120px' : '70px';
  }
  updatePanelBadge();
}

panelToggle.addEventListener('click', () => togglePanel());

// PDF読み込み後にトグルボタンを表示
function showPanelToggle() {
  $('top-right-btns').classList.add('visible');
  togglePanel(true); // 最初は開いた状態
}

/* ================================================================
   設定パネル 開閉ロジック
================================================================ */
const btnSettings   = $('btn-settings');
const settingsPanel = $('settings-panel');
const settingsBadge = $('settings-badge');
let settingsOpen = false;

function toggleSettings(forceOpen) {
  settingsOpen = forceOpen !== undefined ? forceOpen : !settingsOpen;
  settingsPanel.classList.toggle('open', settingsOpen);
  settingsPanel.setAttribute('aria-hidden', String(!settingsOpen));
  btnSettings.setAttribute('aria-expanded', String(settingsOpen));
  btnSettings.classList.toggle('open', settingsOpen);
}

btnSettings && btnSettings.addEventListener('click', () => toggleSettings());

/* デフォルト以外の設定が有効な場合にオレンジバッジを表示 */
function updateSettingsBadge() {
  if (!settingsBadge) return;
  const hasCustom =
    S.pdfSizePct !== 90 ||
    S.sizeLocked ||
    S.rate !== 0.9 ||
    S.penColor !== '#4a52d4' ||
    S.textSpacing !== 'normal' ||
    (typeof rubyEnabled !== 'undefined' && rubyEnabled) ||
    (typeof loopEnabled !== 'undefined' && loopEnabled);
  settingsBadge.classList.toggle('show', hasCustom);
}

/* ================================================================
   しゅうちゅうモード用ミニバー（よむ・とめる）
================================================================ */
const mbRed    = $('mb-red');
const mbStp    = $('mb-stp');
const mbResume = $('mb-resume');
const mbPrev   = $('mb-prev');
const mbNext   = $('mb-next');
const miniBar  = $('mini-bar');

// よむ / とめる
mbRed.addEventListener('click', () => { startSpeech(0); });
mbStp.addEventListener('click', () => { stopSpeech(); });

// つづきから
mbResume && mbResume.addEventListener('click', () => {
  startSpeech(S.resumeCharIndex);
});

// ナビ（まえ / つぎ）
mbPrev && mbPrev.addEventListener('click', () => {
  if (S.cur > 1) goTo(S.cur - 1);
});
mbNext && mbNext.addEventListener('click', () => {
  if (S.cur < S.total) goTo(S.cur + 1);
});

/* ミニバーボタンの表示を本体と同期
   読み上げ中 → ナビ非表示・とめる表示
   停止中     → ナビ表示・よむ表示・つづきから表示制御 */
function syncMiniBar(speaking) {
  if (!S.focus) return;
  mbRed.style.display    = speaking ? 'none' : 'flex';
  mbStp.style.display    = speaking ? 'flex' : 'none';
  // ナビボタン：読み上げ中は隠す（PDFを隠さない）
  if (mbPrev) mbPrev.style.display = speaking ? 'none' : 'flex';
  if (mbNext) mbNext.style.display = speaking ? 'none' : 'flex';
  const sepEl = miniBar.querySelector('.mb-sep');
  if (sepEl) sepEl.style.display = speaking ? 'none' : 'block';
  updateResumeBtn();
  // ナビ無効状態を更新
  if (mbPrev) mbPrev.disabled = S.cur <= 1;
  if (mbNext) mbNext.disabled = S.cur >= S.total;
}

/* ================================================================
   パームリジェクション（手のひら＋タッチペン同時接触防止）
   
   仕組み：
   - Pointer Events API の pointerType を使う
   - 'pen' の pointerdown が来たら activePenPointerId に記録
   - 以後 pointerId が一致しない接触（= 手のひら）は全て無視
   - ペンが離れたら activePenPointerId をリセット
   
   touch-action:none を #ol に設定済みなので
   ブラウザのデフォルトタッチ動作（スクロール等）は別要素で処理
================================================================ */
function getPointerPos(e) {
  const r = ol.getBoundingClientRect();
  const sx = ol.width / r.width, sy = ol.height / r.height;
  return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
}

function isPalmRejected(e) {
  // ペンが既に接触中で、別のpointerIdが来たら手のひらとみなす
  if (S.activePenPointerId !== null && e.pointerId !== S.activePenPointerId) {
    return true;
  }
  return false;
}

ol.addEventListener('pointerdown', onPointerDown);
function onPointerDown(e) {
  if (!S.pdfDoc) return;
  
  // パームリジェクション：ペン使用中に別のタッチを無視
  if (isPalmRejected(e)) { e.preventDefault(); return; }
  
  // ペン操作なら pointerId を記録
  if (e.pointerType === 'pen' || e.pointerType === 'touch') {
    if (S.activePenPointerId === null) S.activePenPointerId = e.pointerId;
  }
  
  ol.setPointerCapture(e.pointerId);
  e.preventDefault();
  const p = getPointerPos(e);
  if (S.mode === 'select') {
    S.selecting = true; S.ss = p; S.se = p; showSB(p, p);
  } else if (S.mode === 'draw') {
    S.drawing = true;
    dCtx.beginPath(); dCtx.moveTo(p.x, p.y);
    // DPR対応: デバイス座標に換算（最低2px視覚サイズを保証）
    const _dpr = Math.min(window.devicePixelRatio || 1, 2);
    dCtx.lineWidth = Math.max(S.penSize, 4) * _dpr;
    dCtx.strokeStyle = S.penColor;
    dCtx.lineCap = 'round'; dCtx.lineJoin = 'round';
  }
}

ol.addEventListener('pointermove', onPointerMove);
function onPointerMove(e) {
  if (!S.pdfDoc) return;
  if (isPalmRejected(e)) { e.preventDefault(); return; }
  e.preventDefault();
  const p = getPointerPos(e);
  if (S.mode === 'select' && S.selecting) { S.se = p; showSB(S.ss, p); }
  else if (S.mode === 'draw' && S.drawing) { dCtx.lineTo(p.x, p.y); dCtx.stroke(); }
}

ol.addEventListener('pointerup',     onPointerUp);
ol.addEventListener('pointercancel', onPointerUp);
document.addEventListener('pointerup', onPointerUp);
function onPointerUp(e) {
  // このpointerがペンなら解放
  if (e && e.pointerId === S.activePenPointerId) {
    S.activePenPointerId = null;
  }
  if (S.mode === 'select' && S.selecting) {
    S.selecting = false; sb.style.display = 'none';
    if (S.ss && S.se) { updateSelText(extractText(S.ss, S.se)); if(S.selText) feedbackSelect(); }
  } else if (S.mode === 'draw' && S.drawing) {
    S.drawing = false; dCtx.closePath();
    S.hist[S.cur] = dCtx.getImageData(0, 0, dl.width, dl.height);
    saveStroke();
  }
}

/* ── Pointer / Touch (draw + select) ── */
function gp(e) {
  const r = ol.getBoundingClientRect();
  const sx = ol.width / r.width, sy = ol.height / r.height;
  const cx = e.touches ? e.touches[0].clientX : e.clientX;
  const cy = e.touches ? e.touches[0].clientY : e.clientY;
  return { x: (cx - r.left) * sx, y: (cy - r.top) * sy };
}
// 旧touch/mouseイベントは削除（pointer eventsに統一）
// showSB・extractTextはgetPointerPos後の座標を直接受け取るので gp() は不要

function showSB(s, e) {
  const r = cw.getBoundingClientRect(), sc = r.width / ol.width;
  sb.style.cssText = `display:block;left:${Math.min(s.x,e.x)*sc}px;top:${Math.min(s.y,e.y)*sc}px;width:${Math.abs(e.x-s.x)*sc}px;height:${Math.abs(e.y-s.y)*sc}px;`;
}

function extractText(s, e) {
  // タップ（ほぼ同座標）の場合はタップ点を中心に最低30×30px領域を確保
  let x1=Math.min(s.x,e.x), x2=Math.max(s.x,e.x);
  let y1=Math.min(s.y,e.y), y2=Math.max(s.y,e.y);
  const MIN_SEL = 12; // 最低選択半径px
  if (x2 - x1 < MIN_SEL * 2) { const cx = (x1+x2)/2; x1 = cx - MIN_SEL; x2 = cx + MIN_SEL; }
  if (y2 - y1 < MIN_SEL * 2) { const cy = (y1+y2)/2; y1 = cy - MIN_SEL; y2 = cy + MIN_SEL; }
  const sel = S.items.filter(it => {
    const oy1=Math.max(y1,it.y), oy2=Math.min(y2,it.y+it.height);
    return (oy2-oy1 >= it.height*0.5) && (Math.min(x2,it.x+it.width) > Math.max(x1,it.x));
  });
  if (!sel.length) return '';
  sel.sort((a,b) => Math.abs(a.y-b.y) > 8 ? a.y-b.y : a.x-b.x);
  let r='', py=null;
  sel.forEach(it => { if(py!==null) r += Math.abs(it.y-py)>8?'\n':' '; r+=it.str; py=it.y; });
  return r.trim();
}

function updateSelText(t) {
  S.selText = t;
  const btn = $('b-red');
  const focusBanner = $('focus-sel-banner');
  const focusText   = $('focus-sel-text');

  if (t) {
    // 通常UI更新
    stcont.textContent = t;
    stcont.classList.add('ok');
    btn.disabled = false;
    btn.classList.add('btn-glow');
    // aria-live=off のため srAnnounce で補完通知
    srAnnounce('えらんだ文字：' + t.slice(0, 30) + (t.length > 30 ? '…' : ''));
    // ミニバーのよむボタンも有効化
    if (mbRed) mbRed.disabled = false;
    // しゅうちゅうモード中：フローティングバナーに表示
    if (S.focus && focusBanner && focusText) {
      focusText.textContent = t;
      focusBanner.classList.add('has-text');
    }
  } else {
    // t は i18n関数（グローバル）。引数tは文字列なので関数として呼べない
    stcont.textContent = (typeof window.t === 'function') ? window.t('selHint') : '← まず「えらぶ」をおして、よみたい文字をかこんでね 🎯';
    stcont.classList.remove('ok');
    btn.disabled = true;
    btn.classList.remove('btn-glow');
    if (mbRed) mbRed.disabled = true;
    // バナーをリセット
    if (focusBanner) {
      focusBanner.classList.remove('has-text');
      if (focusText) focusText.textContent = '';
    }
  }
}

/* ── スワイプでページ移動 ── */
// ol (overlay canvas) でタッチ開始・終了を検出
// drawモード中はスワイプ無効
let swipeStartX = null, swipeStartY = null, swipeStartTime = null;

ol.addEventListener('touchstart', e => {
  if (e.touches.length !== 1) return;
  swipeStartX = e.touches[0].clientX;
  swipeStartY = e.touches[0].clientY;
  swipeStartTime = Date.now();
}, { passive: true });

ol.addEventListener('touchend', e => {
  if (swipeStartX === null || S.mode === 'draw') return;
  if (e.changedTouches.length !== 1) return;
  const dx = e.changedTouches[0].clientX - swipeStartX;
  const dy = e.changedTouches[0].clientY - swipeStartY;
  const dt = Date.now() - swipeStartTime;
  swipeStartX = null;

  // 横方向が支配的 & 速い & 十分な距離
  if (Math.abs(dx) > Math.abs(dy) * 1.5 && Math.abs(dx) > 50 && dt < 600) {
    if (dx < 0) {
      // 左スワイプ → 次へ
      if (S.cur < S.total) { showSwipeHint('r'); goTo(S.cur + 1); }
    } else {
      // 右スワイプ → 前へ
      if (S.cur > 1) { showSwipeHint('l'); goTo(S.cur - 1); }
    }
  }
}, { passive: true });

function showSwipeHint(side) {
  const el = $(side === 'l' ? 'sh-l' : 'sh-r');
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 500);
}

/* ── Voice loading: 最もナチュラルな音声を厳選 + イメージ名称 ──
   優先順位:
   1. Google系（最も自然・無料・クロスプラットフォーム）
   2. Microsoft Azure Neural（Windows/Edge）
   3. Apple Siri系（iOS/macOS）
   4. システム内蔵音声
   
   イメージ名称で表示（モデル名は括弧内に小さく）
── */
function buildVoices(all) {
  vs.innerHTML = ''; S.voices = all;

  // スコアリング（高いほど自然・高品質）
  function sc(v) {
    let s = 0;
    const n = v.name;
    // Google Wavenet / Neural は最高品質
    if (n.includes('Google') && (n.includes('日本語') || n.includes('Japanese') || n.startsWith('Google'))) s += 30;
    else if (n.includes('Google')) s += 22;
    // Microsoft Neural
    if (n.includes('Microsoft') && n.includes('Neural')) s += 25;
    else if (n.includes('Microsoft')) s += 15;
    // Apple
    if (n.includes('Siri') || n.includes('Kyoko') || n.includes('Otoya') || n.includes('Haruka')) s += 18;
    // ローカル音声はオフライン使用可
    if (v.localService) s += 5;
    return s;
  }

  // 性別キーワード（日本語）
  const jaFemaleKw = ['Haruka','Kyoko','Hikari','Ayumi','Sakura','Hana','Yui','Nanami',
                      'Google 日本語', 'O-ren','Fuyuko','Mei','Mizuki','Nanako'];
  const jaMaleKw   = ['Ichiro','Otoya','Takumi','Keita','Hattori','Siri Male'];
  // 性別キーワード（英語）
  const enFemaleKw = ['Samantha','Victoria','Karen','Moira','Tessa','Allison','Ava',
                      'Google US English','Zoe','Susan','Microsoft Zira','Google UK English Female'];
  const enMaleKw   = ['Alex','Daniel','Oliver','Fred','Tom','Rishi',
                      'Google UK English Male','Microsoft David','Aaron'];

  function matchKw(v, kws) { return kws.some(k => v.name.toLowerCase().includes(k.toLowerCase())); }

  function pick(pool, fKws, mKws, fMax, mMax) {
    const sorted = [...pool].sort((a, b) => sc(b) - sc(a));
    const out = []; let fc = 0, mc = 0;
    for (const v of sorted) { if (fc < fMax && matchKw(v, fKws)) { out.push({ v, gender:'f', idx:++fc }); } }
    for (const v of sorted) { if (mc < mMax && matchKw(v, mKws) && !out.find(x=>x.v===v)) { out.push({ v, gender:'m', idx:++mc }); } }
    // 足りない分は上位スコアから補充
    for (const v of sorted) {
      if (out.length >= fMax + mMax) break;
      if (!out.find(x => x.v === v)) {
        const isF = out.filter(x=>x.gender==='f').length < fMax;
        out.push({ v, gender: isF?'f':'m', idx: isF ? ++fc : ++mc });
      }
    }
    return out.slice(0, fMax + mMax);
  }

  // 日本語女性2・男性2、英語女性1・男性1
  const jaPool = all.filter(v => v.lang.startsWith('ja'));
  const enPool = all.filter(v => v.lang.startsWith('en'));
  const jaP = pick(jaPool, jaFemaleKw, jaMaleKw, 2, 2);
  const enP = pick(enPool, enFemaleKw, enMaleKw, 1, 1);

  // 選出した音声をシンプルな番号表記でリスト化
  const jaFemale = jaP.filter(x => x.gender === 'f');
  const jaMale   = jaP.filter(x => x.gender === 'm');
  const enAll    = enP;

  function addOption(v, label) {
    const o = document.createElement('option');
    o.value = v.name;
    o.textContent = label;
    o.title = v.name;
    vs.appendChild(o);
  }

  const vFKeys=['vFemale1','vFemale2'], vMKeys=['vMale1','vMale2'], vEKeys=['vEn1','vEn2'];
  jaFemale.forEach((x, i) => addOption(x.v, t(vFKeys[i]||'vFemale1')));
  jaMale  .forEach((x, i) => addOption(x.v, t(vMKeys[i]||'vMale1')));
  enAll   .forEach((x, i) => addOption(x.v, t(vEKeys[i]||'vEn1')));

  // フォールバック：日英どちらも取れなかった場合
  if (!jaFemale.length && !jaMale.length && !enAll.length) {
    all.sort((a,b)=>sc(b)-sc(a)).slice(0,6).forEach((v,i) => addOption(v, `こえ${i+1}`));
  }

  // デフォルトは日本語1番目
  if (jaP.length) vs.value = jaP[0].v.name;
}
window.speechSynthesis.onvoiceschanged = () => { const a=window.speechSynthesis.getVoices(); if(a.length) buildVoices(a); };
(()=>{ const a=window.speechSynthesis.getVoices(); if(a.length) buildVoices(a); })();
/* ── TTS: Intl.Segmenter を使った高精度ハイライト ── */

/* startSpeech(fromChar)
   fromChar: 省略または0 → 先頭から
             数値指定    → selText内のその文字位置から再開  */
function startSpeech(fromChar) {
  if (!S.selText) return;
  stopSpeech(true); // keepResume=true で resumeCharIndex を保持

  const resumeFrom = (typeof fromChar === 'number' && fromChar > 0) ? fromChar : 0;
  const text = resumeFrom > 0 ? S.selText.slice(resumeFrom) : S.selText;

  const itemOffsets = [];
  let offset = 0;
  S.items.forEach(it => {
    if (S.selText.indexOf(it.str) !== -1) {
      itemOffsets.push({ item: it, start: offset, end: offset + it.str.length });
    }
    offset += it.str.length + 1;
  });

  const segs = segmentText(S.selText);

  const u = new SpeechSynthesisUtterance(text);
  const voice = S.voices.find(v => v.name === vs.value);
  u.lang   = (voice && voice.lang) || 'ja-JP';
  u.rate   = S.rate;
  u.pitch  = 1.0;   // ピッチ（デフォルト固定：必要に応じて設定UI拡張可）
  u.volume = 1.0;   // ミュート防止（明示指定）
  if (voice) u.voice = voice;

  u.onboundary = ev => {
    if (ev.name !== 'word' && ev.name !== 'sentence') return;
    clearHL();

    // selText全体基準に補正した charIndex
    const ci = ev.charIndex + resumeFrom;
    const cl = ev.charLength || 1;
    S._lastCharIndex = ci; // stopSpeech 時に保存する位置

    let hlStart = ci, hlEnd = ci + cl;
    if (S.segmenter) {
      for (const seg of segs) {
        if (seg.index <= ci && ci < seg.index + seg.text.length) {
          hlStart = seg.index;
          hlEnd   = seg.index + seg.text.length;
          break;
        }
      }
    }

    S.items.forEach(it => {
      let pos = 0, found = false;
      for (let i = 0; i < S.items.length; i++) {
        if (S.items[i] === it) { found = true; break; }
        pos += S.items[i].str.length + 1;
      }
      if (!found) return;
      const iStart = pos, iEnd = pos + it.str.length;
      if (iStart < hlEnd && iEnd > hlStart) it.span.classList.add('rn');
      else it.span.classList.remove('rn');
    });
  };

  u.onend = () => {
    clearHL();
    stopSafariKeepAlive();
    S.resumeCharIndex = 0; // 最後まで完走 → リセット
    S._lastCharIndex  = 0;
    setSp(false);
    feedbackReadEnd();
    updateResumeBtn();
    if (loopEnabled && S.selText) setTimeout(() => startSpeech(0), 600);
  };
  u.onstart = () => { srAnnounce(LANG==='en' ? 'Reading aloud started' : 'よみあげをはじめます'); };
  u.onerror = () => { clearHL(); setSp(false); };

  S.utterance      = u;
  S._lastCharIndex = resumeFrom; // 開始位置を初期値としてセット
  window.speechSynthesis.speak(u);
  setSp(true);
  // Safari/iOS 対策: 14秒ごとに speechSynthesis.pause/resume で再起動
  // （長文で止まる既知バグを回避）
  startSafariKeepAlive();
}

/* stopSpeech(keepResume)
   keepResume=true: resumeCharIndex を上書きしない（startSpeech内部からの呼び出し用）
   省略/false     : 停止位置を resumeCharIndex に保存                                */
function stopSpeech(keepResume) {
  if (S.speaking && !keepResume) {
    S.resumeCharIndex = (typeof S._lastCharIndex === 'number') ? S._lastCharIndex : 0;
    updateResumeBtn();
  }
  stopSafariKeepAlive();
  window.speechSynthesis.cancel();
  clearHL();
  setSp(false);
}

/* 「つづきから」ボタンの表示制御 */
function updateResumeBtn() {
  const btn = $('mb-resume');
  if (!btn) return;
  const show = S.resumeCharIndex > 0 && !!S.selText && !S.speaking;
  btn.style.display = show ? 'flex' : 'none';
  if (show) btn.setAttribute('aria-label', 'とちゅうからよみあげる');
}
function clearHL() { document.querySelectorAll('#tl .rn').forEach(s => s.classList.remove('rn')); }
function setSp(sp) {
  S.speaking = sp;
  // 停止時のみ srAnnounce（開始は onstart で通知済み）
  if (!sp) srAnnounce(LANG==='en' ? 'Reading aloud stopped.' : 'よみあげをとめました。');
  $('b-red').style.display = sp ? 'none' : 'flex';
  $('b-stp').style.display = sp ? 'flex' : 'none';
  // ミニバー同期（syncMiniBar に一本化）
  syncMiniBar(sp);
}
$('b-red').addEventListener('click', () => startSpeech(0));
$('b-stp').addEventListener('click', () => stopSpeech());

/* ── Navigation ── */
function goTo(n) {
  if (!S.pdfDoc) return;
  n = Math.max(1, Math.min(S.total, n));
  if (n === S.cur && !S.rendering) return; // 同じページへの重複遷移を防ぐ
  S.cur = n; renderPage(n); updateNav();
}
function updateNav() {
  $('bn-f').disabled = S.cur<=1; $('bn-p').disabled = S.cur<=1; $('bn-n').disabled = S.cur>=S.total;
  const bnl = $('bn-l'); if(bnl) bnl.disabled = S.cur>=S.total;
  // ミニバーナビも連動
  if (mbPrev) mbPrev.disabled = S.cur <= 1;
  if (mbNext) mbNext.disabled = S.cur >= S.total;
}
$('bn-f').addEventListener('click', () => goTo(1));
$('bn-p').addEventListener('click', () => goTo(S.cur-1));
$('bn-n').addEventListener('click', () => goTo(S.cur+1));
const _bnl = $('bn-l'); if(_bnl) _bnl.addEventListener('click', () => goTo(S.total));
document.addEventListener('keydown', e => {
  if (!S.pdfDoc) return;
  // モーダル表示中・入力フォーカス中はページ操作キーを無効化
  const tag = document.activeElement && document.activeElement.tagName;
  const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  const modalOpen = ['consent-modal','notice-modal','pin-modal','confirm-modal',
    'err-modal','thumb-panel','legal-modal','mode-dialog','qr-modal']
    .some(id => { const el = $(id); return el && el.classList.contains('show'); });
  if (inInput || modalOpen) return;

  if (e.key==='ArrowRight'||e.key==='ArrowDown') { e.preventDefault(); goTo(S.cur+1); }
  if (e.key==='ArrowLeft' ||e.key==='ArrowUp')   { e.preventDefault(); goTo(S.cur-1); }
  if (e.key===' ' && S.speaking) { stopSpeech(); e.preventDefault(); }
  if (e.key==='Enter' && S.selText && !S.speaking) { startSpeech(); e.preventDefault(); }
});

/* ── Thumbnail Panel ── */
$('btn-thumb').addEventListener('click', openThumb);
$('thumb-close').addEventListener('click', () => {
  $('thumb-panel').classList.remove('show');
  $('thumb-panel').setAttribute('aria-hidden', 'true');
  $('btn-thumb').focus(); // フォーカスを開くボタンに戻す
});
$('thumb-panel').addEventListener('click', e => {
  if(e.target===$('thumb-panel')) {
    $('thumb-panel').classList.remove('show');
    $('thumb-panel').setAttribute('aria-hidden', 'true');
  }
});

async function openThumb() {
  $('thumb-panel').setAttribute('aria-hidden', 'false');
  if (!S.pdfDoc) return;
  const panel = $('thumb-panel'), grid = $('thumb-grid');
  panel.classList.add('show');
  grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;color:var(--text-hint);padding:20px;">よみこんでいます...</div>';

  // 既存サムネイルをクリア
  await new Promise(r => setTimeout(r, 10));
  grid.innerHTML = '';

  const THUMB_W = 130;
  const CONCURRENCY = 4;

  // プレースホルダーを先に全ページ分生成（DOM順序を保証）
  const items = [];
  for (let i = 1; i <= S.total; i++) {
    const item = document.createElement('div');
    item.className = 'thumb-item' + (i === S.cur ? ' current' : '');
    item.style.minHeight = '80px';
    const num = document.createElement('div');
    num.className = 'thumb-num';
    num.textContent = LANG === 'en' ? `Page ${i}` : `${i}ページ`;
    item.appendChild(num);
    const pageIdx = i;
    item.addEventListener('click', () => {
      goTo(pageIdx);
      $('thumb-panel').classList.remove('show');
    });
    grid.appendChild(item);
    items.push(item);
  }

  // 4並列でレンダリングしてプレースホルダーに差し込む
  let renderIdx = 0;
  async function renderNext() {
    while (renderIdx < S.total) {
      const i = ++renderIdx;
      const item = items[i - 1];
      try {
        const page = await S.pdfDoc.getPage(i);
        const vpBase = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: THUMB_W / vpBase.width });
        const tc = document.createElement('canvas');
        tc.width = vp.width; tc.height = vp.height;
        await page.render({ canvasContext: tc.getContext('2d'), viewport: vp }).promise;
        item.insertBefore(tc, item.firstChild);
        item.style.minHeight = '';
      } catch(e) { /* レンダリング失敗は無視して継続 */ }
    }
  }

  await Promise.allSettled(Array.from({ length: CONCURRENCY }, renderNext));
}

/* ── Resize ── */
let rsT;
window.addEventListener('resize', () => {
  clearTimeout(rsT); rsT = setTimeout(() => { if (S.pdfDoc) renderPage(S.cur); }, 220);
});

/* ── Mascot ── */
mascot.addEventListener('click', () => {
  mbub.classList.toggle('show');
  setTimeout(() => mbub.classList.remove('show'), 5000);
});


/* ================================================================
   i18n — ブラウザ言語検出・日英切替
================================================================ */


/* ── ネットワーク切断通知 ── */
function updateOnlineStatus() {
  const banner = $('offline-banner');
  if (!banner) return;
  if (!navigator.onLine) {
    banner.textContent = LANG==='en' ? '⚠️ No internet connection. Some features may be unavailable.' : '⚠️ インターネットに接続されていません。一部の機能が使えない場合があります。';
    banner.classList.add('show');
  } else {
    banner.classList.remove('show');
  }
}
window.addEventListener('online',  updateOnlineStatus);
window.addEventListener('offline', updateOnlineStatus);


/* ================================================================
   PINロック システム
================================================================ */
const PIN_KEY = 'ud_pdf_pin';
const PIN_SALT_KEY = 'ud_pdf_pin_salt';
let pinBuffer = '';
let pinMode = 'unlock'; // 'unlock' | 'setup'
let pinCallback = null;

/* ── SHA-256ハッシュ化ユーティリティ ──
   WebCrypto API（SubtleCrypto）を使いPINを平文保存しない。
   ランダムsaltを生成してlocalStorageに保存し、
   PIN文字列と連結してSHA-256でダイジェスト化する。
   XSSが発生しても元のPIN文字列は復元不能。
── */
async function hashPIN(pin, salt) {
  const enc = new TextEncoder();
  const data = enc.encode(pin + salt);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2,'0')).join('');
}

function getOrCreateSalt() {
  let salt = safeStorage('get', PIN_SALT_KEY);
  if (!salt) {
    salt = Array.from(crypto.getRandomValues(new Uint8Array(16)))
      .map(b => b.toString(16).padStart(2,'0')).join('');
    safeStorage('set', PIN_SALT_KEY, salt);
  }
  return salt;
}

function hasPIN() { return !!safeStorage('get', PIN_KEY); }

async function checkPIN(input) {
  const stored = safeStorage('get', PIN_KEY);
  if (!stored) return false;
  const salt = safeStorage('get', PIN_SALT_KEY) || '';
  const hashed = await hashPIN(input, salt);
  return stored === hashed;
}

async function savePIN(pin) {
  const salt = getOrCreateSalt();
  const hashed = await hashPIN(pin, salt);
  safeStorage('set', PIN_KEY, hashed);
}

function openPINModal(mode, onSuccess) {
  pinMode = mode;
  pinCallback = onSuccess;
  pinBuffer = '';
  updatePINDots();
  $('pin-error').textContent = '';
  const isSetup = mode === 'setup';
  $('pin-title').textContent = isSetup ? 'PINを設定' : 'PINを入力';
  $('pin-desc').textContent = isSetup
    ? 'しゅうちゅうモードのロックPINを設定します'
    : 'しゅうちゅうモードを解除するにはPINが必要です';
  $('pin-keypad').style.display = isSetup ? 'none' : 'grid';
  $('pin-setup-area').style.display = isSetup ? 'block' : 'none';
  $('pin-modal').classList.add('show');
  if (isSetup) setTimeout(() => $('pin-input-set').focus(), 100);
}

function closePINModal() { $('pin-modal').classList.remove('show'); pinBuffer = ''; }

function updatePINDots() {
  for (let i = 0; i < 4; i++) {
    const dot = $('pd' + i);
    if (dot) dot.classList.toggle('filled', i < pinBuffer.length);
  }
}

document.querySelectorAll('.pin-key').forEach(btn => {
  btn.addEventListener('click', async () => {
    const num = btn.dataset.num;
    if (num === 'del') { pinBuffer = pinBuffer.slice(0,-1); updatePINDots(); return; }
    if (num === 'ok' || pinBuffer.length === 4) {
      if (pinBuffer.length < 4) return;
      if (await checkPIN(pinBuffer)) {
        closePINModal();
        if (pinCallback) { pinCallback(); pinCallback = null; }
      } else {
        $('pin-error').textContent = '❌ PINが違います';
        pinBuffer = ''; updatePINDots();
      }
      return;
    }
    if (pinBuffer.length < 4) { pinBuffer += num; updatePINDots(); }
    if (pinBuffer.length === 4 && num !== 'ok') {
      setTimeout(async () => {
        if (await checkPIN(pinBuffer)) {
          closePINModal();
          if (pinCallback) { pinCallback(); pinCallback = null; }
        } else {
          $('pin-error').textContent = '❌ PINが違います';
          pinBuffer = ''; updatePINDots();
        }
      }, 150);
    }
  });
});

$('btn-pin-set') && $('btn-pin-set').addEventListener('click', async () => {
  const val = $('pin-input-set').value;
  if (!/^[0-9]{4}$/.test(val)) {
    $('pin-error').textContent = '4桁の数字を入力してください'; return;
  }
  await savePIN(val);
  closePINModal();
  if (pinCallback) { pinCallback(); pinCallback = null; }
});
$('btn-pin-cancel') && $('btn-pin-cancel').addEventListener('click', () => {
  closePINModal();
  // PINなしでしゅうちゅうモードを有効化
  if (pinCallback) { pinCallback(); pinCallback = null; }
});


/* ── 確認ダイアログ ── */
function showConfirm(icon, title, msg, onOk) {
  $('confirm-icon').textContent = icon;
  $('confirm-title').textContent = title;
  $('confirm-msg').textContent = msg;
  $('confirm-modal').classList.add('show');
  const doOk = () => { $('confirm-modal').classList.remove('show'); onOk(); cleanup(); };
  const doCancel = () => { $('confirm-modal').classList.remove('show'); cleanup(); };
  const cleanup = () => {
    $('btn-conf-ok').removeEventListener('click', doOk);
    $('btn-conf-cancel').removeEventListener('click', doCancel);
  };
  $('btn-conf-ok').addEventListener('click', doOk);
  $('btn-conf-cancel').addEventListener('click', doCancel);
  setTimeout(() => $('btn-conf-cancel').focus(), 100);
}


/* ── undo/redo ── */
function saveStroke() {
  const pg = S.cur;
  if (!S.undoStack[pg]) S.undoStack[pg] = [];
  if (!S.redoStack[pg]) S.redoStack[pg] = [];
  const snapshot = dCtx.getImageData(0, 0, dl.width, dl.height);
  S.undoStack[pg].push(snapshot);
  if (S.undoStack[pg].length > 20) S.undoStack[pg].shift(); // 最大20件
  S.redoStack[pg] = []; // redoスタッククリア
  updateUndoButtons();
  S.hist[pg] = dCtx.getImageData(0, 0, dl.width, dl.height);
}

function updateUndoButtons() {
  const pg = S.cur;
  const undoBtn = $('b-undo'), redoBtn = $('b-redo');
  if (undoBtn) undoBtn.disabled = !(S.undoStack[pg] && S.undoStack[pg].length > 0);
  if (redoBtn) redoBtn.disabled = !(S.redoStack[pg] && S.redoStack[pg].length > 0);
}

$('b-undo') && $('b-undo').addEventListener('click', () => {
  const pg = S.cur;
  if (!S.undoStack[pg] || S.undoStack[pg].length === 0) return;
  // 現在をredoに保存
  if (!S.redoStack[pg]) S.redoStack[pg] = [];
  S.redoStack[pg].push(dCtx.getImageData(0,0,dl.width,dl.height));
  // 1つ前を復元
  const snapshot = S.undoStack[pg].pop();
  dCtx.setTransform(1,0,0,1,0,0);
  dCtx.clearRect(0,0,dl.width,dl.height);
  const dpr = Math.min(window.devicePixelRatio||1,2);
  dCtx.scale(dpr,dpr);
  const tmp = document.createElement('canvas');
  tmp.width=dl.width; tmp.height=dl.height;
  tmp.getContext('2d').putImageData(snapshot,0,0);
  dCtx.drawImage(tmp,0,0,dl.width/dpr,dl.height/dpr);
  S.hist[pg] = dCtx.getImageData(0,0,dl.width,dl.height);
  updateUndoButtons();
});

$('b-redo') && $('b-redo').addEventListener('click', () => {
  const pg = S.cur;
  if (!S.redoStack[pg] || S.redoStack[pg].length === 0) return;
  if (!S.undoStack[pg]) S.undoStack[pg] = [];
  S.undoStack[pg].push(dCtx.getImageData(0,0,dl.width,dl.height));
  const snapshot = S.redoStack[pg].pop();
  dCtx.setTransform(1,0,0,1,0,0);
  dCtx.clearRect(0,0,dl.width,dl.height);
  const dpr = Math.min(window.devicePixelRatio||1,2);
  dCtx.scale(dpr,dpr);
  const tmp = document.createElement('canvas');
  tmp.width=dl.width; tmp.height=dl.height;
  tmp.getContext('2d').putImageData(snapshot,0,0);
  dCtx.drawImage(tmp,0,0,dl.width/dpr,dl.height/dpr);
  S.hist[pg] = dCtx.getImageData(0,0,dl.width,dl.height);
  updateUndoButtons();
});


/* ── 読み上げ速度プリセット ── */
document.querySelectorAll('.speed-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.speed-btn').forEach(b => {
      b.classList.remove('sz-active'); b.setAttribute('aria-pressed','false');
    });
    btn.classList.add('sz-active'); btn.setAttribute('aria-pressed','true');
    S.rate = Math.min(3.0, Math.max(0.1, parseFloat(btn.dataset.rate) || 0.9));
    updateSettingsBadge();
    srAnnounce(btn.textContent + 'に設定しました');
  });
});


/* ── 繰り返し（ループ）読み上げ ── */
let loopEnabled = false;
$('b-loop').addEventListener('click', () => {
  loopEnabled = !loopEnabled;
  $('b-loop').classList.toggle('loop-on', loopEnabled);
  $('b-loop').setAttribute('aria-pressed', String(loopEnabled));
  updateSettingsBadge();
  toast(loopEnabled
    ? (LANG==='en'?'🔁 Loop ON':'🔁 くりかえし ON')
    : (LANG==='en'?'Loop OFF':'くりかえし OFF'),
    loopEnabled ? '#fda137' : '#4a52d4');
});


/* ── 音・振動フィードバック ── */
let audioCtx = null;

function playBeep(freq=880, dur=0.08, vol=0.15) {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain); gain.connect(audioCtx.destination);
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    osc.start(); osc.stop(audioCtx.currentTime + dur);
  } catch(e) {}
}

function vibrate(pattern=[30]) {
  try { if (navigator.vibrate) navigator.vibrate(pattern); } catch(e) {}
}

function feedbackSelect() {
  // ── 音 ──
  playBeep(660, 0.08, 0.12);
  setTimeout(() => playBeep(880, 0.06, 0.08), 90); // 2音で「ピポ♪」感

  // ── 振動 ──
  vibrate([15, 30, 15]);

  // ── 視覚：stcont にパルスクラスを付与（CSSアニメと連動） ──
  stcont.classList.remove('sel-pulse');
  // reflow してアニメをリセット
  void stcont.offsetWidth;
  stcont.classList.add('sel-pulse');
  setTimeout(() => stcont.classList.remove('sel-pulse'), 600);

  // ── 視覚：☑ アイコンフラッシュバナー（子ども向け大きな通知） ──
  showSelFlash();
}

function showSelFlash() {
  let el = document.getElementById('sel-flash');
  if (!el) {
    el = document.createElement('div');
    el.id = 'sel-flash';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.setAttribute('aria-atomic', 'true');
    document.body.appendChild(el);
  }
  el.textContent = '✅ えらんだよ！';
  el.classList.remove('sel-flash-show');
  void el.offsetWidth;
  el.classList.add('sel-flash-show');
  clearTimeout(el._hideTimer);
  el._hideTimer = setTimeout(() => el.classList.remove('sel-flash-show'), 1200);
}
function feedbackReadEnd() { playBeep(440, 0.12, 0.12); vibrate([30,30,30]); }

/* ── Safari 長文読み上げ途中停止バグ対策 ──
   iOS Safari は SpeechSynthesis が ~14秒 で無音停止することがある。
   pause() → resume() を定期的に呼ぶことで防止する。        */
let _safariKeepAliveTimer = null;
function startSafariKeepAlive() {
  stopSafariKeepAlive();
  // iOS/Safariのみ適用（他ブラウザでは不要）
  const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent)
                || /iPad|iPhone|iPod/.test(navigator.userAgent);
  if (!isSafari) return;
  _safariKeepAliveTimer = setInterval(() => {
    if (!S.speaking) { stopSafariKeepAlive(); return; }
    window.speechSynthesis.pause();
    setTimeout(() => {
      if (S.speaking) window.speechSynthesis.resume();
    }, 50);
  }, 12000);
}
function stopSafariKeepAlive() {
  if (_safariKeepAliveTimer) { clearInterval(_safariKeepAliveTimer); _safariKeepAliveTimer = null; }
}


/* ── カラーオーバーレイ ── */
function applyOverlay(btn) {
  document.querySelectorAll('.overlay-btn').forEach(b => {
    b.classList.remove('ov-on');
    b.setAttribute('aria-pressed', 'false');
  });
  btn.classList.add('ov-on');
  btn.setAttribute('aria-pressed', 'true');
  const ov = $('color-overlay');
  if (!ov) return;
  const val = btn.dataset.ov;
  if (!val || val === 'none') {
    ov.style.opacity = '0'; ov.style.background = 'none';
  } else {
    ov.style.background = val; ov.style.opacity = '1';
  }
  srAnnounce((btn.getAttribute('aria-label') || '背景色') + 'に設定しました');
}
// 動的追加されたボタンにも対応（イベント委譲）
document.addEventListener('click', e => {
  const btn = e.target.closest('.overlay-btn');
  if (btn) applyOverlay(btn);
});


/* ── 行間・文字間隔調整 ── */
const SPACING_MAP = {
  normal: { letterSpacing:'normal', lineHeight:'1.5' },
  wide:   { letterSpacing:'0.05em', lineHeight:'2.0' },
  wider:  { letterSpacing:'0.12em', lineHeight:'2.6' },
};
document.querySelectorAll('[data-spacing]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-spacing]').forEach(b => {
      b.classList.remove('sz-active'); b.setAttribute('aria-pressed','false');
    });
    btn.classList.add('sz-active'); btn.setAttribute('aria-pressed','true');
    const sp = SPACING_MAP[btn.dataset.spacing];
    // テキストレイヤーのspan全体に適用
    document.querySelectorAll('#tl span').forEach(span => {
      span.style.letterSpacing = sp.letterSpacing;
      span.style.lineHeight = sp.lineHeight;
    });
    // 次回レンダリング時にも適用するためstateに保存
    S.textSpacing = btn.dataset.spacing;
  });
});


/* ── QRコードからPDF読み込み ── */
// jsQR（CDN）は利用規約の関係でオフラインでは動作しない
// カメラAPI + jsQRを使用
let qrStream = null;
let qrCanvas = null, qrCtx = null;
let qrAnimFrame = null;

async function openQRScanner() {
  $('qr-modal').classList.add('show');
  try {
    qrStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    const video = $('qr-video');
    video.srcObject = qrStream;
    await video.play();
    // jsQRをCDNから動的ロード
    if (!window.jsQR) {
      await new Promise((res, rej) => {
        const s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js';
        s.onload = res; s.onerror = rej;
        document.head.appendChild(s);
      });
    }
    qrCanvas = document.createElement('canvas');
    qrCtx = qrCanvas.getContext('2d');
    scanQRFrame();
  } catch(e) {
    closeQRScanner();
    showError('📷', LANG==='en'?'Camera access denied.':'カメラの使用が許可されていません。');
  }
}

function scanQRFrame() {
  const video = $('qr-video');
  if (!video || !qrStream) return;
  qrCanvas.width = video.videoWidth; qrCanvas.height = video.videoHeight;
  qrCtx.drawImage(video, 0, 0);
  const imageData = qrCtx.getImageData(0,0,qrCanvas.width,qrCanvas.height);
  const code = window.jsQR && window.jsQR(imageData.data, imageData.width, imageData.height);
  if (code && code.data && code.data.startsWith('http')) {
    closeQRScanner();
    // URLからPDFをfetch
    fetchPDFFromURL(code.data);
    return;
  }
  qrAnimFrame = requestAnimationFrame(scanQRFrame);
}

function closeQRScanner() {
  if (qrStream) {
    try { qrStream.getTracks().forEach(t => t.stop()); } catch(e) {}
    qrStream = null;
  }
  if (qrAnimFrame) { cancelAnimationFrame(qrAnimFrame); qrAnimFrame = null; }
  const qrVideo = $('qr-video');
  if (qrVideo) { qrVideo.srcObject = null; }
  $('qr-modal').classList.remove('show');
}

async function fetchPDFFromURL(url) {
  showLoad(LANG==='en'?'Downloading PDF...':'PDFをダウンロード中...');
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error('fetch failed');
    const blob = await res.blob();
    const file = new File([blob], 'qr-pdf.pdf', { type:'application/pdf' });
    validateAndLoadPDF(file);
  } catch(e) {
    showError('📷', LANG==='en'?'Could not load PDF from QR code.':'QRコードからPDFを読み込めませんでした。');
  } finally { hideLoad(); }
}

$('btn-qr') && $('btn-qr').addEventListener('click', openQRScanner);
$('qr-close') && $('qr-close').addEventListener('click', closeQRScanner);


/* ── スクリーンリーダー用ライブリージョン ── */
function srAnnounce(msg) {
  const el = $('sr-status');
  if (!el) return;
  el.setAttribute('aria-atomic', 'true');
  el.textContent = '';
  setTimeout(() => { el.textContent = msg; }, 50);
}


/* ── フォーカストラップ ── */
function createFocusTrap(modalEl) {
  const focusable = 'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])';
  return function onKeydown(e) {
    if (e.key !== 'Tab') return;
    const els = [...modalEl.querySelectorAll(focusable)].filter(el => el.offsetParent !== null);
    if (!els.length) { e.preventDefault(); return; }
    const first = els[0], last = els[els.length-1];
    if (e.shiftKey) { if (document.activeElement === first) { e.preventDefault(); last.focus(); } }
    else            { if (document.activeElement === last)  { e.preventDefault(); first.focus(); } }
  };
}

// 各モーダルにフォーカストラップを設定
const _traps = {};
['consent-modal','notice-modal','pin-modal','confirm-modal','err-modal','thumb-panel','legal-modal','qr-modal'].forEach(id => {
  const el = $(id);
  if (!el) return;
  _traps[id] = createFocusTrap(el);
});

// MutationObserverでshowクラス追加を監視してトラップON/OFF
const _mo = new MutationObserver(muts => {
  muts.forEach(mut => {
    const el = mut.target;
    const id = el.id;
    const isOpen = el.classList.contains('show') || el.open;
    if (_traps[id]) {
      if (isOpen) {
        document.addEventListener('keydown', _traps[id]);
        setTimeout(() => {
          const first = el.querySelector('button:not([disabled]),input:not([disabled]),a[href]');
          if (first) first.focus();
        }, 100);
      } else {
        document.removeEventListener('keydown', _traps[id]);
      }
    }
    // モーダル開閉時に body のスクロールをロック/アンロック
    const anyOpen = ['consent-modal','notice-modal','pin-modal','confirm-modal',
      'err-modal','legal-modal','thumb-panel','mode-dialog'].some(mid => {
        const mel = $(mid);
        return mel && mel.classList.contains('show');
      });
    document.body.classList.toggle('modal-open', anyOpen);
  });
});

['consent-modal','notice-modal','pin-modal','confirm-modal','err-modal','legal-modal','thumb-panel','mode-dialog','qr-modal'].forEach(id => {
  const el = $(id);
  if (el) _mo.observe(el, { attributes: true, attributeFilter: ['class'] });
});


/* ── 拡大鏡（ルーペ） ── */
// 長押し（500ms）でルーペ表示
let loupeTimer = null;
const LOUPE_ZOOM = 2.5;
const loupeEl = $('loupe');
const loupeCv = $('loupe-cv');
const loupeCtx = loupeCv ? loupeCv.getContext('2d') : null;

function showLoupe(px, py) {
  if (!loupeEl || !loupeCv || !loupeCtx || !S.pdfDoc) return;
  const r = cw.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const scaleX = cv.width / r.width;
  const scaleY = cv.height / r.height;
  const sx = (px - r.left) * scaleX;
  const sy = (py - r.top)  * scaleY;
  const size = 140;
  loupeCv.width = size; loupeCv.height = size;
  loupeCtx.save();
  loupeCtx.beginPath();
  loupeCtx.arc(size/2, size/2, size/2, 0, Math.PI*2);
  loupeCtx.clip();
  loupeCtx.drawImage(cv,
    sx - (size/LOUPE_ZOOM)/2, sy - (size/LOUPE_ZOOM)/2,
    size/LOUPE_ZOOM, size/LOUPE_ZOOM,
    0, 0, size, size
  );
  loupeCtx.restore();
  loupeEl.style.display = 'block';
  // 位置: ポインタの少し上
  const lx = px - r.left;
  const ly = py - r.top - 80;
  loupeEl.style.left = lx + 'px';
  loupeEl.style.top  = Math.max(10, ly) + 'px';
}

function hideLoupe() {
  if (loupeEl) loupeEl.style.display = 'none';
}

// overlay長押し検出
ol.addEventListener('pointerdown', e => {
  loupeTimer = setTimeout(() => {
    showLoupe(e.clientX, e.clientY);
  }, 500);
}, true);

ol.addEventListener('pointermove', e => {
  if (loupeEl && loupeEl.style.display === 'block') {
    showLoupe(e.clientX, e.clientY);
  }
  clearTimeout(loupeTimer);
}, true);

ol.addEventListener('pointerup', e => {
  clearTimeout(loupeTimer);
  hideLoupe();
}, true);


/* ── チュートリアル（初回ガイド） ── */
const TUTORIAL_KEY = 'ud_pdf_tutorial_done';
const TUT_STEPS_JA = [
  { icon:'🖱️', title:'えらぶ', body:'よみあげたい文字を指やマウスでかこもう！', target:'b-sel', pos:'bottom' },
  { icon:'🔊', title:'よむ', body:'かこんだら「よむ」ボタンを押すと読み上げるよ！', target:'b-red', pos:'bottom' },
  { icon:'✏️', title:'かく', body:'「かく」でPDFにメモを書き込めるよ！', target:'b-drw', pos:'bottom' },
  { icon:'🔍', title:'おおきさ', body:'「おおきさ」でPDFの大きさを変えられるよ！', target:'size-btns', pos:'top' },
];
const TUT_STEPS_EN = [
  { icon:'🖱️', title:'Select', body:'Draw a box around the text you want to hear!', target:'b-sel', pos:'bottom' },
  { icon:'🔊', title:'Read', body:'After selecting, tap "Read" to play audio!', target:'b-red', pos:'bottom' },
  { icon:'✏️', title:'Draw', body:'Use "Draw" to add handwritten notes on the PDF!', target:'b-drw', pos:'bottom' },
  { icon:'🔍', title:'Size', body:'Change the PDF display size here!', target:'size-btns', pos:'top' },
];

let tutStep = 0;
const tutSteps = () => LANG==='en' ? TUT_STEPS_EN : TUT_STEPS_JA;

function showTutorial() {
  if (safeStorage('get', TUTORIAL_KEY)) return;
  setTimeout(() => showTutStep(0), 800);
}

function showTutStep(step) {
  const overlay = $('tutorial-overlay');
  const steps = tutSteps();
  if (!overlay || step >= steps.length) { endTutorial(); return; }
  tutStep = step;
  const s = steps[step];
  const target = $(s.target);
  if (!target || target.disabled) { showTutStep(step+1); return; }
  const rect = target.getBoundingClientRect();
  overlay.innerHTML = '';
  overlay.classList.add('show');
  const div = document.createElement('div');
  div.className = 'tut-step tut-arrow-down';
  div.innerHTML = '<strong>' + s.icon + ' ' + s.title + '</strong><br>' + s.body +
    '<button id="btn-tut-next">' + (step < steps.length-1 ? (LANG==='en'?'Next ▶':'つぎへ ▶') : (LANG==='en'?'Start!':'はじめよう！')) + '</button>' +
    '<button id="btn-tut-skip">' + (LANG==='en'?'Skip tutorial':'チュートリアルをスキップ') + '</button>';
  // 位置計算
  const top = s.pos==='bottom' ? rect.bottom + 12 : rect.top - 180;
  div.style.cssText = 'top:' + Math.max(10,top) + 'px;left:' + Math.max(10, Math.min(window.innerWidth-260, rect.left)) + 'px;';
  overlay.appendChild(div);
  div.querySelector('#btn-tut-next').onclick = () => showTutStep(step+1);
  div.querySelector('#btn-tut-skip').onclick = endTutorial;
}

function endTutorial() {
  safeStorage('set', TUTORIAL_KEY, '1');
  const overlay = $('tutorial-overlay');
  if (overlay) { overlay.classList.remove('show'); overlay.innerHTML=''; }
}


/* ================================================================
   GA4
================================================================ */
function loadGA4() {
  if (!GA_ID || GA_ID === 'GA_MEASUREMENT_ID') return;
  if (document.querySelector('script[data-ga4]')) return;
  const s = document.createElement('script');
  s.async = true; s.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
  s.dataset.ga4 = '1'; document.head.appendChild(s);
  window.dataLayer = window.dataLayer || [];
  window.gtag = function(){ window.dataLayer.push(arguments); };
  gtag('js', new Date()); gtag('config', GA_ID, {anonymize_ip:true});
}

/* ================================================================
   統合同意モーダル
================================================================ */
const CONSENT_KEY = 'ud_pdf_consent_v2';
const consentModal = $('consent-modal');

function safeStorage(op, key, val) {
  try {
    if (op === 'get')    return localStorage.getItem(key);
    if (op === 'set')    return localStorage.setItem(key, val);
    if (op === 'remove') return localStorage.removeItem(key);
  } catch(e) {
    console.warn('localStorage unavailable:', e);
    return null;
  }
}

function initConsent() {
  const saved = safeStorage('get', CONSENT_KEY);
  if (saved) {
    if (JSON.parse(saved).cookie) loadGA4();
    showNotice(); // 同意済みでもお知らせは表示
    return;
  }
  consentModal.classList.add('show');
  setTimeout(() => $('terms-chk').focus(), 150);
}

// 利用規約チェックで「はじめる」ボタン有効化
$('terms-chk').addEventListener('change', () => {
  $('btn-consent-agree').disabled = !$('terms-chk').checked;
});

$('btn-consent-agree').addEventListener('click', () => {
  if (!$('terms-chk').checked) return;
  const cookieOk = $('cookie-chk').checked;
  safeStorage('set', CONSENT_KEY, JSON.stringify({terms:true, cookie:cookieOk}));
  consentModal.classList.remove('show');
  if (cookieOk) loadGA4();
  // 初回のみモード選択ダイアログを表示（お知らせより前に選ばせる）
  if (!safeStorage('get', APP_MODE_KEY)) {
    showModeDialog();
  } else {
    showNotice();
  }
});

// ESCでモーダルを閉じさせない
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && consentModal.classList.contains('show')) e.preventDefault();
});

/* ================================================================
   お知らせモーダル
================================================================ */
const NOTICE_KEY = 'ud_pdf_notice_v1';
const noticeModal = $('notice-modal');

function showNotice() {
  if (safeStorage('get', NOTICE_KEY) === 'hidden') return;
  // 1.5秒後にふわっと表示
  setTimeout(() => {
    noticeModal.classList.add('show');
  }, 1500);
}

$('btn-notice-close').addEventListener('click', () => {
  if ($('notice-never-chk').checked) {
    safeStorage('set', NOTICE_KEY, 'hidden');
  }
  noticeModal.classList.remove('show');
});

/* ================================================================
   フォールバック音声チェック
================================================================ */
function checkTTSSupport() {
  if (!('speechSynthesis' in window)) {
    $('tts-fallback').classList.add('show');
    $('b-red').disabled = true;
    $('b-red').setAttribute('aria-disabled','true');
  }
}

/* ================================================================
   フッター アコーディオン
================================================================ */
function toggleFD(id) {
  ['privacy','terms','tokusho','a11y','env'].forEach(k => {
    const el = $(`fd-${k}`);
    if (el) el.open = (k === id) ? !el.open : false;
  });
}

/* ================================================================
   Init
================================================================ */

/* ── Service Worker アップデート通知 ── */
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.ready.then(reg => {
    reg.addEventListener('updatefound', () => {
      const newWorker = reg.installing;
      newWorker.addEventListener('statechange', () => {
        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
          // 新バージョン検出
          toast(LANG==='en'
            ? '🔄 App updated! Reload to apply.'
            : '🔄 アプリが更新されました。再読み込みで反映されます。', '#4a52d4');
        }
      });
    });
  }).catch(()=>{});
}

/* ── 旧PIN（平文）からハッシュ化PIN への移行 ──
   アップデート前に平文で保存されたPINが存在する場合、
   初回起動時に自動でハッシュ化して上書き保存する。
── */
(async () => {
  const stored = safeStorage('get', PIN_KEY);
  if (stored && stored.length !== 64) {
    // 64文字でなければ平文 → ハッシュ化して移行
    await savePIN(stored);
  }
})();

applyLang();
checkTTSSupport();
initConsent();
setMode('select');

/* ================================================================
   シンプルモード / アドバンスモード
================================================================ */
const APP_MODE_KEY = 'ud_pdf_appmode';

function applyAppMode(mode) {
  document.documentElement.setAttribute('data-appmode', mode);
  const isSimple   = mode === 'simple';
  const switchText = $('mode-switch-text');
  const switchIcon = $('mode-switch-icon');
  const modeLabel  = $('mode-label');
  if (switchText) switchText.textContent = isSimple ? t('modeToAdvanced') : t('modeToSimple');
  if (switchIcon) switchIcon.textContent = isSimple ? '🔧' : '⭐';
  if (modeLabel)  modeLabel.textContent  = isSimple ? t('modeLabelSimple') : t('modeLabelAdvanced');
  if (isSimple && typeof toggleSettings === 'function') toggleSettings(false);
}

function switchAppMode() {
  const current = safeStorage('get', APP_MODE_KEY) || 'advanced';
  const next = current === 'simple' ? 'advanced' : 'simple';
  safeStorage('set', APP_MODE_KEY, next);
  applyAppMode(next);
  toast(next === 'simple'
    ? t('modeToastSimple')
    : t('modeToastAdvanced'),
    next === 'simple' ? '#2d9a5f' : '#4a52d4'
  );
}

function showModeSwitchBar() {
  const bar = $('mode-switch-bar');
  if (bar) bar.classList.add('visible');
}

$('btn-mode-switch') && $('btn-mode-switch').addEventListener('click', switchAppMode);

const modeDialog = $('mode-dialog');

function initAppMode() {
  const saved = safeStorage('get', APP_MODE_KEY);
  if (saved) { applyAppMode(saved); return; }
  // 未選択: advancedをデフォルト適用（ダイアログはshowModeDialogで後から表示）
  applyAppMode('advanced');
}

function showModeDialog() {
  if (safeStorage('get', APP_MODE_KEY)) return;
  if (modeDialog) {
    modeDialog.classList.add('show');
    setTimeout(() => {
      const first = modeDialog.querySelector('button');
      if (first) first.focus();
    }, 100);
  }
}

function chooseModeAndClose(mode) {
  safeStorage('set', APP_MODE_KEY, mode);
  applyAppMode(mode);
  if (modeDialog) modeDialog.classList.remove('show');
  toast(mode === 'simple'
    ? t('modeStartSimple')
    : t('modeStartAdvanced'),
    mode === 'simple' ? '#2d9a5f' : '#4a52d4'
  );
  // お知らせモーダルを続けて表示
  setTimeout(showNotice, 600);
}

$('btn-choose-simple')   && $('btn-choose-simple').addEventListener('click',   () => chooseModeAndClose('simple'));
$('btn-choose-advanced') && $('btn-choose-advanced').addEventListener('click', () => chooseModeAndClose('advanced'));
$('mode-dialog-skip')    && $('mode-dialog-skip').addEventListener('click',    () => chooseModeAndClose('advanced'));

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && modeDialog && modeDialog.classList.contains('show')) e.preventDefault();
});


/* ================================================================
   法的情報ポップアップ
================================================================ */
const LEGAL_CONTENT = {
  privacy: {
    title: 'プライバシーポリシー',
    body: `
<h3>1. 事業者情報</h3>
<p>株式会社UD教育社（以下「当社」）は、本サービス「あんしんPDFサポーター」の運営にあたり、ユーザーの個人情報の取り扱いについて以下のとおり定めます。</p>

<h3>2. 収集する情報</h3>
<p>当社は以下の情報を収集する場合があります。</p>
<ul>
  <li>アクセスログ（IPアドレス・ブラウザ情報・閲覧ページ・利用時間）：Google Analytics 4 により収集</li>
  <li>Cookie・類似技術による識別情報（ユーザーが同意した場合のみ）</li>
</ul>
<p><strong>PDFファイルは端末内のみで処理され、当社サーバーに送信されません。</strong></p>

<h3>3. 利用目的</h3>
<ul>
  <li>サービスの提供・改善・障害対応</li>
  <li>利用状況の分析（統計的処理により個人を特定しない形式）</li>
</ul>

<h3>4. 第三者提供</h3>
<p>法令に基づく場合を除き、個人情報を第三者に提供しません。外部サービス（Google Analytics 4・Google Fonts・Cloudflare CDN・Web Speech API）に一部情報が送信される場合があります。</p>

<h3>5. Cookie の使用</h3>
<p>当社は、サービス改善のためにCookieを使用します。初回利用時に同意を確認し、拒否した場合は分析目的のCookieは使用しません。</p>

<h3>6. データの保管・管理</h3>
<p>取得した情報は適切なセキュリティ措置を講じて管理します。法令に定める保存期間を超えた情報は速やかに削除します。</p>

<h3>7. お子様のプライバシー</h3>
<p>本サービスは子どもが使用することを想定しています。13歳未満のお子様がご利用の場合は、保護者の方の監督のもとでのご利用をお願いします。</p>

<h3>8. 開示・訂正・削除のご請求</h3>
<p>個人情報の開示・訂正・利用停止等のご請求は、下記お問い合わせ先までご連絡ください。</p>

<h3>9. お問い合わせ</h3>
<p>info@ud-education.com</p>

<div class="legal-date">制定：2025年1月　最終改定：2025年4月</div>`
  },
  terms: {
    title: '利用規約',
    body: `
<h3>第1条（適用）</h3>
<p>本規約は、当社が提供する「あんしんPDFサポーター」（以下「本サービス」）の利用に関する条件を定めるものです。ユーザーは本規約に同意のうえ本サービスをご利用ください。</p>

<h3>第2条（利用資格）</h3>
<p>18歳未満の方は、保護者の同意を得た上でご利用ください。本サービスは学習・教育目的でのみ利用可能です。</p>

<h3>第3条（禁止事項）</h3>
<p>ユーザーは以下の行為を行ってはなりません。</p>
<ul>
  <li>著作権その他の知的財産権を侵害するPDFの利用・共有</li>
  <li>本サービスのリバースエンジニアリング・改ざん</li>
  <li>本サービスを通じた違法行為または公序良俗に反する行為</li>
  <li>当社または第三者のサービス運営を妨害する行為</li>
  <li>虚偽の情報の登録・送信</li>
</ul>

<h3>第4条（知的財産権）</h3>
<p>本サービスに関する著作権その他の知的財産権は、当社または正当な権利者に帰属します。</p>

<h3>第5条（免責事項）</h3>
<p>当社は、本サービスに起因してユーザーに生じた損害について、当社の故意または重大な過失によるものを除き、責任を負いません。本サービスは現状有姿で提供され、特定目的への適合性を保証しません。</p>

<h3>第6条（サービスの変更・終了）</h3>
<p>当社は、ユーザーへの事前通知なしに本サービスの内容変更・一時停止・終了ができます。</p>

<h3>第7条（準拠法・管轄）</h3>
<p>本規約は日本法に準拠し、紛争は東京地方裁判所を第一審の専属的合意管轄裁判所とします。</p>

<div class="legal-date">制定：2025年1月　最終改定：2025年4月</div>`
  },
  tokusho: {
    title: '特定商取引法に基づく表記',
    body: `
<h3>販売業者</h3>
<p>株式会社UD教育社</p>

<h3>代表者</h3>
<p>★ 代表者氏名（要差替）</p>

<h3>所在地</h3>
<p>★ 住所（要差替）</p>

<h3>電話番号</h3>
<p>★ 電話番号（要差替）※お問い合わせはメールを優先してください</p>

<h3>メールアドレス</h3>
<p>info@ud-education.com</p>

<h3>サービス名</h3>
<p>あんしんPDFサポーター</p>

<h3>販売価格</h3>
<p>現在無料で提供しています。将来的に有料プランを導入する可能性があり、その際は事前にご案内します。</p>

<h3>提供時期</h3>
<p>お申込み後、即時ご利用いただけます。</p>

<h3>支払方法・支払時期</h3>
<p>現在は無料のため、お支払いは発生しません。有料サービス導入時に別途定めます。</p>

<h3>返品・キャンセル</h3>
<p>デジタルコンテンツの性質上、提供開始後の返品・キャンセルはお受けできません。</p>

<div class="legal-date">制定：2025年1月　最終改定：2025年4月</div>`
  },
  a11y: {
    title: 'アクセシビリティ方針',
    body: `
<h3>基本方針</h3>
<p>当社は、すべての人がサービスを利用できるよう、ウェブアクセシビリティの向上に取り組んでいます。</p>

<h3>準拠規格</h3>
<p>WCAG 2.1 レベルAA（一部AA）への適合を目標とし、継続的に改善を行っています。</p>

<h3>具体的な取り組み</h3>
<ul>
  <li>カラーユニバーサルデザイン（P型・D型色覚への対応）</li>
  <li>スクリーンリーダー対応（WAI-ARIA実装）</li>
  <li>キーボードのみでの完全操作</li>
  <li>フォーカストラップによるモーダル制御</li>
  <li>最小フォントサイズ14px以上の確保</li>
  <li>コントラスト比WCAG AA基準の達成</li>
</ul>

<h3>ご意見・ご要望</h3>
<p>アクセシビリティに関するご意見は、下記までお送りください。<br>info@ud-education.com</p>

<div class="legal-date">制定：2025年1月</div>`
  },
  env: {
    title: '推奨環境',
    body: `
<h3>推奨ブラウザ</h3>
<ul>
  <li>Google Chrome（最新版）</li>
  <li>Safari（最新版）</li>
  <li>Microsoft Edge（最新版）</li>
</ul>

<h3>推奨OS・デバイス</h3>
<ul>
  <li>iOS 14 以上（iPhone・iPad）</li>
  <li>Android 8.0 以上</li>
  <li>Windows 10 以上</li>
  <li>macOS 11（Big Sur）以上</li>
</ul>

<h3>必要な機能</h3>
<ul>
  <li>JavaScript有効</li>
  <li>Web Speech API対応（音声読み上げ機能に必要）</li>
  <li>インターネット接続（初回のみ。以降オフライン使用可）</li>
</ul>

<h3>PDF制限</h3>
<ul>
  <li>最大ファイルサイズ：50MB</li>
  <li>最大ページ数：200ページ</li>
  <li>セキュリティ保護・暗号化されたPDFは開けません</li>
</ul>

<div class="legal-date">最終更新：2025年4月</div>`
  }
};

function openLegal(key) {
  const data = LEGAL_CONTENT[key];
  if (!data) return;
  $('legal-title').textContent = data.title;
  $('legal-body').innerHTML = data.body;
  const modal = $('legal-modal');
  modal.classList.add('show');
  setTimeout(() => { const btn = $('legal-close'); if(btn) btn.focus(); }, 100);
}

function closeLegal() {
  $('legal-modal').classList.remove('show');
}

$('legal-close') && $('legal-close').addEventListener('click', closeLegal);
$('legal-modal') && $('legal-modal').addEventListener('click', e => {
  if (e.target === $('legal-modal')) closeLegal();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('legal-modal').classList.contains('show')) closeLegal();
});
// フッター data-legal ボタンのイベント委譲（onclick= 廃止→CSP対応）
document.addEventListener('click', e => {
  const btn = e.target.closest('[data-legal]');
  if (btn) { e.stopPropagation(); openLegal(btn.dataset.legal); }
});

initAppMode();