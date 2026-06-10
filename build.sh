#!/bin/bash
echo "Building..."

rm -rf bin
mkdir bin

rm -rf src
mkdir src
cp -r engine src
cp -r functions src
cp -r localization src
cp -r resources src
rm -rf src/resources/textures_preresize
cp *.lua src
cp version.jkr src

echo "please wait. now compiling to js."
node node_modules/love.js/index.js src bin -t Telatro -m 1149289489 -c

# Patch bin/love.js to expose FS object
sed -i 's/var FS={root:null/var FS=Module.FS={root:null/g' bin/love.js

cp -f bin/game.js bin/game_gen.js
cp -fr mod/* bin
rm -rf src

echo "Grafting loadPackage data..."
cd bin
stolen_load_package=$(grep -o 'loadPackage({"package_uuid".*' game_gen.js)
export STOLEN_LOAD_PACKAGE="$stolen_load_package"
awk '{gsub(/\/\*loadpackage\*\//, ENVIRON["STOLEN_LOAD_PACKAGE"]); print}' game.js > game_tmp.js
mv game_tmp.js game.js

echo "Built!"

echo "Setting up site..."
mkdir game
for f in game.js game.data game_gen.js index.html love.js love.wasm; do
  [ -f "$f" ] && cp -f "$f" game/
done
for d in theme scripts; do
  [ -d "$d" ] && cp -fr "$d" game/
done

rm -rf scripts
rm -rf theme
rm -f game_gen.js game.data game.js index.html love.js love.wasm
cd ..
cp -fr site/* bin

rm -rf bin/game/game
rm -f bin/game/game_gen.js
rm -rf bin/game/scripts

echo "all done."