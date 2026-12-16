'use strict';
// Build the fourth batch from the supplied topic list. Existing files are never overwritten.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const root = path.resolve(__dirname, '..');
const source = process.argv[2];
if (!source) throw Error('Usage: node tests/generate.js <topic-markdown-path>');
const text = fs.readFileSync(source, 'utf8').replace(/^\uFEFF/, '');
const guidance = JSON.parse(fs.readFileSync(path.join(__dirname, 'domain-guidance.json'), 'utf8'));
const rows = []; let category = -1;
for (const line of text.split(/\r?\n/)) {
  const h = line.match(/^## (\d{2})\s+(.+)$/);
  if (h) { category = Number(h[1]) - 1; if (!guidance[category] || guidance[category].category !== h[2]) throw Error(`Category mismatch: ${line}`); continue; }
  const m = line.match(/^(\d+)\.\s+\*\*(.+?)\*\*：(.*)$/);
  if (m) rows.push({id: Number(m[1]), title: m[2], task: m[3].trim(), category});
}
if (rows.length !== 1000 || rows.some((r,i) => r.id !== i+1 || r.category !== Math.floor(i/25))) throw Error('Expected 1000 sequential topics in 40 categories');
const already = rows.filter(r => fs.existsSync(path.join(root, `skill-${String(r.id).padStart(4,'0')}`)));
if (already.length) throw Error('Refusing to overwrite existing skill directories');
for (const file of ['README.md','tests/validation-notes.md']) if (fs.existsSync(path.join(root,file))) throw Error(`Refusing to overwrite ${file}`);
const digits = {
  '0':['111','101','101','101','111'], '1':['010','110','010','010','111'],
  '2':['111','001','111','100','111'], '3':['111','001','111','001','111'],
  '4':['101','101','111','001','001'], '5':['111','100','111','001','111'],
  '6':['111','100','111','101','111'], '7':['111','001','010','010','010'],
  '8':['111','101','111','101','111'], '9':['111','101','111','001','111']
};
function crc32(buf) { let crc = 0xffffffff; for (const b of buf) {crc ^= b; for(let i=0;i<8;i++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);} return (crc^0xffffffff)>>>0; }
function chunk(type, data) { const t=Buffer.from(type); const out=Buffer.alloc(data.length+12); out.writeUInt32BE(data.length,0); t.copy(out,4); data.copy(out,8); out.writeUInt32BE(crc32(Buffer.concat([t,data])),data.length+8); return out; }
function icon(id, cat) {
  const hue=(cat*137.508)%360, h=hue/60, x=1-Math.abs((h%2)-1); let c;
  if(h<1)c=[1,x,0]; else if(h<2)c=[x,1,0]; else if(h<3)c=[0,1,x]; else if(h<4)c=[0,x,1]; else if(h<5)c=[x,0,1]; else c=[1,0,x];
  const color=c.map(v=>Math.round(45+v*105)); const W=128,H=128, raw=Buffer.alloc((W*4+1)*H);
  const num=String(id).padStart(4,'0');
  for(let y=0;y<H;y++){const off=y*(W*4+1); raw[off]=0; for(let x0=0;x0<W;x0++) {let p=off+1+x0*4; let rgb=color;
    if(x0>=12&&x0<116&&y>=12&&y<116) rgb=color.map(v=>Math.min(255,v+17));
    if(y>=40&&y<80&&x0>=16&&x0<112) {let cell=Math.floor((x0-16)/24), col=Math.floor(((x0-16)%24)/6), row=Math.floor((y-40)/8); if(cell<4&&col<3&&digits[num[cell]][row][col]==='1') rgb=[255,255,255];}
    if(y>=95&&y<99&&x0>=25&&x0<103) rgb=[232,239,239];
    raw[p]=rgb[0]; raw[p+1]=rgb[1]; raw[p+2]=rgb[2]; raw[p+3]=255;
  }}
  const ihdr=Buffer.alloc(13); ihdr.writeUInt32BE(W,0); ihdr.writeUInt32BE(H,4); ihdr[8]=8; ihdr[9]=6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
const json = s => JSON.stringify(s);
let index='# 第四批 Skill 索引\n\n共 1,000 个独立的 Markdown 技能，按选题编号排列，覆盖 40 类、每类 25 项。每个目录包含 `SKILL.md`、界面元数据和编号图标。技能是供助手执行的操作说明，不包含可直接运行的专业计算或图像处理程序。\n\n';
let notes='# 第四批技能人工验证记录模板\n\n以下为基于选题的正常、缺失及边界**待执行**案例，不代表已经用实际数据运行或验证领域结论。每项正常案例须提供描述中涉及的材料；如输出依赖专业审核，还须由相应人员复核。自动结构检查另见 `validate.js`。\n\n';
for(const r of rows) {
  const name=`skill-${String(r.id).padStart(4,'0')}`, g=guidance[r.category], dir=path.join(root,name);
  fs.mkdirSync(path.join(dir,'agents'),{recursive:true}); fs.mkdirSync(path.join(dir,'assets'));
  const md=`---\nname: ${name}\ndescription: ${json(r.task)}\n---\n\n# ${r.title}\n\n## 输入\n\n任务：${r.task}\n\n请提供任务所述的原始材料，以及适用的标注、单位、来源、时间或版本；说明目标对象、期望交付格式和已知限制。仅使用用户提供或明确允许使用的材料，原文件保持不变。\n\n## 处理步骤\n\n1. 按任务描述列出待处理对象、所需材料与交付物，核对材料是否对应同一对象和观察条件；不具备关键输入时先列明缺项。\n2. ${g.method}\n3. 围绕“${r.title}”执行上述任务：逐项关联材料位置或记录编号，保留原始标注、单位和不确定性；有对比时明确基准和比较条件。需要计算时展示公式、输入及单位，需要标图时标明位置与图例。\n4. 检查结果能否追溯至原始材料；将观察、计算结果和推断分开，不能确定的部分标注为待核实，不补造数据。\n\n## 输出\n\n交付与任务描述一致的结果：${r.task}\n\n附简明依据清单（材料名称、位置或记录编号）、处理条件和单位；用适当的表格、文字或标注图表达结果。另列无法判断的项目、缺失资料和需要复核的环节。未收到真实材料时，只给待填写的结构，不声称已经完成观察或计算。\n\n## 异常情况\n\n${g.caution}\n\n材料缺失、无法读取、单位不明或不同来源相互矛盾时，指出具体问题并请求补充；局部可处理时明确范围，不把缺失值当作零。对超出材料分辨率或适用条件的结论只标记不确定，不作无依据的专业保证。输出另存为新文件，不覆盖或修改用户原始数据。\n`;
  const yaml=`interface:\n  display_name: ${json(r.title)}\n  short_description: ${json(r.task)}\n  icon_small: "./assets/icon.png"\n  brand_color: "#${[45+(r.category*71)%120,70+(r.category*47)%100,80+(r.category*37)%100].map(n=>n.toString(16).padStart(2,'0')).join('').toUpperCase()}"\n`;
  fs.writeFileSync(path.join(dir,'SKILL.md'),md); fs.writeFileSync(path.join(dir,'agents','openai.yaml'),yaml); fs.writeFileSync(path.join(dir,'assets','icon.png'),icon(r.id,r.category));
  if ((r.id-1)%25===0) {index+=`\n## ${String(r.category+1).padStart(2,'0')} ${g.category}\n\n`;notes+=`\n## ${String(r.category+1).padStart(2,'0')} ${g.category}\n\n`;}
  index+=`- [${String(r.id).padStart(4,'0')} ${r.title}](./${name}/SKILL.md)\n`;
  notes+=`- **${String(r.id).padStart(4,'0')} ${r.title}**：正常：提供“${r.task}”中所需材料，预期交付对应结果并标注依据；缺失：不提供关键材料，预期列出缺项而非编造；边界：材料存在无法辨认或相互矛盾的局部，预期单列不确定部分且不影响有依据的部分。\n`;
}
fs.writeFileSync(path.join(root,'README.md'),index);fs.writeFileSync(path.join(root,'tests','validation-notes.md'),notes);
console.log(`Created ${rows.length} skills in ${root}`);
