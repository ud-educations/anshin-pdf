const LANG = (navigator.language || navigator.userLanguage || 'ja').startsWith('en') ? 'en' : 'ja';

const T = {
  ja: {
    skipLink:'メインコンテンツへスキップ',
    consentTitle:'📋 はじめにお読みください',
    termsTitle:'■ 利用規約',
    termsBody:'本サービスは学習目的のみにご利用ください。著作権のあるPDFを無断で第三者と共有することは禁止します。18歳未満の方は保護者の同意のうえご利用ください。',
    ppTitle:'■ プライバシーポリシー',
    ppBody:'Google Analytics 4によりアクセス情報を収集します。個人を特定する情報は収集しません。',
    externalTitle:'■ 外部送信規律',
    externalBody:'送信先：Google Analytics 4・Google Fonts・Cloudflare CDN・Web Speech API（端末内処理のみ）',
    tokushoTitle:'■ 特定商取引法に基づく表記',
    termsCheck:'利用規約・プライバシーポリシーを読み、内容に同意します（必須）',
    cookieCheck:'Cookie（アクセス解析）の使用に同意します',
    consentBtn:'同意してはじめる',
    noticeTitle:'ご利用ありがとうございます',
    noticeThanks:'本サービスは、子どもたちとシニアの方の学びを支えるため、無料で公開しています。ぜひブックマークして、いつでもご利用ください！',
    noticePlan1:'〜2026年12月：全機能【広告なし】で利用可能',
    noticePlan2:'2027年1月〜：初回起動時に1日1回の広告を予定',
    noticePaid:'広告なし版（買い切り・1,100円予定）も準備中です。',
    noticeFree:'',
    storyToggle:'▼ このアプリが生まれた理由',
    storyTitle:'ひとりの声から生まれたアプリ',
    storyBody:'「印刷機がないのでPDF教材の購入をためらってしまう」——たったひとつのお声が、このアプリを生みました。デジタルが苦手な方でも迷わずPDF教材を使えるように。UD教育社の初めてのWebサービスに、その願いを込めています。',
    noticeClose:'了解しました（閉じる）',
    noticeNever:'今後この表示をしない',
    ttsFallbackTitle:'読み上げ機能が使えません',
    ttsFallbackBody:'お使いのブラウザは音声読み上げに対応していません。Chrome・Safari・Edgeの最新版でご利用ください。',
    footerPP:'プライバシーポリシー',
    footerTerms:'利用規約',
    footerTokusho:'特定商取引法',
    footerA11y:'アクセシビリティ方針',
    footerEnv:'推奨環境',
    footerContact:'お問い合わせ',
    hdrSub:'えらんで・よんで・かける まほうのほん',
    uploadTitle:'PDFファイルをえらんでね',
    uploadHint:'ここにドラッグ＆ドロップ　または　クリックしてえらぶ',
    btnSelect:'🖱️ えらぶ', btnDraw:'✏️ かく', btnErase:'🧹 けす', btnSave:'💾 ほぞん',
    btnRead:'🔊 よむ', btnStop:'⏹️ とめる',
    btnFirst:'さいしょ', btnPrev:'まえへ', btnNext:'つぎへ', btnLast:'さいご',
    selLabel:'📝 えらんだ文字（ここをよみあげます）',
    selHint:'← まず「えらぶ」をおして、よみたい文字をかこんでね 🎯',
    sizeLabel:'🔍 おおきさ:',
    szSmall:'ちいさい', szSmallerish:'ちいさめ', szMedium:'ふつう', szLargerish:'おおきめ', szLarge:'おおきい',
    lockFree:'🔓 じゆう', lockFixed:'🔒 こてい',
    voiceLabel:'🗣️ こえ:', speedLabel:'🐢 はやさ:',
    penLabel:'🖍️ ペン:',
    focusBanner:'🎯 しゅうちゅうモード　まなびにしゅうちゅうしよう！',
    focusSelLabel:'📝 えらんだ文字',
    mascotHelp:'<strong>つかいかた！</strong><br>① 「えらぶ」で文字をかこむ<br>② 「よむ」でよみあげ<br>③ 「かく」でメモ書き<br>④ 「けす」でメモ消去<br>⑤ 矢印かスワイプでページ移動<br>⑥ 「ほぞん」でメモを保存',
    thumbBtn:'🗂️ ページいちらん', changeBtn:'📂 かえる',
    thumbTitle:'🗂️ ページいちらん', thumbClose:'✕ とじる',
    darkOn:'🌙 ダーク', darkOff:'☀️ ライト',
    focusToggle:'🎯 しゅうちゅう',
    modeSelect:'🖱️ えらぶモード', modeDraw:'✏️ かくモード',
    toastOpen:'✅ PDFをひらきました！', toastErase:'🧹 メモをけしました！', toastSave:'💾 ほぞんしました！',
    errTitle:'😢 ひらけませんでした', errMsg:'このPDFはひらけませんでした。<br>せんせいやおうちのひとをよびましょう！', errOk:'OK',
    loadText:'よみこんでいます...',
    pageNum:(n,t)=>`${n} / ${t}ページ`,
    pageDisp:(n,t)=>`${n} / ${t}`,
    vFemale1:'おんなのひと①', vFemale2:'おんなのひと②',
    vMale1:'おとこのひと①', vMale2:'おとこのひと②',
    vEn1:'えいご①', vEn2:'えいご②',
    modeDialogTitle:'どちらのモードで使いますか？',
    modeDialogSub:'あとからいつでも変えられます',
    modeSimpleTitle:'かんたん',
    modeSimpleDesc:'えらぶ・よむ・ほぞん\n3つのボタンだけ',
    modeAdvancedTitle:'くわしい',
    modeAdvancedDesc:'かく・けす・せっていも\nぜんぶ使える',
    modeDialogSkip:'このままでOK（くわしいモード）',
    modeLabelSimple:'かんたんモード',
    modeLabelAdvanced:'くわしいモード',
    modeToSimple:'かんたんモードへ',
    modeToAdvanced:'くわしいモードへ',
    modeToastSimple:'⭐ かんたんモードにしました',
    modeToastAdvanced:'🔧 くわしいモードにしました',
    modeStartSimple:'⭐ かんたんモードではじめます！',
    modeStartAdvanced:'🔧 くわしいモードではじめます！',
    overlayLabel:'🎨 よみやすいいろ（はいけい）',
  },
  en: {
    skipLink:'Skip to main content',
    consentTitle:'📋 Please Read Before Starting',
    termsTitle:'■ Terms of Use',
    termsBody:'This service is for educational purposes only. Sharing copyrighted PDFs without permission is prohibited. Users under 18 require parental consent.',
    ppTitle:'■ Privacy Policy',
    ppBody:'We use Google Analytics 4 to collect access information (page views, session duration, device info). No personally identifiable information is collected.',
    externalTitle:'■ External Data Transmission',
    externalBody:'Recipients: Google Analytics 4 (analytics) · Google Fonts · Cloudflare CDN · Web Speech API (on-device only)',
    tokushoTitle:'■ Business Information',
    termsCheck:'I have read and agree to the Terms of Use & Privacy Policy (required)',
    cookieCheck:'I agree to the use of cookies for analytics',
    consentBtn:'Agree & Start',
    noticeTitle:'Thank you for using our app!',
    noticeThanks:'This service is free and supports learning for children and seniors. Bookmark this site to come back anytime!',
    noticePlan1:'Until Dec 2026: All features, completely ad-free',
    noticePlan2:'From Jan 2027: One ad per day on first launch (planned)',
    noticePaid:'An ad-free one-time purchase version (approx. ¥1,100) is coming soon.',
    noticeFree:'',
    storyToggle:'▼ Why we built this app',
    storyTitle:'One Voice That Started It All',
    storyBody:'"I hesitate to buy PDF materials because I don't have a printer." One message inspired this app — so anyone can access learning materials with ease, regardless of device or skill level.',
    noticeClose:'Got it (Close)',
    noticeNever:'Don't show this again',
    ttsFallbackTitle:'Text-to-Speech Unavailable',
    ttsFallbackBody:'Your browser does not support the Web Speech API. Please use the latest Chrome, Safari, or Edge.',
    footerPP:'Privacy Policy',
    footerTerms:'Terms of Use',
    footerTokusho:'Business Info',
    footerA11y:'Accessibility',
    footerEnv:'System Requirements',
    footerContact:'Contact Us',
    hdrSub:'Select · Read · Write — Your Learning Companion',
    uploadTitle:'Select a PDF File',
    uploadHint:'Drag & drop here, or click to browse',
    btnSelect:'🖱️ Select', btnDraw:'✏️ Draw', btnErase:'🧹 Erase', btnSave:'💾 Save',
    btnRead:'🔊 Read', btnStop:'⏹️ Stop',
    btnFirst:'First', btnPrev:'Prev', btnNext:'Next', btnLast:'Last',
    selLabel:'📝 Selected text (will be read aloud)',
    selHint:'← Tap "Select" and draw a box around the text you want to read 🎯',
    sizeLabel:'🔍 Size:',
    szSmall:'Small', szSmallerish:'Smaller', szMedium:'Medium', szLargerish:'Larger', szLarge:'Full',
    lockFree:'🔓 Unlocked', lockFixed:'🔒 Locked',
    voiceLabel:'🗣️ Voice:', speedLabel:'🐢 Speed:',
    penLabel:'🖍️ Pen:',
    focusBanner:'🎯 Focus Mode — Let's concentrate on learning!',
    focusSelLabel:'📝 Selected text',
    mascotHelp:'<strong>How to use!</strong><br>① "Select" to highlight text<br>② "Read" to play audio<br>③ "Draw" to add notes<br>④ "Erase" to clear notes<br>⑤ Arrows or swipe to change pages<br>⑥ "Save" to export as PNG',
    thumbBtn:'🗂️ Page List', changeBtn:'📂 Change File',
    thumbTitle:'🗂️ Page List', thumbClose:'✕ Close',
    darkOn:'🌙 Dark', darkOff:'☀️ Light',
    focusToggle:'🎯 Focus',
    modeSelect:'🖱️ Select Mode', modeDraw:'✏️ Draw Mode',
    toastOpen:'✅ PDF opened!', toastErase:'🧹 Notes cleared!', toastSave:'💾 Saved!',
    errTitle:'😢 Could Not Open File', errMsg:'This PDF could not be opened.<br>Please ask a teacher or parent for help.', errOk:'OK',
    loadText:'Loading...',
    pageNum:(n,t)=>`Page ${n} of ${t}`,
    pageDisp:(n,t)=>`${n} / ${t}`,
    vFemale1:'Female Voice ①', vFemale2:'Female Voice ②',
    vMale1:'Male Voice ①', vMale2:'Male Voice ②',
    vEn1:'English ①', vEn2:'English ②',
    modeDialogTitle:'Which mode would you like?',
    modeDialogSub:'You can change this anytime',
    modeSimpleTitle:'Simple',
    modeSimpleDesc:'Select · Read · Save\n3 buttons only',
    modeAdvancedTitle:'Advanced',
    modeAdvancedDesc:'Draw · Erase · Settings\nAll features',
    modeDialogSkip:'Continue with Advanced mode',
    modeLabelSimple:'Simple mode',
    modeLabelAdvanced:'Advanced mode',
    modeToSimple:'Switch to Simple',
    modeToAdvanced:'Switch to Advanced',
    modeToastSimple:'⭐ Switched to Simple mode',
    modeToastAdvanced:'🔧 Switched to Advanced mode',
    modeStartSimple:'⭐ Starting in Simple mode!',
    modeStartAdvanced:'🔧 Starting in Advanced mode!',
    overlayLabel:'🎨 Background Color Filter',
  }
};

