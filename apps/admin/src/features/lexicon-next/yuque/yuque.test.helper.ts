export const url =
  "https://www.yuque.com/editor/words/test_123?singleDoc=#groups";
export const table = (rows: string[][]) =>
  "<table>" +
  rows
    .map((r) => "<tr>" + r.map((c) => "<td>" + c + "</td>").join("") + "</tr>")
    .join("") +
  "</table>";
export const title = "智能词条 we 信息汇总";
export const body = `<h1>一、词形与发音</h1>
<table><tr><td></td><td></td><td colspan="4">英美通用</td></tr>
<tr><td></td><td></td><td>拼写</td><td>读法</td><td>字典音标</td><td>实际发音</td></tr>
<tr><td rowspan="2">代词</td><td rowspan="2">原形</td><td rowspan="2">we</td><td>强读</td><td>wiː</td><td>wiː</td></tr>
<tr><td>弱读</td><td>wi</td><td>wɪ</td></tr></table>
<h1>词义列表和语义区间</h1><h3 id="groups">(一) 语义区间</h3>
<ol><li>我们 —— 群体<br />We – Group</li></ol>
<h3>(二) 词义列表</h3>
${table([
  ["编号", "具体词义", "词义等级", "语义区间", "细分词性", "依赖语境"],
  ["01", "我们 (集体自指)", "A1", "我们", "代词", "否"],
  ["02", "咱们 (引导)", "A2", "我们", "代词", "是"]
])}
<h4>[01] pron. 我们 (集体自指)</h4>
${table([
  ["词义等级", "A1"],
  ["语义区间", "我们"],
  ["细分词性", "代词"]
])}
${table([
  ["英文例句", "中文译文", "用法"],
  ["We can sing.", "我们会唱歌。", "肯定句"]
])}
<h2>[02] pron. 咱们 (引导)</h2>
${table([
  ["语言", "难度", "释义方式", "释义语句"],
  ["中", "A2", "整句", "带领听者继续。"]
])}
<h2 id="meaning1">[01] pron. 我们 (集体自指)</h2>
<table><tr><th>语言</th><th>难度</th><th>释义方式</th><th>释义语句</th></tr><tr><td rowspan="2">EN</td><td>A1</td><td>分析</td><td>my friends and I</td></tr><tr><td>B1</td><td>整句</td><td>We means a group.</td></tr></table>
${table([
  ["中文译词", "常见度", "适用场景"],
  ["我们", "100", "口语"],
  ["咱们", "85", "非正式"]
])}
${table([
  ["中文译词", "不收录的原因"],
  ["你们", "非本义"]
])}
<h3>常见搭配</h3>${table([
  ["英文表达", "中文译文"],
  ["we all", "我们都"]
])}
<h3>分级例句</h3>${table([
  ["英文表达", "自然的中文译文"],
  ["We can try.", "我们可以试试。"]
])}
${table([
  ["近义词", "中文译词", "相似度", "语义区别"],
  ["us", "我们", "80", "宾格"]
])}
${table([
  ["另一栏目", "其它内容"],
  ["备注", "仅供参考"]
])}
<script>never run</script><img src="https://example.com/never.png" />`;
