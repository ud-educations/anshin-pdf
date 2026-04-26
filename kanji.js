/* ── ふりがな（ルビ）自動付与 ── */
// 主要常用漢字の読み辞書（学習頻出300語）
const KANJI_DICT = {
  '学習':'がくしゅう','勉強':'べんきょう','先生':'せんせい','学校':'がっこう',
  '友達':'ともだち','家族':'かぞく','子供':'こども','子ども':'こども',
  '日本語':'にほんご','英語':'えいご','数学':'すうがく','理科':'りか',
  '社会':'しゃかい','音楽':'おんがく','体育':'たいいく','図工':'ずこう',
  '算数':'さんすう','国語':'こくご','生活':'せいかつ','道徳':'どうとく',
  '読む':'よむ','書く':'かく','聞く':'きく','話す':'はなす',
  '見る':'みる','思う':'おもう','使う':'つかう','作る':'つくる',
  '大きい':'おおきい','小さい':'ちいさい','新しい':'あたらしい','古い':'ふるい',
  '食べる':'たべる','飲む':'のむ','遊ぶ':'あそぶ','走る':'はしる',
  '電車':'でんしゃ','自動車':'じどうしゃ','飛行機':'ひこうき','学年':'がくねん',
  '先週':'せんしゅう','来週':'らいしゅう','今週':'こんしゅう','毎日':'まいにち',
  '時間':'じかん','分':'ふん','秒':'びょう','月':'つき','年':'ねん',
  '円':'えん','百':'ひゃく','千':'せん','万':'まん','億':'おく',
  '東京':'とうきょう','大阪':'おおさか','京都':'きょうと','北海道':'ほっかいどう',
  '日本':'にほん','中国':'ちゅうごく','世界':'せかい','地球':'ちきゅう',
  '動物':'どうぶつ','植物':'しょくぶつ','魚':'さかな','鳥':'とり',
  '山':'やま','川':'かわ','海':'うみ','空':'そら','雨':'あめ','雪':'ゆき',
  '春':'はる','夏':'なつ','秋':'あき','冬':'ふゆ',
  '心':'こころ','体':'からだ','手':'て','足':'あし','頭':'あたま','目':'め',
  '言葉':'ことば','文字':'もじ','文章':'ぶんしょう','本':'ほん','絵':'え',
  '問題':'もんだい','答え':'こたえ','正解':'せいかい','間違い':'まちがい',
  '発表':'はっぴょう','質問':'しつもん','説明':'せつめい','練習':'れんしゅう',
  '宿題':'しゅくだい','テスト':'てすと','点数':'てんすう','成績':'せいせき',
  '家':'いえ','部屋':'へや','教室':'きょうしつ','図書館':'としょかん',
  '鉛筆':'えんぴつ','消しゴム':'けしごむ','定規':'じょうぎ','ノート':'のーと',
  '計算':'けいさん','足し算':'たしざん','引き算':'ひきざん','掛け算':'かけざん','割り算':'わりざん',
  '漢字':'かんじ','平仮名':'ひらがな','片仮名':'かたかな','記号':'きごう',
  '文化':'ぶんか','歴史':'れきし','科学':'かがく','技術':'ぎじゅつ',
  '環境':'かんきょう','自然':'しぜん','人間':'にんげん',
  '言語':'げんご','教育':'きょういく','学び':'まなび','知識':'ちしき',
};

// 長い語から優先的に一致させる（誤変換防止）
const KANJI_SORTED = Object.entries(KANJI_DICT).sort((a,b)=>b[0].length-a[0].length);

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function addRuby(text) {
  // 入力を一度エスケープしてから辞書置換
  // kanji/yomi は静的定数なので安全
  let result = escapeHtml(text);
  KANJI_SORTED.forEach(([kanji, yomi]) => {
    // エスケープ済みキーで置換（漢字はHTMLエンティティを含まない）
    result = result.split(kanji).join(
      '<ruby>' + kanji + '<rt>' + escapeHtml(yomi) + '</rt></ruby>'
    );
  });
  return result;
}

let rubyEnabled = false;

function applyRubyToLayer() {
  document.querySelectorAll('#tl span').forEach(span => {
    if (rubyEnabled) {
      const original = span.dataset.origText || span.textContent;
      span.dataset.origText = original;
      span.innerHTML = addRuby(original);
    } else {
      if (span.dataset.origText) {
        span.textContent = span.dataset.origText;
      }
    }
  });
}

$('btn-ruby') && $('btn-ruby').addEventListener('click', () => {
  rubyEnabled = !rubyEnabled;
  const btn = $('btn-ruby');
  btn.classList.toggle('sz-active', rubyEnabled);
  btn.setAttribute('aria-pressed', String(rubyEnabled));
  btn.textContent = rubyEnabled ? 'ON' : 'OFF';
  applyRubyToLayer();
  if (typeof updateSettingsBadge === 'function') updateSettingsBadge();
});