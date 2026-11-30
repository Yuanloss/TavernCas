import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA = path.join(ROOT, 'data');

async function main() {
  const raw = JSON.parse(await fs.readFile(path.join(DATA, 'meta', 'hsjson-latest.json'), 'utf8'));
  const byId = new Map(raw.map((c) => [c.dbfId, c]));
  const bg = raw.filter((c) => c.set === 'BATTLEGROUNDS');
  const heroes = {};
  let withPower = 0;
  let withArmor = 0;
  let withBuddy = 0;
  for (const h of bg) {
    if (h.type !== 'HERO' || !h.dbfId) continue;
    const entry = {};
    const hp = h.heroPowerDbfId ? byId.get(h.heroPowerDbfId) : null;
    if (hp) {
      entry.heroPower = { name: hp.name, text: hp.text || '' };
      withPower += 1;
    }
    if (typeof h.armor === 'number' && h.armor > 0) {
      entry.armor = h.armor;
      withArmor += 1;
    }
    const buddy = h.battlegroundsBuddyDbfId ? byId.get(h.battlegroundsBuddyDbfId) : null;
    if (buddy) {
      entry.buddy = { name: buddy.name, tier: buddy.techLevel ?? null, text: buddy.text || '' };
      withBuddy += 1;
    }
    if (Object.keys(entry).length) heroes[h.dbfId] = entry;
  }
  await fs.writeFile(path.join(DATA, 'meta', 'hero-extras.json'), JSON.stringify(heroes, null, 1), 'utf8');
  console.log('hero-extras 写入 ' + Object.keys(heroes).length + ' 条 | 技能 ' + withPower + ' 护甲 ' + withArmor + ' 伙伴 ' + withBuddy);
}

main().catch((e) => { console.error(e); process.exit(1); });
