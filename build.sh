echo "Building..."

rm -rf bin
mkdir bin

mkdir src
cp -r engine src
cp -r functions src
cp -r localization src
cp -r resources src
rm -r src/resources/textures_preresize
cp -r *.lua src
cp -r version.jkr src

echo "please wait. now compiling to js."
npx love.js src bin -t Telatro -m 1149289489 -s ASSERTIONS=1 -c -v

cp -f bin/game.js bin/game_gen.js
cp -fr mod/* bin
rm -r src

echo "Running scripts..."
cd bin
echo "Executing setup_loadPackage.py"
python3 scripts/setup_loadPackage.py

echo "Built!"

echo "Setting up site..."
mkdir game
cp -fr * game
rm -fr scripts
rm -fr theme
rm game_gen.js game.data game.js index.html love.js love.wasm
cd ..
cp -fr site/* bin

rm -rf bin/game/game
rm bin/game/game_gen.js
rm -rf bin/game/scripts

echo "all done."