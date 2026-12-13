const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const http = require("node:http");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const catalog = JSON.parse(fs.readFileSync(path.join(root, "worlds.json"), "utf8"));
const worlds = catalog.worlds;
const categories = ["塔防策略", "策略肉鸽", "动作冒险", "模拟经营", "沙盒创造", "生存建造", "休闲益智", "探索体验"];

test("游戏登记 ID 与编号唯一，红杉秘境 #22 已纳入大厅", () => {
  assert.ok(worlds.length >= 22);
  assert.equal(new Set(worlds.map(w => w.id)).size, worlds.length);
  assert.equal(new Set(worlds.map(w => w.num)).size, worlds.length);
  assert.ok(worlds.some(w => w.id === "redwood-realm" && w.num === 22));
});

test("每款游戏都有有效类型、标签和可解析入口", () => {
  for (const world of worlds) {
    assert.ok(categories.includes(world.genre), world.id + ": 缺少有效 genre");
    assert.ok(Array.isArray(world.tags) && world.tags.length > 0, world.id + ": 缺少 tags");
    assert.ok(typeof world.mode === "string" && world.mode.length > 0, world.id + ": 缺少 mode");
    assert.ok(typeof world.url === "string" && world.url.length > 0, world.id + ": 缺少 url");
    const localEntry = path.resolve(root, world.url.split('?')[0]);
    assert.ok(localEntry.startsWith(root + path.sep), world.id + ": URL 越界");
    assert.ok(fs.existsSync(localEntry), world.id + ": 游戏入口不存在 " + world.url);
    if (world.src_url) assert.ok(world.src_url.startsWith("https://"), world.id + ": 外部源码 URL 无效");
    assert.ok(!world.url.includes('?') || fs.existsSync(path.resolve(root, world.url.split('?')[0])), world.id + ": 入口文件不存在");
  }
});

test("八种玩法分类均有游戏，分类数与目录一致", () => {
  const used = categories.filter(category => worlds.some(w => w.genre === category));
  assert.deepEqual(used, categories);
});

test("游戏卡介绍与当前玩法一致，不再显示已过期玩法", () => {
  const panda = worlds.find(w => w.id === "brick-breaker");
  const snow = worlds.find(w => w.id === "world-30");
  const duchy = worlds.find(w => w.id === "drop-duchy");
  assert.match(panda.description, /熊猫女孩/);
  assert.doesNotMatch(panda.description, /挡板|霓虹砖块/);
  assert.match(snow.description, /雪原/);
  assert.doesNotMatch(snow.description, /兵营|怪物攻城|守住城堡/);
  assert.match(duchy.description, /最终 Boss/);
  assert.doesNotMatch(duchy.description, /60繁荣/);
});

test("大厅已接入分类、排序、精选展示和编辑字段", () => {
  for (const id of ["worldCategoryFilters", "worldSort", "featuredCard", "featuredLink", "fGenre", "fTags", "fMode"]) {
    assert.ok(html.includes('id="' + id + '"'), "缺少页面节点 " + id);
  }
  assert.ok(html.includes("data-genre="));
  assert.ok(html.includes('class="copy-path"'));
  assert.ok(html.includes('class="enter-btn"'));
});

test("资源大厅 12 个内容分类都有命中，2D/3D 规格筛选不为空", () => {
  const assets = JSON.parse(fs.readFileSync(path.join(root, "resource-assets.json"), "utf8")).assets;
  const assetCategories = ["UI","人物","宠物","怪物","道具","场景","建筑","塔防","特效","材质贴图","音频","综合合集"];
  assert.ok(assets.length >= 65);
  for (const category of assetCategories) {
    assert.ok(assets.some(item => Array.isArray(item.categories) && item.categories.includes(category)), "资源分类无命中：" + category);
  }
  const matches = (item, dimension) => {
    const tags = (item.tags || []).map(v => String(v).toLowerCase());
    const formats = (item.formats || []).map(v => String(v).toLowerCase());
    const type = String(item.type || "").toLowerCase();
    const has = (list, ...terms) => list.some(value => terms.some(term => value.includes(term)));
    if (dimension === "3D") return type === "3d" || has(tags, "3d") || has(formats, "glb","gltf","fbx","obj","blend","dae","stl","3d");
    return type === "2d" || has(tags, "2d","像素","精灵表","tileset") || has(formats, "png","sprite","tileset","aseprite","gif","webp","2d");
  };
  assert.ok(assets.some(item => matches(item, "2D")));
  assert.ok(assets.some(item => matches(item, "3D")));
  assert.ok(assets.filter(item => String(item.type).toLowerCase() === "3d").every(item => matches(item, "3D")));
});

test("所有已上架游戏入口的内联 JavaScript 均可解析", () => {
  const entries = [path.join(root, "index.html"), ...worlds.map(w => path.join(root, w.url.split('?')[0]))];
  for (const entry of entries) {
    const source = fs.readFileSync(entry, "utf8");
    const blocks = [...source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    const inline = blocks.filter(match => !/\bsrc\s*=/.test(match[1]) && match[2].trim() && !/application\/(ld\+json|json)|importmap/i.test(match[1]));
    for (const [index, match] of inline.entries()) {
      const result = spawnSync(process.execPath, ["--check", "--input-type=module"], { input: match[2], encoding: "utf8" });
      assert.equal(result.status, 0, entry + " inline script " + (index + 1) + ": " + (result.stderr || result.stdout));
    }
  }
});


test("本地 HTTP 服务能访问大厅、目录数据和全部游戏入口", async () => {
  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
    const target = pathname === "/" ? path.join(root, "index.html") : path.resolve(root, "." + pathname);
    if (!target.startsWith(root + path.sep)) {
      res.writeHead(403);
      res.end("forbidden");
      return;
    }
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    const ext = path.extname(target).toLowerCase();
    const mime = ext === ".json" ? "application/json" : ext === ".html" ? "text/html; charset=utf-8" : "application/octet-stream";
    res.writeHead(200, { "Content-Type": mime });
    fs.createReadStream(target).pipe(res);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + server.address().port;
  try {
    const routes = ["/", "/worlds.json", "/resource-assets.json", ...worlds.map(w => "/" + w.url)];
    for (const route of routes) {
      const response = await fetch(origin + route);
      assert.equal(response.status, 200, route + " HTTP status");
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