function t(key) { return T[LANG][key] ?? T['ja'][key] ?? key; }

/* ── 言語を全UIに適用 ── */

/* -- innerHTML サニタイズ --
   HTMLを含むキー（mascotHelp等）はホワイトリストタグのみ許可 */
const ALLOWED_TAGS = /(<br>|<strong>|<\/strong>|<em>|<\/em>)/g;
function safeHTML(str) {
  // まず全タグを除去し、ホワイトリストのみ復元
  const div = document.createElement('div');
  div.textContent = str;
  let escaped = div.innerHTML;
  // <br> <strong> <em> だけを許可（バックスラッシュエスケープ不要）
  escaped = escaped
    .replace(/&lt;br&gt;/g,'<br>')
    .replace(/&lt;strong&gt;/g,'<strong>').replace(/&lt;\/strong&gt;/g,'</strong>')
    .replace(/&lt;em&gt;/g,'<em>').replace(/&lt;\/em&gt;/g,'</em>');
  return escaped;
}


function applyLang() {
  // html lang属性
  document.documentElement.lang = LANG;

  // data-i18n属性を持つ要素を一括更新
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.dataset.i18n;
    if (T[LANG][key] !== undefined) {
      if (el.tagName === 'INPUT') el.placeholder = t(key);
      else el.innerHTML = safeHTML(t(key));
    }
  });

  // 固定テキストを個別更新
  const refs = {
    'hdr .sub': 'hdrSub',
    '#ubox p strong': 'uploadTitle',
    '#ubox .sm': 'uploadHint',
    '#b-sel': 'btnSelect', '#b-drw': 'btnDraw', '#b-ers': 'btnErase', '#b-save': 'btnSave',
    '#b-red': 'btnRead', '#b-stp': 'btnStop',
    '#stlbl': 'selLabel',
    '#fbanner': 'focusBanner',
    '#focus-sel-banner .fsbLabel': 'focusSelLabel',
    '#lt': 'loadText',
    '#mbub': 'mascotHelp',
    '#btn-thumb': 'thumbBtn', '#btn-chg': 'changeBtn',
    '#thumb-header h2': 'thumbTitle', '#thumb-close': 'thumbClose',
    '#dark-toggle': 'darkOn',
    '#ftw .flbl': 'focusToggle',
    '#mlbl': 'modeSelect',
    '#err-title': 'errTitle', '#err-ok': 'errOk',
    '#size-card .size-label': 'sizeLabel',
    '#tts-v label': 'voiceLabel',
    '#mode-dialog-heading': 'modeDialogTitle',
    '#mode-dialog-box > p': 'modeDialogSub',
    '#mode-dialog-skip': 'modeDialogSkip',
  };

  Object.entries(refs).forEach(([sel, key]) => {
    const el = document.querySelector(sel);
    if (el && T[LANG][key]) el.innerHTML = safeHTML(t(key));
  });

  // size buttons
  const szKeys = ['szSmall','szSmallerish','szMedium','szLargerish','szLarge'];
  document.querySelectorAll('.sz-btn').forEach((btn, i) => {
    if (szKeys[i]) btn.textContent = t(szKeys[i]);
  });

  // lock button
  const lockBtn = $('btn-size-lock');
  if (lockBtn) lockBtn.textContent = S && S.sizeLocked ? t('lockFixed') : t('lockFree');

  // nav buttons
  const navMap = {'bn-f':'btnFirst','bn-p':'btnPrev','bn-n':'btnNext','bn-l':'btnLast'};
  Object.entries(navMap).forEach(([id, key]) => {
    const nl = document.querySelector(`#${id} .nl`);
    if (nl) nl.textContent = t(key);
  });
}