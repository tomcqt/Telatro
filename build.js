const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

console.log("Building...");

if (fs.existsSync('bin')) {
  fs.rmSync('bin', { recursive: true, force: true });
}
fs.mkdirSync('bin');

if (fs.existsSync('src')) {
  fs.rmSync('src', { recursive: true, force: true });
}
fs.mkdirSync('src');

const dirsToCopy = ['engine', 'functions', 'localization', 'resources'];
for (const dir of dirsToCopy) {
  if (fs.existsSync(dir)) {
    fs.cpSync(dir, path.join('src', dir), { recursive: true });
  }
}

const texturesPreresize = path.join('src', 'resources', 'textures_preresize');
if (fs.existsSync(texturesPreresize)) {
  fs.rmSync(texturesPreresize, { recursive: true, force: true });
}

const rootFiles = fs.readdirSync('.');
for (const file of rootFiles) {
  if (file.endsWith('.lua') || file === 'version.jkr') {
    fs.copyFileSync(file, path.join('src', file));
  }
}

console.log("please wait. now compiling to js.");
const loveJsPath = path.resolve('node_modules', 'love.js', 'index.js');
execSync(`node "${loveJsPath}" src bin -t Telatro -m 1149289489 -c`, { stdio: 'inherit' });

// Patch bin/love.js to expose FS object
const compiledLoveJsPath = path.join('bin', 'love.js');
if (fs.existsSync(compiledLoveJsPath)) {
  console.log("Patching bin/love.js to expose FS...");
  let loveJsCode = fs.readFileSync(compiledLoveJsPath, 'utf8');
  loveJsCode = loveJsCode.replace('var FS={root:null', 'var FS=Module.FS={root:null');
  fs.writeFileSync(compiledLoveJsPath, loveJsCode, 'utf8');
}

fs.copyFileSync(path.join('bin', 'game.js'), path.join('bin', 'game_gen.js'));
if (fs.existsSync('mod')) {
  fs.cpSync('mod', 'bin', { recursive: true });
}

fs.rmSync('src', { recursive: true, force: true });

console.log("Running scripts...");
const gameJsPath = path.join('bin', 'game.js');
const gameGenJsPath = path.join('bin', 'game_gen.js');

const oldFile = fs.readFileSync(gameJsPath, 'utf8');
const newFile = fs.readFileSync(gameGenJsPath, 'utf8');
console.log("[setup_loadPackage] Loaded files.");

const splitParts = newFile.split("loadPackage");
if (splitParts.length > 2) {
  // love.js on Windows embeds "\\path\\file.lua"; Emscripten FS needs "/path/file.lua"
  const stolenLoadPackage = ("loadPackage" + splitParts[2].split("\n")[0]).replace(
    /\\+/g,
    "/"
  );
  console.log("[setup_loadPackage] found data");
  console.log("[setup_loadPackage] grafting data");
  fs.writeFileSync(gameJsPath, oldFile.replace("/*loadpackage*/", stolenLoadPackage));
} else {
  console.error("Error: Could not find loadPackage in game_gen.js");
}
console.log("[setup_loadPackage] done.");

console.log("Built!");

console.log("Setting up site...");

const binGamePath = path.join('bin', 'game');
fs.mkdirSync(binGamePath);

const binFiles = fs.readdirSync('bin');
for (const file of binFiles) {
  if (file === 'game') continue;
  fs.cpSync(path.join('bin', file), path.join(binGamePath, file), { recursive: true });
}

fs.rmSync(path.join('bin', 'scripts'), { recursive: true, force: true });
fs.rmSync(path.join('bin', 'theme'), { recursive: true, force: true });

const filesToRemove = ['game_gen.js', 'game.data', 'game.js', 'index.html', 'love.js', 'love.wasm'];
for (const file of filesToRemove) {
  const fileToRm = path.join('bin', file);
  if (fs.existsSync(fileToRm)) {
    fs.rmSync(fileToRm, { recursive: true, force: true });
  }
}

if (fs.existsSync('site')) {
  fs.cpSync('site', 'bin', { recursive: true });
}
fs.rmSync(path.join(binGamePath, 'game'), { recursive: true, force: true });
fs.rmSync(path.join(binGamePath, 'game_gen.js'), { force: true });
fs.rmSync(path.join(binGamePath, 'scripts'), { recursive: true, force: true });

console.log("all done.");
